# Backend polish log

This package is a conservative backend reliability/security pass on top of Phase 10.1. It preserves the existing Express 5, PostgreSQL + pgvector, Drizzle ORM, Firebase Authentication, Gemini/Ollama, GitHub indexing, and in-process worker architecture.

## Changes in this pass

1. **Automated test discovery and packaging**
   - The server test script explicitly runs `tests/*.test.js`, excluding standalone diagnostic scripts.
   - Restored the checked-in 50-question evaluation dataset required by `evaluation-dataset.test.js`; the previous polish archive omitted it.
2. **Express request processing**
   - Applied the global rate limiter before JSON and URL-encoded body parsing to avoid spending parsing work on requests that should be rate-limited.
   - Kept request body size and parameter limits unchanged.
3. **RAG prompt-injection hardening**
   - Moved prompt construction into a pure, independently testable AI prompt service.
   - Serialized repository evidence (including paths, symbols, metadata, and source text) as JSON instead of interpolating untrusted repository values into XML-like prompt tags.
   - Explicitly instructs the model to treat all evidence metadata and source text as untrusted data. Secret redaction remains applied before serialization.
   - Added regression tests for source text containing closing-tag/instruction-like strings and for secret redaction.
4. **Runtime compatibility**
   - The lockfile resolves Firebase Admin 13.10.0 and Firebase database packages declaring Node.js >=24.12.0. Updated `.nvmrc`, server `engines`, and setup/deployment documentation to match the resolved dependency tree rather than the old Node 20 claim.
5. **Documentation and project constraints**
   - Updated migration documentation through `0013`.
   - Removed the existing GitHub Actions workflow to preserve the project's explicit no-CI/CD constraint.

## Validation performed

- Backend unit suite: **108 passed, 0 failed, 0 skipped**. The test runner used the already-installed `@babel/parser` from the existing workspace because a fresh `npm ci` could not complete within the available registry/network window.
- JavaScript syntax checks: run separately across backend source, scripts, and tests.
- JSON parsing checks: `package.json` and `package-lock.json` parsed successfully.
- No database migrations or schema changes were made.
- No live Neon, Firebase, GitHub, Gemini, or Ollama integration tests were run.
- No frontend files were changed.

## Still requires local/staging verification

- Install dependencies cleanly under Node.js 24.12.0 or newer (`cd server && npm ci`).
- Run the backend suite without `NODE_PATH` and confirm the AST parser tests execute.
- Run the API and worker against the existing Neon database without running destructive/reset scripts.
- Test Firebase auth, GitHub indexing, cancellation/retry/restart recovery, Gemini/Ollama fallback, SSE disconnects, and citation behavior with real configured services.
- Run frontend integration and browser workflows only after the backend is accepted.
