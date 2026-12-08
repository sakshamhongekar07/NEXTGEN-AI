import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : Info;
        const accentColor =
          toast.type === 'success'
            ? 'text-[var(--ng-success)]'
            : toast.type === 'error'
              ? 'text-[var(--ng-danger)]'
              : 'text-[var(--ng-cyan)]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl ng-glass-panel px-3.5 py-3"
            style={{ boxShadow: 'var(--ng-shadow-md)' }}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${accentColor}`} />
            <p className="text-xs sm:text-sm text-[var(--ng-text)] flex-1 leading-snug">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] p-0.5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
