import { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  BarChart3,
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Layers,
  MessageSquare,
  Zap,
} from 'lucide-react';
import {
  EmptyStateCard,
  PageContainer,
  PageHeader,
  SectionCard,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import {
  calculateRealAnalytics,
  estimateTokenCount,
} from '../services/telemetryService.ts';

const PALETTE = ['#7c3aed', '#06b6d4', '#10b981', '#d97706', '#ec4899', '#3b82f6'];

type AnalyticsRange = 'today' | '7days' | '30days' | 'all';

export function AnalyticsPage() {
  const { conversations, messagesByConv, setSection, addToast } = useApp();
  const { isDark } = useTheme();
  const [timeRange, setTimeRange] = useState<AnalyticsRange>('7days');
  const [telemetryTick, setTelemetryTick] = useState(0);

  // Live Token Calculator State
  const [calcText, setCalcText] = useState(
    'How does quantum entanglement enable secure communication protocols?'
  );

  // Listen for live background telemetry updates
  useEffect(() => {
    const onTelemetry = () => setTelemetryTick((t) => t + 1);
    window.addEventListener('nextgen-telemetry-updated', onTelemetry);
    return () => window.removeEventListener('nextgen-telemetry-updated', onTelemetry);
  }, []);

  // Compute genuine analytics from actual conversations and telemetry
  const analytics = useMemo(() => {
    return calculateRealAnalytics(conversations, messagesByConv, timeRange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, messagesByConv, timeRange, telemetryTick]);

  // Interactive Token Calculator metrics
  const calcMetrics = useMemo(() => {
    const chars = calcText.length;
    const words = calcText.trim() ? calcText.trim().split(/\s+/).length : 0;
    const tokens = estimateTokenCount(calcText);
    return {
      chars,
      words,
      tokens,
      estGeminiTokens: tokens,
      estClaudeTokens: Math.round(tokens * 1.05),
      estGptTokens: Math.round(tokens * 0.98),
    };
  }, [calcText]);

  const handleExportCSV = () => {
    if (analytics.modelBreakdown.length === 0 && analytics.recentRequests.length === 0) {
      addToast('info', 'No telemetry records to export yet. Start chatting to generate data.');
      return;
    }

    const headers =
      'Timestamp,Conversation,Model,Provider,Prompt Tokens,Completion Tokens,Total Tokens,Duration (ms),Status\n';
    const rows = analytics.recentRequests
      .map(
        (r) =>
          `"${r.timestamp}","${r.conversationTitle.replace(/"/g, '""')}","${r.modelId}","${r.provider}",${r.promptTokens},${r.completionTokens},${r.totalTokens},${r.durationMs},"${r.status}"`
      )
      .join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nextgen-real-telemetry-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('success', 'Real telemetry records exported as CSV.');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(analytics, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nextgen-real-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('success', 'Real telemetry report exported as JSON.');
  };

  const hasData = analytics.totalTokens > 0 || analytics.totalRequests > 0;

  const rangeTabs: SegmentedTabItem<AnalyticsRange>[] = [
    { id: 'today', label: 'Today' },
    { id: '7days', label: '7 Days' },
    { id: '30days', label: '30 Days' },
    { id: 'all', label: 'All Time' },
  ];

  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.1)';
  const axisStroke = isDark ? '#90a1b9' : '#475569';
  const promptColor = isDark ? '#8b5cf6' : '#6d28d9';
  const completionColor = isDark ? '#22d3ee' : '#0284c7';
  const tooltipStyle = {
    backgroundColor: 'var(--ng-bg-elevated)',
    border: '1px solid var(--ng-border-strong)',
    borderRadius: '0.75rem',
    color: 'var(--ng-text)',
    boxShadow: 'var(--ng-shadow-md)',
    fontSize: '12px',
  };

  return (
    <PageContainer maxWidth="max-w-6xl" className="pb-24">
      <PageHeader
        eyebrow="Real-Time Telemetry & Token Accounting"
        title="Token & Request Analytics"
        description="Live measurements calculated directly from your conversation history and API turns."
        icon={<BarChart3 className="w-5 h-5" />}
        actions={
          <>
            <SegmentedTabs
              items={rangeTabs}
              activeId={timeRange}
              onChange={setTimeRange}
              ariaLabel="Analytics time window"
            />
            <button
              type="button"
              onClick={handleExportCSV}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
              title="Export CSV Telemetry"
            >
              <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJSON}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] transition-colors cursor-pointer whitespace-nowrap"
              title="Export JSON Report"
            >
              <Download className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>JSON</span>
            </button>
          </>
        }
      />

      {/* Real KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ng-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
              Total Real Tokens
            </span>
            <Zap className="w-4 h-4 text-[var(--ng-cyan)]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[var(--ng-text)]">
              {analytics.totalTokens.toLocaleString()}
            </span>
            <span className="text-xs text-[var(--ng-text-soft)]">tokens</span>
          </div>
          <div className="text-xs text-[var(--ng-text-muted)] flex items-center justify-between pt-2 border-t border-[var(--ng-border)] tabular-nums">
            <span>
              Prompt:{' '}
              <strong className="text-[var(--ng-text)]">
                {analytics.totalPromptTokens.toLocaleString()}
              </strong>
            </span>
            <span>
              Completion:{' '}
              <strong className="text-[var(--ng-cyan)]">
                {analytics.totalCompletionTokens.toLocaleString()}
              </strong>
            </span>
          </div>
        </div>

        <div className="ng-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
              Total AI Requests
            </span>
            <Layers className="w-4 h-4 text-[var(--ng-cyan)]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[var(--ng-text)]">
              {analytics.totalRequests.toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-[var(--ng-success)] inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Live Turns</span>
            </span>
          </div>
          <p className="text-xs text-[var(--ng-text-muted)] pt-2 border-t border-[var(--ng-border)] tabular-nums">
            {conversations.length} saved conversation{conversations.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="ng-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
              Avg Tokens / Turn
            </span>
            <Cpu className="w-4 h-4 text-[var(--ng-cyan)]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[var(--ng-text)]">
              {analytics.avgTokensPerReq.toLocaleString()}
            </span>
            <span className="text-xs text-[var(--ng-text-soft)]">tokens</span>
          </div>
          <p className="text-xs text-[var(--ng-text-muted)] pt-2 border-t border-[var(--ng-border)]">
            Prompt depth &amp; output length average
          </p>
        </div>

        <div className="ng-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
              Models Used
            </span>
            <BarChart3 className="w-4 h-4 text-[var(--ng-cyan)]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[var(--ng-text)]">
              {analytics.modelBreakdown.length}
            </span>
            <span className="text-xs font-semibold text-[var(--ng-cyan)]">active</span>
          </div>
          <p className="text-xs text-[var(--ng-text-muted)] pt-2 border-t border-[var(--ng-border)] truncate">
            {analytics.modelBreakdown.slice(0, 2).map((m) => m.modelName).join(', ') ||
              'No models used yet'}
          </p>
        </div>
      </div>

      {/* Main Charts or Empty State */}
      {!hasData ? (
        <EmptyStateCard
          icon={<MessageSquare className="w-6 h-6" />}
          title="No Telemetry Recorded Yet"
          description="Telemetry is calculated in real time as you chat and use AI tools. Start a conversation to view token distribution, latency, and per-model metrics."
          action={
            <button
              type="button"
              onClick={() => setSection('chat')}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] font-semibold text-xs cursor-pointer"
            >
              Start a Chat Now
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SectionCard className="lg:col-span-2 flex flex-col">
            <div className="flex items-center justify-between mb-5 gap-2 flex-wrap">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ng-text)] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[var(--ng-cyan)]" />
                  <span>Token Consumption by Model</span>
                </h2>
                <p className="text-xs text-[var(--ng-text-muted)] mt-0.5">
                  Prompt vs. completion tokens across active models
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[var(--ng-text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: promptColor }}
                  />
                  Prompt
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: completionColor }}
                  />
                  Completion
                </span>
              </div>
            </div>

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.modelBreakdown}
                  margin={{ top: 10, right: 20, left: 0, bottom: 25 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis
                    dataKey="modelName"
                    stroke={axisStroke}
                    fontSize={11}
                    angle={-15}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis stroke={axisStroke} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }} />
                  <Bar
                    dataKey="promptTokens"
                    name="Prompt Tokens"
                    fill={promptColor}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="completionTokens"
                    name="Completion Tokens"
                    fill={completionColor}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard className="flex flex-col">
            <div className="mb-4">
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ng-text)] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Token Share Distribution</span>
              </h2>
              <p className="text-xs text-[var(--ng-text-muted)] mt-0.5">
                Proportional volume of tokens per model
              </p>
            </div>

            <div className="h-72 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.modelBreakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={92}
                    paddingAngle={4}
                    dataKey="totalTokens"
                    nameKey="modelName"
                    label={({ name, percent }) =>
                      `${(name ?? '').split(' ')[0]} ${((percent ?? 0) * 100).toFixed(0)}%`
                    }
                    labelLine={false}
                  >
                    {analytics.modelBreakdown.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Live Interactive Token Calculator */}
      <SectionCard className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ng-text)] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[var(--ng-cyan)]" />
              <span>Live Interactive Token Calculator</span>
            </h2>
            <p className="text-xs text-[var(--ng-text-muted)] mt-0.5">
              Type or paste text to estimate token counts across architectures before sending.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums text-[var(--ng-text-muted)]">
            <span>
              Chars: <strong className="text-[var(--ng-text)]">{calcMetrics.chars.toLocaleString()}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Words: <strong className="text-[var(--ng-text)]">{calcMetrics.words.toLocaleString()}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Est. Tokens:{' '}
              <strong className="text-[var(--ng-cyan)]">{calcMetrics.tokens.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        <textarea
          value={calcText}
          onChange={(e) => setCalcText(e.target.value)}
          rows={3}
          aria-label="Token calculator input"
          placeholder="Paste or type text here to calculate tokens in real-time..."
          className="w-full px-4 py-3 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)] focus:border-[var(--ng-border-strong)] focus:outline-none text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] text-sm resize-y"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 tabular-nums">
          <div className="p-3 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)]">
            <span className="text-[11px] text-[var(--ng-text-soft)] block">Gemini 2.5 / 4</span>
            <span className="font-display text-lg font-bold text-[var(--ng-text)]">
              {calcMetrics.estGeminiTokens.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)]">
            <span className="text-[11px] text-[var(--ng-text-soft)] block">Claude 3.5 Sonnet</span>
            <span className="font-display text-lg font-bold text-[var(--ng-cyan)]">
              {calcMetrics.estClaudeTokens.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)]">
            <span className="text-[11px] text-[var(--ng-text-soft)] block">GPT-4o</span>
            <span className="font-display text-lg font-bold text-[var(--ng-success)]">
              {calcMetrics.estGptTokens.toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)]">
            <span className="text-[11px] text-[var(--ng-text-soft)] block">Est. Free Tier</span>
            <span className="font-display text-lg font-bold text-[var(--ng-warning)]">$0.00</span>
          </div>
        </div>
      </SectionCard>

      {/* Real Recent Request History Table */}
      {analytics.recentRequests.length > 0 && (
        <SectionCard className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ng-text)] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Real Request Telemetry Log</span>
              </h2>
              <p className="text-xs text-[var(--ng-text-muted)] mt-0.5">
                Individual API turns logged during your active sessions
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--ng-text-soft)]">
              {analytics.recentRequests.length} logged events
            </span>
          </div>

          <div className="overflow-x-auto ng-scrollbar">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ng-border)] text-[var(--ng-text-soft)] font-semibold">
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Conversation</th>
                  <th className="py-2.5 px-3">Model</th>
                  <th className="py-2.5 px-3">Prompt</th>
                  <th className="py-2.5 px-3">Completion</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3">Latency</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ng-border)]">
                {analytics.recentRequests.slice(0, 15).map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-[var(--ng-surface-2)] transition-colors"
                  >
                    <td className="py-2.5 px-3 text-[var(--ng-text-muted)] whitespace-nowrap">
                      {new Date(req.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td
                      className="py-2.5 px-3 font-medium text-[var(--ng-text)] max-w-[200px] truncate"
                      title={req.conversationTitle}
                    >
                      {req.conversationTitle || 'Untitled Chat'}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--ng-text-muted)] font-mono text-[11px] whitespace-nowrap">
                      {req.modelId.replace(/^google\//, '')}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--ng-text)]">
                      {req.promptTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--ng-cyan)]">
                      {req.completionTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[var(--ng-text)]">
                      {req.totalTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--ng-text-muted)] whitespace-nowrap">
                      {req.durationMs ? `${req.durationMs}ms` : '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          req.status === 'success'
                            ? 'text-[var(--ng-success)]'
                            : 'text-[var(--ng-danger)]'
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </PageContainer>
  );
}
