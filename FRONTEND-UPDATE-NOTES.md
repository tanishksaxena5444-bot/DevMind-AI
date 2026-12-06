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


---

# Round 2: UI polish + new color theme

## New color theme
- New default palette **Indigo** (cool slate + indigo + cyan) in light and dark. Two alternates ship with it: **Emerald** and **Ember** (your original orange look).
- Selectable in **Settings -> Appearance -> Color palette**; saved per browser and applied before first paint (no flash).
- Favicon, `theme-color` meta tag, status-badge colors and code-highlight colors were updated to match. Every other color already read from the theme variables.

## UI fixes (from your screenshot)
| Problem | Fix |
|---|---|
| "Repository set" shown twice | Removed the duplicate on the welcome screen (the top bar still shows it). Label renamed "Not checked yet", which is what it actually means. |
| Identical conversation titles | Sidebar rows now show up to 2 lines of title plus `repo . time ago`. Stored titles are 80 chars (was 45). |
| Raw `ceb16e65...` ID on the repo card | Now shows `owner/repo . N files` (falls back to indexed time). The ID is in the tooltip. Same fix in Settings' saved-repositories list. The frontend used to discard `githubUrl`, `indexedFiles`, `lastIndexedAt` that the API already returns. |
| Top bar clipped at the right edge | Right-hand buttons are grouped so they can't shrink or be pushed off-screen, with extra right padding. I could not reproduce clipping, so your screenshot may simply have been cropped; this makes it robust either way. Also added the missing breadcrumb title for "Codebase intelligence". |

## Verified
Rendered the real components (real Tailwind CSS, mocked API) in headless Chromium: indigo dark/light, emerald dark, and the Settings picker (clicking Emerald switched and persisted the palette). Screenshots are in `client/docs/screenshots/`. New helper tests (`timeAgo`, `githubSlug`) pass under Node. Still not run on my side: full `vite build`, ESLint, Vitest runner, Docker.
