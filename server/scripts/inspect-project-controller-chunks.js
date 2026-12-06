
require('../src/config/env');

const { pool } = require('../src/db');

async function main() {
  const repositoryId = process.env.EVAL_REPOSITORY_ID;

  if (!repositoryId) {
    throw new Error('EVAL_REPOSITORY_ID is missing.');
  }

  const result = await pool.query(
    `SELECT
       symbol_name,
       symbol_type,
       start_line,
       end_line,
       is_stale,
       LEFT(content, 700) AS content
     FROM code_chunks
     WHERE repository_id = $1
       AND file_path ILIKE '%/controllers/project.controllers.js'
     ORDER BY start_line`,
    [repositoryId]
  );

  console.log('\nPROJECT CONTROLLER CHUNKS');
  console.log('Total chunks:', result.rows.length);

  for (const row of result.rows) {
    console.log('\n-----------------------------');
    console.log('Symbol:', row.symbol_name || 'N/A');
    console.log('Type:', row.symbol_type || 'N/A');
    console.log('Lines:', row.start_line, '-', row.end_line);
    console.log('Stale:', row.is_stale);
    console.log('Content:\n', row.content);
  }
}

main()
  .catch(error => {
    console.error('Inspection failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
                                                                                                                    