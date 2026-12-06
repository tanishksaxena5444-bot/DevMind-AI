const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../src/db');

async function main() {
  const repositoryId = process.env.EVAL_REPOSITORY_ID;
  if (!repositoryId) throw new Error('Set EVAL_REPOSITORY_ID to the UUID of the connected repository.');

  const repository = await pool.query(
    'SELECT id,name,indexing_status,indexed_files,total_files,failed_files,skipped_files FROM repositories WHERE id=$1',
    [repositoryId]
  );
  if (!repository.rowCount) throw new Error('Repository not found. Check EVAL_REPOSITORY_ID.');
  if (repository.rows[0].indexing_status !== 'ready') {
    throw new Error(`Repository must be ready before evaluation; current status is ${repository.rows[0].indexing_status}.`);
  }

  const [files, symbols] = await Promise.all([
    pool.query(`SELECT file_path, COUNT(*)::int AS chunk_count,
        MIN(start_line)::int AS first_line, MAX(end_line)::int AS last_line
      FROM code_chunks WHERE repository_id=$1 AND is_stale=false
      GROUP BY file_path ORDER BY file_path`, [repositoryId]),
    pool.query(`SELECT symbol_name, file_path, COUNT(*)::int AS chunk_count
      FROM code_chunks WHERE repository_id=$1 AND is_stale=false AND symbol_name IS NOT NULL
      GROUP BY symbol_name,file_path ORDER BY symbol_name,file_path`, [repositoryId])
  ]);

  const output = path.resolve(process.env.EVAL_TEMPLATE_OUTPUT || 'evaluation/repository-evaluation-template.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const template = {
    repository: repository.rows[0].name,
    repositoryId,
    generatedAt: new Date().toISOString(),
    instructions: 'Replace each TODO question with a real question about this repository. Keep relevantFiles limited to exact paths from indexedFiles. Aim for 10-20 carefully labelled questions before expanding the set.',
    questions: [],
    indexedFiles: files.rows,
    indexedSymbols: symbols.rows
  };
  fs.writeFileSync(output, JSON.stringify(template, null, 2));
  process.stdout.write(`${JSON.stringify({
    repository: repository.rows[0].name,
    status: repository.rows[0].indexing_status,
    indexedFileCount: files.rowCount,
    indexedSymbolCount: symbols.rowCount,
    template: output
  }, null, 2)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
}).finally(() => pool.end());
