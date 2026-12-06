# Security notes

## Firebase Authentication

Firebase Authentication owns user registration, sign-in, password handling, ID-token issuance, token refresh, and sign-out. The React client obtains a Firebase ID token and sends it as a Bearer token to the API. The Express middleware verifies the token signature, audience/project, expiry, and revocation state through the Firebase Admin SDK (`verifyIdToken(token, true)`). The backend never trusts a client-supplied user ID. By default, `REQUIRE_VERIFIED_EMAIL=true` also blocks API access until Firebase confirms the account email (`email_verified=true`). Google sign-in identities verified by Google satisfy this requirement.

DevMind retains its own UUID primary key in `users` because repositories, indexing jobs, conversations, and feedback reference that key. On the first authenticated API request, the backend maps the verified Firebase UID to that internal user. Existing legacy accounts are linked by email only when Firebase marks the email as verified. The migration keeps `password_hash` nullable for Firebase-managed accounts and adds a unique Firebase UID column; existing ownership relationships are not rewritten.

Configure the Firebase Web App in `client/.env` and the Firebase Admin SDK in `server/.env`. Never commit the Admin service-account JSON file or put Admin credentials in any `VITE_*` variable. Only Firebase Web App configuration belongs in the frontend environment.

## Session and credential handling

The browser uses Firebase Auth's SDK-managed persistence and refresh flow rather than storing a custom DevMind JWT in localStorage. The backend verifies Firebase ID tokens on every protected API request and checks revocation with Firebase. Signing out clears the Firebase client session; to revoke refresh tokens for a compromised account, use the Firebase Admin SDK's `revokeRefreshTokens(uid)` operation from a trusted administrative workflow.

## Remaining security work

Protect Firebase account creation with the Firebase Console's authorized domains, password policy, email-enumeration protection, and any required multi-factor policy. Restrict the Admin service account to the minimum required permissions, rotate its key if exposed, and use a managed identity/application-default credentials in production where available. Firebase account creation and password sign-in happen directly through Firebase on the client, so Firebase Console protections (authorized domains, password policy, email-enumeration protection, and MFA where appropriate) remain essential. The backend applies stricter per-user limits to expensive AI, repository-connect, indexing-retry, and model-test operations. The limit is shared across those sensitive routes for each authenticated DevMind user (20 requests per 15 minutes). Model connectivity checks and GitHub pull-request errors return sanitized client messages; detailed errors are retained in server logs with credential redaction.


## Repository content sent to language models

Retrieved source snippets, paths, symbols, and repository names are serialized as JSON evidence before being added to generation prompts. This keeps repository-controlled strings inside data fields rather than interpolating them into prompt-control markup. The prompt explicitly treats the complete evidence value as untrusted data. Secret redaction is applied to source content before serialization. This is a defense-in-depth measure; model output must still be reviewed and citations are audited against retrieved evidence.
