import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Loader2,
  LogIn,
  MessagesSquare,
  Palette,
  Play,
  Sparkles,
} from 'lucide-react';
import { NextgenLogo } from '../components/common/NextgenLogo.tsx';
import { THEMES } from '../config/models.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';

export function WelcomePage() {
  const { enterWorkspace, providers, connectProviderKey } = useApp();
  const { user, signInWithGoogle, authError, clearAuthError } = useAuth();
  const { theme, setTheme } = useTheme();

  const [openrouterKey, setOpenrouterKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showOrKey, setShowOrKey] = useState(false);
  const [showGemKey, setShowGemKey] = useState(false);
  const [connecting, setConnecting] = useState<'gemini' | 'openrouter' | null>(null);

  const geminiStatus = providers.find((p) => p.id === 'gemini');
  const openrouterStatus = providers.find((p) => p.id === 'openrouter');

  const handleGoogleEnter = async () => {
    const ok = await signInWithGoogle();
    if (ok) {
      enterWorkspace('chat');
    }
  };

  const handleConnect = async (
    e: React.FormEvent,
    provider: 'gemini' | 'openrouter',
    keyVal: string,
    clearFn: () => void
  ) => {
    e.preventDefault();
    if (!keyVal.trim() || connecting) return;
    setConnecting(provider);
    try {
      const res = await connectProviderKey(provider, keyVal.trim());
      if (res.valid) clearFn();
    } finally {
      setConnecting(null);
    }
  };

  return (
    <div className="min-h-screen ng-app-bg flex flex-col overflow-x-hidden">
      {/* Header */}
      <header className="w-full border-b border-[var(--ng-border)] bg-[var(--ng-glass)] backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <NextgenLogo size={34} intensity="idle" />

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:flex items-center gap-1 p-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)]">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    theme === t.id
                      ? 'bg-[var(--ng-accent)] text-[var(--ng-accent-fg)]'
                      : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => enterWorkspace('how-to-use')}
              className="min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs sm:text-sm font-medium text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 text-[var(--ng-cyan)]" />
              <span>How to Use</span>
            </button>

            <button
              type="button"
              onClick={() => enterWorkspace('chat')}
              className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ng-surface-2)] hover:bg-[var(--ng-accent)] hover:text-[var(--ng-accent-fg)] text-xs sm:text-sm font-semibold text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Skip Introduction</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero & Live Provider Onboarding */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[var(--ng-cyan)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>NEXTGEN AI 3.0</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--ng-text)] leading-[1.1]">
              Meet Your New AI Workspace.
            </h1>

            <p className="text-base sm:text-lg text-[var(--ng-text-muted)] leading-relaxed max-w-2xl">
              Stream multi-turn answers across verified Google Gemini and OpenRouter models, edit
              drafts in Canvas, organize Projects with opt-in Memory, and export or resume any
              session cleanly.
            </p>

            {authError && (
              <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] px-4 py-3 text-sm text-[var(--ng-text)] flex items-center justify-between gap-3">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={clearAuthError}
                  className="text-xs underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => enterWorkspace('chat')}
                className="min-h-[48px] px-6 py-3 inline-flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm sm:text-base font-semibold shadow-md transition-colors cursor-pointer"
              >
                <span>{user ? 'Open AI Workspace' : 'Get Started'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!user && (
                <button
                  type="button"
                  onClick={() => void handleGoogleEnter()}
                  className="min-h-[48px] px-5 py-3 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-sm sm:text-base font-semibold text-[var(--ng-text)] transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-[var(--ng-cyan)]" />
                  <span>Sign in with Google</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => enterWorkspace('models')}
                className="min-h-[48px] px-5 py-3 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-sm font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
              >
                <Cpu className="w-4 h-4" />
                <span>Explore AI Models</span>
              </button>

              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('nextgen-replay-brand-intro'))}
                className="min-h-[48px] px-4 py-3 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-sm font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-cyan)] transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Watch Intro</span>
              </button>
            </div>
          </div>

          {/* Animated Brand Centerpiece */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-sm rounded-3xl ng-card p-6 text-center space-y-4">
              <div className="flex justify-center py-2">
                <NextgenLogo size={76} showWordmark={false} intensity="hero" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display font-bold text-lg text-[var(--ng-text)]">
                  Verified Multi-Provider Engine
                </h2>
                <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
                  Zero-cost models stay verified free. Paid tiers always ask for confirmation before
                  probing or switching.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-left text-xs">
                <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-2.5">
                  <p className="font-semibold text-[var(--ng-text)]">Google Gemini</p>
                  <p
                    className={`mt-0.5 text-[11px] ${
                      geminiStatus?.available ? 'text-[var(--ng-success)]' : 'text-[var(--ng-text-soft)]'
                    }`}
                  >
                    {geminiStatus?.available ? 'Connected & Ready' : 'Session key optional'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-2.5">
                  <p className="font-semibold text-[var(--ng-text)]">OpenRouter</p>
                  <p
                    className={`mt-0.5 text-[11px] ${
                      openrouterStatus?.available ? 'text-[var(--ng-success)]' : 'text-[var(--ng-text-soft)]'
                    }`}
                  >
                    {openrouterStatus?.available ? 'Connected & Ready' : 'Connect for free router'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Optional Live Key Setup Cards */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* OpenRouter Quick Onboarding */}
          <form
            onSubmit={(e) => void handleConnect(e, 'openrouter', openrouterKey, () => setOpenrouterKey(''))}
            className="rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--ng-cyan)]" />
                <h2 className="font-display font-bold text-base text-[var(--ng-text)]">
                  OpenRouter &amp; <code className="font-mono text-xs text-[var(--ng-cyan)]">openrouter/free</code>
                </h2>
              </div>
              {openrouterStatus?.available && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ng-success)]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
              Add an OpenRouter API key to unlock <strong className="text-[var(--ng-text)]">openrouter/free</strong> and
              live OpenRouter models. Keys stay strictly in volatile server session memory.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showOrKey ? 'text' : 'password'}
                  value={openrouterKey}
                  onChange={(e) => setOpenrouterKey(e.target.value)}
                  placeholder="sk-or-v1-..."
                  autoComplete="off"
                  className="w-full h-10 pl-3 pr-9 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
                <button
                  type="button"
                  onClick={() => setShowOrKey((s) => !s)}
                  aria-label="Toggle OpenRouter key visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ng-text-soft)] cursor-pointer"
                >
                  {showOrKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={!openrouterKey.trim() || connecting !== null}
                className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                {connecting === 'openrouter' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Connect OpenRouter</span>
              </button>
            </div>
          </form>

          {/* Gemini Optional Session Key */}
          <form
            onSubmit={(e) => void handleConnect(e, 'gemini', geminiKey, () => setGeminiKey(''))}
            className="rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[var(--ng-cyan)]" />
                <h2 className="font-display font-bold text-base text-[var(--ng-text)]">
                  Google Gemini Session Key (Optional)
                </h2>
              </div>
              {geminiStatus?.available && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ng-success)]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Active
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
              Standard Gemini works out of the box when configured on the server. Paste your own
              Gemini key for this session if you want personal quota or billing-enabled Neon/Carbon access.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showGemKey ? 'text' : 'password'}
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  className="w-full h-10 pl-3 pr-9 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
                <button
                  type="button"
                  onClick={() => setShowGemKey((s) => !s)}
                  aria-label="Toggle Gemini key visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ng-text-soft)] cursor-pointer"
                >
                  {showGemKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={!geminiKey.trim() || connecting !== null}
                className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer disabled:opacity-45"
              >
                {connecting === 'gemini' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Validate Key</span>
              </button>
            </div>
          </form>
        </section>

        {/* Core Capabilities Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: MessagesSquare,
              title: 'Multi-Turn & Canvas',
              desc: 'Seamless multi-turn context, auto-titling, Temporary Chat, plus a split Markdown Canvas with AI rewrite tools.',
            },
            {
              icon: Cpu,
              title: 'Verified Model Gating',
              desc: 'Honest availability badges, verified $0 labels, and confirmation prompts before using any paid tier.',
            },
            {
              icon: FileSearch,
              title: 'Memory, Projects & Docs',
              desc: 'Secret-safe opt-in Memory, project-scoped rules, PDF/Markdown parsing, and JSON/MD export/import.',
            },
            {
              icon: Palette,
              title: '4 Themes, Maps, Studio & 3D',
              desc: 'Midnight, Aurora, Sunrise & Light WCAG-AA themes, Media Studio, Google Maps Explorer, and Neon Velocity 3D.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl ng-card p-5 space-y-2.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)]">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-display font-bold text-base text-[var(--ng-text)]">
                  {card.title}
                </h2>
                <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
