const env = require('../../config/env');

function requestSignal(signal) {
  const timeoutSignal = AbortSignal.timeout(env.AI_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

async function generate(prompt, { signal } = {}) {
  if (!env.GEMINI_API_KEY) throw new Error('Gemini API key is not configured');
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const response = await ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: { abortSignal: requestSignal(signal) },
  });
  if (!response.text?.trim()) throw new Error('Gemini returned an empty response');
  return response.text.trim();
}

async function stream(prompt, onToken, { signal } = {}) {
  if (!env.GEMINI_API_KEY) throw new Error('Gemini API key is not configured');
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const combinedSignal = requestSignal(signal);
  const responseStream = await ai.models.generateContentStream({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: { abortSignal: combinedSignal },
  });
  let full = '';
  for await (const chunk of responseStream) {
    if (combinedSignal.aborted) throw new Error(signal?.aborted ? 'Request cancelled' : 'Gemini request timed out');
    const token = chunk.text || '';
    if (token) { full += token; onToken(token); }
  }
  if (!full.trim()) throw new Error('Gemini returned an empty response');
  return full.trim();
}

module.exports = { generate, stream, requestSignal };
