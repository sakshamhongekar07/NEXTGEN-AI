import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { THEMES } from '../config/models.ts';
import { loadStoredTheme, saveStoredTheme } from '../services/localStorageService.ts';
import type { AnyThemeId, ThemeId } from '../shared/chatTypes.ts';
import {
  beginThemePreview,
  cancelThemePreview,
  commitThemePreview,
  createThemePreviewState,
  getEffectiveThemeId,
  type ThemePreviewState,
} from '../utils/themePreviewLogic.ts';

interface ThemeContextValue {
  theme: ThemeId;
  previewTheme: ThemeId | null;
  effectiveTheme: ThemeId;
  isPreviewing: boolean;
  isDark: boolean;
  setTheme: (next: AnyThemeId) => void;
  startPreviewTheme: (next: AnyThemeId) => void;
  cancelPreviewTheme: () => void;
  applyTheme: (next?: AnyThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyThemeToDocument(themeId: ThemeId) {
  const meta = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const root = document.documentElement;
  root.setAttribute('data-theme', meta.id);
  if (meta.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ThemePreviewState>(() => {
    const initial = loadStoredTheme();
    if (typeof document !== 'undefined') {
      applyThemeToDocument(initial);
    }
    return createThemePreviewState(initial);
  });

  const effectiveTheme = getEffectiveThemeId(state);

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  useEffect(() => {
    saveStoredTheme(state.appliedTheme);
  }, [state.appliedTheme]);

  const setTheme = useCallback((next: AnyThemeId) => {
    setState((prev) => commitThemePreview(prev, next));
  }, []);

  const startPreviewTheme = useCallback((next: AnyThemeId) => {
    setState((prev) => beginThemePreview(prev, next));
  }, []);

  const handleCancelPreviewTheme = useCallback(() => {
    setState((prev) => cancelThemePreview(prev));
  }, []);

  const applyTheme = useCallback((next?: AnyThemeId) => {
    setState((prev) => commitThemePreview(prev, next));
  }, []);

  const meta = THEMES.find((t) => t.id === effectiveTheme) ?? THEMES[0];

  return (
    <ThemeContext.Provider
      value={{
        theme: state.appliedTheme,
        previewTheme: state.previewTheme,
        effectiveTheme,
        isPreviewing: state.previewTheme !== null && state.previewTheme !== state.appliedTheme,
        isDark: meta.isDark,
        setTheme,
        startPreviewTheme,
        cancelPreviewTheme: handleCancelPreviewTheme,
        applyTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider.');
  }
  return ctx;
}

