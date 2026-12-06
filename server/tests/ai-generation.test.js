'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGenerationService } = require('../src/services/ai/generation');

function harness({ preferences = {}, geminiGenerate, ollamaGenerate, geminiStream, ollamaStream, geminiApiKey = 'configured' } = {}) {
  const calls = [];
  const gemini = {
    async generate(prompt) { calls.push(['gemini.generate', prompt]); if (geminiGenerate instanceof Error) throw geminiGenerate; return geminiGenerate ?? 'Gemini answer'; },
    async stream(prompt, onToken, options) { calls.push(['gemini.stream', prompt, options]); if (geminiStream instanceof Error) throw geminiStream; const answer = geminiStream ?? 'Gemini stream'; onToken(answer); return answer; }
  };
  const ollama = {
    async generate(prompt) { calls.push(['ollama.generate', prompt]); if (ollamaGenerate instanceof Error) throw ollamaGenerate; return ollamaGenerate ?? 'Ollama answer'; },
    async stream(prompt, onToken, options) { calls.push(['ollama.stream', prompt, options]); if (ollamaStream instanceof Error) throw ollamaStream; const answer = ollamaStream ?? 'Ollama stream'; onToken(answer); return answer; }
  };
  const env = { GEMINI_API_KEY: geminiApiKey, GEMINI_MODEL: 'gemini-test', OLLAMA_GENERATION_MODEL: 'ollama-test' };
  const service = createGenerationService({ gemini, ollama, env, getPreferences: async () => ({ generationProvider: 'gemini', fallbackEnabled: true, ...preferences }) });
  return { service, calls };
}

test('uses the selected provider without fallback when it succeeds', async () => {
  const { service, calls } = harness();
  assert.deepEqual(await service.generateForUser('u1', 'question'), { answer: 'Gemini answer', model: 'gemini-test' });
  assert.deepEqual(calls.map(call => call[0]), ['gemini.generate']);
});

test('falls back to Ollama when Gemini fails and fallback is enabled', async () => {
  const { service, calls } = harness({ geminiGenerate: new Error('Gemini offline') });
  assert.deepEqual(await service.generateForUser('u1', 'question'), { answer: 'Ollama answer', model: 'ollama-test', fallback: true });
  assert.deepEqual(calls.map(call => call[0]), ['gemini.generate', 'ollama.generate']);
});

test('does not fall back when the user disables fallback', async () => {
  const failure = new Error('Gemini offline');
  const { service, calls } = harness({ preferences: { fallbackEnabled: false }, geminiGenerate: failure });
  await assert.rejects(service.generateForUser('u1', 'question'), error => error === failure);
  assert.deepEqual(calls.map(call => call[0]), ['gemini.generate']);
});

test('does not select Gemini as fallback when its API key is absent', async () => {
  const failure = new Error('Ollama offline');
  const { service, calls } = harness({ preferences: { generationProvider: 'ollama' }, ollamaGenerate: failure, geminiApiKey: '' });
  await assert.rejects(service.generateForUser('u1', 'question'), error => error === failure);
  assert.deepEqual(calls.map(call => call[0]), ['ollama.generate']);
});

test('does not switch providers after streaming has emitted partial output', async () => {
  const failure = new Error('stream interrupted');
  const calls = [];
  const service = createGenerationService({
    gemini: { generate: async () => '', stream: async (_prompt, onToken) => { calls.push('gemini'); onToken('partial'); throw failure; } },
    ollama: { generate: async () => '', stream: async () => { calls.push('ollama'); return 'must not run'; } },
    env: { GEMINI_API_KEY: 'configured', GEMINI_MODEL: 'g', OLLAMA_GENERATION_MODEL: 'o' },
    getPreferences: async () => ({ generationProvider: 'gemini', fallbackEnabled: true })
  });
  const emitted = [];
  await assert.rejects(service.streamForUser('u1', 'question', token => emitted.push(token)), error => error === failure);
  assert.deepEqual(emitted, ['partial']);
  assert.deepEqual(calls, ['gemini']);
});

test('falls back during streaming only before any token has been emitted', async () => {
  const calls = [];
  const service = createGenerationService({
    gemini: { generate: async () => '', stream: async () => { calls.push('gemini'); throw new Error('Gemini stream unavailable'); } },
    ollama: { generate: async () => '', stream: async (_prompt, onToken, { signal } = {}) => { calls.push('ollama'); onToken('Ollama stream'); return 'Ollama stream'; } },
    env: { GEMINI_API_KEY: 'configured', GEMINI_MODEL: 'g', OLLAMA_GENERATION_MODEL: 'o' },
    getPreferences: async () => ({ generationProvider: 'gemini', fallbackEnabled: true })
  });
  const emitted = [];
  const controller = new AbortController();
  const result = await service.streamForUser('u1', 'question', token => emitted.push(token), { signal: controller.signal });
  assert.deepEqual(result, { answer: 'Ollama stream', model: 'o', fallback: true });
  assert.deepEqual(emitted, ['Ollama stream']);
  assert.deepEqual(calls, ['gemini', 'ollama']);
});

test('does not attempt streaming fallback after caller cancellation', async () => {
  const controller = new AbortController();
  controller.abort();
  const failure = new Error('cancelled');
  const calls = [];
  const service = createGenerationService({
    gemini: { generate: async () => '', stream: async () => { calls.push('gemini'); throw failure; } },
    ollama: { generate: async () => '', stream: async () => { calls.push('ollama'); return 'unexpected'; } },
    env: { GEMINI_API_KEY: 'configured', GEMINI_MODEL: 'g', OLLAMA_GENERATION_MODEL: 'o' },
    getPreferences: async () => ({ generationProvider: 'gemini', fallbackEnabled: true })
  });
  await assert.rejects(service.streamForUser('u1', 'question', () => {}, { signal: controller.signal }), error => error === failure);
  assert.deepEqual(calls, ['gemini']);
});

test('reports both providers unavailable without mutating the provider error', async () => {
  const primary = new Error('Gemini down');
  const fallback = new Error('Ollama down');
  const { service } = harness({ geminiGenerate: primary, ollamaGenerate: fallback });
  await assert.rejects(service.generateForUser('u1', 'question'), error => {
    assert.equal(error.code, 'AI_PROVIDERS_UNAVAILABLE');
    assert.match(error.message, /gemini and fallback ollama are unavailable: Ollama down/i);
    assert.equal(error.cause, fallback);
    return true;
  });
  assert.equal(fallback.message, 'Ollama down');
});
