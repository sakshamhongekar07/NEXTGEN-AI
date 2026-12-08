import type { ThemeId } from '../shared/chatTypes.ts';

export interface ThemeContrastTokens {
  id: ThemeId;
  name: string;
  isDark: boolean;
  bg: string;
  bgElevated: string;
  surface: string;
  surface2: string;
  text: string;
  textMuted: string;
  textSoft: string;
  accent: string;
  accentFg: string;
  cyan: string;
  danger: string;
  warning: string;
  success: string;
}

export const THEME_CONTRAST_PALETTES: Record<ThemeId, ThemeContrastTokens> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    isDark: true,
    bg: '#070b19',
    bgElevated: '#0b1126',
    surface: '#0f162e',
    surface2: '#172142',
    text: '#f1f5f9',
    textMuted: '#b8c7dc',
    textSoft: '#94a3b8',
    accent: '#7c3aed',
    accentFg: '#ffffff',
    cyan: '#22d3ee',
    danger: '#fb7185',
    warning: '#fbbf24',
    success: '#34d399',
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora',
    isDark: true,
    bg: '#041118',
    bgElevated: '#081b24',
    surface: '#0b202b',
    surface2: '#112e3d',
    text: '#ecfeff',
    textMuted: '#b2dbe6',
    textSoft: '#89bdcc',
    accent: '#0f766e',
    accentFg: '#ffffff',
    cyan: '#2dd4bf',
    danger: '#fda4af',
    warning: '#fcd34d',
    success: '#34d399',
  },
  sunrise: {
    id: 'sunrise',
    name: 'Sunrise',
    isDark: false,
    bg: '#fff8f3',
    bgElevated: '#ffffff',
    surface: '#ffffff',
    surface2: '#fff0e5',
    text: '#2a140d',
    textMuted: '#5c3326',
    textSoft: '#6e4132',
    accent: '#c2410c',
    accentFg: '#ffffff',
    cyan: '#9d174d',
    danger: '#be123c',
    warning: '#92400e',
    success: '#047857',
  },
  light: {
    id: 'light',
    name: 'Light',
    isDark: false,
    bg: '#f8fafc',
    bgElevated: '#ffffff',
    surface: '#ffffff',
    surface2: '#f1f5f9',
    text: '#0f172a',
    textMuted: '#334155',
    textSoft: '#475569',
    accent: '#2563eb',
    accentFg: '#ffffff',
    cyan: '#0369a1',
    danger: '#be123c',
    warning: '#92400e',
    success: '#047857',
  },
};

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return [r, g, b];
}

function linearizeChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastAuditPair {
  themeId: ThemeId;
  pair: string;
  ratio: number;
  passesAA: boolean;
}

export function auditAllThemesWcagAA(minRatio = 4.5): ContrastAuditPair[] {
  const results: ContrastAuditPair[] = [];
  for (const palette of Object.values(THEME_CONTRAST_PALETTES)) {
    const surfaces: Array<[string, string]> = [
      ['bg', palette.bg],
      ['surface', palette.surface],
      ['surface2', palette.surface2],
    ];
    const foregrounds: Array<[string, string]> = [
      ['text', palette.text],
      ['textMuted', palette.textMuted],
      ['textSoft', palette.textSoft],
      ['cyan', palette.cyan],
      ['danger', palette.danger],
      ['warning', palette.warning],
      ['success', palette.success],
    ];

    for (const [sName, sHex] of surfaces) {
      for (const [fName, fHex] of foregrounds) {
        const ratio = contrastRatio(fHex, sHex);
        results.push({
          themeId: palette.id,
          pair: `${fName} on ${sName}`,
          ratio,
          passesAA: ratio >= minRatio,
        });
      }
    }

    const accentRatio = contrastRatio(palette.accentFg, palette.accent);
    results.push({
      themeId: palette.id,
      pair: 'accentFg on accent',
      ratio: accentRatio,
      passesAA: accentRatio >= minRatio,
    });
  }
  return results;
}
