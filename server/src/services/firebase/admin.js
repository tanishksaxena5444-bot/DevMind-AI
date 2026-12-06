'use strict';

const fs = require('node:fs');
const path = require('node:path');
const admin = require('firebase-admin');
const env = require('../../config/env');

let initializedAuth = null;

function getFirebaseAuth() {
  if (initializedAuth) return initializedAuth;

  if (admin.apps.length) {
    initializedAuth = admin.auth();
    return initializedAuth;
  }

  let credential;
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.');
    }
    credential = admin.credential.cert(serviceAccount);
  } else if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const serviceAccountPath = path.resolve(process.cwd(), env.FIREBASE_SERVICE_ACCOUNT_PATH);
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
    } catch {
      throw new Error(`Unable to read Firebase service account file at ${serviceAccountPath}.`);
    }
    credential = admin.credential.cert(serviceAccount);
  } else {
    // Supports GOOGLE_APPLICATION_CREDENTIALS and supported cloud runtime identity.
    credential = admin.credential.applicationDefault();
  }

  const options = { credential };
  if (env.FIREBASE_PROJECT_ID) options.projectId = env.FIREBASE_PROJECT_ID;
  admin.initializeApp(options);
  initializedAuth = admin.auth();
  return initializedAuth;
}

module.exports = { getFirebaseAuth };
