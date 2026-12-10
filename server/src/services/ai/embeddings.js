
const env = require('../../config/env');
const ollama = require('./ollama');
const geminiEmbeddings = require('./gemini-embeddings');

async function embedMany(texts) {
  const provider = env.EMBEDDING_PROVIDER || 'ollama';

  if (provider === 'gemini') {
    return geminiEmbeddings.embedMany(texts);
  }

  if (provider === 'ollama') {
    return ollama.embedMany(texts);
  }

  throw new Error(`Unsupported embedding provider: ${provider}`);
}

function getEmbeddingModel() {
  const provider = env.EMBEDDING_PROVIDER || 'ollama';

  if (provider === 'gemini') {
    return 'gemini-embedding-2';
  }

  if (provider === 'ollama') {
    return env.OLLAMA_EMBEDDING_MODEL;
  }

  throw new Error(`Unsupported embedding provider: ${provider}`);
}

module.exports = {
  embedMany,
  getEmbeddingModel
};
