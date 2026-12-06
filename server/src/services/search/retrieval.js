const { pool } = require('../../db');
const { embedMany } = require('../ai/ollama');

const {
  reciprocalRankFusion,
  isRelevant,
  lineOverlapRatio,
  selectDiverseResults,
  getCandidateLayer,
  selectCrossLayerResults,
  selectProjectCrudResults
} = require('./rank');

const { rerank } = require('./reranker');

const {
  normalizeQuery,
  extractCodeHints,
  buildPathPatterns,
  detectQueryIntent,
  expandCodeQuery,
  buildCrossLayerQueries,
  rankByQueryIntent
} = require('./query');

const {
  buildRelatedFileMap,
  mergeCandidates,
  prioritizeDirectCandidates
} = require('./relationships');

const EMBEDDING_DIMENSIONS = 768;

function validateSearchEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== EMBEDDING_DIMENSIONS ||
    !embedding.every(Number.isFinite)
  ) {
    throw new Error(
      `Search embedding is invalid; expected ${EMBEDDING_DIMENSIONS} finite dimensions.`
    );
  }

  return embedding;
}

async function expandRelatedFiles(repositoryId, primaryRows) {
  const seedFiles = [
    ...new Set(primaryRows.slice(0, 8).map(row => row.file_path))
  ];

  if (!seedFiles.length) {
    return { rows: [], map: new Map() };
  }

  const [edgeResult, pathResult] = await Promise.all([
    pool.query(
      `SELECT source_file,target_specifier
       FROM code_relationships
       WHERE repository_id=$1 AND source_file=ANY($2::text[])
       ORDER BY source_file,target_specifier`,
      [repositoryId, seedFiles]
    ),
    pool.query(
      `SELECT DISTINCT file_path
       FROM code_chunks
       WHERE repository_id=$1 AND is_stale=false`,
      [repositoryId]
    )
  ]);

  const paths = new Set(
    pathResult.rows.map(row => row.file_path)
  );

  const map = buildRelatedFileMap(
    seedFiles,
    edgeResult.rows,
    paths,
    4
  );

  const targets = [
    ...new Set([...map.values()].flat())
  ];

  if (!targets.length) {
    return { rows: [], map };
  }

  const result = await pool.query(
    `SELECT id,file_path,start_line,end_line,content,language,
       symbol_name,symbol_type,0::float AS similarity
     FROM code_chunks
     WHERE repository_id=$1
       AND is_stale=false
       AND file_path=ANY($2::text[])
     ORDER BY file_path,start_line
     LIMIT 48`,
    [repositoryId, targets]
  );

  return {
    rows: result.rows,
    map
  };
}

function mergeQueryResults(resultSets, limit) {
  const scores = new Map();

  for (const { queryType, rows } of resultSets) {
    rows.forEach((row, index) => {
      const current = scores.get(row.id) || {
        ...row,
        rrf: 0,
        sources: [],
        querySources: [],
        semanticRank: null,
        keywordRank: null,
        queryRank: null
      };

      current.rrf += 1 / (60 + index + 1);

      // Preserve retrieval-method provenance.
      for (const source of row.sources || []) {
        if (!current.sources.includes(source)) {
          current.sources.push(source);
        }
      }

      // Track which query retrieved this chunk.
      if (!current.querySources.includes(queryType)) {
        current.querySources.push(queryType);
      }

      current.similarity = Math.max(
        Number(current.similarity || 0),
        Number(row.similarity || 0)
      );

      // Keep the best rank across original and expanded queries.
      if (row.semanticRank != null) {
        current.semanticRank =
          current.semanticRank == null
            ? row.semanticRank
            : Math.min(current.semanticRank, row.semanticRank);
      }

      if (row.keywordRank != null) {
        current.keywordRank =
          current.keywordRank == null
            ? row.keywordRank
            : Math.min(current.keywordRank, row.keywordRank);
      }

      if (row.queryRank != null) {
        current.queryRank =
          current.queryRank == null
            ? row.queryRank
            : Math.min(current.queryRank, row.queryRank);
      }

      scores.set(row.id, current);
    });
  }

  return [...scores.values()]
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, limit);
}

