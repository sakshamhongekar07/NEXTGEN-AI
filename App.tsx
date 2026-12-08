import { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Lock, LogIn, X } from 'lucide-react';
import { BrandIntroOverlay } from './components/common/BrandIntroOverlay.tsx';
import { CommandPalette } from './components/common/CommandPalette.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { OpenRouterConnectModal } from './components/common/OpenRouterConnectModal.tsx';
import { OfflineIndicator } from './components/common/PWAWidgets.tsx';
import { ModelPickerModal } from './components/chat/ModelPickerModal.tsx';
import { shouldPlayBrandIntro } from './utils/introLogic.ts';
import { GUEST_LOCKED_LABEL, isGuestSectionLocked } from './utils/guestMode.ts';
import { SignInGate } from './components/auth/SignInGate.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { AppProvider, useWorkspace } from './contexts/AppContext.tsx';
import { ConnectivityProvider } from './contexts/ConnectivityContext.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { DEFAULT_GEMINI_MODEL, DEFAULT_PROVIDER } from './shared/chatTypes.ts';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { Arena3DPage } from './pages/Arena3DPage.tsx';
import { CanvasPage } from './pages/CanvasPage.tsx';
import { ChatPage } from './pages/ChatPage.tsx';
import { DocumentsPage } from './pages/DocumentsPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { HowToUsePage } from './pages/HowToUsePage.tsx';
import { MapsPage } from './pages/MapsPage.tsx';
import { ModelArenaPage } from './pages/ModelArenaPage.tsx';
import { ModelsPage } from './pages/ModelsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StudioPage } from './pages/StudioPage.tsx';
import { StudyDecksPage } from './pages/StudyDecksPage.tsx';
import { TicTacToePage } from './pages/TicTacToePage.tsx';
import { ToolsPage } from './pages/ToolsPage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';

function MapsQuotaAlertBanner() {
  const [quotaReason, setQuotaReason] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && window.__ngMapsQuotaExceeded) {
      return 'Google Maps Platform Demo API Key quota or authorization limit reached.';
    }
    return null;
  });

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ reason?: string }>).detail;
      setQuotaReason(
        detail?.reason || 'Google Maps Platform Demo API Key quota limit reached.'
      );
    };
    window.addEventListener('nextgen-maps-quota-error', handler);
    return () => window.removeEventListener('nextgen-maps-quota-error', handler);
  }, []);

  if (!quotaReason) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 px-4 py-2.5 bg-[var(--ng-warning-soft)] border-b border-[var(--ng-warning)]/45 text-[var(--ng-text)] backdrop-blur-md flex items-center justify-between gap-3 text-xs sm:text-sm"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[var(--ng-warning)] shrink-0" />
        <p className="truncate sm:whitespace-normal">
          <strong>Google Maps Demo Quota Reached:</strong> {quotaReason}{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-[var(--ng-cyan)] inline-flex items-center gap-1 font-medium"
          >
            <span>Switch to your own Google Cloud API key</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </p>
      </div>
      <button
        type="button"
        onClick={() => setQuotaReason(null)}
        aria-label="Dismiss Google Maps quota warning"
        className="p-1 rounded-lg hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function GuestLockedView({ onBackToChat }: { onBackToChat: () => void }) {
  const { openSignInModal } = useAuth();
  return (
    <div
      data-testid="guest-locked-section"
      className="flex-1 flex items-center justify-center p-6 overflow-y-auto ng-scrollbar"
    >
      <div
        className="max-w-md w-full rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] p-6 sm:p-7 text-center space-y-4"
        style={{ boxShadow: 'var(--ng-shadow-md)' }}
      >
        <div className="w-12 h-12 rounded-2xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display font-bold text-lg text-[var(--ng-text)]">
            {GUEST_LOCKED_LABEL}
          </h2>
          <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">
            Guest mode includes chat with the default model, Temp Chat, and basic Writing,
            Summarize, Translate, and Brainstorm tools. Sign in to unlock Best Response, History,
            Memory, Research, file analysis, and saved chats.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="locked-view-sign-in-btn"
            onClick={openSignInModal}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in</span>
          </button>
          <button
            type="button"
            onClick={onBackToChat}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-sm font-medium text-[var(--ng-text)] cursor-pointer"
          >
            Back to Chat
          </button>
        </div>
      </div>
    </div>
  );
}

