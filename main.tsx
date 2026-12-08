import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __ngMapsQuotaExceeded?: boolean;
  }
}

function emitMapsQuotaAlert(reason: string) {
  window.__ngMapsQuotaExceeded = true;
  window.dispatchEvent(new CustomEvent('nextgen-maps-quota-error', { detail: { reason } }));
}

// Tier 1 Case A Google Maps Demo Key Quota Defense: capture gm_authFailure and OverQuotaMapError
window.gm_authFailure = () => {
  emitMapsQuotaAlert(
    'Google Maps Platform authorization or demo key quota limit reached.'
  );
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const joined = args
    .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : ''))
    .join(' ');
  if (/OverQuotaMapError|QuotaExceededError|ApiTargetBlockedMapError/i.test(joined)) {
    emitMapsQuotaAlert(joined);
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);