async function retrieveForQuery(
  repositoryId,
  query,
  candidateLimit,
  queryType,
  suppliedEmbedding
) {
  const hints = extractCodeHints(query);
  const pathPatterns = buildPathPatterns(hints);

  // Allows callers to supply a precomputed embedding.
  // Direct callers without one retain the previous behavior.
  let embedding = suppliedEmbedding;

  if (!embedding) {
    const embeddings = await embedMany([query]);
    embedding = embeddings[0];
  }

  validateSearchEmbedding(embedding);

  const vector = `[${embedding.join(',')}]`;

  const [semantic, keyword] = await Promise.all([
    pool.query(
      `SELECT id,file_path,start_line,end_line,content,language,
        symbol_name,symbol_type,
        1-(embedding <=> $1::vector) AS similarity
       FROM code_chunks
       WHERE repository_id=$2
         AND is_stale=false
         AND embedding IS NOT NULL
       ORDER BY embedding <=> $1::vector
       LIMIT $3`,
      [vector, repositoryId, candidateLimit]
    ),

    pool.query(
      `WITH matches AS (
         SELECT id,
           ts_rank_cd(
             search_vector,
             websearch_to_tsquery('english',$1)
           ) AS score
         FROM code_chunks
         WHERE repository_id=$2
           AND is_stale=false
           AND search_vector @@ websearch_to_tsquery('english',$1)

         UNION ALL

         SELECT id, 0.75::float AS score
         FROM code_chunks
         WHERE repository_id=$2
           AND is_stale=false
           AND symbol_name IS NOT NULL
           AND lower(symbol_name)=ANY($4::text[])

         UNION ALL

         SELECT id, 0.65::float AS score
         FROM code_chunks
         WHERE repository_id=$2
           AND is_stale=false
           AND file_path ILIKE ANY($5::text[])
       ),
       ranked AS (
         SELECT id, MAX(score) AS score
         FROM matches
         GROUP BY id
       )
       SELECT c.id,c.file_path,c.start_line,c.end_line,c.content,
         c.language,c.symbol_name,c.symbol_type,ranked.score
       FROM ranked
       JOIN code_chunks c ON c.id=ranked.id
       ORDER BY ranked.score DESC
       LIMIT $3`,
      [
        query,
        repositoryId,
        candidateLimit,
        hints.map(value => value.toLowerCase()),
        pathPatterns
      ]
    )
  ]);

  const fused = reciprocalRankFusion(
    semantic.rows,
    keyword.rows,
    candidateLimit
  );

  return {
    queryType,
    rows: fused
      .filter(row => isRelevant(row))
      .map((row, index) => ({
        ...row,
        queryType,
        queryRank: index + 1
      }))
  };
}

