
import { createContext, useContext, useEffect, useState } from 'react';

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload
} from 'firebase/auth';

import { auth, google, configured } from '../firebase';

const Ctx = createContext();

export const useAuth = () => useContext(Ctx);

// Validate password strength
const isStrongPassword = (password) => {
  return (
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
};

// Without Firebase keys the app runs in demo mode.
export function AuthProvider({ children }) {

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!configured) {
      const s = localStorage.getItem('dm-user');

      if (s) setUser(JSON.parse(s));

      setLoading(false);
      return;
    }

    return onAuthStateChanged(auth, u => {
      setUser(u);
      setLoading(false);
    });
  }, []);

  // Demo authentication
  const demo = (name, email) => {
    const u = { displayName: name, email };

    localStorage.setItem('dm-user', JSON.stringify(u));
    setUser(u);
  };

  const api = {
    user,
    loading,
    demo: !configured,

    // Email verification status
    isEmailVerified: configured
      ? !!user?.emailVerified
      : true,

    // Email login
    login: (e, p) =>
      configured
        ? signInWithEmailAndPassword(auth, e, p)
        : demo(e.split('@')[0], e),

    // Email signup with strong password and verification email
    signup: async (n, e, p) => {

      if (!isStrongPassword(p)) {
        throw new Error(
          'Password must contain at least 8 characters, one uppercase letter, one lowercase letter, one number and one special character.'
        );
      }

      if (!configured) {
        return demo(n, e);
      }

      const r = await createUserWithEmailAndPassword(
        auth,
        e,
        p
      );

      await updateProfile(r.user, {
        displayName: n
      });

      // Send verification email
      await sendEmailVerification(r.user);

      setUser(r.user);
    },

    // Resend verification email
    resendVerificationEmail: async () => {

      if (!configured || !auth.currentUser) {
        throw new Error(
          'Please sign in with your email account first.'
        );
      }

      await reload(auth.currentUser);

      if (auth.currentUser.emailVerified) {
        setUser({ ...auth.currentUser });

        throw new Error(
          'Your email is already verified.'
        );
      }

      return sendEmailVerification(auth.currentUser);
    },

    // Refresh email verification status and Firebase ID token
    refreshVerification: async () => {

      if (!configured || !auth.currentUser) {
        return false;
      }

      // Get latest verification status from Firebase
      await reload(auth.currentUser);

      const verified = auth.currentUser.emailVerified;

      if (verified) {

        // Force refresh ID token with updated email_verified claim
        await auth.currentUser.getIdToken(true);

      }

      // Update React state
      setUser({ ...auth.currentUser });

      return verified;
    },

    // Google authentication
    google: () =>
      configured
        ? signInWithPopup(auth, google)
        : demo('Dev User', 'dev@devmind.ai'),

    // Forgot password / Reset password email
    resetPassword: async (email) => {

      if (!configured) {
        throw new Error(
          'Password reset is unavailable in demo mode. Configure Firebase to use this feature.'
        );
      }

      return sendPasswordResetEmail(
        auth,
        email.trim()
      );
    },

    // Logout
    logout: () => {
      localStorage.removeItem('dm-user');
      setUser(null);

      return configured && signOut(auth);
    }
  };

  return (
    <Ctx.Provider value={api}>
      {children}
    </Ctx.Provider>
  );
}
