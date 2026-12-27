import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2, Moon, Sun } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { APP_NAME } from '../lib/constants';
import { BrandMark } from './BrandMark';

interface AuthScreenProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

type AuthTab = 'login' | 'signup' | 'reset';

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Try logging in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in the Firebase console yet. Use Continue with Google, or enable Email/Password under Authentication > Sign-in method in Firebase Console.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthScreen({ theme, onToggleTheme }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccess(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      if (tab === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (tab === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 120) });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal
        }
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setSuccess('Password reset email sent. Check your inbox and spam folder.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3] flex flex-col lg:flex-row">
      {/* Left Visual Column */}
      <div className="relative hidden lg:flex lg:w-[48%] xl:w-[50%] overflow-hidden bg-[#111111] border-r border-neutral-200 dark:border-[#262626]">
        {!imgFailed ? (
          <img
            src="/src/assets/images/auth_showcase_bg_1798378662411.jpg"
            alt="Minimal architectural dark obsidian glass workspace"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#171717] via-[#13201b] to-[#111111]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/20 flex flex-col justify-between p-10 xl:p-14 text-white">
          <div className="flex items-center gap-3">
            <BrandMark size={30} />
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
              {APP_NAME}
            </span>
          </div>

          <div className="max-w-lg">
            <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight text-balance mb-4">
              Fast, capable AI workspace built for Pakistan.
            </h1>
            <p className="text-[15px] text-neutral-300 leading-relaxed mb-8">
              Write, debug code, analyze images and PDFs, search the live web, generate visuals, and pay seamlessly in PKR through EasyPaisa with transparent credit tracking.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-300 tabular-nums">
              <span>Plans from Rs. 200</span>
              <span aria-hidden="true">·</span>
              <span>Google Gemini powered</span>
              <span aria-hidden="true">·</span>
              <span>EasyPaisa verified</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <BrandMark size={26} />
            <span className="text-base font-semibold tracking-tight">{APP_NAME}</span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-10 w-10 rounded-lg border border-neutral-200 dark:border-[#2f2f2f] flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#242424] transition-colors cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-[420px] mx-auto my-8">
          <h2 className="text-2xl font-semibold tracking-tight mb-1.5">
            {tab === 'login'
              ? 'Sign in to your workspace'
              : tab === 'signup'
                ? 'Create your account'
                : 'Reset your password'}
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
            {tab === 'login'
              ? 'Access your saved conversations, credits, and Pro tools.'
              : tab === 'signup'
                ? 'Start immediately with 50 complimentary starter credits.'
                : 'Enter your email and we will send a secure password reset link.'}
          </p>

          {/* Primary Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || loading}
            className="w-full h-11 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] hover:bg-neutral-50 dark:hover:bg-[#2a2a2a] text-sm font-medium text-neutral-900 dark:text-[#f3f3f3] flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-neutral-200 dark:bg-[#2f2f2f]" />
            <span className="text-xs text-neutral-500">or with email</span>
            <div className="flex-1 h-px bg-neutral-200 dark:bg-[#2f2f2f]" />
          </div>

          {/* Interactive segmented tab control */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#212121] border border-neutral-200 dark:border-[#2f2f2f] mb-5">
            {([
              ['login', 'Sign in'],
              ['signup', 'Sign up'],
              ['reset', 'Reset'],
            ] as Array<[AuthTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setError(null);
                  setSuccess(null);
                }}
                className={`py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === id
                    ? 'bg-white dark:bg-[#303030] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl border border-red-300/70 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start gap-2.5 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-4 p-3 rounded-xl border border-emerald-300/70 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  placeholder="Ali Raza"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] text-sm text-neutral-900 dark:text-[#f3f3f3] placeholder:text-neutral-400 focus:outline-none focus:border-[#10a37f] transition-colors"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] text-sm text-neutral-900 dark:text-[#f3f3f3] placeholder:text-neutral-400 focus:outline-none focus:border-[#10a37f] transition-colors"
              />
            </div>

            {tab !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] text-sm text-neutral-900 dark:text-[#f3f3f3] placeholder:text-neutral-400 focus:outline-none focus:border-[#10a37f] transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full h-11 rounded-xl bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {tab === 'login'
                  ? 'Sign in'
                  : tab === 'signup'
                    ? 'Create account'
                    : 'Send reset link'}
              </span>
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-neutral-500 dark:text-neutral-500 leading-relaxed">
          {APP_NAME} is an independent AI workspace powered by Google Gemini. Not affiliated with or endorsed by OpenAI.
        </p>
      </div>
    </div>
  );
}
