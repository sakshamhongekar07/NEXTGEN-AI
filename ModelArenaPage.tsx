import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Scale,
  Send,
  Square,
  Trash2,
  Trophy,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer.tsx';
import { NextgenEnergyOrb } from '../components/common/NextgenEnergyOrb.tsx';
import {
  InlineBanner,
  PageContainer,
  PageHeader,
  SectionCard,
} from '../components/common/WorkspaceUI.tsx';
import { useWorkspace } from '../contexts/AppContext.tsx';
import { useConnectivity } from '../contexts/ConnectivityContext.tsx';
import { streamChatCompletion } from '../services/apiClient.ts';
import { estimateTokenCount, recordRequestTelemetry } from '../services/telemetryService.ts';
import type { AIModel, ArenaComparisonRecord, ProviderId } from '../shared/chatTypes.ts';
import { classifyConnectivityError } from '../utils/networkLogic.ts';

interface ArenaPaneState {
  text: string;
  resolvedModelId?: string;
  streaming: boolean;
  error: string | null;
  elapsedMs: number;
  startedAt: number | null;
  aborted: boolean;
}

const INITIAL_PANE: ArenaPaneState = {
  text: '',
  streaming: false,
  error: null,
  elapsedMs: 0,
  startedAt: null,
  aborted: false,
};

function makeModelKey(provider: ProviderId, modelId: string): string {
  return `${provider}::${modelId}`;
}

function parseModelKey(key: string): { provider: ProviderId; modelId: string } {
  const idx = key.indexOf('::');
  if (idx < 0) return { provider: 'gemini', modelId: key };
  return {
    provider: key.slice(0, idx) as ProviderId,
    modelId: key.slice(idx + 2),
  };
}

