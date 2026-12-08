import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let displayMsg = error.message || 'An unexpected UI error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        displayMsg = `Cloud storage error (${parsed.operationType ?? 'operation'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, errorMessage: displayMsg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen ng-app-bg flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-[var(--ng-danger)]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-lg font-bold text-[var(--ng-text)]">
                Something went wrong
              </h1>
            </div>
            <p className="text-sm text-[var(--ng-text-muted)] leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-sm font-medium hover:bg-[var(--ng-accent-hover)] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
