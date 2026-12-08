import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, SkipForward } from 'lucide-react';
import {
  BRAND_INTRO_VIDEO_SRC,
  INTRO_SAFETY_TIMEOUT_MS,
} from '../../utils/introLogic.ts';

export function BrandIntroOverlay({
  open,
  onFinish,
}: {
  open: boolean;
  onFinish: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const [exiting, setExiting] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onFinish();
    }, 450);
  }, [onFinish]);

  useEffect(() => {
    if (!open) {
      completedRef.current = false;
      setExiting(false);
      setVideoReady(false);
      setAutoplayBlocked(false);
      return;
    }

    completedRef.current = false;
    setExiting(false);
    setVideoReady(false);
    setAutoplayBlocked(false);

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.currentTime = 0;
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setAutoplayBlocked(true);
        });
      }
    }

    const safetyTimer = window.setTimeout(() => {
      finishIntro();
    }, INTRO_SAFETY_TIMEOUT_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(safetyTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, finishIntro]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="NEXTGEN AI Brand Introduction"
      data-testid="brand-intro-overlay"
      className={`fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center overflow-hidden transition-opacity duration-450 ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: '#000000',
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(14, 165, 233, 0.12) 0%, rgba(79, 70, 229, 0.08) 28%, rgba(0, 0, 0, 1) 68%)',
      }}
    >
      {/* Subtle branded loading backdrop while video buffers */}
      {!videoReady && !autoplayBlocked && !exiting && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none"
        >
          <span className="text-[11px] font-medium tracking-[0.24em] uppercase text-cyan-200/75">
            NEXTGEN AI
          </span>
        </div>
      )}

      {/* Watermark-free cropped 16:9 original 7-second brand awakening animation */}
      <video
        ref={videoRef}
        src={BRAND_INTRO_VIDEO_SRC}
        autoPlay
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        onLoadedData={() => setVideoReady(true)}
        onPlaying={() => setVideoReady(true)}
        onEnded={finishIntro}
        onError={finishIntro}
        className={`relative w-full h-full max-w-[1280px] max-h-[90dvh] object-contain select-none pointer-events-none transition-opacity duration-200 ${
          videoReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* If strict browser autoplay blocks start, offer clear user-controlled playback or skip */}
      {autoplayBlocked && !exiting && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6">
          <button
            type="button"
            onClick={() => {
              setAutoplayBlocked(false);
              void videoRef.current?.play().catch(() => finishIntro());
            }}
            className="min-h-[44px] px-6 py-2.5 inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm shadow-lg cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play NEXTGEN Intro</span>
          </button>
          <button
            type="button"
            onClick={finishIntro}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-white/25 text-xs font-medium text-white/85 hover:text-white cursor-pointer"
          >
            Continue to Workspace
          </button>
        </div>
      )}

      {/* Unobtrusive Skip Intro button (top-right, responsive desktop & mobile) */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10">
        <button
          type="button"
          onClick={finishIntro}
          aria-label="Skip Intro"
          className="min-h-[40px] px-3.5 sm:px-4 py-2 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/65 hover:bg-white/15 backdrop-blur-md text-xs sm:text-sm font-medium text-white/90 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <span>Skip Intro</span>
          <SkipForward className="w-3.5 h-3.5 text-cyan-300" />
        </button>
      </div>
    </div>
  );
}
