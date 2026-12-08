import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  classifyConnectivityError,
  probeBackendHealth,
  type HealthProbeResult,
} from '../utils/networkLogic.ts';

export type ConnectivityStatus = 'online' | 'offline' | 'backend-unreachable';

interface ConnectivityContextValue {
  browserOnline: boolean;
  backendReachable: boolean;
  status: ConnectivityStatus;
  isOffline: boolean;
  isChecking: boolean;
  justRestored: boolean;
  lastErrorReason: string | null;
  lastCheckedAt: string | null;
  retryConnection: () => Promise<boolean>;
  reportRequestFailure: (err: unknown) => void;
  dismissRestoredNotice: () => void;
}

const ConnectivityContext = createContext<ConnectivityContextValue | null>(null);

export function ConnectivityProvider({ children }: { children: React.ReactNode }) {
  const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  const [browserOnline, setBrowserOnline] = useState<boolean>(initialOnline);
  const [backendReachable, setBackendReachable] = useState<boolean>(initialOnline);
  const [status, setStatus] = useState<ConnectivityStatus>(initialOnline ? 'online' : 'offline');
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [justRestored, setJustRestored] = useState<boolean>(false);
  const [lastErrorReason, setLastErrorReason] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const wasOfflineRef = useRef<boolean>(!initialOnline);
  const restoredTimerRef = useRef<number | null>(null);
  const probingRef = useRef<boolean>(false);

  const applyProbeResult = useCallback((result: HealthProbeResult, navOnline: boolean) => {
    setBrowserOnline(navOnline);
    setLastCheckedAt(new Date().toISOString());

    if (result.reachable) {
      setBackendReachable(true);
      setStatus('online');
      setLastErrorReason(null);

      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustRestored(true);
        if (restoredTimerRef.current) {
          clearTimeout(restoredTimerRef.current);
        }
        restoredTimerRef.current = window.setTimeout(() => {
          setJustRestored(false);
        }, 4500);
        window.dispatchEvent(new CustomEvent('nextgen-connection-restored'));
      }
      return true;
    }

    wasOfflineRef.current = true;
    setJustRestored(false);
    setBackendReachable(false);
    setLastErrorReason(result.reason ?? 'Unable to connect to the internet or backend service.');
    setStatus(!navOnline || result.statusKind === 'offline' ? 'offline' : 'backend-unreachable');
    return false;
  }, []);

  const retryConnection = useCallback(async (): Promise<boolean> => {
    if (probingRef.current) return backendReachable;
    probingRef.current = true;
    setIsChecking(true);
    try {
      const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const result = await probeBackendHealth(fetch, 4500, navOnline);
      return applyProbeResult(result, navOnline);
    } finally {
      probingRef.current = false;
      setIsChecking(false);
    }
  }, [applyProbeResult, backendReachable]);

  const reportRequestFailure = useCallback((err: unknown) => {
    const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const classified = classifyConnectivityError(err, navOnline);
    if (!classified.isConnectivityIssue) return;

    wasOfflineRef.current = true;
    setJustRestored(false);
    setBrowserOnline(navOnline);
    setBackendReachable(false);
    setLastErrorReason(classified.message);
    setStatus(!navOnline || classified.kind === 'offline' ? 'offline' : 'backend-unreachable');
  }, []);

  const dismissRestoredNotice = useCallback(() => {
    setJustRestored(false);
    if (restoredTimerRef.current) {
      clearTimeout(restoredTimerRef.current);
      restoredTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    void retryConnection();

    const handleOnline = () => {
      setBrowserOnline(true);
      void retryConnection();
    };

    const handleOffline = () => {
      wasOfflineRef.current = true;
      setJustRestored(false);
      setBrowserOnline(false);
      setBackendReachable(false);
      setStatus('offline');
      setLastErrorReason('Your device is offline.');
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void retryConnection();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (restoredTimerRef.current) {
        clearTimeout(restoredTimerRef.current);
      }
    };
  }, [retryConnection]);

  // Automatic background recovery polling (faster while offline/unreachable so recovery is seamless)
  useEffect(() => {
    const intervalMs = status === 'online' ? 30_000 : 8_000;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void retryConnection();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [status, retryConnection]);

  const isOffline = !browserOnline || !backendReachable || status !== 'online';

  return (
    <ConnectivityContext.Provider
      value={{
        browserOnline,
        backendReachable,
        status,
        isOffline,
        isChecking,
        justRestored,
        lastErrorReason,
        lastCheckedAt,
        retryConnection,
        reportRequestFailure,
        dismissRestoredNotice,
      }}
    >
      {children}
    </ConnectivityContext.Provider>
  );
}

export function useConnectivity(): ConnectivityContextValue {
  const ctx = useContext(ConnectivityContext);
  if (!ctx) {
    throw new Error('useConnectivity must be used inside ConnectivityProvider.');
  }
  return ctx;
}
