import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  BookOpen,
  Brain,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Lock,
  MapPin,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  RefreshCw,
  Share2,
  Square,
  StepForward,
  ThumbsDown,
  ThumbsUp,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useChatMessages, useWorkspace } from '../../contexts/AppContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useConnectivity } from '../../contexts/ConnectivityContext.tsx';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis.ts';
import type { ChatMessage, LiveActivityState } from '../../shared/chatTypes.ts';
import { GUEST_LOCKED_LABEL } from '../../utils/guestMode.ts';
import { shouldAutoScrollToBottom } from '../../utils/streamScheduler.ts';
import {
  extractSafeErrorMessage,
  filterMessagesByQuery,
  mapFriendlyChatError,
} from '../../utils/aiLogic.ts';
import type { TtsPlaybackStatus } from '../../utils/ttsEngine.ts';
import { MarkdownRenderer } from '../common/MarkdownRenderer.tsx';
import { NextgenLogo } from '../common/NextgenLogo.tsx';

function highlightPlainUserText(text: string, query?: string): React.ReactNode {
  if (!query || !query.trim()) return text;
  const q = query.trim().toLowerCase();
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q);
  if (idx === -1) return text;
  const parts: React.ReactNode[] = [];
  let start = 0;
  let matchIdx = lower.indexOf(q, start);
  let keyIdx = 0;
  while (matchIdx !== -1) {
    if (matchIdx > start) {
      parts.push(text.slice(start, matchIdx));
    }
    parts.push(
      <mark
        key={`um-${matchIdx}-${keyIdx++}`}
        className="bg-[var(--ng-cyan)]/30 text-[var(--ng-cyan)] rounded px-0.5 font-medium"
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    start = matchIdx + q.length;
    matchIdx = lower.indexOf(q, start);
  }
  if (start < text.length) {
    parts.push(text.slice(start));
  }
  return <>{parts}</>;
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.replace(/[`*_#>-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = candidate;
    }
  }
  if (lines.length < maxLines && line) {
    lines.push(line);
  }
  if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\.*$/, '')}...`;
  }
  return lines;
}

function downloadQaSnapshotCard(question: string, answer: string, modelLabel: string): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const bgGrad = ctx.createLinearGradient(0, 0, 1200, 675);
  bgGrad.addColorStop(0, '#070b18');
  bgGrad.addColorStop(0.55, '#0c1328');
  bgGrad.addColorStop(1, '#121233');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1200, 675);

  const glow = ctx.createRadialGradient(980, 110, 10, 980, 110, 420);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
  glow.addColorStop(0.5, 'rgba(219, 39, 119, 0.14)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 675);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(40, 40, 1120, 595, 24);
  ctx.stroke();

  ctx.fillStyle = '#22d3ee';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('NEXTGEN AI  ·  Q&A SNAPSHOT', 76, 92);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 16px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(modelLabel.slice(0, 40), 1124, 92);
  ctx.textAlign = 'left';

  ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
  ctx.beginPath();
  ctx.roundRect(76, 124, 1048, 122, 16);
  ctx.fill();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('PROMPT', 100, 154);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const qLines = wrapCanvasLines(ctx, question || 'Conversation excerpt', 996, 2);
  qLines.forEach((l, i) => ctx.fillText(l, 100, 188 + i * 30));

  ctx.fillStyle = '#ec4899';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('RESPONSE', 76, 290);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '400 22px system-ui, -apple-system, sans-serif';
  const aLines = wrapCanvasLines(ctx, answer, 1048, 8);
  aLines.forEach((l, i) => ctx.fillText(l, 76, 326 + i * 32));

  ctx.fillStyle = '#64748b';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Generated with NEXTGEN AI Workspace', 76, 604);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `nextgen-qa-card-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

interface MessageBubbleProps {
  msg: ChatMessage;
  isCurrentlyStreaming: boolean;
  isGlobalStreaming: boolean;
  activityState?: LiveActivityState;
  animateEntrance?: boolean;
  isOffline: boolean;
  checkingConnection: boolean;
  isCopied: boolean;
  isEditing: boolean;
  ttsStatusForMsg: TtsPlaybackStatus;
  ttsVolume: number;
  editDraft: string;
  onCopy: (msg: ChatMessage) => void;
  onStartEdit: (msg: ChatMessage) => void;
  onCancelEdit: () => void;
  onEditDraftChange: (value: string) => void;
  onSaveEdit: (msgId: string) => void;
  onRegenerate: (msgId: string) => void;
  onContinue: (msgId: string) => void;
  onToggleListen: (msg: ChatMessage) => void;
  onStopAudio: () => void;
  onVolumeChange: (vol: number) => void;
  onOpenCanvas: (msg: ChatMessage) => void;
  onTogglePin: (msg: ChatMessage) => void;
  onForkFromHere: (msg: ChatMessage) => void;
  onShareCard: (msg: ChatMessage) => void;
  onCreateStudyDeck: (msg: ChatMessage) => void;
  onFeedback: (conversationId: string, msgId: string, feedback: 'up' | 'down' | null) => void;
  onRetryConnection: () => void;
  isGuest: boolean;
  onOpenSignIn: () => void;
  searchQuery?: string;
}

const MessageBubble = memo(function MessageBubble({
  msg,
  isCurrentlyStreaming,
  isGlobalStreaming,
  activityState,
  animateEntrance = false,
  isOffline,
  checkingConnection,
  isCopied,
  isEditing,
  ttsStatusForMsg,
  ttsVolume,
  editDraft,
  onCopy,
  onStartEdit,
  onCancelEdit,
  onEditDraftChange,
  onSaveEdit,
  onRegenerate,
  onContinue,
  onToggleListen,
  onStopAudio,
  onVolumeChange,
  onOpenCanvas,
  onTogglePin,
  onForkFromHere,
  onShareCard,
  onCreateStudyDeck,
  onFeedback,
  onRetryConnection,
  isGuest,
  onOpenSignIn,
  searchQuery,
}: MessageBubbleProps) {
  const isUser = msg.role === 'user';
  const [moreOpen, setMoreOpen] = useState(false);
  const lastVolumeRef = useRef(ttsVolume > 0 ? ttsVolume : 1);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  if (ttsVolume > 0) {
    lastVolumeRef.current = ttsVolume;
  }

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const enterClass = animateEntrance
    ? isUser
      ? 'ng-msg-enter-user'
      : 'ng-msg-enter-assistant'
    : '';

  const isTtsActive = ttsStatusForMsg !== 'idle';
  const isThinking = !isUser && isCurrentlyStreaming && !msg.content;

  return (
    <article
      data-message-id={msg.id}
      className={`flex gap-2.5 sm:gap-3.5 scroll-mt-16 ${isUser ? 'justify-end' : 'justify-start'} ${enterClass}`}
    >
      {!isUser && (
        <div className="flex w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[var(--ng-surface-2)] border border-[var(--ng-border)] items-center justify-center shrink-0 mt-0.5">
          <NextgenLogo
            size={18}
            showWordmark={false}
            intensity="idle"
          />
        </div>
      )}

      <div
        className={`min-w-0 ${
          isUser
            ? 'max-w-[90%] sm:max-w-[78%] rounded-2xl rounded-tr-sm bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] px-3.5 sm:px-4 py-3'
            : 'flex-1 max-w-full rounded-2xl bg-[var(--ng-surface)] border border-[var(--ng-border)] px-3.5 sm:px-4 py-3.5'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap text-xs">
            <span className="font-semibold text-[var(--ng-text-soft)]">
              {isUser ? 'You' : msg.modelId || 'NEXTGEN AI'}
            </span>
            {!isUser &&
              msg.resolvedModelId &&
              msg.resolvedModelId !== msg.modelId && (
                <span
                  className="text-[11px] font-mono text-[var(--ng-cyan)] truncate"
                  title={`Routed by ${msg.modelId} to ${msg.resolvedModelId}`}
                >
                  &rarr; {msg.resolvedModelId}
                </span>
              )}
            {!isUser && msg.memoryUsed && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ng-cyan)]"
                title="Personalized with active NEXTGEN Memory"
              >
                <span aria-hidden="true" className="text-[var(--ng-text-soft)]">·</span>
                <Brain className="w-3 h-3" />
                <span>Memory</span>
              </span>
            )}
            {msg.pinned && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--ng-cyan-soft)] text-[10px] font-semibold text-[var(--ng-cyan)]">
                <Pin className="w-2.5 h-2.5" />
                <span>Pinned</span>
              </span>
            )}
          </div>
        </div>

        {/* Attachments */}
        {msg.attachments && msg.attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {msg.attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text-muted)]"
              >
                {att.kind === 'image' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                )}
                <span className="truncate max-w-[180px]">{att.name}</span>
              </span>
            ))}
          </div>
        )}

        {/* Content, Thinking Dots, Error, or Edit box */}
        {isEditing ? (
          <div className="space-y-2">
            <textarea
              value={editDraft}
              onChange={(e) => onEditDraftChange(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg)] p-2.5 text-sm text-[var(--ng-text)] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer ng-press"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSaveEdit(msg.id)}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer ng-press"
                style={{
                  backgroundImage: 'var(--ng-accent-gradient)',
                  boxShadow: 'var(--ng-accent-glow)',
                }}
              >
                Save &amp; Resend
              </button>
            </div>
          </div>
        ) : msg.error ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-3 text-xs sm:text-sm text-[var(--ng-text)] ng-stream-reveal">
            <AlertCircle className="w-4 h-4 text-[var(--ng-danger)] shrink-0 mt-0.5" />
            <div className="space-y-2 flex-1">
              <div className="space-y-0.5">
                <p className="font-semibold text-[var(--ng-danger)]">
                  {isOffline ? 'Offline — Request Not Sent' : 'Request Failed'}
                </p>
                <p className="text-[var(--ng-text-muted)]" data-testid="chat-error-message">
                  {mapFriendlyChatError(msg.error)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {isOffline ? (
                  <button
                    type="button"
                    disabled={checkingConnection}
                    onClick={onRetryConnection}
                    className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] text-xs font-medium text-[var(--ng-text)] cursor-pointer disabled:opacity-60 ng-press"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingConnection ? 'animate-spin' : ''}`} />
                    <span>{checkingConnection ? 'Checking...' : 'Retry Connection'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isGlobalStreaming}
                    onClick={() => onRegenerate(msg.id)}
                    className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40 ng-press"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : isThinking ? (
          <div
            data-testid="thinking-dots"
            role="status"
            aria-live="polite"
            aria-label="NEXTGEN AI is thinking"
            className="flex items-center gap-2.5 py-2"
          >
            <div className="inline-flex items-center gap-1.5 px-1">
              <span
                className="w-2 h-2 rounded-full bg-[var(--ng-cyan)] ng-thinking-dot"
                style={{ animationDelay: '0ms' }}
              />
              <span
                className="w-2 h-2 rounded-full bg-[var(--ng-accent)] ng-thinking-dot"
                style={{ animationDelay: '160ms' }}
              />
              <span
                className="w-2 h-2 rounded-full bg-[var(--ng-cyan)] ng-thinking-dot"
                style={{ animationDelay: '320ms' }}
              />
            </div>
            {activityState?.steps?.find((s) => s.status === 'active')?.title && (
              <span className="text-xs text-[var(--ng-text-soft)] truncate">
                {activityState.steps.find((s) => s.status === 'active')?.title}
              </span>
            )}
          </div>
        ) : isUser ? (
          <p className="text-sm sm:text-[15px] text-[var(--ng-text)] whitespace-pre-wrap leading-relaxed max-w-[70ch]">
            {highlightPlainUserText(msg.content, searchQuery)}
          </p>
        ) : msg.content === '(Generation stopped)' && activityState?.phase === 'stopped' ? (
          <div className="space-y-1.5">
            <p className="text-xs italic text-[var(--ng-text-soft)]">
              Generation stopped before text output began.
            </p>
            <span
              data-testid={`stopped-badge-${msg.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--ng-warning)]/40 bg-[var(--ng-warning-soft)] text-[11px] font-semibold text-[var(--ng-warning)]"
            >
              Stopped.
            </span>
          </div>
        ) : (
          <div className={isCurrentlyStreaming ? 'ng-stream-reveal' : undefined}>
            <MarkdownRenderer content={msg.content} highlightQuery={searchQuery} />
            {isCurrentlyStreaming && (
              <span
                className="ng-stream-cursor mt-1"
                aria-hidden="true"
                data-testid="stream-cursor"
              />
            )}
            {msg.stopped && (
              <div className="pt-2">
                <span
                  data-testid={`stopped-badge-${msg.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--ng-warning)]/40 bg-[var(--ng-warning-soft)] text-[11px] font-semibold text-[var(--ng-warning)]"
                >
                  Stopped.
                </span>
              </div>
            )}

            {msg.groundingSources && msg.groundingSources.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-[var(--ng-border)]/70 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                  Grounded Sources
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {msg.groundingSources.map((src, sIdx) => (
                    <a
                      key={`${src.kind}-${src.uri}-${sIdx}`}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs text-[var(--ng-cyan)] transition-colors max-w-[260px]"
                    >
                      {src.kind === 'maps' ? (
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                    </a>
                  ))}
                </div>
                {msg.groundingSources.some((s) => s.reviewSnippets?.length) && (
                  <div className="space-y-1.5 pt-1">
                    {msg.groundingSources
                      .filter((s) => s.reviewSnippets && s.reviewSnippets.length > 0)
                      .slice(0, 3)
                      .map((src, idx2) => (
                        <div
                          key={`rev-${idx2}`}
                          className="rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--ng-text-muted)]"
                        >
                          <span className="font-semibold text-[var(--ng-text)]">
                            {src.title}:{' '}
                          </span>
                          <span>&ldquo;{src.reviewSnippets![0].text}&rdquo;</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Inline TTS Audio Player Bar when active/paused on this reply */}
        {!isUser && isTtsActive && (
          <div
            data-testid="tts-player-bar"
            className="ng-chip-enter mt-3 px-2.5 py-1.5 rounded-xl border border-[var(--ng-cyan)]/40 bg-[var(--ng-bg-elevated)] flex items-center justify-between gap-2 flex-wrap"
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggleListen(msg)}
                aria-label={ttsStatusForMsg === 'playing' ? 'Pause audio' : 'Resume audio'}
                data-testid="tts-play-pause-btn"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)] hover:opacity-90 cursor-pointer ng-press"
              >
                {ttsStatusForMsg === 'playing' ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={onStopAudio}
                aria-label="Stop audio"
                data-testid="tts-stop-btn"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] hover:bg-[var(--ng-surface-2)] cursor-pointer ng-press"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>

              <span className="text-xs font-medium text-[var(--ng-text-muted)] pl-1">
                {ttsStatusForMsg === 'playing' ? 'Speaking' : 'Paused'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onVolumeChange(ttsVolume > 0 ? 0 : lastVolumeRef.current)}
                aria-label={ttsVolume === 0 ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer shrink-0"
              >
                {ttsVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-[var(--ng-text-soft)]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[var(--ng-cyan)]" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(ttsVolume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                aria-label="Speech volume"
                data-testid="tts-volume-slider"
                className="flex-1 sm:flex-none sm:w-28 accent-[var(--ng-cyan)] cursor-pointer"
              />
              <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)] w-9 text-right shrink-0">
                {Math.round(ttsVolume * 100)}%
              </span>
            </div>
          </div>
        )}

        {/* Message Actions */}
        {!isCurrentlyStreaming && !isEditing && (
          <div className="flex items-center justify-between gap-1 mt-2.5 pt-2 border-t border-[var(--ng-border)]/50">
            {isUser ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isGlobalStreaming}
                  onClick={() => onStartEdit(msg)}
                  aria-label="Edit and resend"
                  title="Edit & Resend"
                  className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-xl text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface)] transition-colors cursor-pointer disabled:opacity-40 ng-press"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit &amp; Resend</span>
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePin(msg)}
                  aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                  title={msg.pinned ? 'Pinned' : 'Pin message'}
                  className={`min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ng-press ${
                    msg.pinned
                      ? 'bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                      : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface)]'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-0.5 sm:gap-1 flex-wrap">
                  {msg.content && (
                    <button
                      type="button"
                      onClick={() => onCopy(msg)}
                      aria-label={isCopied ? 'Copied' : 'Copy'}
                      title={isCopied ? 'Copied' : 'Copy response'}
                      className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer ng-press"
                    >
                      {isCopied ? (
                        <Check className="w-4 h-4 text-[var(--ng-success)]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isGlobalStreaming}
                    onClick={() => onRegenerate(msg.id)}
                    aria-label="Regenerate"
                    title="Regenerate response"
                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer disabled:opacity-40 ng-press"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>

                  {msg.content && (
                    <button
                      type="button"
                      onClick={() => onToggleListen(msg)}
                      aria-label={
                        ttsStatusForMsg === 'playing'
                          ? 'Pause Read Aloud'
                          : ttsStatusForMsg === 'paused'
                            ? 'Resume Read Aloud'
                            : 'Listen (Read Aloud)'
                      }
                      title="Listen / Read Aloud"
                      data-testid={`listen-btn-${msg.id}`}
                      className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2 inline-flex items-center justify-center gap-1 rounded-xl text-xs font-medium transition-colors cursor-pointer ng-press ${
                        isTtsActive
                          ? 'bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                          : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)]'
                      }`}
                    >
                      {ttsStatusForMsg === 'playing' ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline">
                        {ttsStatusForMsg === 'playing'
                          ? 'Pause'
                          : ttsStatusForMsg === 'paused'
                            ? 'Resume'
                            : 'Listen'}
                      </span>
                    </button>
                  )}

                  {msg.content && (
                    <>
                      <button
                        type="button"
                        aria-label="Helpful response"
                        title="Thumbs up"
                        onClick={() =>
                          onFeedback(
                            msg.conversationId,
                            msg.id,
                            msg.feedback === 'up' ? null : 'up'
                          )
                        }
                        className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ng-press ${
                          msg.feedback === 'up'
                            ? 'bg-[var(--ng-success-soft)] text-[var(--ng-success)]'
                            : 'text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)]'
                        }`}
                      >
                        <ThumbsUp className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Not helpful response"
                        title="Thumbs down"
                        onClick={() =>
                          onFeedback(
                            msg.conversationId,
                            msg.id,
                            msg.feedback === 'down' ? null : 'down'
                          )
                        }
                        className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ng-press ${
                          msg.feedback === 'down'
                            ? 'bg-[var(--ng-danger-soft)] text-[var(--ng-danger)]'
                            : 'text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)]'
                        }`}
                      >
                        <ThumbsDown className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>

                {/* "More" (...) menu for Continue, Open in Canvas, Pin, Fork, Share Card, Study Deck */}
                {msg.content && (
                  <div className="relative shrink-0" ref={moreMenuRef}>
                    <button
                      type="button"
                      onClick={() => setMoreOpen((v) => !v)}
                      aria-expanded={moreOpen}
                      aria-label="More message actions"
                      title="Continue, Canvas, Pin, Fork, Share Card, Study Deck"
                      data-testid={`msg-more-btn-${msg.id}`}
                      className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] transition-colors cursor-pointer ng-press"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {moreOpen && (
                      <div
                        role="menu"
                        aria-label="More message actions"
                        data-testid={`msg-more-menu-${msg.id}`}
                        className="absolute right-0 bottom-full mb-1.5 w-52 rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] p-1.5 z-40 space-y-0.5 text-left"
                        style={{ boxShadow: 'var(--ng-shadow-lg)' }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isGlobalStreaming}
                          onClick={() => {
                            setMoreOpen(false);
                            onContinue(msg.id);
                          }}
                          className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-40"
                        >
                          <StepForward className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Continue</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreOpen(false);
                            onOpenCanvas(msg);
                          }}
                          className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                        >
                          <FileCode2 className="w-4 h-4 text-[var(--ng-cyan)]" />
                          <span>Open in Canvas</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreOpen(false);
                            onTogglePin(msg);
                          }}
                          className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                        >
                          <Pin className={`w-4 h-4 ${msg.pinned ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-text-muted)]'}`} />
                          <span>{msg.pinned ? 'Unpin' : 'Pin'}</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          disabled={isGlobalStreaming}
                          onClick={() => {
                            setMoreOpen(false);
                            onForkFromHere(msg);
                          }}
                          className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer disabled:opacity-40"
                        >
                          <GitBranch className="w-4 h-4 text-[var(--ng-text-muted)]" />
                          <span>Fork</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          title={isGuest ? GUEST_LOCKED_LABEL : 'Share Card'}
                          onClick={() => {
                            setMoreOpen(false);
                            if (isGuest) {
                              onOpenSignIn();
                              return;
                            }
                            onShareCard(msg);
                          }}
                          className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Share2 className="w-4 h-4 text-[var(--ng-text-muted)]" />
                            <span>Share Card</span>
                          </span>
                          {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)]" />}
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          title={isGuest ? GUEST_LOCKED_LABEL : 'Study Deck'}
                          onClick={() => {
                            setMoreOpen(false);
                            if (isGuest) {
                              onOpenSignIn();
                              return;
                            }
                            onCreateStudyDeck(msg);
                          }}
                          className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <BookOpen className="w-4 h-4 text-[var(--ng-cyan)]" />
                            <span>Study Deck</span>
                          </span>
                          {isGuest && <Lock className="w-3.5 h-3.5 text-[var(--ng-text-soft)]" />}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div className="hidden sm:flex w-8 h-8 rounded-xl bg-[var(--ng-surface-2)] border border-[var(--ng-border)] items-center justify-center text-[var(--ng-text-muted)] shrink-0 mt-0.5">
          <User className="w-4 h-4" />
        </div>
      )}
    </article>
  );
});

