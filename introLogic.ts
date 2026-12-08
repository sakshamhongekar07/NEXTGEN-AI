export const BRAND_INTRO_VIDEO_SRC = '/assets/aistudio/nextgen-brand-intro.mp4';

export const ENERGY_ORB_VIDEO_SRC = '/assets/aistudio/nextgen-energy-orb.mp4';

/**
 * Duration of the complete cropped brand intro animation (7.033s)
 * plus a safe ceiling so slow networks or blocked autoplay never stall startup.
 */
export const INTRO_VIDEO_DURATION_MS = 7033;
export const INTRO_SAFETY_TIMEOUT_MS = 14000;

/**
 * Clean 16:9 crop applied to NEXTGEN-AI-Awakening-Intelligence_6ed50bc1.mp4 (1280x720)
 * to remove the bottom-right corner watermark (x: 1132..1260, y: 667..701)
 * while preserving the full centered orb, logo reveal, glow, and NEXTGEN AI text.
 */
export const INTRO_VIDEO_CROP = {
  width: 1152,
  height: 648,
  x: 64,
  y: 8,
  aspectRatio: '16:9',
};

/**
 * Isolated segment extracted from NEXTGEN-AI-Awakening-Intelligence_6ed50bc1.mp4:
 * 1.15s to 1.83s (frames 35..55), centered 600x600 crop around (640, 360) scaled to 320x320,
 * ping-pong concatenated (forward + reverse) into a 1.33s zero-jump loop free of logo/text/watermark.
 */
export const ORB_VIDEO_SEGMENT = {
  startSec: 1.15,
  endSec: 1.83,
  cropSize: 600,
  outputSize: 320,
  loopMode: 'ping-pong' as const,
};

export interface IntroGateInput {
  autostartParam?: string | null;
  reducedMotion?: boolean;
  forceReplay?: boolean;
}

/**
 * Plays the full brand intro on every fresh application launch/open,
 * while skipping automatically only for headless ?autostart=1 or prefers-reduced-motion.
 * In-app navigation and conversation switching do not remount App and never replay it.
 */
export function shouldPlayBrandIntro(input: IntroGateInput): boolean {
  if (input.forceReplay) return true;
  if (input.autostartParam === '1') return false;
  if (input.reducedMotion) return false;
  return true;
}
