import { memo, useId, useSyncExternalStore } from 'react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

export function preloadEnergyOrbOnce(): Promise<string | null> {
  return Promise.resolve(null);
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener('change', onStoreChange);
  return () => mq.removeEventListener('change', onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export type EnergyOrbMode =
  | 'idle'
  | 'preparing'
  | 'thinking'
  | 'streaming'
  | 'completed'
  | 'stopped'
  | 'error';

/**
 * Seamless 60fps GPU-composited glowing cyan-electric-blue-violet energy orb.
 * All continuous animations strictly target transform (translate3d/scale3d/rotate)
 * and opacity within an isolated compositor layer, halting immediately when
 * completed, stopped, or errored.
 */
export const NextgenEnergyOrb = memo(function NextgenEnergyOrb({
  size = 56,
  mode = 'thinking',
  subtle = false,
  label,
  className = '',
}: {
  size?: number;
  mode?: EnergyOrbMode;
  subtle?: boolean;
  label?: string;
  className?: string;
}) {
  const { isDark } = useTheme();
  const arcGradId = useId();
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
  const isLightTheme = !isDark;

  const isPreparingOrThinking = mode === 'preparing' || mode === 'thinking';
  const isStreaming = mode === 'streaming';
  const isKineticThinking = !reducedMotion && isPreparingOrThinking;
  const isKineticStreaming = !reducedMotion && isStreaming;
  const isHalted = mode === 'completed' || mode === 'stopped' || mode === 'error';

  const glowIntensity = subtle ? 0.55 : 1;

  const outerGlow = (() => {
    if (mode === 'error') {
      return isLightTheme
        ? '0 0 12px rgba(225, 29, 72, 0.28)'
        : '0 0 16px rgba(251, 113, 133, 0.28)';
    }
    if (mode === 'stopped') {
      return isLightTheme
        ? '0 0 8px rgba(100, 116, 139, 0.18)'
        : '0 0 10px rgba(148, 163, 184, 0.18)';
    }
    if (mode === 'completed') {
      return isLightTheme
        ? '0 0 10px rgba(14, 165, 233, 0.22)'
        : '0 0 12px rgba(34, 211, 238, 0.2)';
    }
    if (isPreparingOrThinking) {
      return isLightTheme
        ? `0 0 ${Math.round(22 * glowIntensity)}px rgba(14, 165, 233, 0.42), 0 0 ${Math.round(42 * glowIntensity)}px rgba(109, 40, 217, 0.28)`
        : `0 0 ${Math.round(28 * glowIntensity)}px rgba(34, 211, 238, 0.36), 0 0 ${Math.round(50 * glowIntensity)}px rgba(124, 58, 237, 0.3)`;
    }
    if (isStreaming) {
      return isLightTheme
        ? '0 0 16px rgba(14, 165, 233, 0.3), 0 0 28px rgba(109, 40, 217, 0.18)'
        : '0 0 20px rgba(34, 211, 238, 0.26), 0 0 36px rgba(124, 58, 237, 0.2)';
    }
    return isLightTheme
      ? '0 0 14px rgba(14, 165, 233, 0.28), 0 0 26px rgba(109, 40, 217, 0.16)'
      : '0 0 18px rgba(34, 211, 238, 0.22), 0 0 32px rgba(124, 58, 237, 0.18)';
  })();

  const containerMotion = reducedMotion
    ? ''
    : mode === 'preparing'
      ? 'ng-orb-preparing'
      : mode === 'thinking'
        ? 'ng-orb-thinking'
        : mode === 'streaming'
          ? 'ng-orb-streaming'
          : mode === 'idle'
            ? 'ng-orb-idle'
            : '';

  const coreBackground =
    mode === 'error'
      ? 'radial-gradient(circle at 46% 42%, #fecdd3 0%, #fb7185 32%, #e11d48 68%, #4c0519 100%)'
      : mode === 'stopped'
        ? isLightTheme
          ? 'radial-gradient(circle at 46% 42%, #e2e8f0 0%, #94a3b8 36%, #64748b 72%, #334155 100%)'
          : 'radial-gradient(circle at 46% 42%, #cbd5e1 0%, #64748b 38%, #334155 74%, #0f172a 100%)'
        : isLightTheme
          ? 'radial-gradient(circle at 46% 42%, #e0f2fe 0%, #38bdf8 26%, #2563eb 58%, #5b21b6 86%, #1e1b4b 100%)'
          : 'radial-gradient(circle at 46% 42%, #bae6fd 0%, #22d3ee 22%, #2563eb 54%, #6d28d9 82%, #090d1f 100%)';

  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      data-testid="nextgen-energy-orb"
      data-orb-mode={mode}
      className={`relative inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none ng-orb-shell transition-shadow duration-300 ${containerMotion} ${className}`}
      style={{
        width: size,
        height: size,
        boxShadow: outerGlow,
        background: coreBackground,
      }}
    >
      {/* Subtle cyan/violet outer pulse aura during active thinking */}
      {isKineticThinking && !subtle && size >= 40 && (
        <span
          aria-hidden="true"
          className="absolute inset-[2px] rounded-full border border-cyan-300/45 pointer-events-none ng-orb-ring-pulse"
        />
      )}

      {/* Primary swirling cyan / electric-blue plasma nebula (pure GPU rotate) */}
      <span
        aria-hidden="true"
        className={`absolute inset-[-18%] rounded-full pointer-events-none ${
          isKineticThinking
            ? 'ng-plasma-layer-a'
            : isKineticStreaming
              ? 'ng-plasma-layer-a-gentle'
              : ''
        }`}
        style={{
          background:
            mode === 'error'
              ? 'conic-gradient(from 30deg, rgba(251,113,133,0.75) 0deg, rgba(225,29,72,0.2) 140deg, rgba(251,113,133,0.75) 360deg)'
              : 'conic-gradient(from 30deg, rgba(34,211,238,0.85) 0deg, rgba(59,130,246,0.2) 95deg, rgba(139,92,246,0.8) 185deg, rgba(14,165,233,0.18) 275deg, rgba(34,211,238,0.85) 360deg)',
          filter: `blur(${Math.max(2, Math.round(size * 0.08))}px)`,
          opacity: isHalted
            ? 0.28
            : isPreparingOrThinking
              ? subtle
                ? 0.72
                : 0.92
              : isStreaming
                ? 0.65
                : 0.55,
          mixBlendMode: 'screen',
        }}
      />

      {/* Counter-flowing violet / sapphire energy filament (pure GPU rotate) */}
      <span
        aria-hidden="true"
        className={`absolute inset-[-12%] rounded-full pointer-events-none ${
          isKineticThinking
            ? 'ng-plasma-layer-b'
            : isKineticStreaming
              ? 'ng-plasma-layer-b-gentle'
              : ''
        }`}
        style={{
          background:
            'conic-gradient(from 210deg, rgba(168,85,247,0.75) 0deg, transparent 110deg, rgba(56,189,248,0.8) 200deg, transparent 310deg, rgba(168,85,247,0.75) 360deg)',
          filter: `blur(${Math.max(2, Math.round(size * 0.06))}px)`,
          opacity: isHalted ? 0.2 : isPreparingOrThinking ? (subtle ? 0.65 : 0.85) : 0.48,
          mixBlendMode: 'screen',
        }}
      />

      {/* Luminous inner core highlight (composited scale3d + opacity glow) */}
      <span
        aria-hidden="true"
        className={`absolute inset-[18%] rounded-full pointer-events-none ${
          isKineticThinking ? 'ng-orb-core-pulse' : ''
        }`}
        style={{
          background:
            mode === 'error'
              ? 'radial-gradient(circle at 42% 38%, rgba(255,255,255,0.85) 0%, rgba(253,164,175,0.5) 45%, transparent 100%)'
              : 'radial-gradient(circle at 42% 38%, rgba(255,255,255,0.95) 0%, rgba(125,211,252,0.78) 32%, rgba(37,99,235,0.28) 70%, transparent 100%)',
        }}
      />

      {/* Crisp orbital energy arc exclusively during active preparing/thinking */}
      {isKineticThinking && size >= 22 && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none ng-orbit-cw"
        >
          <defs>
            <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#60a5fa" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#c084fc" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke={`url(#${arcGradId})`}
            strokeWidth={size < 32 ? '3.4' : '2.4'}
            strokeLinecap="round"
            strokeDasharray="68 72 34 102"
          />
        </svg>
      )}
    </span>
  );
});
