import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Eye,
  FileText,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../contexts/AppContext.tsx';
import type { AIModel, ModelCategory, ProviderId } from '../../shared/chatTypes.ts';
import {
  MODEL_CATEGORIES,
  categorizeModels,
  filterModels,
  getDetailedModelStatus,
  isVerifiedFreeModel,
} from '../../utils/modelCatalog.ts';

function formatContextWindow(tokens?: number): string | null {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return null;
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M ctx`;
  }
  return `${Math.round(tokens / 1000)}K ctx`;
}

function ModelStatusText({ model }: { model: AIModel }) {
  const status = getDetailedModelStatus(model);
  const colorClass =
    status.tone === 'success'
      ? 'text-[var(--ng-success)]'
      : status.tone === 'cyan'
        ? 'text-[var(--ng-cyan)]'
        : status.tone === 'warning'
          ? 'text-[var(--ng-warning)]'
          : status.tone === 'danger'
            ? 'text-[var(--ng-danger)]'
            : 'text-[var(--ng-text-soft)]';

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${colorClass}`}
      title={status.description}
    >
      {model.availability === 'needs-key' ? (
        <Lock className="w-3 h-3 shrink-0" />
      ) : status.tone === 'success' || status.tone === 'cyan' ? (
        <ShieldCheck className="w-3 h-3 shrink-0" />
      ) : (
        <AlertTriangle className="w-3 h-3 shrink-0" />
      )}
      <span>{status.label}</span>
    </span>
  );
}

