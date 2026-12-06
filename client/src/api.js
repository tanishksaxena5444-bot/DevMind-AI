
import { auth, configured } from './firebase';

const BASE = import.meta.env.VITE_API_URL || '/api';

// Get Firebase authentication headers
async function headers(forceRefresh = false) {
  if (!configured) {
    throw new Error(
      'Backend features need Firebase sign-in. Add VITE_FIREBASE_* keys to .env.'
    );
  }

  const user = auth.currentUser;

  if (!user) {
    throw new Error('Please sign in to continue.');
  }

  const token = await user.getIdToken(forceRefresh);

  return {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + token
  };
}

// Retry only when the backend reports an unverified email
async function authenticatedFetch(url, options = {}) {
  let requestHeaders = await headers();

  let response = await fetch(url, {
    ...options,
    headers: requestHeaders
  });

  if (response.status === 403) {
    const errorData = await response.clone()
      .json()
      .catch(() => ({}));

    if (errorData.code === 'EMAIL_NOT_VERIFIED') {

      // Force Firebase to refresh the ID token
      requestHeaders = await headers(true);

      // Retry the original request once
      response = await fetch(url, {
        ...options,
        headers: requestHeaders
      });
    }
  }

  return response;
}

// Standard API requests
export async function api(path, {
  method = 'GET',
  body
} = {}) {

  const r = await authenticatedFetch(BASE + path, {
    method,
    body: body && JSON.stringify(body)
  });

  const j = await r.json().catch(() => ({}));

  if (!r.ok || j.success === false) {
    throw new Error(
      j.message || `Request failed (${r.status})`
    );
  }

  return j;
}

// POST /ai/ask/stream
// Parses SSE events: meta, token, fallback, done, error
export async function streamAsk(body, on, signal) {

  const options = {
    method: 'POST',
    body: JSON.stringify(body),
    signal
  };

  let r = await authenticatedFetch(
    BASE + '/ai/ask/stream',
    options
  );

  if (!r.ok) {
    const j = await r.json().catch(() => ({}));

    throw new Error(
      j.message || `Request failed (${r.status})`
    );
  }

  const rd = r.body.getReader();
  const dec = new TextDecoder();

  let buf = '';

  for (;;) {
    const { done, value } = await rd.read();

    if (done) break;

    buf += dec.decode(value, { stream: true });

    let i;

    while ((i = buf.indexOf('\n\n')) >= 0) {
      const blk = buf.slice(0, i);
      buf = buf.slice(i + 2);

      const ev = /event: (.+)/.exec(blk)?.[1];
      const d = /data: (.+)/.exec(blk)?.[1];

      if (ev && d) {
        on(ev, JSON.parse(d));
      }
    }
  }
}
