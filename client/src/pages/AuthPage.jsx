
import { useState } from 'react';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/Auth';
import { Logo } from '../components/ui';

export default function AuthPage({ signup }) {
  const a = useAuth();
  const go = useNavigate();

  const [f, setF] = useState({
    name: '',
    email: '',
    pw: ''
  });

  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [resetMessage, setResetMessage] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [verifyMessage, setVerifyMessage] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Password validation rules
  const passwordRules = [
    {
      label: 'At least 8 characters',
      test: f.pw.length >= 8
    },
    {
      label: 'One uppercase letter (A-Z)',
      test: /[A-Z]/.test(f.pw)
    },
    {
      label: 'One lowercase letter (a-z)',
      test: /[a-z]/.test(f.pw)
    },
    {
      label: 'One number (0-9)',
      test: /[0-9]/.test(f.pw)
    },
    {
      label: 'One special character (!@#$%^&*)',
      test: /[^A-Za-z0-9]/.test(f.pw)
    }
  ];

  const isStrongPassword = passwordRules.every(
    rule => rule.test
  );

  const inp =
    "w-full rounded-lg border border-line/10 bg-bg/60 px-3 py-2.5 text-sm outline-none focus:border-violet";

  // Google authentication
  const run = fn => async e => {
    e?.preventDefault();
    setErr('');
    setBusy(true);

    try {
      await fn();
      go('/app');
    } catch (x) {
      setErr(x.message.replace('Firebase: ', ''));
    } finally {
      setBusy(false);
    }
  };

  // Login and signup
  const handleSubmit = async e => {
    e.preventDefault();

    setErr('');
    setResetMessage('');
    setBusy(true);

    if (signup && !isStrongPassword) {
      setErr('Please satisfy all password requirements.');
      setBusy(false);
      return;
    }

    try {
      if (signup) {
        // Signup sends verification email through Auth context
        await a.signup(f.name, f.email, f.pw);

        // Do not redirect to dashboard before verification
        return;
      }

      // Login
      const result = await a.login(f.email, f.pw);

      // Block unverified Firebase email accounts
      if (
        !a.demo &&
        result?.user &&
        !result.user.emailVerified
      ) {
        setVerifyMessage(
          'Please verify your email address before accessing DevMind AI.'
        );
        return;
      }

      go('/app');

    } catch (x) {
      setErr(x.message.replace('Firebase: ', ''));
    } finally {
      setBusy(false);
    }
  };

  // Forgot password
  const handleForgotPassword = async () => {
    if (!f.email.trim()) {
      setErr('Please enter your email address first.');
      return;
    }

    setErr('');
    setResetMessage('');
    setResetBusy(true);

    try {
      await a.resetPassword(f.email.trim());

      setResetMessage(
        'If an account exists for this email, a password reset link has been sent.'
      );
    } catch (error) {
      setErr(error.message.replace('Firebase: ', ''));
    } finally {
      setResetBusy(false);
    }
  };

  // Resend verification email
  const handleResendVerification = async () => {
    setErr('');
    setVerifyMessage('');
    setVerifyBusy(true);

    try {
      await a.resendVerificationEmail();

      setVerifyMessage(
        'Verification email sent successfully. Please check your inbox and spam folder.'
      );
    } catch (error) {
      setErr(error.message.replace('Firebase: ', ''));
    } finally {
      setVerifyBusy(false);
    }
  };

  // Check verification status after clicking email link
  const handleCheckVerification = async () => {
    setErr('');
    setVerifyMessage('');
    setVerifyBusy(true);

    try {
      const verified = await a.refreshVerification();

      if (verified) {
        setVerifyMessage('Email verified successfully! Redirecting...');

        go('/app');
      } else {
        setVerifyMessage(
          'Your email is not verified yet. Please check your inbox and click the verification link.'
        );
      }
    } catch (error) {
      setErr(error.message.replace('Firebase: ', ''));
    } finally {
      setVerifyBusy(false);
    }
  };

  // Logout from verification screen
  const handleLogout = async () => {
    try {
      await a.logout();
      go('/login');
    } catch (error) {
      setErr(error.message);
    }
  };

  // Verification screen for unverified Firebase users
  if (a.user && !a.demo && !a.user.emailVerified) {
    return (
      <div className="grid min-h-screen place-items-center p-5">
        <div className="glass w-full max-w-sm rounded-2xl p-7">

          <Link to="/">
            <Logo />
          </Link>

          <div className="mt-8 flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-violet/10">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-violet"
              >
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
            </div>
          </div>

          <h1 className="mt-5 text-center text-xl font-semibold">
            Verify your email
          </h1>

          <p className="mt-3 text-center text-sm text-mu">
            We've sent a verification link to:
          </p>

          <p className="mt-2 break-all text-center text-sm font-medium text-violet">
            {a.user.email}
          </p>

          <p className="mt-4 text-center text-sm text-mu">
            Please check your inbox and click the verification link
            to activate your DevMind AI account.
          </p>

          {err && (
            <p
              role="alert"
              className="mt-4 text-sm text-rose-400"
            >
              {err}
            </p>
          )}

          {verifyMessage && (
            <p
              role="status"
              className="mt-4 text-center text-sm text-emerald-400"
            >
              {verifyMessage}
            </p>
          )}

          <button
            type="button"
            onClick={handleCheckVerification}
            disabled={verifyBusy}
            className="grad mt-6 w-full rounded-lg py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {verifyBusy
              ? 'Checking...'
              : "I've verified my email"}
          </button>

          <button
            type="button"
            onClick={handleResendVerification}
            disabled={verifyBusy}
            className="mt-3 w-full rounded-lg border border-line/10 py-2.5 text-sm font-medium hover:bg-line/5 disabled:opacity-50"
          >
            Resend verification email
          </button>

          <p className="mt-5 text-center text-xs text-mu">
            Didn't receive the email? Check your spam folder.
          </p>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-5 w-full text-center text-sm text-violet hover:underline"
          >
            Sign out
          </button>

        </div>
      </div>
    );
  }

  // Redirect verified users to dashboard
  if (a.user) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="grid min-h-screen place-items-center p-5">
      <div className="glass w-full max-w-sm rounded-2xl p-7">

        <Link to="/">
          <Logo />
        </Link>

        <h1 className="mt-6 text-xl font-semibold">
          {signup ? 'Create your account' : 'Welcome back'}
        </h1>

        <button
          type="button"
          onClick={run(a.google)}
          disabled={busy || resetBusy}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-line/10 py-2.5 text-sm hover:bg-line/5 disabled:opacity-60"
        >
          Continue with Google
        </button>

        <div className="my-4 text-center text-xs text-mu">
          or use email
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-3"
        >

          {signup && (
            <input
              required
              placeholder="Full name"
              className={inp}
              value={f.name}
              onChange={e =>
                setF({ ...f, name: e.target.value })
              }
            />
          )}

          <input
            required
            type="email"
            placeholder="Email"
            className={inp}
            value={f.email}
            onChange={e =>
              setF({ ...f, email: e.target.value })
            }
          />

          <input
            required
            type="password"
            placeholder="Password"
            className={inp}
            value={f.pw}
            onChange={e =>
              setF({ ...f, pw: e.target.value })
            }
          />

          {/* Forgot password - login only */}
          {!signup && (
            <div className="flex justify-end -mt-1">
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={resetBusy || busy}
                className="text-xs font-medium text-violet hover:underline disabled:opacity-50"
              >
                {resetBusy
                  ? 'Sending...'
                  : 'Forgot password?'}
              </button>
            </div>
          )}

          {/* Password requirements - signup only */}
          {signup && (
            <div className="space-y-2 rounded-lg border border-line/10 bg-bg/40 p-3">

              <p className="text-xs font-semibold text-mu">
                Password must contain:
              </p>

              {passwordRules.map(item => (
                <p
                  key={item.label}
                  className={`flex items-center gap-2 text-xs ${
                    item.test
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  <span className="font-bold">
                    {item.test ? '✓' : '○'}
                  </span>

                  {item.label}
                </p>
              ))}

            </div>
          )}

          {/* Error message */}
          {err && (
            <p
              role="alert"
              className="text-sm text-rose-400"
            >
              {err}
            </p>
          )}

          {/* Password reset message */}
          {resetMessage && (
            <p
              role="status"
              className="text-xs text-emerald-400"
            >
              {resetMessage}
            </p>
          )}

          {/* Verification message */}
          {verifyMessage && (
            <p
              role="status"
              className="text-xs text-emerald-400"
            >
              {verifyMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={
              busy ||
              resetBusy ||
              (signup && !isStrongPassword)
            }
            className="grad w-full rounded-lg py-2.5 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy
              ? 'Please wait...'
              : signup
                ? 'Create account'
                : 'Log in'}
          </button>

        </form>

        {a.demo && (
          <p className="mt-4 text-xs text-mu">
            Demo mode: add Firebase keys to .env to enable real authentication.
          </p>
        )}

        <p className="mt-5 text-center text-sm text-mu">
          {signup ? 'Have an account? ' : 'New here? '}

          <Link
            className="text-violet"
            to={signup ? '/login' : '/signup'}
          >
            {signup ? 'Log in' : 'Sign up'}
          </Link>
        </p>

      </div>
    </div>
  );
}