export const MessageList = memo(function MessageList({
  messages: propMessages,
  scrollContainerRef,
  searchQuery,
}: {
  messages?: ChatMessage[];
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  searchQuery?: string;
}) {
  const { activeMessages, activityByMessageId } = useChatMessages();
  const rawMessages = propMessages ?? activeMessages;
  const messages = useMemo(
    () => filterMessagesByQuery(rawMessages, searchQuery ?? ''),
    [rawMessages, searchQuery]
  );

  const {
    activeConversationId,
    isStreaming,
    streamingMessageId,
    regenerateAssistantMessage,
    continueAssistantMessage,
    editAndResendMessage,
    setMessageFeedback,
    togglePinMessage,
    forkConversationAtMessage,
    createStudyDeckFromConversation,
    openInCanvas,
    addToast,
  } = useWorkspace();
  const { isGuest, openSignInModal } = useAuth();
  const { isOffline, isChecking: checkingConnection, retryConnection } = useConnectivity();

  const tts = useSpeechSynthesis(() => {
    addToast('info', 'Speech synthesis is unavailable in this browser.');
  });

  const internalScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const prevMessageCountRef = useRef<number>(messages.length);
  const prevConvIdRef = useRef<string | null>(activeConversationId);
  const threadSwitchCounterRef = useRef<number>(0);
  const knownMsgIdsRef = useRef<Set<string>>(new Set(messages.map((m) => m.id)));
  const newlyAddedMsgIdsRef = useRef<Set<string>>(new Set());

  if (activeConversationId !== prevConvIdRef.current) {
    const wasNullAndStartingFirstTurn =
      prevConvIdRef.current === null && activeConversationId !== null && messages.length <= 2;
    prevConvIdRef.current = activeConversationId;
    userScrolledUpRef.current = false;
    if (!wasNullAndStartingFirstTurn) {
      threadSwitchCounterRef.current += 1;
      newlyAddedMsgIdsRef.current.clear();
      knownMsgIdsRef.current = new Set(messages.map((m) => m.id));
    }
  }

  for (const m of messages) {
    if (!knownMsgIdsRef.current.has(m.id)) {
      knownMsgIdsRef.current.add(m.id);
      newlyAddedMsgIdsRef.current.add(m.id);
    }
  }

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalScrollRef.current = node;
      if (scrollContainerRef) {
        scrollContainerRef.current = node;
      }
    },
    [scrollContainerRef]
  );

  const handleScroll = useCallback(() => {
    const container = internalScrollRef.current;
    if (!container) return;
    const atBottom = shouldAutoScrollToBottom(container, 72);
    userScrolledUpRef.current = !atBottom;
    setShowJumpToLatest(!atBottom);
  }, []);

  const handleJumpToLatestClick = useCallback(() => {
    const container = internalScrollRef.current;
    userScrolledUpRef.current = false;
    setShowJumpToLatest(false);
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    } else {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, []);

  const lastMessageContent = messages[messages.length - 1]?.content;

  useEffect(() => {
    const container = internalScrollRef.current;
    const countChanged = messages.length !== prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;

    if (userScrolledUpRef.current) return;

    if (countChanged) {
      bottomRef.current?.scrollIntoView({
        behavior: isStreaming ? 'auto' : 'smooth',
        block: 'end',
      });
      return;
    }

    if (container && shouldAutoScrollToBottom(container, 72)) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages.length, lastMessageContent, isStreaming]);

  useEffect(() => {
    setShowJumpToLatest(false);
    tts.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId]);

  const handleCopy = useCallback(
    (msg: ChatMessage) => {
      void (async () => {
        try {
          await navigator.clipboard.writeText(msg.content);
          setCopiedId(msg.id);
          addToast('success', 'Response copied to clipboard.');
          window.setTimeout(() => setCopiedId(null), 1800);
        } catch {
          addToast('error', 'Clipboard copy failed.');
        }
      })();
    },
    [addToast]
  );

  const handleToggleListen = useCallback(
    (msg: ChatMessage) => {
      tts.toggleListen(msg.id, msg.content);
    },
    [tts]
  );

  const handleStartEdit = useCallback((msg: ChatMessage) => {
    setEditingId(msg.id);
    setEditDraft(msg.content);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (msgId: string) => {
      const trimmed = editDraft.trim();
      if (!trimmed) return;
      setEditingId(null);
      void editAndResendMessage(msgId, trimmed);
    },
    [editDraft, editAndResendMessage]
  );

  const handleRegenerate = useCallback(
    (msgId: string) => {
      void regenerateAssistantMessage(msgId);
    },
    [regenerateAssistantMessage]
  );

  const handleContinue = useCallback(
    (msgId: string) => {
      void continueAssistantMessage(msgId);
    },
    [continueAssistantMessage]
  );

  const handleOpenCanvas = useCallback(
    (msg: ChatMessage) => {
      void openInCanvas({
        content: msg.content,
        sourceMessageId: msg.id,
        conversationId: msg.conversationId,
      });
    },
    [openInCanvas]
  );

  const handleFeedback = useCallback(
    (conversationId: string, msgId: string, feedback: 'up' | 'down' | null) => {
      void setMessageFeedback(conversationId, msgId, feedback);
    },
    [setMessageFeedback]
  );

  const handleTogglePin = useCallback(
    (msg: ChatMessage) => {
      void togglePinMessage(msg.conversationId, msg.id);
    },
    [togglePinMessage]
  );

  const handleForkFromHere = useCallback(
    (msg: ChatMessage) => {
      void forkConversationAtMessage(msg.conversationId, msg.id);
    },
    [forkConversationAtMessage]
  );

  const handleShareCard = useCallback(
    (msg: ChatMessage) => {
      const idx = messages.findIndex((m) => m.id === msg.id);
      let promptQuestion = 'Conversation Turn';
      for (let i = idx - 1; i >= 0; i -= 1) {
        if (messages[i]?.role === 'user') {
          promptQuestion = messages[i].content;
          break;
        }
      }
      const ok = downloadQaSnapshotCard(
        promptQuestion,
        msg.content,
        msg.resolvedModelId || msg.modelId || 'NEXTGEN AI'
      );
      if (ok) {
        addToast('success', 'Downloaded Q&A snapshot PNG card.');
      } else {
        addToast('error', 'Unable to render snapshot card.');
      }
    },
    [messages, addToast]
  );

  const handleCreateStudyDeck = useCallback(
    (msg: ChatMessage) => {
      if (isOffline) {
        addToast('info', 'Connect to the internet to generate AI flashcards, or create one offline in Study Decks.');
        return;
      }
      addToast('info', 'Generating flashcards from this conversation...');
      void createStudyDeckFromConversation(msg.conversationId, 6).catch((err) => {
        addToast('error', err instanceof Error ? err.message : 'Unable to generate study deck.');
      });
    },
    [isOffline, createStudyDeckFromConversation, addToast]
  );

  const handleRetryConnection = useCallback(() => {
    void retryConnection();
  }, [retryConnection]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        ref={setContainerRef}
        onScroll={handleScroll}
        data-testid="message-scroll-container"
        className="flex-1 overflow-y-auto ng-scrollbar px-3 sm:px-4 py-4 sm:py-6"
      >
        <div
          key={`thread-${threadSwitchCounterRef.current}`}
          className="max-w-[720px] mx-auto space-y-4 sm:space-y-5 ng-thread-enter"
        >
          {messages.map((msg) => {
            const isCurrentlyStreaming =
              msg.role !== 'user' && isStreaming && msg.id === streamingMessageId;
            const isEditing = editingId === msg.id;
            const activityState = msg.role !== 'user' ? activityByMessageId[msg.id] : undefined;
            const animateEntrance = newlyAddedMsgIdsRef.current.has(msg.id);
            const ttsStatusForMsg: TtsPlaybackStatus =
              tts.activeMessageId === msg.id ? tts.status : 'idle';

            return (
              <MessageBubble
                key={msg.id}
                msg={msg}
                isCurrentlyStreaming={isCurrentlyStreaming}
                isGlobalStreaming={isStreaming}
                activityState={activityState}
                animateEntrance={animateEntrance}
                isOffline={isOffline}
                checkingConnection={checkingConnection}
                isCopied={copiedId === msg.id}
                isEditing={isEditing}
                ttsStatusForMsg={ttsStatusForMsg}
                ttsVolume={tts.volume}
                editDraft={isEditing ? editDraft : ''}
                onCopy={handleCopy}
                onStartEdit={handleStartEdit}
                onCancelEdit={handleCancelEdit}
                onEditDraftChange={setEditDraft}
                onSaveEdit={handleSaveEdit}
                onRegenerate={handleRegenerate}
                onContinue={handleContinue}
                onToggleListen={handleToggleListen}
                onStopAudio={tts.stop}
                onVolumeChange={tts.setVolume}
                onOpenCanvas={handleOpenCanvas}
                onTogglePin={handleTogglePin}
                onForkFromHere={handleForkFromHere}
                onShareCard={handleShareCard}
                onCreateStudyDeck={handleCreateStudyDeck}
                onFeedback={handleFeedback}
                onRetryConnection={handleRetryConnection}
                isGuest={isGuest}
                onOpenSignIn={openSignInModal}
                searchQuery={searchQuery}
              />
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {showJumpToLatest && (
        <button
          type="button"
          onClick={handleJumpToLatestClick}
          data-testid="jump-to-latest-btn"
          aria-label="Jump to latest message"
          className="ng-popover-enter ng-press absolute bottom-3 left-1/2 -translate-x-1/2 z-20 min-h-[44px] px-4 py-2 rounded-full border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)]/95 backdrop-blur-md text-xs font-semibold text-[var(--ng-text)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          style={{ boxShadow: 'var(--ng-shadow-md)' }}
        >
          <ArrowDown className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
          <span>Jump to latest</span>
        </button>
      )}
    </div>
  );
});
