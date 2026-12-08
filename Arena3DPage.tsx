import { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { NextgenVelocityScene } from '../three/NextgenVelocityScene.ts';
import { createInitialVelocityState, type NeonVelocityState } from '../three/neonVelocityLogic.ts';
import { velocitySfx } from '../three/soundFx.ts';

const BEST_SCORE_STORAGE_KEY = 'nextgen_neon_velocity_best_v1';

export function Arena3DPage() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<NextgenVelocityScene | null>(null);

  const [initialBest] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY) || 0);
      return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    } catch {
      return 0;
    }
  });

  const [autostart] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });

  const [hud, setHud] = useState<NeonVelocityState>(() =>
    createInitialVelocityState(initialBest, autostart ? 'PLAYING' : 'TITLE')
  );
  const [muted, setMuted] = useState<boolean>(false);
  const [fullViewport, setFullViewport] = useState<boolean>(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new NextgenVelocityScene(el, initialBest, autostart, (nextHud) => {
      setHud(nextHud);
      try {
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(nextHud.bestScore)));
      } catch {
        // ignore storage errors
      }
    });
    sceneRef.current = engine;

    return () => {
      engine.dispose();
      sceneRef.current = null;
    };
  }, [initialBest, autostart]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    velocitySfx.setMuted(next);
  };

  return (
    <div
      className={
        fullViewport
          ? 'fixed inset-0 z-50 bg-[#050816] flex flex-col overflow-hidden select-none'
          : 'flex-1 relative min-h-[480px] h-full bg-[#050816] overflow-hidden select-none'
      }
    >
      {/* Dedicated Full-Bleed WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Perimeter HUD (strictly <= 2 compact corner clusters, zero backdrop-blur) */}
      <div className="relative z-10 flex items-start justify-between gap-2 px-3 sm:px-5 pt-3 pointer-events-none">
        {hud.phase !== 'TITLE' ? (
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-700 bg-[#0a1024] px-3.5 py-2 text-xs text-slate-100 shadow-lg font-mono tabular-nums">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">SCORE</span>
              <span className="font-bold text-cyan-300">{Math.round(hud.score).toLocaleString()}</span>
            </div>
            <span className="text-slate-700">|</span>
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="text-slate-400">BEST</span>
              <span className="font-semibold text-violet-300">
                {Math.round(hud.bestScore).toLocaleString()}
              </span>
            </div>
            <span className="hidden sm:inline text-slate-700">|</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">DIST</span>
              <span className="font-semibold text-white">{Math.round(hud.distance)}m</span>
            </div>
          </div>
        ) : (
          <div />
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          {hud.phase !== 'TITLE' && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-700 bg-[#0a1024] px-3 py-2 text-xs text-slate-100 shadow-lg font-mono tabular-nums">
              <div className="flex items-center gap-1" aria-label="Shields remaining">
                <Shield className="w-3.5 h-3.5 text-cyan-300" />
                <span>
                  {hud.shields}/{hud.maxShields}
                </span>
              </div>
              <span className="text-slate-700">|</span>
              <div className="flex items-center gap-1" aria-label="Energy orbs collected">
                <Zap className="w-3.5 h-3.5 text-violet-300" />
                <span>{hud.orbsCollected}</span>
              </div>
              {hud.combo > 1 && (
                <span className="px-1.5 py-0.5 rounded bg-violet-600 text-[11px] font-bold text-white">
                  x{hud.combo}
                </span>
              )}
            </div>
          )}

          {hud.phase === 'PLAYING' && (
            <button
              type="button"
              onClick={() => sceneRef.current?.togglePause()}
              aria-label="Pause run"
              className="h-9 px-2.5 rounded-xl border border-slate-700 bg-[#0a1024] hover:bg-slate-800 text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 text-cyan-300" />
              <span className="hidden sm:inline">Pause</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="h-9 w-9 rounded-xl border border-slate-700 bg-[#0a1024] hover:bg-slate-800 text-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setFullViewport((f) => !f)}
            aria-label={fullViewport ? 'Exit full viewport' : 'Expand full viewport'}
            className="h-9 w-9 rounded-xl border border-slate-700 bg-[#0a1024] hover:bg-slate-800 text-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            {fullViewport ? (
              <Minimize2 className="w-4 h-4 text-cyan-300" />
            ) : (
              <Maximize2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>
        </div>
      </div>

      {/* Live 3D Title Overlay (Calm Negative Space + Custom SVG Emblem + Primary CTA) */}
      {hud.phase === 'TITLE' && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-between py-10 px-4">
          <div className="mt-4 sm:mt-8 flex flex-col items-center text-center gap-4">
            <svg
              viewBox="0 0 520 118"
              className="w-[300px] sm:w-[460px] max-w-full h-auto drop-shadow-[0_6px_24px_rgba(34,211,238,0.35)]"
              role="img"
              aria-label="NEXTGEN Neon Velocity"
            >
              <defs>
                <linearGradient id="ngVelGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#22d3ee" />
                  <stop offset="55%" stopColor="#8b5cf6" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
              </defs>
              <path
                d="M28 54 L64 26 L96 54 L64 82 Z"
                fill="none"
                stroke="url(#ngVelGrad)"
                strokeWidth="4"
              />
              <path d="M52 54 L64 40 L76 54 L64 68 Z" fill="#22d3ee" />
              <text
                x="116"
                y="48"
                fill="#94a3b8"
                fontFamily="monospace"
                fontSize="14"
                letterSpacing="6"
              >
                NEXTGEN 3D ENGINE
              </text>
              <text
                x="114"
                y="86"
                fill="url(#ngVelGrad)"
                fontFamily="system-ui, sans-serif"
                fontWeight="800"
                fontSize="38"
                letterSpacing="2"
              >
                NEON VELOCITY
              </text>
            </svg>

            {hud.bestScore > 0 && (
              <p className="font-mono tabular-nums text-xs text-cyan-300 tracking-wider uppercase">
                Best Run: {Math.round(hud.bestScore).toLocaleString()}
              </p>
            )}

            <button
              type="button"
              data-start="true"
              onClick={() => sceneRef.current?.startGame()}
              className="pointer-events-auto min-h-[48px] px-8 rounded-xl bg-[#06b6d4] hover:bg-[#22d3ee] text-slate-950 font-display font-extrabold text-sm tracking-wide inline-flex items-center gap-2.5 shadow-[0_0_28px_rgba(34,211,238,0.45)] cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Launch Run</span>
            </button>
          </div>

          <p className="text-[11px] sm:text-xs font-mono text-slate-300 tracking-wide text-center bg-[#060a18]/85 px-4 py-1.5 rounded-full border border-slate-800">
            A / D or ← / → Steer · W / ↑ / Space Jump · P / Esc Pause
          </p>
        </div>
      )}

      {/* Paused Modal */}
      {hud.phase === 'PAUSED' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#050816]/80">
          <div className="max-w-xs w-full rounded-2xl border border-slate-700 bg-[#0b1228] p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-white">Run Paused</h2>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => sceneRef.current?.togglePause()}
                className="min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => sceneRef.current?.startGame()}
                className="min-h-[42px] rounded-xl border border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100 text-sm font-medium cursor-pointer"
              >
                Restart Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {hud.phase === 'GAME_OVER' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#050816]/85">
          <div className="max-w-sm w-full rounded-2xl border border-rose-500/60 bg-[#0b1228] p-6 text-center space-y-4 shadow-2xl">
            <div className="space-y-1">
              <p className="text-[11px] font-mono uppercase tracking-wider text-rose-400">
                Shields Depleted
              </p>
              <h2 className="font-display text-2xl font-extrabold text-white">Run Complete</h2>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-700 bg-[#070c1c] p-3 font-mono tabular-nums">
              <div>
                <p className="text-[10px] text-slate-400">SCORE</p>
                <p className="text-sm font-bold text-cyan-300">{Math.round(hud.score)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">DISTANCE</p>
                <p className="text-sm font-bold text-white">{Math.round(hud.distance)}m</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">ORBS</p>
                <p className="text-sm font-bold text-violet-300">{hud.orbsCollected}</p>
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={() => sceneRef.current?.startGame()}
              className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Touch Controls (Playing) */}
      {hud.phase === 'PLAYING' && (
        <div className="sm:hidden absolute bottom-4 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => sceneRef.current?.shiftLane(-1)}
              aria-label="Steer left"
              className="w-12 h-12 rounded-xl border border-slate-700 bg-[#0a1024] text-white text-base font-bold"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => sceneRef.current?.shiftLane(1)}
              aria-label="Steer right"
              className="w-12 h-12 rounded-xl border border-slate-700 bg-[#0a1024] text-white text-base font-bold"
            >
              →
            </button>
          </div>

          <button
            type="button"
            onClick={() => sceneRef.current?.triggerJumpInput()}
            aria-label="Jump"
            className="pointer-events-auto h-12 px-5 rounded-xl bg-cyan-500 text-slate-950 font-extrabold text-xs tracking-wide shadow-lg"
          >
            JUMP
          </button>
        </div>
      )}
    </div>
  );
}
