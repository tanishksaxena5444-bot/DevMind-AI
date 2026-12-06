# Firebase Authentication setup

## 1. Create and configure the Firebase project

1. Open the Firebase Console and create/select the Firebase project for this DevMind deployment.
2. In **Build → Authentication → Get started → Sign-in method**, enable **Email/Password**.
3. In **Project settings → General → Your apps**, register a Web app and copy its Firebase configuration values.
4. In **Project settings → Service accounts**, generate a private key for local development. Save it as `server/firebase-service-account.json`; do not commit or share it. The repository `.gitignore` excludes service-account JSON files.

## 2. Configure the frontend

Copy `client/.env.example` to `client/.env` and fill these values from the Firebase Web App configuration:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`

`VITE_API_URL` should remain the DevMind API URL (default `http://localhost:5000/api`). These web configuration values are not Admin credentials. Restart Vite after changing `.env`.

## 3. Configure the backend

Copy `server/.env.example` to `server/.env`. Set:

```env
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_SERVICE_ACCOUNT_PATH=./firebase-service-account.json
REQUIRE_VERIFIED_EMAIL=true
```

The path is resolved from the server process working directory, so run `npm run dev` and `npm run worker` from the `server` folder. Alternatively, set `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete service-account JSON string, or configure Application Default Credentials with `GOOGLE_APPLICATION_CREDENTIALS`. Do not set both service-account methods unless you intentionally want the JSON environment value to take precedence.

## 4. Install and migrate

From the project root:

```powershell
cd server
npm install
npm run dev
```

The API startup applies migration `0012_firebase_auth.sql`. In a second terminal, start the worker with `cd server` then `npm run worker`. In a third terminal, start the frontend with `cd client` then `npm run dev`.

The Firebase ID token is verified by the API, including revocation checks. By default, protected API requests require `email_verified=true`; unverified accounts receive HTTP 403 with code `EMAIL_NOT_VERIFIED` until they verify their email. Registration sends a Firebase email-verification link; the UI also offers a resend action. Set `REQUIRE_VERIFIED_EMAIL=false` only if you deliberately want to allow unverified accounts. The first authenticated request creates or links a DevMind internal user row, preserving all existing repository ownership IDs. A legacy account is linked by email only after Firebase reports that email as verified. Existing bcrypt password hashes are not imported into Firebase, so users with old JWT-era accounts must create a Firebase Email/Password account using the same email address, verify it, and then sign in; their old password is not automatically transferred. After verifying a legacy account, sign out and sign back in (or refresh the Firebase token) before retrying the API request.

## 5. Verify

1. Open the frontend and register using Email/Password.
2. Sign in and confirm the dashboard loads.
3. In the browser Network panel, confirm protected API calls include `Authorization: Bearer <Firebase ID token>` (do not copy or share the token).
4. Confirm `GET /api/auth/me` returns the matching DevMind user.
5. Sign out and confirm protected routes return to the login page.

If Firebase returns `auth/operation-not-allowed`, enable Email/Password in the Firebase Console. If the API returns a Firebase Admin credential error, check `FIREBASE_PROJECT_ID` and the service-account path/permissions. Never paste the service-account JSON or ID token into chat.
