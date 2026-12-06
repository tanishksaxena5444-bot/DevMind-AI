# Frontend replacement note

The `client/` directory was replaced with the contents of the user-provided `devmind-ai (1).zip`.

Important integration status from the supplied frontend source:
- The frontend README says it uses mock data in `src/data.js`.
- The README says Assistant streaming is simulated in `src/pages/Assistant.jsx`.
- The frontend can run in Firebase demo mode when Firebase keys are not configured.
- Backend API integration is not demonstrated by the supplied frontend source. Treat this as a UI replacement, not a verified full-stack integration.

Run from `client/`:
```bash
npm install
npm run dev
```
Build:
```bash
npm run build
```
