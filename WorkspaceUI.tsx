import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { NextgenEnergyOrb } from './NextgenEnergyOrb.tsx';

export function PageContainer({
  children,
  maxWidth = 'max-w-6xl',
  className = '',
}: {
  children: React.ReactNode;
  maxWidth?: 'max-w-4xl' | 'max-w-5xl' | 'max-w-6xl' | 'max-w-7xl';
  className?: string;
}) {
  return (
    <div className="flex-1 overflow-y-auto ng-scrollbar px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className={`${maxWidth} mx-auto space-y-6 ${className}`}>{children}</div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  icon,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--ng-border)]">
      <div className="space-y-1.5 min-w-0">
        {eyebrow && (
          <p className="text-xs font-semibold tracking-wide text-[var(--ng-cyan)]">
            {eyebrow}
          </p>
        )}
        <div className="flex items-center gap-3">
          {icon && (
            <div className="w-9 h-9 rounded-xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
              {icon}
            </div>
          )}
          <h1
            className="font-display text-2xl sm:text-3xl font-bold text-[var(--ng-text)] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            {title}
          </h1>
        </div>
        {description && (
          <p className="text-sm text-[var(--ng-text-muted)] max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </header>
  );
}

export function SectionCard({
  children,
  className = '',
  padding = 'p-5',
}: {
  children: React.ReactNode;
  className?: string;
  padding?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] ${padding} ${className}`}
      style={{ boxShadow: 'var(--ng-shadow-sm)' }}
    >
      {children}
    </section>
  );
}

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export function SegmentedTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  className = '',
}: {
  items: SegmentedTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface-2)] ${className}`}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[var(--ng-surface)] text-[var(--ng-text)] border border-[var(--ng-border-strong)] shadow-xs'
                : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] border border-transparent'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--ng-text-soft)]">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-8 sm:p-10 text-center flex flex-col items-center justify-center space-y-3"
      style={{ boxShadow: 'var(--ng-shadow-sm)' }}
    >
      <div className="w-11 h-11 rounded-2xl bg-[var(--ng-surface-2)] border border-[var(--ng-border)] flex items-center justify-center text-[var(--ng-cyan)]">
        {icon}
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="font-display font-semibold text-base text-[var(--ng-text)]">
          {title}
        </h3>
        <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function InlineBanner({
  tone = 'info',
  title,
  message,
  action,
  className = '',
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  message: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const toneStyles = {
    info: {
      wrap: 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-[var(--ng-text)]',
      icon: <Info className="w-4 h-4 text-[var(--ng-cyan)] shrink-0 mt-0.5" />,
    },
    success: {
      wrap: 'border-[var(--ng-success)]/40 bg-[var(--ng-success-soft)] text-[var(--ng-text)]',
      icon: <CheckCircle2 className="w-4 h-4 text-[var(--ng-success)] shrink-0 mt-0.5" />,
    },
    warning: {
      wrap: 'border-[var(--ng-warning)]/40 bg-[var(--ng-warning-soft)] text-[var(--ng-text)]',
      icon: <AlertTriangle className="w-4 h-4 text-[var(--ng-warning)] shrink-0 mt-0.5" />,
    },
    danger: {
      wrap: 'border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] text-[var(--ng-text)]',
      icon: <AlertCircle className="w-4 h-4 text-[var(--ng-danger)] shrink-0 mt-0.5" />,
    },
  }[tone];

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 flex items-start justify-between gap-3 flex-wrap ${toneStyles.wrap} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1 text-xs sm:text-sm">
        {toneStyles.icon}
        <div className="min-w-0 space-y-0.5">
          {title && <p className="font-semibold text-[var(--ng-text)]">{title}</p>}
          <div className="text-[var(--ng-text-muted)] leading-relaxed">{message}</div>
        </div>
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function LoadingOrbState({ label = 'Processing request...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
      <NextgenEnergyOrb size={44} mode="thinking" label={label} />
      <p className="text-xs font-medium text-[var(--ng-text-muted)]">{label}</p>
    </div>
  );
}

export function MessageListSkeleton({ label = 'Loading conversation history...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex-1 overflow-hidden px-3 sm:px-4 py-6"
    >
      <div className="max-w-[720px] mx-auto space-y-5">
        <div className="flex justify-end">
          <div className="w-[72%] sm:w-[54%] rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-4 space-y-2 animate-pulse">
            <div className="h-3 w-16 rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3.5 w-full rounded-md bg-[var(--ng-surface-2)]" />
          </div>
        </div>
        <div className="flex gap-3">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[var(--ng-surface-2)] border border-[var(--ng-border)] shrink-0 animate-pulse" />
          <div className="flex-1 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-4 space-y-2.5 animate-pulse">
            <div className="h-3 w-28 rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3.5 w-full rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3.5 w-11/12 rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3.5 w-3/4 rounded-md bg-[var(--ng-surface-2)]" />
          </div>
        </div>
        <p className="text-center text-xs text-[var(--ng-text-soft)]">{label}</p>
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading catalog items"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="ng-card p-5 space-y-3 animate-pulse"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="h-4 w-36 rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3 w-14 rounded-md bg-[var(--ng-surface-2)]" />
          </div>
          <div className="h-3 w-24 rounded-md bg-[var(--ng-surface-2)]" />
          <div className="space-y-1.5 pt-1">
            <div className="h-3 w-full rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-3 w-5/6 rounded-md bg-[var(--ng-surface-2)]" />
          </div>
          <div className="pt-3 border-t border-[var(--ng-border)] flex items-center justify-between">
            <div className="h-3 w-28 rounded-md bg-[var(--ng-surface-2)]" />
            <div className="h-9 w-24 rounded-xl bg-[var(--ng-surface-2)]" />
          </div>
        </div>
      ))}
    </div>
  );
}
