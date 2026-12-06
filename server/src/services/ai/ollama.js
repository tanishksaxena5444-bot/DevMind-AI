const axios = require('axios');
const readline = require('node:readline');
const env = require('../../config/env');

function validateEmbedding(vector) {
  if (!Array.isArray(vector) || vector.length !== env.EMBEDDING_DIMENSIONS) {
    throw new Error(`Embedding dimensions mismatch: expected ${env.EMBEDDING_DIMENSIONS}, got ${Array.isArray(vector) ? vector.length : 'invalid response'}`);
  }
  if (!vector.every(value => Number.isFinite(value))) {
    throw new Error('Ollama returned an embedding containing non-numeric values');
  }
  return vector;
}

async function embedMany(texts) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  const output = [];

  // Current Ollama API supports batching through /api/embed. Fall back to the
  // legacy /api/embeddings endpoint for older local Ollama installations.
  for (let offset = 0; offset < texts.length; offset += 10) {
    const batch = texts.slice(offset, offset + 10);
    let embeddings;
    try {
      const { data } = await axios.post(
        `${env.OLLAMA_URL}/api/embed`,
        { model: env.OLLAMA_EMBEDDING_MODEL, input: batch },
        { timeout: env.AI_TIMEOUT_MS }
      );
      embeddings = data.embeddings;
    } catch (error) {
      const status = error.response?.status;
      if (status !== 404 && status !== 405) {
        const detail = error.response?.data?.error || error.message;
        throw new Error(`Ollama embedding request failed (${env.OLLAMA_EMBEDDING_MODEL}): ${detail}`);
      }
      embeddings = [];
      for (const input of batch) {
        const { data } = await axios.post(
          `${env.OLLAMA_URL}/api/embeddings`,
          { model: env.OLLAMA_EMBEDDING_MODEL, prompt: input },
          { timeout: env.AI_TIMEOUT_MS }
        );
        embeddings.push(data.embedding);
      }
    }

    if (!Array.isArray(embeddings) || embeddings.length !== batch.length) {
      throw new Error(`Ollama returned ${embeddings?.length || 0} embeddings for ${batch.length} inputs`);
    }
    output.push(...embeddings.map(validateEmbedding));
  }
  return output;
}

async function generate(prompt) {
  try {
    const { data } = await axios.post(
      `${env.OLLAMA_URL}/api/generate`,
      { model: env.OLLAMA_GENERATION_MODEL, prompt, stream: false, options: { temperature: 0.2, num_predict: env.OLLAMA_NUM_PREDICT } },
      { timeout: env.AI_TIMEOUT_MS }
    );
    if (!data.response?.trim()) throw new Error('Ollama returned an empty response');
    return data.response.trim();
  } catch (error) {
    throw new Error(`Ollama generation failed (${env.OLLAMA_GENERATION_MODEL}): ${error.response?.data?.error || error.message}`);
  }
}

async function stream(prompt, onToken, { signal } = {}) {
  const timeoutSignal = AbortSignal.timeout(env.AI_TIMEOUT_MS);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const response = await axios.post(
    `${env.OLLAMA_URL}/api/generate`,
    { model: env.OLLAMA_GENERATION_MODEL, prompt, stream: true, options: { temperature: 0.2, num_predict: env.OLLAMA_NUM_PREDICT } },
    { responseType: 'stream', timeout: env.AI_TIMEOUT_MS, signal: combinedSignal }
  );
  let full = '';
  const lines = readline.createInterface({ input: response.data, crlfDelay: Infinity });
  for await (const line of lines) {
    if (signal?.aborted) throw new Error('Request cancelled');
    if (!line.trim()) continue;
    let data;
    try { data = JSON.parse(line); } catch { continue; }
    if (data.error) throw new Error(data.error);
    if (data.response) {
      full += data.response;
      onToken(data.response);
    }
    if (data.done) break;
  }
  if (!full.trim()) throw new Error('Ollama returned an empty response');
  return full.trim();
}

module.exports = { embedMany, generate, stream, validateEmbedding };
