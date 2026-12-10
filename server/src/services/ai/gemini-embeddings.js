
const { GoogleGenAI } = require('@google/genai');
const env = require('../../config/env');

const ai = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
});

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 2000;
const MAX_RETRY_DELAY_MS = 120000;
const BATCH_SIZE = 10;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getErrorStatus(error) {
  return (
    error?.status ??
    error?.code ??
    error?.error?.code ??
    error?.error?.status
  );
}

function isRetryable(error) {
  const status = getErrorStatus(error);
  const message = String(error?.message || '').toUpperCase();

  const numericStatus = Number(status);

  return (
    [429, 500, 502, 503, 504].includes(numericStatus) ||
    String(status).toUpperCase() === 'RESOURCE_EXHAUSTED' ||
    String(status).toUpperCase() === 'UNAVAILABLE' ||
    String(status).toUpperCase() === 'INTERNAL' ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('UNAVAILABLE') ||
    message.includes('INTERNAL')
  );
}

function getRetryDelay(error, attempt) {
  const details =
    error?.error?.details ||
    error?.details ||
    [];

  // Prefer Google's explicit RetryInfo.
  const retryInfo = details.find(item =>
    item?.['@type']?.includes('RetryInfo')
  );

  if (retryInfo?.retryDelay) {
    const seconds = parseFloat(retryInfo.retryDelay);

    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(
        Math.ceil(seconds * 1000) + 1000,
        MAX_RETRY_DELAY_MS
      );
    }
  }

  // Parse messages such as "Please retry in 27.9s".
  const message = String(error?.message || '');

  const match = message.match(/retry in ([\d.]+)s/i);

  if (match) {
    const seconds = parseFloat(match[1]);

    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(
        Math.ceil(seconds * 1000) + 1000,
        MAX_RETRY_DELAY_MS
      );
    }
  }

  // Exponential backoff for other transient errors.
  return Math.min(
    BASE_DELAY_MS * (2 ** attempt),
    MAX_RETRY_DELAY_MS
  );
}

async function embedBatch(batch) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: batch.map(text => ({
          parts: [{ text }],
        })),
        config: {
          outputDimensionality: 768,
        },
      });

      return response;
    } catch (error) {
      const retryable = isRetryable(error);
      const retriesExhausted = attempt >= MAX_RETRIES;

      console.error('Gemini embedding API error:', {
        status: getErrorStatus(error),
        message: error?.message,
        attempt: attempt + 1,
        maxAttempts: MAX_RETRIES + 1,
      });

      if (!retryable || retriesExhausted) {
        throw error;
      }

      const delay = getRetryDelay(error, attempt);

      console.warn(
        `Gemini embedding request failed. ` +
        `Retrying in ${Math.ceil(delay / 1000)}s ` +
        `(attempt ${attempt + 1}/${MAX_RETRIES}).`
      );

      await sleep(delay);
    }
  }

  throw new Error('Gemini embedding failed after all retry attempts');
}

async function embedMany(texts) {
  if (!env.GEMINI_API_KEY) {
    throw new Error('Gemini API key is not configured');
  }

  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const output = [];

  for (let offset = 0; offset < texts.length; offset += BATCH_SIZE) {
    const batch = texts.slice(offset, offset + BATCH_SIZE);

    const response = await embedBatch(batch);
    const embeddings = response?.embeddings;

    if (
      !Array.isArray(embeddings) ||
      embeddings.length !== batch.length
    ) {
      throw new Error(
        'Gemini returned an unexpected number of embeddings'
      );
    }

    for (const item of embeddings) {
      const vector = item?.values;

      if (
        !Array.isArray(vector) ||
        vector.length !== env.EMBEDDING_DIMENSIONS ||
        !vector.every(Number.isFinite)
      ) {
        throw new Error(
          'Gemini returned an invalid embedding vector'
        );
      }

      output.push(vector);
    }
  }

  return output;
}

module.exports = {
  embedMany,
};
