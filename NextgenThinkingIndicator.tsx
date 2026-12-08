import { memo, useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  CheckCheck,
  ChevronDown,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  Square,
} from 'lucide-react';
import type {
  ActivityStep,
  ActivityStepKind,
  LiveActivityState,
} from '../../shared/chatTypes.ts';
import {
  getCurrentActivitySummary,
  mapPhaseToOrbMode,
} from '../../utils/chatActivityLogic.ts';
import { NextgenEnergyOrb } from './NextgenEnergyOrb.tsx';

function StepDomainIcon({ kind, className = 'w-3.5 h-3.5' }: { kind: ActivityStepKind; className?: string }) {
  switch (kind) {
    case 'reading-files':
    case 'analyzing-documents':
      return <FileText className={className} />;
    case 'understanding-image':
      return <ImageIcon className={className} />;
    case 'writing-code':
      return <Code2 className={className} />;
    case 'searching':
    case 'gathering':
      return <Globe className={className} />;
    case 'checking-results':
      return <CheckCheck className={className} />;
    case 'thinking':
    case 'preparing-answer':
      return <Brain className={className} />;
    case 'generating':
      return <MessageSquareText className={className} />;
    case 'understanding':
    default:
      return <Sparkles className={className} />;
  }
}

function StepStatusBadge({ status }: { status: ActivityStep['status'] }) {
  if (status === 'completed') {
    return (
      <span
        aria-label="Completed"
        className="w-4 h-4 rounded-full bg-[var(--ng-success-soft)] text-[var(--ng-success)] inline-flex items-center justify-center shrink-0"
      >
        <Check className="w-2.5 h-2.5 stroke-[2.6]" />
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span
        aria-label="In progress"
        className="w-4 h-4 rounded-full bg-[var(--ng-cyan-soft)] inline-flex items-center justify-center shrink-0"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--ng-cyan)] ng-activity-dot" />
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span
        aria-label="Stopped"
        className="w-4 h-4 rounded-full bg-[var(--ng-warning-soft)] text-[var(--ng-warning)] inline-flex items-center justify-center shrink-0"
      >
        <Square className="w-2 h-2 fill-current" />
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span
        aria-label="Failed"
        className="w-4 h-4 rounded-full bg-[var(--ng-danger-soft)] text-[var(--ng-danger)] inline-flex items-center justify-center shrink-0"
      >
        <AlertCircle className="w-2.5 h-2.5" />
      </span>
    );
  }
  return (
    <span
      aria-label="Pending"
      className="w-4 h-4 rounded-full border border-[var(--ng-border)] inline-flex items-center justify-center shrink-0"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--ng-text-soft)]/50" />
    </span>
  );
}

export const StreamingWaveIndicator = memo(function StreamingWaveIndicator({
  label = 'Generating response...',
}: {
  label?: string;
}) {
  return (
    <div
      data-testid="nextgen-streaming-indicator"
      className="inline-flex items-center gap-2 text-xs text-[var(--ng-cyan)]"
    >
      <span
        aria-hidden="true"
        className="inline-flex items-end gap-[2px] h-3.5 px-0.5"
      >
        <span
          className="w-[2.5px] h-3 rounded-full bg-[var(--ng-cyan)] ng-stream-bar"
          style={{ animationDelay: '0ms' }}
        />
        <span
          className="w-[2.5px] h-3.5 rounded-full bg-[var(--ng-accent)] ng-stream-bar"
          style={{ animationDelay: '180ms' }}
        />
        <span
          className="w-[2.5px] h-2.5 rounded-full bg-[var(--ng-cyan)] ng-stream-bar"
          style={{ animationDelay: '360ms' }}
        />
      </span>
      <span className="font-medium">{label}</span>
    </div>
  );
});

function formatElapsed(startedAt: number, endedAt?: number, nowMs?: number): string {
  const end = endedAt ?? nowMs ?? startedAt;
  const seconds = Math.max(0.1, (end - startedAt) / 1000);
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  return `${Math.round(seconds)}s`;
}

