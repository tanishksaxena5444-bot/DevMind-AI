require('../src/config/env');

const { searchCode } = require('../src/services/search/retrieval');
const { pool } = require('../src/db');

async function main() {
  const repositoryId = process.env.EVAL_REPOSITORY_ID;

  if (!repositoryId) {
    throw new Error('EVAL_REPOSITORY_ID is missing.');
  }

  const question =
    'How are project creation, retrieval, updating and deletion implemented in the backend?';

  console.log('\nPLAN-06 RETRIEVAL DIAGNOSTIC');
console.log('Configuration: D');
console.log('Top K: 30\n');

  const hits = await searchCode(
    repositoryId,
    question,
    30,
    {
      useReranker: false,
      useQueryExpansion: true,
      useIntentRanking: true,
      expandRelationships: false
    }
  );

  hits.forEach((hit, index) => {
    console.log(`\n========== RESULT ${index + 1} ==========`);

    console.log('File:', hit.file_path);
    console.log('Symbol:', hit.symbol_name || 'N/A');
    console.log('Start line:', hit.start_line ?? 'N/A');
    console.log('End line:', hit.end_line ?? 'N/A');
    console.log('RRF score:', hit.rrf ?? 'N/A');
    console.log('Intent score:', hit.intentScore ?? 'N/A');
    console.log('Rerank score:', hit.rerankScore ?? 'N/A');

    console.log('\nCONTENT:\n');
    console.log(
      String(hit.content || hit.chunk_text || hit.code || 'No content field found')
        .slice(0, 1800)
    );
  });
}

main()
  .catch(error => {
    console.error('Diagnostic failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
