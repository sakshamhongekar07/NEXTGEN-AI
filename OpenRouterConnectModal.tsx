import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  X,
} from 'lucide-react';
import type { AIModel } from '../../shared/chatTypes.ts';
import { getDetailedModelStatus } from '../../utils/modelCatalog.ts';

export type ModelGateRequest =
  | { kind: 'openrouter-key'; model: AIModel }
  | { kind: 'gemini-key'; model: AIModel }
  | { kind: 'paid-consent'; model: AIModel }
  | { kind: 'unavailable'; model: AIModel; reason: string; suggestedModel?: AIModel };

export function OpenRouterConnectModal({
  gate,
  onClose,
  onConnectProviderKey,
  onConfirmPaidModel,
  onUseSuggestedModel,
}: {
  gate: ModelGateRequest | null;
  onClose: () => void;
  onConnectProviderKey: (
    provider: 'gemini' | 'openrouter',
    apiKey: string
  ) => Promise<{ valid: boolean; message: string }>;
  onConfirmPaidModel: (model: AIModel) => void;
  onUseSuggestedModel: (model: AIModel) => void;
}) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!gate) return;
    setFeedback(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gate, onClose]);

  if (!gate) return null;

  const statusInfo = getDetailedModelStatus(gate.model);

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim() || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    const provider = gate.model.provider || (gate.kind === 'gemini-key' ? 'gemini' : 'openrouter');
    try {
      const res = await onConnectProviderKey(provider, apiKeyInput.trim());
      setFeedback({ ok: res.valid, text: res.message });
      if (res.valid) {
        setApiKeyInput('');
        if (gate.kind === 'paid-consent') {
          onConfirmPaidModel(gate.model);
        } else {
          onUseSuggestedModel(gate.model);
        }
        onClose();
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to validate API key.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ng-model-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] overflow-hidden"
        style={{ boxShadow: 'var(--ng-shadow-lg)' }}
      >
        <div className="px-5 py-4 border-b border-[var(--ng-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {gate.kind === 'paid-consent' ? (
              <CreditCard className="w-5 h-5 text-[var(--ng-warning)] shrink-0" />
            ) : gate.kind === 'unavailable' ? (
              <AlertTriangle className="w-5 h-5 text-[var(--ng-danger)] shrink-0" />
            ) : (
              <KeyRound className="w-5 h-5 text-[var(--ng-cyan)] shrink-0" />
            )}
            <h2
              id="ng-model-gate-title"
              className="font-display font-bold text-base text-[var(--ng-text)] truncate"
            >
              {gate.kind === 'openrouter-key' && 'Connect OpenRouter API Key'}
              {gate.kind === 'gemini-key' && 'Connect Google Gemini API Key'}
              {gate.kind === 'paid-consent' && 'Confirm Paid Model Usage'}
              {gate.kind === 'unavailable' && 'Model Currently Unavailable'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-semibold text-sm text-[var(--ng-text)] truncate">
                {gate.model.name}
              </span>
              <span className="text-[11px] font-medium text-[var(--ng-cyan)] shrink-0 whitespace-nowrap">
                {statusInfo.label}
              </span>
            </div>
            <p className="text-xs font-mono text-[var(--ng-text-soft)] break-all">
              {gate.model.id}
            </p>
            <p className="text-xs text-[var(--ng-text-muted)] pt-1">
              {gate.model.pricingLabel}
            </p>
          </div>

          {(gate.kind === 'openrouter-key' || gate.kind === 'gemini-key') && (
            <form onSubmit={(e) => void handleConnectSubmit(e)} className="space-y-3">
              <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
                {gate.kind === 'openrouter-key'
                  ? 'Enter your OpenRouter API key (stored strictly in volatile server session memory — never written to localStorage or Firestore). Includes openrouter/free for zero-cost routing.'
                  : 'Enter a valid Google Gemini API key for this session to activate Gemini models.'}
              </p>

              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={gate.kind === 'openrouter-key' ? 'sk-or-v1-...' : 'AIza...'}
                  className="w-full h-11 pl-3.5 pr-10 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide key' : 'Show key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {feedback && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                    feedback.ok
                      ? 'border-[var(--ng-success)]/40 bg-[var(--ng-success-soft)] text-[var(--ng-text)]'
                      : 'border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] text-[var(--ng-text)]'
                  }`}
                >
                  {feedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--ng-success)] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[var(--ng-danger)] shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!apiKeyInput.trim() || submitting}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Validate &amp; Use Model</span>
                </button>
              </div>
            </form>
          )}

          {gate.kind === 'paid-consent' && (
            <div className="space-y-4">
              <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
                NEXTGEN never switches you to a paid model silently.{' '}
                <strong className="text-[var(--ng-text)]">{gate.model.name}</strong> uses paid
                provider billing or credits ({gate.model.pricingLabel}). Confirm usage or paste your
                own API key below.
              </p>

              <form
                onSubmit={(e) => void handleConnectSubmit(e)}
                className="space-y-2.5 pt-2 border-t border-[var(--ng-border)]"
              >
                <p className="text-xs font-medium text-[var(--ng-text)]">
                  Or connect your own API key for{' '}
                  {gate.model.provider === 'openrouter' ? 'OpenRouter' : 'Google Gemini'}:
                </p>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={gate.model.provider === 'openrouter' ? 'sk-or-v1-...' : 'AIza...'}
                    className="w-full h-10 pl-3.5 pr-10 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    aria-label={showKey ? 'Hide key' : 'Show key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                {feedback && (
                  <p
                    className={`text-xs ${
                      feedback.ok ? 'text-[var(--ng-success)]' : 'text-[var(--ng-danger)]'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      onConfirmPaidModel(gate.model);
                      onClose();
                    }}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer whitespace-nowrap"
                  >
                    Confirm Paid Tier
                  </button>
                  <button
                    type="submit"
                    disabled={!apiKeyInput.trim() || submitting}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Connect Key &amp; Use</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {gate.kind === 'unavailable' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">{gate.reason}</p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] cursor-pointer"
                >
                  Close
                </button>
                {gate.suggestedModel && (
                  <button
                    type="button"
                    onClick={() => {
                      onUseSuggestedModel(gate.suggestedModel!);
                      onClose();
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <span>Switch to {gate.suggestedModel.name}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