export function ModelArenaPage() {
  const {
    models,
    providers,
    selectedProvider,
    selectedModelId,
    activePersona,
    arenaHistory,
    recordArenaComparison,
    clearArenaHistory,
    promoteArenaResponse,
    openSettingsTab,
    addToast,
  } = useWorkspace();
  const { isOffline, reportRequestFailure } = useConnectivity();

  const readyModels = useMemo(
    () =>
      models.filter(
        (m) =>
          m.availability === 'ready' &&
          providers.some((p) => p.id === m.provider && p.available)
      ),
    [models, providers]
  );

  const selectableModels = readyModels.length > 0 ? readyModels : models;

  const [leftKey, setLeftKey] = useState<string>(() =>
    makeModelKey(selectedProvider, selectedModelId)
  );
  const [rightKey, setRightKey] = useState<string>(() => {
    const second =
      selectableModels.find((m) => makeModelKey(m.provider, m.id) !== makeModelKey(selectedProvider, selectedModelId)) ||
      selectableModels[0];
    return second ? makeModelKey(second.provider, second.id) : makeModelKey('gemini', 'gemini-3-flash');
  });

  useEffect(() => {
    if (selectableModels.length === 0) return;
    if (!selectableModels.some((m) => makeModelKey(m.provider, m.id) === leftKey)) {
      setLeftKey(makeModelKey(selectableModels[0].provider, selectableModels[0].id));
    }
    if (!selectableModels.some((m) => makeModelKey(m.provider, m.id) === rightKey)) {
      const alt = selectableModels[1] || selectableModels[0];
      setRightKey(makeModelKey(alt.provider, alt.id));
    }
  }, [selectableModels, leftKey, rightKey]);

  const leftModel = useMemo<AIModel | undefined>(() => {
    const parsed = parseModelKey(leftKey);
    return selectableModels.find((m) => m.provider === parsed.provider && m.id === parsed.modelId);
  }, [selectableModels, leftKey]);

  const rightModel = useMemo<AIModel | undefined>(() => {
    const parsed = parseModelKey(rightKey);
    return selectableModels.find((m) => m.provider === parsed.provider && m.id === parsed.modelId);
  }, [selectableModels, rightKey]);

  const [blindMode, setBlindMode] = useState(false);
  const [promptInput, setPromptInput] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [leftPane, setLeftPane] = useState<ArenaPaneState>(INITIAL_PANE);
  const [rightPane, setRightPane] = useState<ArenaPaneState>(INITIAL_PANE);
  const [voteSubmitted, setVoteSubmitted] = useState<ArenaComparisonRecord['winner'] | null>(null);
  const [copiedSide, setCopiedSide] = useState<'left' | 'right' | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const leftAbortRef = useRef<AbortController | null>(null);
  const rightAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      leftAbortRef.current?.abort();
      rightAbortRef.current?.abort();
    };
  }, []);

  // Update elapsed timers smoothly while either side is actively streaming
  const anyStreaming = leftPane.streaming || rightPane.streaming;
  useEffect(() => {
    if (!anyStreaming) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLeftPane((prev) =>
        prev.streaming && prev.startedAt ? { ...prev, elapsedMs: now - prev.startedAt } : prev
      );
      setRightPane((prev) =>
        prev.streaming && prev.startedAt ? { ...prev, elapsedMs: now - prev.startedAt } : prev
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [anyStreaming]);

  const hasReadyProvider = providers.some((p) => p.available);

  const stopSide = (side: 'left' | 'right') => {
    if (side === 'left') {
      leftAbortRef.current?.abort();
      leftAbortRef.current = null;
      setLeftPane((prev) => ({
        ...prev,
        streaming: false,
        aborted: true,
        elapsedMs: prev.startedAt ? Date.now() - prev.startedAt : prev.elapsedMs,
      }));
    } else {
      rightAbortRef.current?.abort();
      rightAbortRef.current = null;
      setRightPane((prev) => ({
        ...prev,
        streaming: false,
        aborted: true,
        elapsedMs: prev.startedAt ? Date.now() - prev.startedAt : prev.elapsedMs,
      }));
    }
  };

  const stopBoth = () => {
    stopSide('left');
    stopSide('right');
  };

  const runSide = async (
    side: 'left' | 'right',
    model: AIModel,
    promptText: string,
    systemPrompt?: string
  ) => {
    const controller = new AbortController();
    if (side === 'left') {
      leftAbortRef.current?.abort();
      leftAbortRef.current = controller;
    } else {
      rightAbortRef.current?.abort();
      rightAbortRef.current = controller;
    }

    const setter = side === 'left' ? setLeftPane : setRightPane;
    const startedAt = Date.now();
    setter({
      text: '',
      resolvedModelId: undefined,
      streaming: true,
      error: null,
      elapsedMs: 0,
      startedAt,
      aborted: false,
    });

    let accumulated = '';
    let resolvedId: string | undefined;
    let errMsg: string | null = null;

    try {
      await streamChatCompletion(
        {
          provider: model.provider,
          modelId: model.id,
          toolId: 'chat',
          rolePreset: 'general',
          systemPrompt,
          messages: [{ role: 'user', content: promptText }],
        },
        {
          onMeta: (meta) => {
            if (meta.resolvedModelId) {
              resolvedId = meta.resolvedModelId;
              setter((prev) => ({ ...prev, resolvedModelId: resolvedId }));
            }
          },
          onDelta: (delta) => {
            accumulated += delta;
            setter((prev) => ({
              ...prev,
              text: accumulated,
              elapsedMs: Date.now() - startedAt,
            }));
          },
          onDone: (fullText, meta) => {
            accumulated = fullText || accumulated;
            if (meta?.resolvedModelId) resolvedId = meta.resolvedModelId;
            setter((prev) => ({
              ...prev,
              text: accumulated,
              resolvedModelId: resolvedId || prev.resolvedModelId,
              streaming: false,
              elapsedMs: Date.now() - startedAt,
            }));
          },
          onError: (msg) => {
            errMsg = msg;
            setter((prev) => ({
              ...prev,
              error: msg,
              streaming: false,
              elapsedMs: Date.now() - startedAt,
            }));
          },
        },
        controller.signal
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        const classified = classifyConnectivityError(err);
        if (classified.isConnectivityIssue) {
          reportRequestFailure(err);
        }
        errMsg = classified.message;
        setter((prev) => ({
          ...prev,
          error: classified.message,
          streaming: false,
          elapsedMs: Date.now() - startedAt,
        }));
      }
    } finally {
      if (side === 'left' && leftAbortRef.current === controller) leftAbortRef.current = null;
      if (side === 'right' && rightAbortRef.current === controller) rightAbortRef.current = null;
      setter((prev) => ({
        ...prev,
        streaming: false,
        elapsedMs: Date.now() - startedAt,
      }));
    }

    const promptTokens = estimateTokenCount(promptText);
    const completionTokens = estimateTokenCount(accumulated);
    recordRequestTelemetry({
      conversationId: `arena-${side}`,
      conversationTitle: `Model Arena (${model.name})`,
      provider: model.provider,
      modelId: resolvedId || model.id,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      durationMs: Math.max(100, Date.now() - startedAt),
      status: errMsg ? 'error' : 'success',
    });
  };

  const handleCompare = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed || anyStreaming) return;
    if (isOffline) {
      addToast('error', 'Connect to the internet to run live side-by-side comparisons.');
      return;
    }
    if (!leftModel || !rightModel) {
      addToast('error', 'Select both Left and Right models first.');
      return;
    }
    const leftAvail = providers.some((p) => p.id === leftModel.provider && p.available);
    const rightAvail = providers.some((p) => p.id === rightModel.provider && p.available);
    if (!leftAvail || !rightAvail) {
      addToast('error', 'Connect a valid API key in Settings for the selected model providers.');
      return;
    }

    setLastPrompt(trimmed);
    setVoteSubmitted(null);
    const sysPrompt = activePersona
      ? `[Active AI Persona: ${activePersona.name}]\n${activePersona.instructions}`
      : undefined;

    void Promise.all([
      runSide('left', leftModel, trimmed, sysPrompt),
      runSide('right', rightModel, trimmed, sysPrompt),
    ]);
  };

  const handleVote = (winner: ArenaComparisonRecord['winner']) => {
    if (!leftModel || !rightModel || !lastPrompt) return;
    setVoteSubmitted(winner);
    recordArenaComparison({
      prompt: lastPrompt,
      leftModelId: leftPane.resolvedModelId || leftModel.id,
      leftProvider: leftModel.provider,
      rightModelId: rightPane.resolvedModelId || rightModel.id,
      rightProvider: rightModel.provider,
      winner,
      blindMode,
    });
    const label =
      winner === 'tie'
        ? 'Recorded Tie vote'
        : winner === 'left'
          ? `Voted for ${leftModel.name}`
          : `Voted for ${rightModel.name}`;
    addToast('success', `${label}.`);
  };

  const handlePromote = async (side: 'left' | 'right') => {
    const model = side === 'left' ? leftModel : rightModel;
    const pane = side === 'left' ? leftPane : rightPane;
    if (!model || !pane.text.trim() || !lastPrompt) return;
    await promoteArenaResponse({
      prompt: lastPrompt,
      responseText: pane.text,
      provider: model.provider,
      modelId: pane.resolvedModelId || model.id,
    });
  };

  const handleCopy = async (side: 'left' | 'right', text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSide(side);
      window.setTimeout(() => setCopiedSide(null), 1500);
    } catch {
      addToast('error', 'Clipboard copy was blocked by browser permissions.');
    }
  };

  const identitiesHidden = blindMode && voteSubmitted === null && anyStreaming === false
    ? Boolean(lastPrompt)
    : blindMode && voteSubmitted === null;

  const canVote =
    Boolean(lastPrompt) &&
    !anyStreaming &&
    (Boolean(leftPane.text.trim()) || Boolean(rightPane.text.trim()));

  const renderPane = (side: 'left' | 'right', model: AIModel | undefined, pane: ArenaPaneState) => {
    const isWinner =
      (voteSubmitted === 'left' && side === 'left') ||
      (voteSubmitted === 'right' && side === 'right');
    const titleLabel = identitiesHidden
      ? side === 'left'
        ? 'Contender A'
        : 'Contender B'
      : model?.name || (side === 'left' ? 'Left Model' : 'Right Model');

    const tokens = estimateTokenCount(pane.text);

    return (
      <div
        data-testid={`arena-pane-${side}`}
        className={`rounded-2xl border bg-[var(--ng-surface)] flex flex-col min-h-[340px] max-h-[62vh] overflow-hidden transition-colors ${
          isWinner
            ? 'border-[var(--ng-cyan)] ring-1 ring-[var(--ng-cyan)]/35'
            : 'border-[var(--ng-border)]'
        }`}
      >
        <div className="px-4 py-3 border-b border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display font-semibold text-sm text-[var(--ng-text)] truncate">
                {titleLabel}
              </span>
              {isWinner && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ng-cyan)] whitespace-nowrap shrink-0">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Winner</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--ng-text-soft)] font-mono tabular-nums truncate">
              {identitiesHidden
                ? 'Model identity hidden until you vote'
                : `${model?.provider === 'gemini' ? 'Gemini' : 'OpenRouter'} · ${pane.resolvedModelId || model?.id || ''}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-muted)]">
              {(pane.elapsedMs / 1000).toFixed(1)}s · {tokens} tok
            </span>

            {pane.streaming && (
              <button
                type="button"
                onClick={() => stopSide(side)}
                aria-label={`Stop ${side} model`}
                className="px-2.5 py-1 rounded-lg border border-[var(--ng-danger)]/45 bg-[var(--ng-danger-soft)] text-[11px] font-semibold text-[var(--ng-danger)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            )}

            {pane.text.trim() && !pane.streaming && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopy(side, pane.text)}
                  aria-label={`Copy ${side} response`}
                  className="p-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer"
                >
                  {copiedSide === side ? (
                    <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handlePromote(side)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] hover:bg-[var(--ng-accent)] hover:text-[var(--ng-accent-fg)] text-[11px] font-semibold text-[var(--ng-text)] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Promote to Chat</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto ng-scrollbar p-4">
          {pane.streaming && !pane.text && (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center gap-3 text-center">
              <NextgenEnergyOrb size={44} mode="thinking" label={`Streaming ${titleLabel}`} />
              <p className="text-xs text-[var(--ng-text-muted)]">
                Generating {titleLabel} response...
              </p>
            </div>
          )}

          {pane.error && (
            <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-3 text-xs text-[var(--ng-text)]">
              {pane.error}
            </div>
          )}

          {pane.text ? (
            <MarkdownRenderer content={pane.text} />
          ) : (
            !pane.streaming &&
            !pane.error && (
              <div className="h-full min-h-[180px] flex items-center justify-center text-xs text-[var(--ng-text-soft)] text-center px-4">
                Enter a prompt below to run {titleLabel} side by side.
              </div>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <PageContainer maxWidth="max-w-7xl">
      <PageHeader
        eyebrow="Side-by-Side Evaluation"
        title="Model Arena"
        description="Stream two AI models on the exact same prompt, inspect speed and quality in parallel, optionally hide identities in Blind Mode, and promote the winning answer into Chat."
        icon={<Scale className="w-5 h-5" />}
        actions={
          <button
            type="button"
            onClick={() => setBlindMode((prev) => !prev)}
            aria-pressed={blindMode}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              blindMode
                ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-text)]'
                : 'border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text-muted)]'
            }`}
          >
            {blindMode ? (
              <EyeOff className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[var(--ng-text-soft)]" />
            )}
            <span>{blindMode ? 'Blind Mode ON' : 'Blind Mode'}</span>
          </button>
        }
      />

      {isOffline && (
        <InlineBanner
          tone="warning"
          title="Offline Mode"
          message="Live Model Arena comparisons require an internet connection. Your past comparison votes remain saved below."
        />
      )}

      {!isOffline && !hasReadyProvider && (
        <InlineBanner
          tone="info"
          title="Connect an AI Provider"
          message="Add a Gemini or OpenRouter API key in Settings to stream live model comparisons."
          action={
            <button
              type="button"
              onClick={() => openSettingsTab('providers')}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Providers
            </button>
          }
        />
      )}

      {/* Dual Model Selector Bar */}
      <SectionCard className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ng-text-muted)]">
              Left Contender {blindMode && voteSubmitted === null ? '(Hidden during blind run)' : ''}
            </span>
            <select
              aria-label="Left contender model"
              value={leftKey}
              disabled={anyStreaming}
              onChange={(e) => setLeftKey(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)] disabled:opacity-55"
            >
              {selectableModels.map((m) => (
                <option key={`l-${m.provider}-${m.id}`} value={makeModelKey(m.provider, m.id)}>
                  {m.name} ({m.provider === 'gemini' ? 'Gemini' : 'OpenRouter'})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ng-text-muted)]">
              Right Contender {blindMode && voteSubmitted === null ? '(Hidden during blind run)' : ''}
            </span>
            <select
              aria-label="Right contender model"
              value={rightKey}
              disabled={anyStreaming}
              onChange={(e) => setRightKey(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)] disabled:opacity-55"
            >
              {selectableModels.map((m) => (
                <option key={`r-${m.provider}-${m.id}`} value={makeModelKey(m.provider, m.id)}>
                  {m.name} ({m.provider === 'gemini' ? 'Gemini' : 'OpenRouter'})
                </option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>

      {/* Side-by-side Response Panes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {renderPane('left', leftModel, leftPane)}
        {renderPane('right', rightModel, rightPane)}
      </div>

      {/* Voting Bar */}
      {canVote && (
        <SectionCard className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-[var(--ng-text-muted)]">
            {voteSubmitted
              ? 'Vote recorded. Identities are revealed above and you can promote either answer to Chat.'
              : 'Which model produced the stronger answer?'}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleVote('left')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                voteSubmitted === 'left'
                  ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-text)]'
                  : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
              }`}
            >
              Prefer Left
            </button>
            <button
              type="button"
              onClick={() => handleVote('tie')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                voteSubmitted === 'tie'
                  ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-text)]'
                  : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
              }`}
            >
              Tie
            </button>
            <button
              type="button"
              onClick={() => handleVote('right')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                voteSubmitted === 'right'
                  ? 'border-[var(--ng-cyan)] bg-[var(--ng-cyan-soft)] text-[var(--ng-text)]'
                  : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
              }`}
            >
              Prefer Right
            </button>
          </div>
        </SectionCard>
      )}

      {/* Shared Arena Prompt Composer */}
      <form
        onSubmit={handleCompare}
        className="rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ng-text-soft)]">
          <span>
            {activePersona
              ? `Using Persona: ${activePersona.name}`
              : 'Prompt both models simultaneously'}
          </span>
          <span className="font-mono tabular-nums">{promptInput.length} chars</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <textarea
            rows={2}
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleCompare(e);
              }
            }}
            placeholder="Ask both models to write code, solve a reasoning puzzle, or draft copy..."
            aria-label="Arena comparison prompt"
            className="flex-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)] resize-none"
          />
          <div className="flex items-end gap-2 shrink-0">
            {anyStreaming ? (
              <button
                type="button"
                onClick={stopBoth}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--ng-danger)] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Both</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!promptInput.trim() || isOffline}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Run Comparison</span>
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Recent Arena Vote History */}
      {arenaHistory.length > 0 && (
        <SectionCard className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((o) => !o)}
              className="text-left font-display font-semibold text-sm text-[var(--ng-text)] hover:text-[var(--ng-cyan)] cursor-pointer"
            >
              Recent Arena Votes ({arenaHistory.length}) {historyOpen ? '▾' : '▸'}
            </button>
            <button
              type="button"
              onClick={clearArenaHistory}
              className="inline-flex items-center gap-1 text-xs text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>

          {historyOpen && (
            <div className="divide-y divide-[var(--ng-border)]">
              {arenaHistory.slice(0, 12).map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-[var(--ng-text)] truncate">{item.prompt}</p>
                    <p className="text-[11px] text-[var(--ng-text-soft)] font-mono tabular-nums">
                      {item.leftModelId} vs {item.rightModelId} ·{' '}
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--ng-cyan)] whitespace-nowrap shrink-0">
                    {item.winner === 'tie'
                      ? 'Tie'
                      : item.winner === 'left'
                        ? `Winner: ${item.leftModelId}`
                        : `Winner: ${item.rightModelId}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}
    </PageContainer>
  );
}