function WorkspaceRouter({
  introOpen,
  onFinishIntro,
}: {
  introOpen: boolean;
  onFinishIntro: () => void;
}) {
  const {
    section,
    setSection,
    modelPickerOpen,
    setModelPickerOpen,
    modelGate,
    setModelGate,
    connectProviderKey,
    confirmPaidModel,
    selectModel,
    selectedProvider,
    selectedModelId,
    setGroundingSearch,
    setGroundingMaps,
  } = useWorkspace();
  const { isGuest } = useAuth();

  // Keep Guest Mode locked to the single default model and disable Search/Maps grounding
  useEffect(() => {
    if (!isGuest) return;
    if (selectedProvider !== DEFAULT_PROVIDER || selectedModelId !== DEFAULT_GEMINI_MODEL) {
      selectModel(DEFAULT_PROVIDER, DEFAULT_GEMINI_MODEL, false);
    }
    setGroundingSearch(false);
    setGroundingMaps(false);
  }, [
    isGuest,
    selectedProvider,
    selectedModelId,
    selectModel,
    setGroundingSearch,
    setGroundingMaps,
  ]);

  const sectionLockedForGuest = isGuest && isGuestSectionLocked(section);

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden">
      <BrandIntroOverlay open={introOpen} onFinish={onFinishIntro} />
      <OfflineIndicator />
      <MapsQuotaAlertBanner />
      {section === 'welcome' ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <WelcomePage />
        </div>
      ) : (
        <AppShell>
          {sectionLockedForGuest ? (
            <GuestLockedView onBackToChat={() => setSection('chat')} />
          ) : (
            <>
              {section === 'chat' && <ChatPage />}
              {section === 'model-arena' && <ModelArenaPage />}
              {section === 'study-decks' && <StudyDecksPage />}
              {section === 'canvas' && <CanvasPage />}
              {section === 'studio' && <StudioPage />}
              {section === 'maps' && <MapsPage />}
              {section === 'arena-3d' && <Arena3DPage />}
              {section === 'models' && <ModelsPage />}
              {section === 'tools' && <ToolsPage />}
              {section === 'history' && <HistoryPage />}
              {section === 'documents' && <DocumentsPage />}
              {section === 'settings' && <SettingsPage />}
              {section === 'analytics' && <AnalyticsPage />}
              {section === 'tic-tac-toe' && <TicTacToePage />}
              {section === 'how-to-use' && <HowToUsePage />}
            </>
          )}
        </AppShell>
      )}
      <ModelPickerModal
        open={!isGuest && modelPickerOpen}
        onClose={() => setModelPickerOpen(false)}
      />
      <OpenRouterConnectModal
        gate={modelGate}
        onClose={() => setModelGate(null)}
        onConnectProviderKey={connectProviderKey}
        onConfirmPaidModel={confirmPaidModel}
        onUseSuggestedModel={(m) => selectModel(m.provider, m.id, true)}
      />
      <CommandPalette />
      <SignInGate />
    </div>
  );
}

function AuthScopedWorkspace({
  introOpen,
  onFinishIntro,
}: {
  introOpen: boolean;
  onFinishIntro: () => void;
}) {
  const { user, gateUser, isSignedIn } = useAuth();
  const scopeKey = isSignedIn ? user?.uid || gateUser?.email || 'signed' : 'guest';

  return (
    <AppProvider key={scopeKey}>
      <WorkspaceRouter introOpen={introOpen} onFinishIntro={onFinishIntro} />
    </AppProvider>
  );
}

export default function App() {
  const [introOpen, setIntroOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const reducedMotion = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
    return shouldPlayBrandIntro({
      autostartParam: params.get('autostart'),
      reducedMotion,
    });
  });

  useEffect(() => {
    const handleReplay = () => setIntroOpen(true);
    window.addEventListener('nextgen-replay-brand-intro', handleReplay);
    return () => window.removeEventListener('nextgen-replay-brand-intro', handleReplay);
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ConnectivityProvider>
          <AuthProvider>
            <AuthScopedWorkspace
              introOpen={introOpen}
              onFinishIntro={() => setIntroOpen(false)}
            />
          </AuthProvider>
        </ConnectivityProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
