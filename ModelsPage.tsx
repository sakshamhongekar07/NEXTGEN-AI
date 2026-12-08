import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Cpu,
  Eye,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  CardGridSkeleton,
  EmptyStateCard,
  PageContainer,
  PageHeader,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { AIModel, ModelCategory, ProviderId } from '../shared/chatTypes.ts';
import { GUEST_LOCKED_LABEL, isGuestModelAllowed } from '../utils/guestMode.ts';
import {
  MODEL_CATEGORIES,
  categorizeModels,
  filterModels,
  getDetailedModelStatus,
  isVerifiedFreeModel,
} from '../utils/modelCatalog.ts';

function formatContextWindow(tokens?: number): string | null {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return null;
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M ctx`;
  }
  return `${Math.round(tokens / 1000)}K ctx`;
}

function getVerificationDisplay(model: AIModel) {
  const status = getDetailedModelStatus(model);
  const textClass =
    status.tone === 'success'
      ? 'text-[var(--ng-success)]'
      : status.tone === 'cyan'
        ? 'text-[var(--ng-cyan)]'
        : status.tone === 'warning'
          ? 'text-[var(--ng-warning)]'
          : status.tone === 'danger'
            ? 'text-[var(--ng-danger)]'
            : 'text-[var(--ng-text-soft)]';

  const icon =
    model.availability === 'needs-key'
      ? Lock
      : status.tone === 'success' || status.tone === 'cyan'
        ? ShieldCheck
        : AlertTriangle;

  return {
    label: status.label,
    description: status.description,
    textClass,
    icon,
  };
}

export function ModelsPage() {
  const {
    models,
    modelsLoading,
    verifyingModels,
    providers,
    selectedProvider,
    selectedModelId,
    requestUseModel,
    refreshModelsAndProviders,
    verifyModels,
    setSection,
  } = useApp();
  const { isGuest, openSignInModal } = useAuth();

  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | ProviderId>('all');
  const [categoryTab, setCategoryTab] = useState<'all' | ModelCategory>('all');
  const [confirmPaidProbe, setConfirmPaidProbe] = useState(false);

  const filtered = useMemo(
    () =>
      filterModels(models, {
        query,
        provider: providerFilter,
        category: categoryTab,
      }),
    [models, providerFilter, categoryTab, query]
  );

  const groupedSections = useMemo(() => {
    const grouped = categorizeModels(filtered);
    if (categoryTab !== 'all') {
      const meta = MODEL_CATEGORIES.find((c) => c.id === categoryTab)!;
      return [{ ...meta, items: grouped[categoryTab] }];
    }
    return MODEL_CATEGORIES.map((cat) => ({
      ...cat,
      items: grouped[cat.id],
    })).filter((sec) => sec.items.length > 0);
  }, [filtered, categoryTab]);

  const providerTabs: SegmentedTabItem<'all' | ProviderId>[] = [
    { id: 'all', label: 'All Providers' },
    { id: 'gemini', label: 'Google Gemini' },
    { id: 'openrouter', label: 'OpenRouter' },
  ];

  const categoryTabs: SegmentedTabItem<'all' | ModelCategory>[] = [
    { id: 'all', label: 'All Categories', badge: models.length },
    ...MODEL_CATEGORIES.map((cat) => ({
      id: cat.id,
      label: cat.title,
    })),
  ];

  return (
    <PageContainer maxWidth="max-w-6xl">
      <PageHeader
        eyebrow="Multi-Provider Catalog"
        title="NEXTGEN Model Selector"
        description="Explore Google Gemini, OpenRouter (openrouter/free & live catalog), verified zero-cost tiers, and frontier reasoning models."
        icon={<Cpu className="w-5 h-5" />}
        actions={
          <>
            <button
              type="button"
              onClick={() => void verifyModels(undefined, undefined, false)}
              disabled={verifyingModels}
              className="min-h-[40px] px-4 py-2 inline-flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {verifyingModels ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              <span>{verifyingModels ? 'Verifying...' : 'Verify Free Models'}</span>
            </button>

            {!confirmPaidProbe ? (
              <button
                type="button"
                onClick={() => setConfirmPaidProbe(true)}
                disabled={verifyingModels}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--ng-warning)]/40 bg-[var(--ng-warning-soft)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-warning)] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Probe Paid Tiers</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--ng-warning)]/50 bg-[var(--ng-warning-soft)] px-3 py-1.5">
                <span className="text-xs font-medium text-[var(--ng-text)] whitespace-nowrap">
                  Test paid models?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmPaidProbe(false);
                    void verifyModels(undefined, undefined, true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--ng-warning)] text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPaidProbe(false)}
                  className="px-2 py-1 text-xs text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void refreshModelsAndProviders()}
              disabled={modelsLoading}
              className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs sm:text-sm font-medium text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${modelsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Catalog</span>
            </button>
          </>
        }
      />

      {/* Provider Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((prov) => (
          <div
            key={prov.id}
            className="ng-card p-4 flex items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display font-bold text-sm text-[var(--ng-text)]">
                  {prov.name}
                </h2>
                <span className="text-xs text-[var(--ng-text-soft)]" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    prov.available ? 'text-[var(--ng-success)]' : 'text-[var(--ng-warning)]'
                  }`}
                >
                  {prov.available ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{prov.available ? 'Connected' : 'API Key Needed'}</span>
                </span>
              </div>
              <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
                {prov.requiresUserKeyHint}
              </p>
            </div>
            {!prov.available && (
              <button
                type="button"
                onClick={() => setSection('settings')}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold shrink-0 cursor-pointer whitespace-nowrap"
              >
                Connect
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--ng-text-soft)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models by name, provider, capability, or ID..."
              aria-label="Search models"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
            />
          </div>

          <SegmentedTabs
            items={providerTabs}
            activeId={providerFilter}
            onChange={setProviderFilter}
            ariaLabel="Filter models by provider"
          />
        </div>

        <SegmentedTabs
          items={categoryTabs}
          activeId={categoryTab}
          onChange={setCategoryTab}
          ariaLabel="Filter models by category"
        />
      </div>

      {/* Organized Catalog or Loading Skeleton */}
      {modelsLoading && models.length === 0 ? (
        <CardGridSkeleton count={6} />
      ) : (
        <div className="space-y-8">
          {groupedSections.map((sec) => (
            <section key={sec.id} className="space-y-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-[var(--ng-border)] pb-2">
                <div>
                  <h2 className="font-display font-bold text-lg text-[var(--ng-text)]">
                    {sec.title}
                  </h2>
                  <p className="text-xs text-[var(--ng-text-muted)]">{sec.description}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[var(--ng-text-soft)] shrink-0">
                  {sec.items.length} {sec.items.length === 1 ? 'model' : 'models'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sec.items.map((model) => {
                  const isSelected =
                    model.provider === selectedProvider && model.id === selectedModelId;
                  const provStatus = providers.find((p) => p.id === model.provider);
                  const needsKey = provStatus
                    ? !provStatus.available
                    : model.availability === 'needs-key';
                  const statusInfo = getVerificationDisplay(model);
                  const StatusIcon = statusInfo.icon;
                  const freeVerified = isVerifiedFreeModel(model);
                  const ctxLabel = formatContextWindow(model.contextWindow);

                  return (
                    <div
                      key={`${sec.id}:${model.provider}:${model.id}`}
                      className={`ng-card p-5 flex flex-col justify-between gap-4 ${
                        isSelected
                          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)]'
                          : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display font-bold text-base text-[var(--ng-text)] truncate">
                              {model.name}
                            </h3>
                            <p className="text-[11px] font-mono text-[var(--ng-text-soft)] truncate">
                              {model.id}
                            </p>
                          </div>
                          <span className="text-[11px] font-medium text-[var(--ng-text-soft)] shrink-0 whitespace-nowrap">
                            {model.provider === 'gemini' ? 'Gemini' : 'OpenRouter'}
                          </span>
                        </div>

                        {/* Unboxed inline metadata bar */}
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                          <span
                            title={statusInfo.description}
                            className={`inline-flex items-center gap-1 font-semibold ${statusInfo.textClass}`}
                          >
                            <StatusIcon className="w-3 h-3 shrink-0" />
                            <span>{statusInfo.label}</span>
                          </span>
                          {ctxLabel && (
                            <>
                              <span className="text-[var(--ng-text-soft)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-[var(--ng-text-muted)]">
                                {ctxLabel}
                              </span>
                            </>
                          )}
                          {freeVerified && (
                            <>
                              <span className="text-[var(--ng-text-soft)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-[var(--ng-success)]">
                                Verified Free
                              </span>
                            </>
                          )}
                          {model.isRouter && (
                            <>
                              <span className="text-[var(--ng-text-soft)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-medium text-[var(--ng-cyan)]">
                                Dynamic Router
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm text-[var(--ng-text-muted)] leading-relaxed line-clamp-3">
                          {model.description}
                        </p>

                        {(model.verificationNote || model.verifiedAt) && (
                          <p className="text-[11px] text-[var(--ng-text-soft)] tabular-nums">
                            {model.verificationNote || 'Verified'}
                            {model.verifiedAt
                              ? ` · Checked ${new Date(model.verifiedAt).toLocaleTimeString()}`
                              : ''}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[var(--ng-text-muted)]">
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
                              <Code2 className="w-3 h-3 text-[var(--ng-cyan)]" /> Coding
                            </span>
                          )}
                          {model.capabilities.includes('reasoning') && (
                            <span className="inline-flex items-center gap-1">
                              <Sparkles className="w-3 h-3 text-[var(--ng-cyan)]" /> Reasoning
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[var(--ng-border)] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--ng-text-soft)] truncate">
                          {model.pricingLabel}
                        </span>

                        {(() => {
                          const lockedForGuest =
                            isGuest && !isGuestModelAllowed(model.provider, model.id);
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                if (lockedForGuest) {
                                  openSignInModal();
                                  return;
                                }
                                requestUseModel(model);
                              }}
                              title={lockedForGuest ? GUEST_LOCKED_LABEL : undefined}
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                                isSelected
                                  ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text)] border border-[var(--ng-border-strong)]'
                                  : lockedForGuest
                                    ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text-soft)] border border-[var(--ng-border)] hover:text-[var(--ng-text)]'
                                    : 'bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)]'
                              }`}
                            >
                              {isSelected ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />
                                  <span>Selected</span>
                                </>
                              ) : lockedForGuest ? (
                                <>
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>{GUEST_LOCKED_LABEL}</span>
                                </>
                              ) : needsKey ? (
                                <>
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>Connect Key</span>
                                </>
                              ) : (
                                <span>Use Model</span>
                              )}
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {!modelsLoading && filtered.length === 0 && (
        <EmptyStateCard
          icon={<Search className="w-5 h-5" />}
          title="No matching models found"
          description="Try clearing your search query or switching back to All Providers."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setProviderFilter('all');
                setCategoryTab('all');
              }}
              className="min-h-[38px] px-4 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          }
        />
      )}
    </PageContainer>
  );
}
