'use strict';

/**
 * Build the provider orchestration with explicit dependencies. Keeping this
 * boundary injectable makes fallback/cancellation behavior testable without
 * contacting Gemini, Ollama, or PostgreSQL.
 */
function createGenerationService({ gemini, ollama, env, getPreferences }) {
  if (!gemini || !ollama || !env || typeof getPreferences !== 'function') {
    throw new TypeError('Generation service requires both providers, env, and getPreferences');
  }

  function providerFor(name) { return name === 'gemini' ? gemini : ollama; }
  function modelFor(name) { return name === 'gemini' ? env.GEMINI_MODEL : env.OLLAMA_GENERATION_MODEL; }

  async function generateForUser(userId, prompt) {
    const preferences = await getPreferences(userId);
    const primary = preferences.generationProvider;
    try {
      return { answer: await providerFor(primary).generate(prompt), model: modelFor(primary) };
    } catch (error) {
      const fallback = primary === 'gemini' ? 'ollama' : 'gemini';
      if (!preferences.fallbackEnabled || (fallback === 'gemini' && !env.GEMINI_API_KEY)) throw error;
      try {
        return { answer: await providerFor(fallback).generate(prompt), model: modelFor(fallback), fallback: true };
      } catch (fallbackError) {
        const combined = new Error(`${primary} and fallback ${fallback} are unavailable: ${fallbackError.message}`, { cause: fallbackError });
        combined.code = 'AI_PROVIDERS_UNAVAILABLE';
        throw combined;
      }
    }
  }

  async function streamForUser(userId, prompt, onToken, { signal } = {}) {
    const preferences = await getPreferences(userId);
    const primary = preferences.generationProvider;
    let emitted = false;
    const tracked = token => { emitted = true; onToken(token); };
    try {
      return { answer: await providerFor(primary).stream(prompt, tracked, { signal }), model: modelFor(primary) };
    } catch (error) {
      const fallback = primary === 'gemini' ? 'ollama' : 'gemini';
      // Once output has reached the client, switching providers would produce
      // a misleading mixed answer. Never retry a cancelled request either.
      if (signal?.aborted || emitted || !preferences.fallbackEnabled || (fallback === 'gemini' && !env.GEMINI_API_KEY)) throw error;
      return { answer: await providerFor(fallback).stream(prompt, onToken, { signal }), model: modelFor(fallback), fallback: true };
    }
  }

  return { generateForUser, streamForUser };
}

function defaultService() {
  const gemini = require('./gemini');
  const ollama = require('./ollama');
  const env = require('../../config/env');
  const { getPreferences } = require('./preferences');
  return createGenerationService({ gemini, ollama, env, getPreferences });
}

async function generateForUser(...args) { return defaultService().generateForUser(...args); }
async function streamForUser(...args) { return defaultService().streamForUser(...args); }

module.exports = { createGenerationService, generateForUser, streamForUser };
