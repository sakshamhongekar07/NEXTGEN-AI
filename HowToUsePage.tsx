import React, { useMemo } from 'react';
import {
  ArrowRight,
  Brain,
  Code2,
  Compass,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  Lock,
  MessagesSquare,
  Palette,
  PenLine,
  Scale,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { PageContainer, PageHeader } from '../components/common/WorkspaceUI.tsx';
import { useApp, type AppSection } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useConnectivity } from '../contexts/ConnectivityContext.tsx';
import { GUEST_DAILY_MESSAGE_LIMIT } from '../utils/guestMode.ts';

type FeatureAvailabilityTone = 'ready' | 'needs-model' | 'info';

interface GuideFeatureItem {
  id: string;
  number: number;
  title: string;
  description: string;
  examplePrompt: string;
  icon: React.ComponentType<{ className?: string }>;
  targetSection: AppSection;
  actionLabel: string;
  prefillChat?: boolean;
  statusLabel: string;
  statusTone: FeatureAvailabilityTone;
}

export function HowToUsePage() {
  const { setSection, setComposerDraft, openSettingsTab, models, providers } = useApp();
  const { user, gateUser, isGuest, firebaseReady, openSignInModal } = useAuth();
  const { isOffline } = useConnectivity();

  const availableModels = useMemo(
    () => models.filter((m) => m.availability === 'ready'),
    [models]
  );
  const hasConnectedProvider = useMemo(
    () =>
      !isOffline &&
      (providers.some((p) => p.available || p.sessionConnected || p.serverConfigured) ||
        availableModels.length > 0),
    [availableModels.length, isOffline, providers]
  );
  const hasVisionModel = useMemo(
    () => !isOffline && availableModels.some((m) => m.supportsVision),
    [availableModels, isOffline]
  );
  const hasDocumentModel = useMemo(
    () => !isOffline && availableModels.some((m) => m.supportsDocuments),
    [availableModels, isOffline]
  );
  const hasMultiModelArena = useMemo(
    () => !isOffline && availableModels.length >= 2,
    [availableModels.length, isOffline]
  );

  const chatStatus: { label: string; tone: FeatureAvailabilityTone } = isOffline
    ? { label: 'Offline', tone: 'needs-model' }
    : hasConnectedProvider
      ? { label: 'Ready', tone: 'ready' }
      : { label: 'Needs a connected model', tone: 'needs-model' };

  const features: GuideFeatureItem[] = [
    {
      id: 'chat',
      number: 1,
      title: 'Chat',
      description: 'Ask questions, switch models or personas inline, and stream multi-turn answers.',
      examplePrompt:
        'Compare edge caching strategies for a global React web app in 5 bullet points.',
      icon: MessagesSquare,
      targetSection: 'chat',
      actionLabel: 'Try in Chat',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'best-response',
      number: 2,
      title: 'Best Response',
      description:
        'Run the same prompt across multiple connected models side-by-side to pick the strongest reply.',
      examplePrompt: 'Write a calm, clear apology email for a 2-hour API outage with next steps.',
      icon: Scale,
      targetSection: 'model-arena',
      actionLabel: 'Open Model Arena',
      statusLabel: isOffline
        ? 'Offline'
        : hasMultiModelArena
          ? 'Ready'
          : 'Needs 2 connected models',
      statusTone: hasMultiModelArena ? 'ready' : 'needs-model',
    },
    {
      id: 'writing',
      number: 3,
      title: 'Writing',
      description:
        'Draft articles, product updates, emails, or rewrite existing text for tone and clarity.',
      examplePrompt: 'Draft a crisp 120-word release note announcing dark and light accessible themes.',
      icon: PenLine,
      targetSection: 'chat',
      actionLabel: 'Try Writing Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'coding',
      number: 4,
      title: 'Coding',
      description:
        'Write TypeScript, explain bugs, review pull requests, or refactor functions with syntax highlighting.',
      examplePrompt: 'Write a TypeScript debounce hook for React with cleanup and unit test cases.',
      icon: Code2,
      targetSection: 'chat',
      actionLabel: 'Try Coding Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'summarize',
      number: 5,
      title: 'Summarize',
      description:
        'Condense long notes, meeting transcripts, or articles into crisp takeaways and action items.',
      examplePrompt:
        'Summarize these meeting notes into Decisions, Owners, and Open Questions.',
      icon: Sparkles,
      targetSection: 'chat',
      actionLabel: 'Try Summarize Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'translate',
      number: 6,
      title: 'Translate',
      description:
        'Translate text across languages while keeping technical terms, tone, and formatting intact.',
      examplePrompt: 'Translate into Spanish in a friendly, natural tone: "Your changes were saved."',
      icon: Languages,
      targetSection: 'chat',
      actionLabel: 'Try Translate Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'brainstorm',
      number: 7,
      title: 'Brainstorm',
      description:
        'Generate feature ideas, names, outlines, and alternative angles when starting a project.',
      examplePrompt: 'Give 6 practical onboarding checklist ideas for first-time team admins.',
      icon: Lightbulb,
      targetSection: 'chat',
      actionLabel: 'Try Brainstorm Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'research',
      number: 8,
      title: 'Research',
      description:
        'Turn on Web Search or Maps inside the + menu to ground replies in current web sources.',
      examplePrompt:
        'Search recent Web Speech API mobile Safari support notes and summarize caveats.',
      icon: Compass,
      targetSection: 'chat',
      actionLabel: 'Try Research Prompt',
      prefillChat: true,
      statusLabel: chatStatus.label,
      statusTone: chatStatus.tone,
    },
    {
      id: 'image-understanding',
      number: 9,
      title: 'Image understanding',
      description:
        'Attach screenshots or photos from the + menu to inspect UI, extract text, or explain diagrams.',
      examplePrompt:
        'Attach an image via + and ask: "List any layout overlaps or low-contrast text here."',
      icon: ImageIcon,
      targetSection: 'chat',
      actionLabel: 'Open Chat Composer',
      prefillChat: true,
      statusLabel: isOffline ? 'Offline' : hasVisionModel ? 'Ready' : 'Needs a vision model',
      statusTone: hasVisionModel ? 'ready' : 'needs-model',
    },
    {
      id: 'document-analysis',
      number: 10,
      title: 'Document analysis',
      description:
        'Upload PDF, TXT, or Markdown files up to 10 MB to extract sections, figures, and summaries.',
      examplePrompt:
        'Attach a PDF via + and ask: "Extract the timeline and key deliverables from this file."',
      icon: FileText,
      targetSection: 'chat',
      actionLabel: 'Open Chat Composer',
      prefillChat: true,
      statusLabel: isOffline
        ? 'Offline'
        : hasDocumentModel
          ? 'Ready'
          : 'Needs a connected model',
      statusTone: hasDocumentModel ? 'ready' : 'needs-model',
    },
    {
      id: 'history-memory',
      number: 11,
      title: 'History and memory',
      description:
        'Search, pin, rename, export, or continue past chats, and store safe preferences in Memory.',
      examplePrompt:
        'Remember this: I prefer concise TypeScript answers without extra boilerplate.',
      icon: History,
      targetSection: 'history',
      actionLabel: 'Open Chat History',
      statusLabel: isGuest ? 'Sign in to unlock' : 'Ready',
      statusTone: isGuest ? 'info' : 'ready',
    },
    {
      id: 'themes',
      number: 12,
      title: 'Themes',
      description:
        'Preview and switch between Midnight, Aurora, Sunrise, and Light with WCAG AA contrast.',
      examplePrompt:
        'Settings > Appearance > choose Midnight, Aurora, Sunrise, or Light and click Apply.',
      icon: Palette,
      targetSection: 'settings',
      actionLabel: 'Choose Theme',
      statusLabel: 'Ready',
      statusTone: 'ready',
    },
    {
      id: 'guest-mode',
      number: 13,
      title: 'Guest mode',
      description: `Try NEXTGEN AI without signing in using the default model, Temp Chat, and basic Writing, Summarize, Translate, and Brainstorm tools. Guests have a ${GUEST_DAILY_MESSAGE_LIMIT}-message daily limit and guest chats are not saved to History.`,
      examplePrompt:
        'Try asking a quick question in Chat — sign in anytime to save history and unlock all tools.',
      icon: UserCheck,
      targetSection: 'chat',
      actionLabel: 'Try Guest Chat',
      statusLabel: isGuest ? 'Active now' : 'Available signed out',
      statusTone: 'info',
    },
    {
      id: 'sign-in',
      number: 14,
      title: 'Sign-in & Google sign-in',
      description:
        'Sign in with Continue with Google or email and password to unlock Best Response, Research, file analysis, saved history, Memory, and exports. Sign out anytime from the sidebar or Settings.',
      examplePrompt:
        'Click Sign in in the sidebar or header, then choose Continue with Google or email sign-in.',
      icon: Lock,
      targetSection: 'settings',
      actionLabel: isGuest ? 'Sign in now' : 'Account Settings',
      statusLabel: user
        ? 'Signed in with Google'
        : gateUser
          ? 'Signed in (Session)'
          : firebaseReady
            ? 'Ready'
            : 'Setup needed',
      statusTone: user || gateUser || firebaseReady ? 'ready' : 'needs-model',
    },
  ];

  const totalCount = features.length;

  const handleFeatureAction = (item: GuideFeatureItem) => {
    if (item.prefillChat) {
      setComposerDraft(item.examplePrompt);
      setSection('chat');
      return;
    }
    if (item.id === 'themes') {
      openSettingsTab('appearance');
      return;
    }
    if (item.id === 'sign-in') {
      if (isGuest) {
        openSignInModal();
      } else {
        openSettingsTab('account');
      }
      return;
    }
    setSection(item.targetSection);
  };

  return (
    <PageContainer maxWidth="max-w-5xl">
      <PageHeader
        eyebrow="Feature Reference"
        title="How to Use NEXTGEN AI"
        description={`Explore all ${totalCount} workspace capabilities, Guest mode limits, Google sign-in status, and sample prompts.`}
        icon={<ShieldCheck className="w-4 h-4" />}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {features.map((item) => {
          const Icon = item.icon;
          const badgeClass =
            item.statusTone === 'ready'
              ? 'bg-[var(--ng-success-soft)] text-[var(--ng-success)] border-[var(--ng-success)]/30'
              : item.statusTone === 'needs-model'
                ? 'bg-[var(--ng-warning-soft)] text-[var(--ng-warning)] border-[var(--ng-warning)]/30'
                : 'bg-[var(--ng-accent-soft)] text-[var(--ng-cyan)] border-[var(--ng-border-strong)]';

          return (
            <article
              key={item.id}
              data-testid={`how-to-card-${item.id}`}
              className="rounded-2xl ng-card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[var(--ng-text-soft)]">
                        {item.number} of {totalCount}
                      </span>
                      <h2 className="font-display font-bold text-base text-[var(--ng-text)] truncate">
                        {item.title}
                      </h2>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${badgeClass}`}
                  >
                    {item.statusLabel}
                  </span>
                </div>

                <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">
                  {item.description}
                </p>

                <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] px-3 py-2.5">
                  <p className="text-[11px] font-semibold text-[var(--ng-text-soft)] mb-1">
                    Example
                  </p>
                  <p className="text-xs text-[var(--ng-text)] leading-relaxed">
                    {item.examplePrompt}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleFeatureAction(item)}
                  className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-cyan)] cursor-pointer transition-colors"
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {item.id === 'history-memory' && (
                  <button
                    type="button"
                    onClick={() => openSettingsTab('memory')}
                    className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-xl text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer"
                  >
                    <Brain className="w-3.5 h-3.5" />
                    <span>Memory settings</span>
                  </button>
                )}
                {item.id === 'research' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-soft)]">
                    <Globe className="w-3.5 h-3.5" />
                    <span>+ menu toggle</span>
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </PageContainer>
  );
}
