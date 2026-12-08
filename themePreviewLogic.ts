import { normalizeThemeId, THEMES } from '../config/models.ts';
import type { AnyThemeId, ThemeId } from '../shared/chatTypes.ts';

export interface ThemePreviewState {
  appliedTheme: ThemeId;
  previewTheme: ThemeId | null;
}

export function createThemePreviewState(initialTheme?: AnyThemeId | null): ThemePreviewState {
  return {
    appliedTheme: normalizeThemeId(initialTheme),
    previewTheme: null,
  };
}

export function beginThemePreview(
  state: ThemePreviewState,
  candidate: AnyThemeId
): ThemePreviewState {
  const next = normalizeThemeId(candidate);
  return {
    ...state,
    previewTheme: next,
  };
}

export function cancelThemePreview(state: ThemePreviewState): ThemePreviewState {
  return {
    ...state,
    previewTheme: null,
  };
}

export function commitThemePreview(
  state: ThemePreviewState,
  explicitTheme?: AnyThemeId
): ThemePreviewState {
  const next = normalizeThemeId(explicitTheme ?? state.previewTheme ?? state.appliedTheme);
  return {
    appliedTheme: next,
    previewTheme: null,
  };
}

export function getEffectiveThemeId(state: ThemePreviewState): ThemeId {
  return state.previewTheme ?? state.appliedTheme;
}

export function isThemeDark(themeId: ThemeId): boolean {
  return (THEMES.find((t) => t.id === themeId) ?? THEMES[0]).isDark;
}
