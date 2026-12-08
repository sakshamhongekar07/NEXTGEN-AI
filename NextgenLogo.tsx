import { memo, useEffect, useId, useState } from 'react';
import { useConnectivity } from '../../contexts/ConnectivityContext.tsx';

const ORIGINAL_LOGO_SRC = '/assets/aistudio/NEXTGEN-original-logo_2__3103891d.png';
let cachedLogoUrl: string | null = null;
let logoPreloadStarted = false;

export type NextgenLogoIntensity = 'idle' | 'subtle' | 'thinking' | 'hero';

export const NextgenLogo = memo(function NextgenLogo({
  size = 32,
  showWordmark = true,
  compact = false,
  intensity = 'idle',
}: {
  size?: number;
  showWordmark?: boolean;
  compact?: boolean;
  intensity?: NextgenLogoIntensity;
}) {
  const { isOffline } = useConnectivity();
  const uid = useId();
  const orbitGradId = `ng-orbit-grad-${uid}`;
  const mainGradId = `ng-grad-main-${uid}`;
  const [imgFailed, setImgFailed] = useState(false);
  const [logoSrc, setLogoSrc] = useState<string>(() => cachedLogoUrl || ORIGINAL_LOGO_SRC);

  useEffect(() => {
    if (cachedLogoUrl) {
      setLogoSrc(cachedLogoUrl);
      return;
    }
    if (logoPreloadStarted || isOffline || typeof window === 'undefined') return;
    logoPreloadStarted = true;
    void fetch(ORIGINAL_LOGO_SRC)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            cachedLogoUrl = reader.result;
            setLogoSrc(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {
        // Fallback SVG remains ready
      });
  }, [isOffline]);

  const useFallbackSvg = imgFailed || (isOffline && !cachedLogoUrl);
  const animated = intensity !== 'idle';
  const showParticles = intensity === 'thinking' || intensity === 'hero';
  const outerPad = intensity === 'hero' ? 10 : intensity === 'thinking' ? 6 : intensity === 'subtle' ? 4 : 0;
  const totalSize = size + outerPad * 2;

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="relative inline-flex items-center justify-center shrink-0"
        style={{ width: totalSize, height: totalSize }}
      >
        {/* Soft ambient aura glow */}
        {animated && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl ng-energy-glow pointer-events-none"
            style={{
              background:
                intensity === 'hero'
                  ? 'radial-gradient(circle, rgba(124,58,237,0.42) 0%, rgba(34,211,238,0.22) 48%, transparent 74%)'
                  : intensity === 'thinking'
                    ? 'radial-gradient(circle, rgba(124,58,237,0.36) 0%, rgba(56,189,248,0.22) 55%, transparent 75%)'
                    : 'radial-gradient(circle, rgba(124,58,237,0.24) 0%, rgba(34,211,238,0.12) 60%, transparent 75%)',
              filter: 'blur(4px)',
            }}
          />
        )}

        {/* Primary rotating orbital gradient ring */}
        {animated && (
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              intensity === 'thinking' ? 'ng-orbit-cw-fast' : 'ng-orbit-cw'
            }`}
          >
            <defs>
              <linearGradient id={orbitGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#7C3AED" />
                <stop offset="50%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#22D3EE" />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke={`url(#${orbitGradId})`}
              strokeWidth={intensity === 'hero' ? '3.2' : '3.5'}
              strokeLinecap="round"
              strokeDasharray={intensity === 'thinking' ? '72 48 28 48' : '115 80'}
              opacity={intensity === 'subtle' ? '0.68' : '0.92'}
            />
            {showParticles && (
              <circle cx="50" cy="5" r="3.6" fill="#22D3EE" />
            )}
          </svg>
        )}

        {/* Counter-rotating accent arc & energy particles for thinking & hero */}
        {showParticles && (
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none ng-orbit-ccw"
          >
            <circle
              cx="50"
              cy="50"
              r="39"
              fill="none"
              stroke="#A855F7"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="34 86 24 86"
              opacity="0.72"
            />
            <circle cx="89" cy="50" r="2.8" fill="#818CF8" className="ng-particle-spark" />
            <circle cx="11" cy="50" r="2.4" fill="#22D3EE" className="ng-particle-spark" />
          </svg>
        )}

        {/* Original NEXTGEN PNG Foundation (cached in memory for offline use) */}
        {!useFallbackSvg ? (
          <img
            src={logoSrc}
            alt="NEXTGEN AI logo"
            width={size}
            height={size}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            style={{ width: size, height: size }}
            className="relative z-10 shrink-0 rounded-xl object-cover border border-[var(--ng-border-strong)] bg-[var(--ng-surface-2)] shadow-xs"
          />
        ) : (
          <svg
            width={size}
            height={size}
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="relative z-10 shrink-0"
          >
            <defs>
              <linearGradient id={mainGradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="var(--ng-accent)" />
                <stop offset="100%" stopColor="var(--ng-cyan)" />
              </linearGradient>
            </defs>
            <rect
              x="2"
              y="2"
              width="36"
              height="36"
              rx="10"
              fill="var(--ng-surface-2)"
              stroke={`url(#${mainGradId})`}
              strokeWidth="2"
            />
            <path
              d="M12.5 27.5V12.5L23 23.5V12.5"
              stroke={`url(#${mainGradId})`}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-display font-bold tracking-tight text-[var(--ng-text)] ${
              compact ? 'text-sm' : 'text-base'
            }`}
          >
            NEXTGEN <span className="text-[var(--ng-cyan)]">AI</span>
          </span>
          {!compact && (
            <span className="text-[10px] font-medium tracking-wide text-[var(--ng-text-soft)] mt-0.5 whitespace-nowrap">
              AI Model Hub
            </span>
          )}
        </div>
      )}
    </div>
  );
});
