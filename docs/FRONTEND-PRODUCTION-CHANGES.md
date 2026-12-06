# What changed in the frontend (and why)

Your UI/feature set is untouched. This pack adds the production layer around it.

## Added
| File | Why |
|---|---|
| `client/.env.example` | README told you to copy it, but it did not exist |
| `client/src/components/ui/ErrorBoundary.jsx`, `PageLoader.jsx` | A render bug no longer white-screens the app |
| `client/vite.config.js` | Readable; vendor chunking (react / firebase / highlight.js); build-time warning if `VITE_API_URL` or Firebase vars are missing |
| `client/eslint.config.js`, `.prettierrc` | Lint + formatting |
| `client/src/utils/text.test.js` | First unit tests (Vitest) |
| `client/Dockerfile`, `nginx.conf`, `nginx-security-headers.conf`, `.dockerignore` | Non-root nginx, SPA fallback, immutable asset caching, security headers |
| `client/vercel.json`, `client/public/_redirects` | SPA fallback on Vercel / Netlify |
| `.github/workflows/client-ci.yml` | Lint + test + build on every client change |
| `client/README.md` | Fresher-friendly setup, code map, deploy, go-live checklist |

## Edited
- `src/App.jsx` – readable; every page is lazy-loaded
- `src/main.jsx` – readable; top-level ErrorBoundary
- `src/components/layout/AppLayout.jsx` – ErrorBoundary + Suspense around the page area (sidebar/topbar stay usable)
- `package.json` – scripts (`lint`, `format`, `test`, `check`), `engines`, dev dependencies
- `index.html` – `<noscript>` message

## Do these 3 things after copying
1. `cd client && npm install` – **required**: `package.json` gained dev dependencies, so `package-lock.json` must be regenerated (`npm ci` in Docker/CI fails until you commit the new lock file).
2. `npm run format` – `pages/Auth.jsx`, `pages/CodeSearch.jsx`, `pages/Explorer.jsx` are each squeezed into 1–23 lines; Prettier will make them readable. Commit that as its own commit.
3. `npm run check` – if ESLint reports issues in older files, fix the errors and treat warnings as a to-do list.

## Verified here vs. not
- Verified: all 60+ source files parse; the whole app bundles with esbuild (every import resolves, lazy chunks produced, entry ≈14 KB min); the `text.js` test assertions pass under Node.
- **Not** verified: full `vite build`, ESLint, Vitest, Docker build and live Firebase/API flows (my sandbox had no network and your `node_modules` held Windows-only binaries). Run `npm run check` once on your machine.
