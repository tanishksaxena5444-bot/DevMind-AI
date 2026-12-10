
const { pool } = require('../../db');
const { getRepo, getTree, getFile } = require('../github/client');
const { chunkFile, extractRelationships } = require('./chunker');
const {
  embedMany,
  getEmbeddingModel
} = require('../ai/embeddings');
const env = require('../../config/env');
const logger = require('../../lib/logger');
const { reconcileStaleFilePaths } = require('./stale-files');
const { selectIndexableFiles } = require('./candidate-files');
const { mapWithConcurrency } = require('./concurrency');

async function cancellationRequested(jobId, attempt = null) {
  if (!jobId) return false;

  const result = await pool.query(
    'SELECT status,cancel_requested,attempts FROM indexing_jobs WHERE id=$1',
    [jobId]
  );

  const job = result.rows[0];

  return !job ||
    job.status !== 'running' ||
    job.cancel_requested === true ||
    (attempt !== null && job.attempts !== attempt);
}

// File-level embedding retry configuration.
const FILE_RETRY_DELAYS = [5000, 15000];

function isRetryableFileError(error) {
  const status =
    error.status ||
    error.statusCode ||
    error.response?.status;

  const code = String(error.code || '').toUpperCase();
  const message = String(error.message || '').toUpperCase();

  const retryableStatuses = [408, 425, 429, 500, 502, 503, 504];

  const retryableCodes = [
    'ECONNRESET',
    'ETIMEDOUT',
    'ECONNREFUSED',
    'EAI_AGAIN',
    'ENETUNREACH',
    'UND_ERR_CONNECT_TIMEOUT',
    'RESOURCE_EXHAUSTED',
    'UNAVAILABLE',
    'INTERNAL'
  ];

  return (
    retryableStatuses.includes(Number(status)) ||
    retryableCodes.some(codeValue => code.includes(codeValue)) ||
    /RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL SERVER ERROR|SERVICE UNAVAILABLE|SOCKET HANG UP|NETWORK ERROR/.test(message)
  );
}

