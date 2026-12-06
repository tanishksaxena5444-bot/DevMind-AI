
function reciprocalRankFusion(semanticRows, keywordRows, limit = 6, k = 60) {
  const scores = new Map();

  for (const [rows, kind] of [
    [semanticRows, 'semantic'],
    [keywordRows, 'keyword']
  ]) {
    rows.forEach((row, index) => {
      const current = scores.get(row.id) || {
        ...row,
        rrf: 0,
        sources: [],
        semanticRank: null,
        keywordRank: null
      };

      current.rrf += 1 / (k + index + 1);

      if (!current.sources.includes(kind)) {
        current.sources.push(kind);
      }

      if (kind === 'semantic') current.semanticRank = index + 1;
      if (kind === 'keyword') current.keywordRank = index + 1;

      if (row.similarity !== undefined) {
        current.similarity = Number(row.similarity);
      }

      scores.set(row.id, current);
    });
  }

  return [...scores.values()]
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, limit);
}

function isRelevant(
  row,
  { similarityThreshold = 0.22, rrfThreshold = 0.025 } = {}
) {
  return (
    Number(row.similarity || 0) >= similarityThreshold ||
    Number(row.rrf || 0) > rrfThreshold
  );
}

function lineOverlapRatio(a, b) {
  const aStart = Number(a.start_line);
  const aEnd = Number(a.end_line);
  const bStart = Number(b.start_line);
  const bEnd = Number(b.end_line);

  if (![aStart, aEnd, bStart, bEnd].every(Number.isFinite)) {
    return 0;
  }

  const intersection = Math.max(
    0,
    Math.min(aEnd, bEnd) - Math.max(aStart, bStart) + 1
  );

  if (!intersection) return 0;

  const aLength = Math.max(1, aEnd - aStart + 1);
  const bLength = Math.max(1, bEnd - bStart + 1);

  return intersection / Math.min(aLength, bLength);
}

/**
 * Prefer coverage across files while retaining a second pass to fill the
 * requested result count when a repository/question is concentrated in one file.
 */
function selectDiverseResults(
  rows,
  limit = 6,
  { maxPerFile = 3, overlapThreshold = 0.8 } = {}
) {
  const take = Math.max(0, Math.floor(Number(limit) || 0));

  if (!take) return [];

  const selected = [];
  const counts = new Map();
  const deferred = [];

  function isDuplicate(candidate) {
    return selected.some(item =>
      item.file_path === candidate.file_path &&
      (
        item.id === candidate.id ||
        lineOverlapRatio(item, candidate) >= overlapThreshold
      )
    );
  }

  for (const row of rows || []) {
    if (selected.length >= take) break;
    if (isDuplicate(row)) continue;

    const count = counts.get(row.file_path) || 0;

    if (count >= maxPerFile) {
      deferred.push(row);
      continue;
    }

    selected.push(row);
    counts.set(row.file_path, count + 1);
  }

  if (selected.length < take) {
    for (const row of deferred) {
      if (selected.length >= take) break;
      if (isDuplicate(row)) continue;

      selected.push(row);
    }
  }

  return selected;
}

function getCandidateLayer(row) {
  const filePath = String(row?.file_path || '')
    .toLowerCase()
    .replace(/\\/g, '/');

  if (
    /(^|\/)(frontend|client|web|ui)(\/|-)/.test(filePath) ||
    /(^|\/)pm-frontend(\/|-)/.test(filePath)
  ) {
    return 'frontend';
  }

  if (
    /(^|\/)(backend|server)(\/|-)/.test(filePath) ||
    /project-camp-backend/.test(filePath) ||
    /\/(middlewares?|controllers?|routes)\//.test(filePath)
  ) {
    return 'backend';
  }

  return null;
}

/**
 * For cross-layer questions, reserve one result for each application layer
 * when evidence for both exists, then fill remaining slots by normal ranking.
 */
function selectCrossLayerResults(rows, limit = 6, options = {}) {
  const take = Math.max(0, Math.floor(Number(limit) || 0));

  if (!take) return [];
  if (take < 2) {
    return selectDiverseResults(rows, take, options);
  }

  const candidates = rows || [];

  const frontend = candidates.find(
    row => getCandidateLayer(row) === 'frontend'
  );

  const backend = candidates.find(
    row => getCandidateLayer(row) === 'backend'
  );

  const required = [];

  if (frontend) required.push(frontend);

  if (backend && backend.id !== frontend?.id) {
    required.push(backend);
  }

  if (required.length < 2) {
    return selectDiverseResults(candidates, take, options);
  }

  const requiredIds = new Set(required.map(row => row.id));

  return selectDiverseResults(
    [
      ...required,
      ...candidates.filter(row => !requiredIds.has(row.id))
    ],
    take,
    options
  );
}

/**
 * For project CRUD questions, reserve evidence from the project
 * controller, routes and model when available.
 *
 * Remaining positions are filled using the normal diversity selector.
 */


function selectProjectCrudResults(rows, limit = 6, options = {}) {
  const take = Math.max(0, Math.floor(Number(limit) || 0));

  if (!take) return [];

  const candidates = rows || [];

  function getOperation(row) {
    const filePath = String(row?.file_path || '')
      .toLowerCase()
      .replace(/\\/g, '/');

    if (!filePath.includes('/controllers/project.controllers.')) {
      return null;
    }

    const symbol = String(row?.symbol_name || '').toLowerCase();

    const operations = [
      'createproject',
      'getprojects',
      'getprojectbyid',
      'updateproject',
      'deleteproject'
    ];

    if (operations.includes(symbol)) {
      return symbol;
    }

    const content = String(row?.content || '').toLowerCase();

    return operations.find(operation =>
      new RegExp(`\\bconst\\s+${operation}\\s*=`).test(content)
    ) || null;
  }

  // Reserve one chunk for each available CRUD operation.
  const required = [];
  const requiredOperations = new Set();

  for (const row of candidates) {
    const operation = getOperation(row);

    if (!operation || requiredOperations.has(operation)) {
      continue;
    }

    required.push(row);
    requiredOperations.add(operation);

    if (required.length >= take) break;
  }

  const requiredIds = new Set(required.map(row => row.id));

  // Reserve route and model evidence if there are remaining slots.
  const requiredLayers = new Set();

  for (const row of candidates) {
    if (required.length >= take) break;
    if (requiredIds.has(row.id)) continue;

    const filePath = String(row?.file_path || '')
      .toLowerCase()
      .replace(/\\/g, '/');

    let layer = null;

    if (filePath.includes('/routes/project.routes.')) {
      layer = 'routes';
    } else if (filePath.includes('/models/project.models.')) {
      layer = 'model';
    }

    if (!layer || requiredLayers.has(layer)) continue;

    required.push(row);
    requiredIds.add(row.id);
    requiredLayers.add(layer);
  }

  // Fill remaining slots using normal diversity ranking.
  const remaining = candidates.filter(
    row => !requiredIds.has(row.id)
  );

  const fill = selectDiverseResults(
    remaining,
    take - required.length,
    options
  );

  // Do not pass reserved CRUD results through maxPerFile again.
  return [...required, ...fill].slice(0, take);
}


module.exports = {
  reciprocalRankFusion,
  isRelevant,
  lineOverlapRatio,
  selectDiverseResults,
  getCandidateLayer,
  selectCrossLayerResults,
  selectProjectCrudResults
};
