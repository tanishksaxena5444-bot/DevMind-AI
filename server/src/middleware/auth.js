'use strict';

const { syncFirebaseUser, FirebaseIdentityConflictError } = require('../services/auth/firebase-user');

function createAuthMiddleware({ getFirebaseAuth, pool, requireVerifiedEmail = process.env.REQUIRE_VERIFIED_EMAIL !== 'false' } = {}) {
  return async (req, res, next) => {
    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match || match[1].length > 8192) {
      return res.status(401).json({ success: false, message: 'Sign in to continue.' });
    }

    try {
      const firebaseAuth = getFirebaseAuth
        ? getFirebaseAuth()
        : require('../services/firebase/admin').getFirebaseAuth();
      const databasePool = pool || require('../db').pool;
      const claims = await firebaseAuth.verifyIdToken(match[1], true);
      if (requireVerifiedEmail && claims.email_verified !== true) {
        return res.status(403).json({
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before using DevMind AI.',
        });
      }
      const account = await syncFirebaseUser(databasePool, claims);
      req.user = {
        sub: account.id,
        uid: claims.uid,
        email: account.email,
        name: account.name,
        emailVerified: claims.email_verified === true,
      };
      return next();
    } catch (error) {
      if (error instanceof FirebaseIdentityConflictError) {
        return res.status(409).json({ success: false, message: error.message });
      }
      if (typeof error.code === 'string' && error.code.startsWith('auth/')) {
        return res.status(401).json({ success: false, message: 'Your Firebase session is invalid, expired, or revoked. Please sign in again.' });
      }
      return next(error);
    }
  };
}

module.exports = createAuthMiddleware();
module.exports.createAuthMiddleware = createAuthMiddleware;
