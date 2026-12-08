// Client-side sign-in only. This does not secure data or API keys. Real protection requires a server-side authentication check on every backend endpoint.

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  firebaseInitError,
  googleProvider,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import { validateSignInForm, type SignInValidationResult } from '../utils/authGateLogic.ts';
import { setGuestSessionActive } from '../utils/guestMode.ts';

export interface GateSessionUser {
  email: string;
  displayName: string;
}

const GATE_SESSION_KEY = 'nextgen_ui_gate_user';

function loadGateSessionUser(): GateSessionUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GATE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GateSessionUser>;
    if (
      typeof parsed.email === 'string' &&
      parsed.email.includes('@') &&
      typeof parsed.displayName === 'string' &&
      parsed.displayName.trim()
    ) {
      return { email: parsed.email, displayName: parsed.displayName.trim() };
    }
  } catch {
    return null;
  }
  return null;
}

function mapGoogleAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was canceled before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups and try again.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not authorized for this preview domain yet.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled on the Firebase project yet.';
    case 'auth/network-request-failed':
      return 'Could not reach Google sign-in. Check your connection and try again.';
    default:
      return 'Unable to sign in with Google right now. You can continue as a guest or use email sign-in.';
  }
}

interface AuthContextValue {
  user: User | null;
  gateUser: GateSessionUser | null;
  isSignedIn: boolean;
  isGateUnlocked: boolean;
  isAuthLoading: boolean;
  isGuest: boolean;
  firebaseReady: boolean;
  firestoreOffline: boolean;
  authError: string | null;
  signInModalOpen: boolean;
  openSignInModal: () => void;
  closeSignInModal: () => void;
  signInToGate: (email: string, password: string) => SignInValidationResult;
  signOutGate: () => Promise<void>;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [gateUser, setGateUser] = useState<GateSessionUser | null>(() => {
    const initial = loadGateSessionUser();
    setGuestSessionActive(!initial);
    return initial;
  });
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(Boolean(auth));
  const [firestoreOffline, setFirestoreOffline] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(
    firebaseInitError ? 'Google sign-in setup is needed in this environment.' : null
  );
  const [signInModalOpen, setSignInModalOpen] = useState<boolean>(false);

  const isSignedIn = Boolean(user || gateUser);
  const isGuest = !isSignedIn;

  useEffect(() => {
    setGuestSessionActive(isGuest);
  }, [isGuest]);

  useEffect(() => {
    void testFirestoreConnection().then((res) => {
      setFirestoreOffline(res.offline);
    });

    if (!auth) {
      setIsAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setUser(firebaseUser);
        if (firebaseUser) {
          setGuestSessionActive(false);
          setSignInModalOpen(false);
        }
        setIsAuthLoading(false);
      },
      () => {
        setAuthError('Unable to check sign-in status right now.');
        setIsAuthLoading(false);
      }
    );

    return unsubscribe;
  }, []);

  const openSignInModal = useCallback(() => {
    setAuthError(null);
    setSignInModalOpen(true);
  }, []);

  const closeSignInModal = useCallback(() => {
    setAuthError(null);
    setSignInModalOpen(false);
  }, []);

  const signInToGate = useCallback((email: string, password: string): SignInValidationResult => {
    const result = validateSignInForm(email, password);
    if (!result.valid) {
      return result;
    }
    const nextUser: GateSessionUser = {
      email: result.email,
      displayName: result.displayName,
    };
    setGuestSessionActive(false);
    setGateUser(nextUser);
    setSignInModalOpen(false);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(GATE_SESSION_KEY, JSON.stringify(nextUser));
      } catch {
        // Ignore storage errors cleanly
      }
    }
    return result;
  }, []);

  const signOutUser = useCallback(async () => {
    if (!auth) return;
    setAuthError(null);
    await signOut(auth);
  }, []);

  const signOutGate = useCallback(async () => {
    setGuestSessionActive(true);
    setGateUser(null);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(GATE_SESSION_KEY);
      } catch {
        // Ignore storage errors cleanly
      }
    }
    if (auth?.currentUser) {
      await signOutUser();
    }
  }, [signOutUser]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    if (!auth || !googleProvider) {
      setAuthError('Google sign-in is not configured in this environment.');
      return false;
    }
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setGuestSessionActive(false);
      setSignInModalOpen(false);
      return true;
    } catch (err) {
      setAuthError(mapGoogleAuthError(err));
      return false;
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        gateUser,
        isSignedIn,
        isGateUnlocked: isSignedIn,
        isAuthLoading,
        isGuest,
        firebaseReady: Boolean(auth && !firebaseInitError),
        firestoreOffline,
        authError,
        signInModalOpen,
        openSignInModal,
        closeSignInModal,
        signInToGate,
        signOutGate,
        signInWithGoogle,
        signOutUser,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
