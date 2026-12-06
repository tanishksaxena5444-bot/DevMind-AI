require('../src/config/env');

const { pool } = require('../src/db');

async function main() {
  const repositoryId = process.env.EVAL_REPOSITORY_ID;

  if (!repositoryId) {
    throw new Error('EVAL_REPOSITORY_ID is missing.');
  }

  const result = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_name = 'code_chunks'
     ORDER BY ordinal_position`
  );

  console.log('\nCODE_CHUNKS COLUMNS:');
  console.log(result.rows.map(row => row.column_name));

  const chunks = await pool.query(
    `SELECT *
     FROM code_chunks
     WHERE repository_id = $1
       AND file_path ILIKE '%project.routes.js%'
     LIMIT 10`,
    [repositoryId]
  );

  console.log('\nPROJECT ROUTES CHUNKS:');
  console.log(JSON.stringify(chunks.rows, null, 2));
  console.log('\nTotal matching chunks:', chunks.rowCount);
}

main()
  .catch(error => {
    console.error('Inspection failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });