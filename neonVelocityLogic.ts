export type VelocityPhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
export type LaneIndex = -1 | 0 | 1;
export type HazardKind = 'gate' | 'drone';

export const LANE_WIDTH = 3.2;
export const BASE_SPEED = 24;
export const MAX_SPEED = 56;
export const GRAVITY = -44;
export const JUMP_VELOCITY = 17;
export const COYOTE_TIME = 0.12;
export const JUMP_BUFFER_TIME = 0.12;
export const MAX_COMBO = 8;

export interface NeonVelocityState {
  phase: VelocityPhase;
  lane: LaneIndex;
  targetLane: LaneIndex;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  speed: number;
  distance: number;
  score: number;
  bestScore: number;
  orbsCollected: number;
  shields: number;
  maxShields: number;
  combo: number;
  invulnTimer: number;
  hitstopTimer: number;
  trauma: number;
}

export function laneToX(lane: LaneIndex): number {
  return lane === 0 ? 0 : lane * LANE_WIDTH;
}

export function phaseToDatasetState(
  phase: VelocityPhase
): 'title' | 'playing' | 'paused' | 'gameover' {
  if (phase === 'PLAYING') return 'playing';
  if (phase === 'PAUSED') return 'paused';
  if (phase === 'GAME_OVER') return 'gameover';
  return 'title';
}

export function createInitialVelocityState(
  bestScore = 0,
  phase: VelocityPhase = 'TITLE'
): NeonVelocityState {
  const safeBest = Number.isFinite(bestScore) && bestScore > 0 ? Math.floor(bestScore) : 0;
  return {
    phase,
    lane: 0,
    targetLane: 0,
    x: 0,
    y: 0,
    vy: 0,
    grounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    speed: BASE_SPEED,
    distance: 0,
    score: 0,
    bestScore: safeBest,
    orbsCollected: 0,
    shields: 3,
    maxShields: 3,
    combo: 1,
    invulnTimer: 0,
    hitstopTimer: 0,
    trauma: 0,
  };
}

export function queueLaneShift(state: NeonVelocityState, delta: -1 | 1): NeonVelocityState {
  if (state.phase !== 'PLAYING') return state;
  const clamped = Math.max(-1, Math.min(1, state.targetLane + delta)) as LaneIndex;
  if (clamped === state.targetLane) return state;
  return {
    ...state,
    targetLane: clamped,
  };
}

export function triggerJump(state: NeonVelocityState): NeonVelocityState {
  if (state.phase !== 'PLAYING') return state;
  if (state.grounded || state.coyoteTimer > 0) {
    return {
      ...state,
      vy: JUMP_VELOCITY,
      grounded: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
    };
  }
  return {
    ...state,
    jumpBufferTimer: JUMP_BUFFER_TIME,
  };
}

export function stepPlayerJump(state: NeonVelocityState, dt: number): NeonVelocityState {
  const safeDt = Math.max(0, Math.min(dt, 0.08));
  if (safeDt === 0) return state;

  const nextInvuln = Math.max(0, state.invulnTimer - safeDt);
  const nextHitstop = Math.max(0, state.hitstopTimer - safeDt);
  const nextTrauma = Math.max(0, state.trauma - safeDt * 1.9);

  // Smooth lateral lane tracking
  const targetX = laneToX(state.targetLane);
  const blend = 1 - Math.exp(-15 * safeDt);
  const nextX = state.x + (targetX - state.x) * blend;
  const snappedX = Math.abs(targetX - nextX) < 0.005 ? targetX : nextX;
  const nearestLane: LaneIndex =
    snappedX < -LANE_WIDTH * 0.5 ? -1 : snappedX > LANE_WIDTH * 0.5 ? 1 : 0;

  let nextY = state.y;
  let nextVy = state.vy;
  let nextGrounded = state.grounded;
  let nextCoyote = state.grounded ? COYOTE_TIME : Math.max(0, state.coyoteTimer - safeDt);
  let nextBuffer = Math.max(0, state.jumpBufferTimer - safeDt);

  if (!nextGrounded) {
    nextVy += GRAVITY * safeDt;
    nextY += nextVy * safeDt;
    if (nextY <= 0) {
      nextY = 0;
      nextVy = 0;
      nextGrounded = true;
      nextCoyote = COYOTE_TIME;
      if (nextBuffer > 0) {
        nextVy = JUMP_VELOCITY;
        nextGrounded = false;
        nextCoyote = 0;
        nextBuffer = 0;
      }
    }
  }

  return {
    ...state,
    lane: nearestLane,
    x: snappedX,
    y: nextY,
    vy: nextVy,
    grounded: nextGrounded,
    coyoteTimer: nextCoyote,
    jumpBufferTimer: nextBuffer,
    invulnTimer: nextInvuln,
    hitstopTimer: nextHitstop,
    trauma: nextTrauma,
  };
}

export function applyDistanceScore(state: NeonVelocityState, dt: number): NeonVelocityState {
  if (state.phase !== 'PLAYING') return state;
  const safeDt = Math.max(0, Math.min(dt, 0.08));
  const nextDistance = state.distance + state.speed * safeDt;
  const prevDistPoints = Math.floor(state.distance * 1.5);
  const nextDistPoints = Math.floor(nextDistance * 1.5);
  const deltaPoints = Math.max(0, nextDistPoints - prevDistPoints);
  const nextScore = state.score + deltaPoints;
  const nextSpeed = Math.min(MAX_SPEED, BASE_SPEED + nextDistance * 0.022);
  return {
    ...state,
    distance: nextDistance,
    speed: nextSpeed,
    score: nextScore,
    bestScore: Math.max(state.bestScore, nextScore),
  };
}

export function applyOrbPickup(state: NeonVelocityState): NeonVelocityState {
  if (state.phase !== 'PLAYING') return state;
  const nextCombo = Math.min(MAX_COMBO, state.combo + 1);
  const nextScore = state.score + 100 * nextCombo;
  return {
    ...state,
    orbsCollected: state.orbsCollected + 1,
    combo: nextCombo,
    score: nextScore,
    bestScore: Math.max(state.bestScore, nextScore),
  };
}

export function applyHazardCollision(state: NeonVelocityState): NeonVelocityState {
  if (state.phase !== 'PLAYING' || state.invulnTimer > 0) return state;
  const nextShields = Math.max(0, state.shields - 1);
  return {
    ...state,
    shields: nextShields,
    combo: 1,
    invulnTimer: 1.3,
    hitstopTimer: 0.055,
    trauma: 1,
    phase: nextShields === 0 ? 'GAME_OVER' : state.phase,
  };
}

export function checkOrbOverlap(
  px: number,
  py: number,
  pz: number,
  ox: number,
  oy: number,
  oz: number
): boolean {
  const dx = Math.abs(px - ox);
  const dy = Math.abs(py + 0.7 - oy);
  const dz = Math.abs(pz - oz);
  return dx < 1.25 && dy < 1.45 && dz < 1.55;
}

export function checkHazardOverlap(
  px: number,
  py: number,
  pz: number,
  hx: number,
  hz: number,
  kind: HazardKind
): boolean {
  const halfWidth = kind === 'gate' ? 1.25 : 1.05;
  const clearHeight = kind === 'gate' ? 2.15 : 1.95;
  const halfDepth = kind === 'gate' ? 1.1 : 1.2;
  return (
    Math.abs(px - hx) < halfWidth &&
    py < clearHeight &&
    Math.abs(pz - hz) < halfDepth
  );
}