export function ModelPickerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    models,
    verifyingModels,
    verifyModels,
    selectedProvider,
    selectedModelId,
    requestUseModel,
    setSection,
  } = useWorkspace();

  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | ProviderId>('all');
  const [categoryTab, setCategoryTab] = useState<'all' | ModelCategory>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 10);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const filteredModels = useMemo(() => {
    if (!open) return [];
    return filterModels(models, {
      query: search,
      provider: providerFilter,
      category: categoryTab,
    });
  }, [open, models, providerFilter, categoryTab, search]);

  const groupedSections = useMemo(() => {
    if (!open) return [];
    const grouped = categorizeModels(filteredModels);
    if (categoryTab !== 'all') {
      const meta = MODEL_CATEGORIES.find((c) => c.id === categoryTab)!;
      return [{ ...meta, items: grouped[categoryTab] }];
    }
    return MODEL_CATEGORIES.map((cat) => ({
      ...cat,
      items: grouped[cat.id],
    })).filter((sec) => sec.items.length > 0);
  }, [open, filteredModels, categoryTab]);

  if (!open) return null;

  const renderModelRow = (model: AIModel) => {
    const isSelected = model.provider === selectedProvider && model.id === selectedModelId;
    const isFree = isVerifiedFreeModel(model);
    const ctxLabel = formatContextWindow(model.contextWindow);

    return (
      <button
        key={`${categoryTab}:${model.provider}:${model.id}`}
        type="button"
        onClick={() => requestUseModel(model)}
        className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
          isSelected
            ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)]'
            : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-display font-semibold text-sm text-[var(--ng-text)]">
                {model.name}
              </span>
              <span className="text-[11px] font-medium text-[var(--ng-text-soft)]">
                {model.provider === 'gemini' ? 'Google Gemini' : 'OpenRouter'}
              </span>
              {ctxLabel && (
                <>
                  <span className="text-[11px] text-[var(--ng-text-soft)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)]">
                    {ctxLabel}
                  </span>
                </>
              )}
              {isFree && (
                <>
                  <span className="text-[11px] text-[var(--ng-text-soft)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--ng-success)]">
                    Verified Free
                  </span>
                </>
              )}
              {model.isRouter && (
                <>
                  <span className="text-[11px] text-[var(--ng-text-soft)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] font-medium text-[var(--ng-cyan)]">
                    Auto-Router
                  </span>
                </>
              )}
              <span className="text-[11px] text-[var(--ng-text-soft)]" aria-hidden="true">
                ·
              </span>
              <ModelStatusText model={model} />
            </div>

            <p className="text-[11px] font-mono text-[var(--ng-text-soft)] mt-0.5 truncate">
              {model.id}
            </p>
            <p className="text-xs text-[var(--ng-text-muted)] mt-1 line-clamp-2">
              {model.description}
            </p>

            <div className="flex items-center justify-between gap-2 flex-wrap mt-2">
              <div className="flex items-center gap-3 text-[11px] text-[var(--ng-text-soft)]">
                {model.supportsVision && (
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3 h-3 text-[var(--ng-cyan)]" /> Vision
                  </span>
                )}
                {model.supportsDocuments && (
                  <span className="inline-flex items-center gap-1">
                    <FileText className="w-3 h-3 text-[var(--ng-cyan)]" /> Docs
                  </span>
                )}
                {model.capabilities.includes('coding') && (
                  <span className="inline-flex items-center gap-1">
                    <Code2 className="w-3 h-3 text-[var(--ng-cyan)]" /> Code
                  </span>
                )}
                {model.capabilities.includes('reasoning') && (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[var(--ng-cyan)]" /> Reasoning
                  </span>
                )}
              </div>
              <span className="text-[11px] text-[var(--ng-text-soft)] truncate max-w-[260px]">
                {model.pricingLabel}
              </span>
            </div>
          </div>

          {isSelected && (
            <span className="w-6 h-6 rounded-full bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="NEXTGEN Unified Model Selector"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] overflow-hidden"
        style={{ boxShadow: 'var(--ng-shadow-lg)' }}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--ng-border)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-base text-[var(--ng-text)]">
                NEXTGEN Model Selector
              </h2>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-[10px] font-mono text-[var(--ng-text-soft)]">
                Alt+M
              </kbd>
            </div>
            <p className="text-xs text-[var(--ng-text-muted)]">
              Switch models mid-conversation without losing chat context
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void verifyModels(undefined, undefined, false)}
              disabled={verifyingModels}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {verifyingModels ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--ng-cyan)]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              )}
              <span className="hidden sm:inline">Verify Free Models</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close model selector"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3 border-b border-[var(--ng-border)] space-y-2.5 bg-[var(--ng-bg-elevated)]">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--ng-text-soft)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search models by name, provider, capability, or ID..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] shrink-0">
              {(['all', 'gemini', 'openrouter'] as const).map((prov) => (
                <button
                  key={prov}
                  type="button"
                  onClick={() => setProviderFilter(prov)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    providerFilter === prov
                      ? 'bg-[var(--ng-surface-2)] border border-[var(--ng-border-strong)] text-[var(--ng-text)]'
                      : 'border border-transparent text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                  }`}
                >
                  {prov === 'all' ? 'All Providers' : prov === 'gemini' ? 'Gemini' : 'OpenRouter'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setCategoryTab('all')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                categoryTab === 'all'
                  ? 'bg-[var(--ng-accent)] text-[var(--ng-accent-fg)]'
                  : 'bg-[var(--ng-surface)] border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
              }`}
            >
              All Sections
            </button>
            {MODEL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryTab(cat.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  categoryTab === cat.id
                    ? 'bg-[var(--ng-accent)] text-[var(--ng-accent-fg)]'
                    : 'bg-[var(--ng-surface)] border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                {cat.title}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto ng-scrollbar p-3 space-y-5">
          {groupedSections.map((sec) => (
            <section key={sec.id} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-cyan)]">
                  {sec.title}
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)]">
                  {sec.items.length}
                </span>
              </div>
              <div className="space-y-2">{sec.items.map(renderModelRow)}</div>
            </section>
          ))}

          {filteredModels.length === 0 && (
            <div className="text-center py-8 text-sm text-[var(--ng-text-muted)]">
              No models matched &ldquo;{search}&rdquo;.
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center justify-between gap-2 text-xs text-[var(--ng-text-muted)]">
          <span>Paid models always prompt for confirmation before use.</span>
          <button
            type="button"
            onClick={() => {
              onClose();
              setSection('settings');
            }}
            className="text-[var(--ng-cyan)] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
          >
            Provider Settings
          </button>
        </div>
      </div>
    </div>
  );
}