export const LiveActivityPanel = memo(function LiveActivityPanel({
  activity,
  hasContent,
  hideInlineRetry = false,
  onStop,
  onRetry,
  onRetryConnection,
  isOffline = false,
  checkingConnection = false,
}: {
  activity: LiveActivityState;
  hasContent: boolean;
  hideInlineRetry?: boolean;
  onStop?: () => void;
  onRetry?: () => void;
  onRetryConnection?: () => void;
  isOffline?: boolean;
  checkingConnection?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const summary = getCurrentActivitySummary(activity);
  const orbMode = mapPhaseToOrbMode(activity.phase);
  const showCenteredThinkingHero =
    !hasContent && (activity.phase === 'preparing' || activity.phase === 'thinking');

  useEffect(() => {
    if (!summary.isProcessing) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [summary.isProcessing]);

  const elapsedLabel = formatElapsed(activity.startedAt, activity.endedAt, nowMs);
  const visibleSteps = activity.steps;

  const timelineId = `activity-timeline-${activity.messageId || 'active'}`;

  if (showCenteredThinkingHero) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="live-activity-panel"
        data-activity-phase={activity.phase}
        className="rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)]/80 px-4 py-5 space-y-3.5 transition-colors"
      >
        <div className="flex flex-col items-center justify-center text-center gap-3">
          <NextgenEnergyOrb
            size={60}
            mode={orbMode}
            subtle={expanded}
            label={`NEXTGEN is ${activity.phase === 'preparing' ? 'preparing' : 'thinking'}`}
          />

          <div className="space-y-1 max-w-md">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[var(--ng-text)]">
                {summary.label}
              </span>
              {activity.modelLabel && (
                <span className="text-[11px] font-mono text-[var(--ng-text-soft)]">
                  · {activity.modelLabel}
                </span>
              )}
              <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)]">
                · {elapsedLabel}
              </span>
            </div>
            {summary.detail && (
              <p className="text-xs text-[var(--ng-cyan)] truncate max-w-xs sm:max-w-md mx-auto">
                {summary.detail}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-controls={timelineId}
              data-testid="live-activity-toggle"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[11px] font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] transition-colors cursor-pointer"
            >
              <span>{expanded ? 'Hide steps' : 'View activity'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  expanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {onStop && (
              <button
                type="button"
                onClick={onStop}
                data-testid="live-activity-stop"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] hover:bg-[var(--ng-danger)]/25 text-xs font-medium text-[var(--ng-text)] cursor-pointer transition-colors"
              >
                <Square className="w-3 h-3 fill-current text-[var(--ng-danger)]" />
                <span>Stop</span>
              </button>
            )}
          </div>
        </div>

        <div
          id={timelineId}
          className="ng-accordion"
          data-open={expanded ? 'true' : 'false'}
          data-testid="live-activity-timeline"
        >
          <div className="ng-accordion-inner">
            <ol className="pt-2.5 border-t border-[var(--ng-border)]/70 space-y-2 text-left max-w-lg mx-auto">
              {visibleSteps.map((step, idx) => (
                <li
                  key={`${step.id || step.kind}-${idx}`}
                  data-step-kind={step.kind}
                  data-step-status={step.status}
                  className="flex items-start gap-2.5 text-xs"
                >
                  <StepStatusBadge status={step.status} />
                  <div className="min-w-0 flex-1 flex items-start gap-1.5">
                    <StepDomainIcon
                      kind={step.kind}
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        step.status === 'active'
                          ? 'text-[var(--ng-cyan)]'
                          : step.status === 'completed'
                            ? 'text-[var(--ng-text-muted)]'
                            : 'text-[var(--ng-text-soft)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <span
                        className={`font-medium ${
                          step.status === 'pending'
                            ? 'text-[var(--ng-text-soft)]'
                            : 'text-[var(--ng-text)]'
                        }`}
                      >
                        {step.title}
                      </span>
                      {step.detail && (
                        <p className="text-[11px] text-[var(--ng-text-soft)] truncate">
                          {step.detail}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    );
  }

  // Compact coordinated activity bar (during streaming, completed, stopped, or error)
  const borderClass =
    activity.phase === 'error'
      ? 'border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)]/50'
      : activity.phase === 'stopped'
        ? 'border-[var(--ng-warning)]/35 bg-[var(--ng-bg-elevated)]/70'
        : activity.phase === 'generating'
          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)]/85'
          : 'border-[var(--ng-border)]/80 bg-[var(--ng-bg-elevated)]/60';

  const headerDetail =
    activity.phase === 'error' && hideInlineRetry ? undefined : summary.detail;

  return (
    <div
      data-testid="live-activity-panel"
      data-activity-phase={activity.phase}
      className={`rounded-xl border px-3 py-2 mb-3 transition-colors ${borderClass}`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={timelineId}
          data-testid="live-activity-toggle"
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <NextgenEnergyOrb
            size={22}
            mode={orbMode}
            subtle={expanded}
          />
          <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--ng-text)] truncate">
              {summary.label}
            </span>
            {activity.phase === 'generating' && (
              <span
                aria-hidden="true"
                className="inline-flex items-end gap-[2px] h-3"
              >
                <span className="w-[2px] h-2.5 rounded-full bg-[var(--ng-cyan)] ng-stream-bar" />
                <span
                  className="w-[2px] h-3 rounded-full bg-[var(--ng-accent)] ng-stream-bar"
                  style={{ animationDelay: '160ms' }}
                />
                <span
                  className="w-[2px] h-2 rounded-full bg-[var(--ng-cyan)] ng-stream-bar"
                  style={{ animationDelay: '320ms' }}
                />
              </span>
            )}
            {headerDetail && (
              <span className="text-[11px] text-[var(--ng-text-soft)] truncate max-w-[260px]">
                · {headerDetail}
              </span>
            )}
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)] shrink-0">
            {elapsedLabel}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[var(--ng-text-soft)] group-hover:text-[var(--ng-text)] shrink-0 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {summary.isProcessing && onStop && (
          <button
            type="button"
            onClick={onStop}
            data-testid="live-activity-stop"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] hover:bg-[var(--ng-danger)]/25 text-[11px] font-medium text-[var(--ng-text)] cursor-pointer shrink-0 transition-colors"
          >
            <Square className="w-2.5 h-2.5 fill-current text-[var(--ng-danger)]" />
            <span>Stop</span>
          </button>
        )}

        {!hideInlineRetry && activity.phase === 'error' && (isOffline ? onRetryConnection : onRetry) && (
          <button
            type="button"
            disabled={checkingConnection}
            onClick={isOffline ? onRetryConnection : onRetry}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-2.5 h-2.5 ${checkingConnection ? 'animate-spin' : ''}`} />
            <span>{isOffline ? 'Retry Connection' : 'Retry'}</span>
          </button>
        )}
      </div>

      <div
        id={timelineId}
        className="ng-accordion"
        data-open={expanded ? 'true' : 'false'}
        data-testid="live-activity-timeline"
      >
        <div className="ng-accordion-inner">
          <ol className="mt-2 pt-2 border-t border-[var(--ng-border)]/60 space-y-1.5">
            {visibleSteps.map((step, idx) => (
              <li
                key={`${step.id || step.kind}-${idx}`}
                data-step-kind={step.kind}
                data-step-status={step.status}
                className="flex items-start gap-2 text-xs"
              >
                <StepStatusBadge status={step.status} />
                <StepDomainIcon
                  kind={step.kind}
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    step.status === 'active'
                      ? 'text-[var(--ng-cyan)]'
                      : step.status === 'failed'
                        ? 'text-[var(--ng-danger)]'
                        : step.status === 'cancelled'
                          ? 'text-[var(--ng-warning)]'
                          : 'text-[var(--ng-text-soft)]'
                  }`}
                />
                <div className="min-w-0 flex-1 flex items-baseline justify-between gap-2 flex-wrap">
                  <span
                    className={`font-medium ${
                      step.status === 'failed'
                        ? 'text-[var(--ng-danger)]'
                        : step.status === 'cancelled'
                          ? 'text-[var(--ng-text-muted)]'
                          : 'text-[var(--ng-text)]'
                    }`}
                  >
                    {step.title}
                  </span>
                  <span className="text-[10px] uppercase tracking-wide font-semibold text-[var(--ng-text-soft)]">
                    {step.status === 'cancelled'
                      ? 'Stopped'
                      : step.status === 'active'
                        ? 'Active'
                        : step.status === 'failed'
                          ? 'Failed'
                          : step.status === 'completed'
                            ? 'Done'
                            : 'Queued'}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
});

export const NextgenThinkingIndicator = memo(function NextgenThinkingIndicator({
  variant = 'compact',
  modelLabel,
  onStop,
}: {
  variant?: 'compact' | 'extended' | 'streaming';
  modelLabel?: string;
  onStop?: () => void;
}) {
  if (variant === 'streaming') {
    return <StreamingWaveIndicator />;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="nextgen-thinking-indicator"
      className="rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)]/90 px-4 py-5"
    >
      <div className="flex flex-col items-center justify-center text-center gap-3">
        <NextgenEnergyOrb
          size={variant === 'extended' ? 68 : 58}
          mode="thinking"
          label="NEXTGEN is thinking"
        />
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-[var(--ng-text)]">Thinking</span>
          {modelLabel && (
            <span className="text-[11px] font-mono text-[var(--ng-text-soft)]">
              · {modelLabel}
            </span>
          )}
        </div>
        {onStop && (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current text-[var(--ng-danger)]" />
            <span>Stop</span>
          </button>
        )}
      </div>
    </div>
  );
});