async function embedFileWithRetries(inputs, filePath, jobId, attempt) {
  for (let retry = 0; retry <= FILE_RETRY_DELAYS.length; retry += 1) {
    if (await cancellationRequested(jobId, attempt)) {
      const error = new Error('Indexing cancelled by user.');
      error.code = 'INDEXING_CANCELLED';
      throw error;
    }

    try {
      return await embedMany(inputs);
    } catch (error) {
      if (
        error.code === 'INDEXING_CANCELLED' ||
        !isRetryableFileError(error) ||
        retry === FILE_RETRY_DELAYS.length
      ) {
        throw error;
      }

      const delay = FILE_RETRY_DELAYS[retry];

      logger.warn(
        {
          file: filePath,
          jobId,
          retry: retry + 1,
          maxRetries: FILE_RETRY_DELAYS.length,
          delayMs: delay,
          error: error.message
        },
        'Retrying file embeddings'
      );

      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

async function saveFileChunks(
  repositoryId,
  filePath,
  chunks,
  embeddings,
  branch,
  embeddingModel
) {
  if (chunks.length !== embeddings.length) {
    throw new Error(
      `Embedding count mismatch for ${filePath}: ${embeddings.length} embeddings for ${chunks.length} chunks`
    );
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    await client.query(
      'DELETE FROM code_chunks WHERE repository_id=$1 AND file_path=$2',
      [repositoryId, filePath]
    );

    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index];
      const vector = embeddings[index];

      if (
        !Array.isArray(vector) ||
        vector.length !== env.EMBEDDING_DIMENSIONS ||
        !vector.every(Number.isFinite)
      ) {
        throw new Error(
          `Invalid embedding for ${filePath} chunk ${index + 1}; expected ${env.EMBEDDING_DIMENSIONS} finite dimensions`
        );
      }

      await client.query(
        `INSERT INTO code_chunks
          (
            repository_id,
            file_path,
            blob_sha,
            start_line,
            end_line,
            content,
            embedding,
            embedding_model,
            search_vector,
            language,
            symbol_name,
            symbol_type,
            branch,
            git_sha
          )
         VALUES (
            $1,$2,$3,$4,$5,$6,$7::vector,$8,
            to_tsvector('english',$6),$9,$10,$11,$12,$3
         )`,
        [
          repositoryId,
          filePath,
          chunk.blobSha,
          chunk.startLine,
          chunk.endLine,
          chunk.content,
          `[${vector.join(',')}]`,
          embeddingModel,
          chunk.language || 'text',
          chunk.symbolName,
          chunk.symbolType || 'module',
          branch
        ]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function indexRepository(
  repositoryId,
  owner,
  repoName,
  ownerId,
  jobId = null,
  force = false,
  attempt = null
) {
  const startedAt = Date.now();
  const embeddingModel = getEmbeddingModel();

  const repo = await getRepo(owner, repoName);

  const ownership = await pool.query(
    `UPDATE repositories
       SET indexing_status='indexing',
           indexing_error=NULL,
           default_branch=$1,
           updated_at=NOW()
     WHERE id=$2 AND owner_id=$3`,
    [repo.default_branch, repositoryId, ownerId]
  );

  if (!ownership.rowCount) {
    throw new Error(
      'Repository not found or you do not have access to it.'
    );
  }

  const tree = await getTree(owner, repoName, repo.default_branch);

  if (tree.truncated) {
    logger.warn(
      { repositoryId },
      'GitHub tree was truncated; some files may be skipped'
    );
  }

  const files = selectIndexableFiles(tree.tree || []);
  const candidates = files;

  const candidateShas = new Map(
    candidates.map(file => [file.path, file.sha])
  );

  const successfulPaths = new Set();
  const failures = [];

  let insertedChunks = 0;

  if (jobId) {
    await pool.query(
      `UPDATE indexing_jobs
       SET progress=$1::jsonb,updated_at=NOW()
       WHERE id=$2`,
      [
        JSON.stringify({
          discovered: candidates.length,
          processed: 0,
          failed: 0,
          chunks: 0
        }),
        jobId
      ]
    );
  }

  let completedFiles = 0;
  let skippedFiles = 0;
  let progressWrite = Promise.resolve();
  let lastProgressAt = 0;

  async function persistProgress(force = false) {
    if (!jobId) return;

    const now = Date.now();

    if (
      !force &&
      completedFiles !== candidates.length &&
      completedFiles % 3 !== 0 &&
      now - lastProgressAt < 1000
    ) {
      return;
    }

    lastProgressAt = now;

    const snapshot = {
      discovered: candidates.length,
      processed: completedFiles,
      failed: failures.length,
      skipped: skippedFiles,
      chunks: insertedChunks,
      percent: candidates.length
        ? Math.round((completedFiles / candidates.length) * 100)
        : 100
    };

    progressWrite = progressWrite.then(() =>
      pool.query(
        `UPDATE indexing_jobs
         SET progress=$1::jsonb,updated_at=NOW()
         WHERE id=$2`,
        [JSON.stringify(snapshot), jobId]
      )
    );

    await progressWrite;
  }

  async function throwIfCancelled() {
    if (!jobId || !(await cancellationRequested(jobId, attempt))) {
      return;
    }

    await pool.query(
      `UPDATE repositories
       SET indexing_status='cancelled',
           indexing_error='Cancelled by user',
           updated_at=NOW()
       WHERE id=$1`,
      [repositoryId]
    );

    const cancelled = new Error('Indexing cancelled by user.');
    cancelled.code = 'INDEXING_CANCELLED';

    throw cancelled;
  }

  logger.info(
    {
      repositoryId,
      files: candidates.length,
      concurrency: env.INDEXING_CONCURRENCY,
      embeddingModel
    },
    'Starting repository file indexing'
  );

  await mapWithConcurrency(
    files,
    env.INDEXING_CONCURRENCY,
    async (file) => {
      let cancelled = false;
      let completed = false;

      try {
        await throwIfCancelled();

        const existing = await pool.query(
          `SELECT
             blob_sha,
             COALESCE(
               BOOL_AND(embedding_model=$3),
               false
             ) AS model_matches,
             BOOL_OR(is_stale) AS is_stale
           FROM code_chunks
           WHERE repository_id=$1
             AND file_path=$2
             AND blob_sha IS NOT NULL
           GROUP BY blob_sha
           LIMIT 1`,
          [repositoryId, file.path, embeddingModel]
        );

        const existingFile = existing.rows[0];

        // Skip only when both the GitHub revision and embedding
        // model match the currently selected configuration.
        if (
          !force &&
          existingFile?.blob_sha === file.sha &&
          existingFile?.model_matches === true &&
          !existingFile?.is_stale
        ) {
          successfulPaths.add(file.path);
          skippedFiles += 1;
          completed = true;
          return;
        }

        const data = await getFile(owner, repoName, file.path);

        await throwIfCancelled();

        if (data.encoding !== 'base64' || !data.content) {
          throw new Error(
            `GitHub did not return base64 file content (encoding: ${data.encoding || 'missing'})`
          );
        }

        const content = Buffer
          .from(data.content, 'base64')
          .toString('utf8');

        if (!content.trim() || content.includes('\u0000')) {
          successfulPaths.add(file.path);
          skippedFiles += 1;

          await pool.query(
            'DELETE FROM code_chunks WHERE repository_id=$1 AND file_path=$2',
            [repositoryId, file.path]
          );

          await pool.query(
            'DELETE FROM code_relationships WHERE repository_id=$1 AND source_file=$2',
            [repositoryId, file.path]
          );

          completed = true;
          return;
        }

        const chunks = chunkFile(file.path, content).map(chunk => ({
          ...chunk,
          blobSha: file.sha
        }));

        if (!chunks.length) {
          successfulPaths.add(file.path);
          skippedFiles += 1;

          await pool.query(
            'DELETE FROM code_chunks WHERE repository_id=$1 AND file_path=$2',
            [repositoryId, file.path]
          );

          await pool.query(
            'DELETE FROM code_relationships WHERE repository_id=$1 AND source_file=$2',
            [repositoryId, file.path]
          );

          completed = true;
          return;
        }

        const embeddingInputs = chunks.map(chunk =>
          `Repository file: ${file.path}
Language: ${chunk.language || 'text'}
Symbol: ${chunk.symbolName || 'module'} (${chunk.symbolType || 'module'})
Lines: ${chunk.startLine}-${chunk.endLine}

${chunk.content}`
        );

        const embeddings = await embedFileWithRetries(
          embeddingInputs,
          file.path,
          jobId,
          attempt
        );

        await throwIfCancelled();

        await saveFileChunks(
          repositoryId,
          file.path,
          chunks,
          embeddings,
          repo.default_branch,
          embeddingModel
        );

        await pool.query(
          'DELETE FROM code_relationships WHERE repository_id=$1 AND source_file=$2',
          [repositoryId, file.path]
        );

        const relationships = extractRelationships(file.path, content);

        for (const edge of relationships) {
          await pool.query(
            `INSERT INTO code_relationships
              (repository_id,source_file,target_specifier,relationship_type,source_sha)
             VALUES($1,$2,$3,$4,$5)
             ON CONFLICT(repository_id,source_file,target_specifier,relationship_type)
             DO UPDATE SET source_sha=EXCLUDED.source_sha`,
            [
              repositoryId,
              edge.sourceFile,
              edge.targetSpecifier,
              edge.relationshipType,
              file.sha
            ]
          );
        }

        successfulPaths.add(file.path);
        insertedChunks += chunks.length;
        completed = true;
      } catch (error) {
        if (error.code === 'INDEXING_CANCELLED') {
          cancelled = true;
          throw error;
        }

        failures.push({
          file: file.path,
          message: error.message
        });

        logger.warn(
          { repositoryId, file: file.path, err: error.message },
          'File indexing failed'
        );

        completed = true;
      } finally {
        if (!cancelled && completed) {
          completedFiles += 1;
          await persistProgress();
        }
      }
    }
  );

  await persistProgress(true);

  let staleFilesRemoved = 0;

  if (!(await cancellationRequested(jobId, attempt))) {
    const existingFiles = await pool.query(
      `SELECT
         file_path,
         array_agg(DISTINCT blob_sha) AS shas
       FROM code_chunks
       WHERE repository_id=$1
       GROUP BY file_path`,
      [repositoryId]
    );

    const treeBlobPaths = new Set(
      (tree.tree || [])
        .filter(entry => entry.type === 'blob')
        .map(entry => entry.path)
    );

    const reconciliation = reconcileStaleFilePaths(
      existingFiles.rows,
      candidateShas,
      treeBlobPaths,
      tree.truncated,
      successfulPaths
    );

    for (const filePath of reconciliation.remove) {
      await pool.query(
        'DELETE FROM code_chunks WHERE repository_id=$1 AND file_path=$2',
        [repositoryId, filePath]
      );

      await pool.query(
        'DELETE FROM code_relationships WHERE repository_id=$1 AND source_file=$2',
        [repositoryId, filePath]
      );

      staleFilesRemoved += 1;
    }

    for (const filePath of reconciliation.markStale) {
      await pool.query(
        'UPDATE code_chunks SET is_stale=true WHERE repository_id=$1 AND file_path=$2',
        [repositoryId, filePath]
      );

      await pool.query(
        'DELETE FROM code_relationships WHERE repository_id=$1 AND source_file=$2',
        [repositoryId, filePath]
      );
    }
  }

  if (await cancellationRequested(jobId, attempt)) {
    await pool.query(
      `UPDATE repositories
       SET indexing_status='cancelled',
           indexing_error='Cancelled by user',
           updated_at=NOW()
       WHERE id=$1`,
      [repositoryId]
    );

    const cancelled = new Error('Indexing cancelled by user.');
    cancelled.code = 'INDEXING_CANCELLED';

    throw cancelled;
  }

  const totals = await pool.query(
    `SELECT
       COUNT(*)::int AS chunks,
       COUNT(embedding)::int AS embedded
     FROM code_chunks
     WHERE repository_id=$1`,
    [repositoryId]
  );

  const chunkCount = totals.rows[0].chunks;
  const indexedFiles = successfulPaths.size;

  const summaryParts = [];

  if (failures.length) {
    summaryParts.push(
      `${failures.length} of ${files.length} files failed. First error: ${failures[0].file}: ${failures[0].message}`
    );
  }

  if (tree.truncated) {
    summaryParts.push(
      'GitHub returned a truncated tree; deletion reconciliation was skipped to preserve existing chunks.'
    );
  }

  if (staleFilesRemoved) {
    summaryParts.push(
      `${staleFilesRemoved} stale file revisions were removed from search because they could not be refreshed.`
    );
  }

  const summary = summaryParts.join(' ') || null;

  if (chunkCount === 0) {
    const reason = summary ||
      'No code chunks were generated. Check the repository file types and indexing configuration.';

    await pool.query(
      `UPDATE repositories
       SET indexing_status='failed',
           indexing_error=$1,
           indexed_files=$2,
           total_files=$3,
           failed_files=$4,
           skipped_files=$5,
           indexing_duration_ms=$6,
           updated_at=NOW()
       WHERE id=$7`,
      [
        reason,
        indexedFiles,
        candidates.length,
        failures.length,
        0,
        Date.now() - startedAt,
        repositoryId
      ]
    );

    throw new Error(reason);
  }

  await pool.query(
    `UPDATE repositories
       SET indexing_status=$4,
           indexing_error=$1,
           indexed_files=$2,
           total_files=$3,
           failed_files=$5,
           skipped_files=$6,
           indexing_duration_ms=$7,
           last_indexed_at=NOW(),
           updated_at=NOW()
     WHERE id=$8`,
    [
      summary,
      indexedFiles,
      candidates.length,
      (failures.length || tree.truncated)
        ? 'partially_completed'
        : 'ready',
      failures.length,
      skippedFiles,
      Date.now() - startedAt,
      repositoryId
    ]
  );

  return {
    files: indexedFiles,
    discoveredFiles: candidates.length,
    skippedByLimit: 0,
    skippedFiles,
    staleFilesRemoved,
    failedFiles: failures.length,
    chunks: chunkCount,
    embeddedChunks: totals.rows[0].embedded,
    newlyInsertedChunks: insertedChunks,
    embeddingModel,
    repositoryStatus: (failures.length || tree.truncated)
      ? 'partially_completed'
      : 'ready',
    treeTruncated: Boolean(tree.truncated)
  };
}

async function runIndex(
  repositoryId,
  owner,
  repo,
  ownerId,
  jobId = null,
  force = false,
  attempt = null
) {
  try {
    return await indexRepository(
      repositoryId,
      owner,
      repo,
      ownerId,
      jobId,
      force,
      attempt
    );
  } catch (error) {
    if (error.code === 'INDEXING_CANCELLED') {
      throw error;
    }

    await pool.query(
      `UPDATE repositories
       SET indexing_status='failed',
           indexing_error=$1,
           updated_at=NOW()
       WHERE id=$2`,
      [error.message, repositoryId]
    ).catch(() => {});

    throw error;
  }
}

module.exports = {
  runIndex,
  indexRepository
};