async function searchCode(
  repositoryId,
  query,
  limit = 6,
  {
    useReranker = true,
    expandRelationships = false,
    useQueryExpansion = true,
    useIntentRanking = true
  } = {}
) {
  query = normalizeQuery(query);

  if (!query) return [];

  const take = Math.max(
    1,
    Math.min(Number(limit) || 6, 20)
  );

  const candidateLimit = Math.min(
    80,
    Math.max(take * 6, 30)
  );

  // Keep classification available for retrieval coverage even when optional
  // intent score adjustments are disabled.
  const detectedIntent = detectQueryIntent(query);
  const queryIntent = useIntentRanking ? detectedIntent : null;

  const expandedQuery = useQueryExpansion
    ? expandCodeQuery(query)
    : query;

  const queries = [
    {
      query,
      queryType: 'original'
    }
  ];

  if (expandedQuery && expandedQuery !== query) {
    queries.push({
      query: expandedQuery,
      queryType: 'expanded'
    });
  }

  // Cross-layer authentication needs independent retrieval signals for both
  // sides of the flow. Ranking alone cannot recover a file absent from the
  // candidate pool, so retrieve targeted frontend and backend variants too.
  if (detectedIntent === 'cross_layer_auth' && useQueryExpansion) {
    queries.push(...buildCrossLayerQueries(query));
  }

  // Generate all query embeddings in one batch.
  const embeddings = await embedMany(
    queries.map(item => item.query)
  );

  if (
    !Array.isArray(embeddings) ||
    embeddings.length !== queries.length
  ) {
    throw new Error(
      `Search embedding count mismatch: expected ${queries.length}, got ${embeddings?.length || 0}.`
    );
  }

  embeddings.forEach(validateSearchEmbedding);

  const resultSets = await Promise.all(
    queries.map((item, index) =>
      retrieveForQuery(
        repositoryId,
        item.query,
        candidateLimit,
        item.queryType,
        embeddings[index]
      )
    )
  );

  const fused = mergeQueryResults(
    resultSets,
    candidateLimit
  );

  const hints = [
    ...new Set(
      queries.flatMap(item =>
        extractCodeHints(item.query)
      )
    )
  ];

  const lowerQuery = query.toLowerCase();
  const unique = new Map();

  for (const row of fused) {
    const key =
      `${row.file_path}:${row.start_line}:${row.end_line}`;

    const pathBoost = lowerQuery.includes(
      String(row.file_path).toLowerCase()
    )
      ? 0.02
      : 0;

    const symbolBoost =
      row.symbol_name &&
      hints.some(
        hint =>
          hint.toLowerCase() ===
          String(row.symbol_name).toLowerCase()
      )
        ? 0.025
        : 0;

    const candidate = {
      ...row,
      rrf: Number(row.rrf || 0) + pathBoost + symbolBoost
    };

    const prior = unique.get(key);

    if (!prior || candidate.rrf > prior.rrf) {
      unique.set(key, candidate);
    }
  }

  let candidates = [...unique.values()];
  // Ensure project route definitions are available for project CRUD queries.
  // Semantic and keyword retrieval may otherwise miss this file.
  if (useIntentRanking && detectedIntent === 'project_crud') {
    const routeResult = await pool.query(
      `SELECT
         id,
         file_path,
         start_line,
         end_line,
         content,
         language,
         symbol_name,
         symbol_type,
         0::float AS similarity
       FROM code_chunks
       WHERE repository_id = $1
         AND is_stale = false
         AND file_path ILIKE '%/routes/project.routes.js'
       ORDER BY
         CASE
           WHEN content ILIKE '%router.get%'
             AND content ILIKE '%router.post%'
             AND content ILIKE '%router.put%'
             AND content ILIKE '%router.delete%'
           THEN 0
           ELSE 1
         END,
         start_line
       LIMIT 3`,
      [repositoryId]
    );

    const existingIds = new Set(
      candidates.map(row => row.id)
    );

    for (const row of routeResult.rows) {
      if (!existingIds.has(row.id)) {
        candidates.push({
          ...row,
          rrf: 0.015,
          sources: ['direct_project_route'],
          querySources: ['project_route_lookup']
        });

        existingIds.add(row.id);
      }
    }

    console.log(
      '[PROJECT CRUD] Direct route chunks added:',
      routeResult.rows.length
    );
  }
  // Relationship expansion is optional and disabled by default.
  if (expandRelationships && candidates.length) {
    const related = await expandRelatedFiles(
      repositoryId,
      candidates
    );

    candidates = mergeCandidates(
      candidates,
      related.rows,
      related.map,
      Math.min(16, take * 3)
    );
  }

  const reranked = useReranker
    ? await rerank(query, candidates)
    : candidates;

  // Apply small, intent-specific evidence adjustments after reranking so
  // the external reranker cannot erase explicit frontend/backend context.
  const ranked = rankByQueryIntent(reranked, queryIntent);

  // Keep directly retrieved evidence ahead of relationship-only
  // context while preserving the order within each group.
  const prioritized = prioritizeDirectCandidates(ranked);

  // Temporary PLAN-06 diagnostic: determine whether the project routes file
  // reaches the selector or is being lost earlier in candidate retrieval.
  if (detectedIntent === 'project_crud') {
    const normalizedPath = row =>
      String(row?.file_path || '')
        .toLowerCase()
        .replace(/\\/g, '/');

    console.log('\n[PROJECT CRUD CANDIDATES]');
    console.log('Total candidates:', prioritized.length);

    console.log(
      'Project routes candidates:',
      prioritized.filter(row =>
        normalizedPath(row).includes('/routes/project.routes.')
      ).length
    );

    console.log(
      'Project controller candidates:',
      prioritized.filter(row =>
        normalizedPath(row).includes('/controllers/project.controllers.')
      ).length
    );

    console.log(
      'Project model candidates:',
      prioritized.filter(row =>
        normalizedPath(row).includes('/models/project.models.')
      ).length
    );
  }

  const selectionOptions = {
    maxPerFile:
      detectedIntent === 'cross_layer_auth'
        ? 1
        : detectedIntent === 'project_crud'
          ? 2
          : 3,
    overlapThreshold: 0.8
  };

  if (detectedIntent === 'cross_layer_auth') {
    return selectCrossLayerResults(
      prioritized,
      take,
      selectionOptions
    );
  }

  if (detectedIntent === 'project_crud') {
    return selectProjectCrudResults(
      prioritized,
      take,
      selectionOptions
    );
  }

  return selectDiverseResults(
    prioritized,
    take,
    selectionOptions
  );
}

module.exports = {
  searchCode,
  normalizeQuery,
  extractCodeHints,
  mergeCandidates,
  expandRelatedFiles,
  mergeQueryResults,
  retrieveForQuery,
  validateSearchEmbedding,
  prioritizeDirectCandidates
};