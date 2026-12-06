# DevMind AI
npm install && cp .env.example .env && npm run dev
Fill .env with Firebase web-app keys (enable Email/Password + Google). Without keys the app runs in demo mode.
Mock data lives in src/data.js; replace with your API. Assistant streaming is simulated in pages/Assistant.jsx.

## Backend integration
The app calls the DevMind API (`/api`, proxied to localhost:5000 in dev; set `VITE_API_URL` in production) with a Firebase ID token.
Firebase keys are required for backend features; demo mode only previews the UI. Set the server `CLIENT_ORIGIN` to this app's origin.
