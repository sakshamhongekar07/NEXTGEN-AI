// UI gate only. This does not protect data or API keys. Real protection requires a server-side authentication service and an authorization check on every backend endpoint.

import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { NextgenLogo } from '../common/NextgenLogo.tsx';

function GoogleGLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
      />
    </svg>
  );
}

export function SignInGate() {
  const {
    signInModalOpen,
    closeSignInModal,
    signInToGate,
    signInWithGoogle,
    firebaseReady,
    authError,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [createAccountNotice, setCreateAccountNotice] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!signInModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSignInModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [signInModalOpen, closeSignInModal]);

  if (!signInModalOpen) return null;

  const handleGoogleClick = async () => {
    if (googleLoading) return;
    setFormError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSubmitLoading(true);
    window.setTimeout(() => {
      const result = signInToGate(email, password);
      setSubmitLoading(false);
      if (!result.valid) {
        setFormError(result.error || 'Please check your email and password.');
        return;
      }
      setFormError(null);
      setPassword('');
    }, 200);
  };

  const displayError = formError || authError;
  const isFormEmpty = !email.trim() || !password.trim();

  return (
    <div
      data-testid="sign-in-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        onClick={closeSignInModal}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gate-heading"
        className="relative z-10 w-full max-w-md rounded-3xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)]/95 backdrop-blur-xl p-6 sm:p-7 space-y-5 max-h-[92dvh] overflow-y-auto ng-scrollbar ng-popover-enter"
        style={{
          boxShadow: 'var(--ng-shadow-lg)',
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col items-center sm:items-start text-center sm:text-left w-full space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] shadow-inner">
              <NextgenLogo size={30} showWordmark={false} />
            </div>
            <div className="space-y-1 w-full">
              <h2
                id="gate-heading"
                className="font-display font-bold text-xl sm:text-2xl text-[var(--ng-text)] tracking-tight"
              >
                Sign in to NEXTGEN
              </h2>
              <p className="text-xs sm:text-sm text-[var(--ng-text-muted)]">
                Keep your chats and unlock all tools.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeSignInModal}
            aria-label="Close sign in dialog"
            data-testid="gate-close-btn"
            className="absolute top-5 right-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Benefits Badges */}
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ng-cyan)]/30 bg-[var(--ng-cyan-soft)] text-[11px] font-semibold text-[var(--ng-cyan)]">
            <Sparkles className="w-3 h-3" />
            <span>Save chats</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[11px] font-semibold text-[var(--ng-text)]">
            <ShieldCheck className="w-3 h-3 text-[var(--ng-accent)]" />
            <span>All tools</span>
          </span>
        </div>

        {/* Official Google Sign-In Button */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            data-testid="gate-google-btn"
            disabled={googleLoading || !firebaseReady}
            onClick={() => void handleGoogleClick()}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#747775] bg-white hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-[#1f1f1f] text-sm font-semibold inline-flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ng-press hover:scale-[1.01]"
            style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#4285F4] shrink-0" />
            ) : (
              <GoogleGLogo />
            )}
            <span>{googleLoading ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          {!firebaseReady && (
            <p
              data-testid="gate-google-status"
              className="text-center text-xs font-medium text-[var(--ng-warning)]"
            >
              Setup needed: Google sign-in is not configured in this environment.
            </p>
          )}
        </div>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-[var(--ng-border)]" />
          <span className="px-3 text-xs text-[var(--ng-text-soft)] uppercase tracking-wider font-semibold">
            or
          </span>
          <div className="flex-1 border-t border-[var(--ng-border)]" />
        </div>

        {/* Email & Password Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="gate-email-input"
              className="block text-xs font-semibold text-[var(--ng-text)]"
            >
              Email address
            </label>
            <input
              id="gate-email-input"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="you@example.com"
              data-testid="gate-email-input"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-cyan)] focus:ring-2 focus:ring-[var(--ng-cyan)]/20 transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gate-password-input"
              className="block text-xs font-semibold text-[var(--ng-text)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="gate-password-input"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="At least 6 characters"
                data-testid="gate-password-input"
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-cyan)] focus:ring-2 focus:ring-[var(--ng-cyan)]/20 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {displayError && (
            <p
              role="alert"
              data-testid="gate-error-message"
              className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--ng-danger)]"
            >
              {displayError}
            </p>
          )}

          {createAccountNotice && (
            <p
              role="status"
              className="rounded-xl border border-[var(--ng-cyan)]/40 bg-[var(--ng-cyan-soft)] px-3.5 py-2 text-xs font-medium text-[var(--ng-cyan)]"
            >
              Account creation coming soon. Use demo sign-in above.
            </p>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={isFormEmpty || submitLoading}
              data-testid="gate-submit-btn"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold text-white ng-press cursor-pointer transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
              style={{
                backgroundImage: isFormEmpty ? undefined : 'var(--ng-accent-gradient)',
                backgroundColor: isFormEmpty ? 'var(--ng-surface-2)' : undefined,
                boxShadow: isFormEmpty ? undefined : 'var(--ng-accent-glow)',
              }}
            >
              {submitLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span>{submitLoading ? 'Signing in...' : 'Sign in'}</span>
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => setCreateAccountNotice(true)}
                className="text-[var(--ng-cyan)] hover:underline cursor-pointer font-medium"
              >
                Create account
              </button>
              <span className="text-[11px] text-[var(--ng-text-soft)] italic">
                Demo sign-in on this device. Not a secure account.
              </span>
            </div>
          </div>
        </form>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-[var(--ng-border)] flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={closeSignInModal}
            data-testid="gate-continue-guest-btn"
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer ng-press w-full"
          >
            Continue as guest
          </button>
        </div>
      </div>
    </div>
  );
}
