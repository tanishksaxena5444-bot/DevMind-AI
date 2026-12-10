
require('dotenv').config();

async function testGeminiEmbeddings() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing from .env');
  }

  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
  });

  const response = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: [
  { parts: [{ text: 'This is a test embedding for DevMind AI.' }] },
  { parts: [{ text: 'DevMind AI helps developers understand codebases.' }] },
],
    config: {
      outputDimensionality: 768,
    },
  });

  const embeddings = response.embeddings;

  if (!Array.isArray(embeddings) || embeddings.length !== 2) {
    throw new Error('Unexpected number of embeddings returned');
  }

  for (const [index, item] of embeddings.entries()) {
    if (!Array.isArray(item.values) || item.values.length !== 768) {
      throw new Error(`Invalid dimensions for embedding ${index}`);
    }

    if (!item.values.every(Number.isFinite)) {
      throw new Error(`Invalid values in embedding ${index}`);
    }

    console.log(`Embedding ${index + 1}: ${item.values.length} dimensions`);
  }

  console.log('Gemini Embedding 2 test successful!');
}

testGeminiEmbeddings().catch(error => {
  console.error('Gemini embedding test failed:', error.message);
  process.exitCode = 1;
});
