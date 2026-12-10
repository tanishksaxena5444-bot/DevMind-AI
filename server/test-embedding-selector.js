require('dotenv').config();

const { embedMany } = require('./src/services/ai/embeddings');

async function test() {
  console.log('Selected provider:', process.env.EMBEDDING_PROVIDER);

  const embeddings = await embedMany([
    'DevMind AI codebase intelligence',
    'Repository indexing and semantic search',
  ]);

  console.log('Number of embeddings:', embeddings.length);
  console.log('Dimensions:', embeddings.map(e => e.length));

  console.log('Embedding selector test successful!');
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});