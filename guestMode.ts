// UI-level guest limit only. The browser counter can be reset or bypassed. Before public launch, enforce guest limits on the server, keyed to a server-side session, on every endpoint that calls a model.

import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PROVIDER,
  type AppSection,
  type ProviderId,
  type ToolId,
} from '../shared/chatTypes.ts';

export const GUEST_DAILY_MESSAGE_LIMIT = 5;
export const GUEST_LOCKED_LABEL = 'Sign in to unlock';
export const GUEST_BANNER_TEXT =
  "Guest mode: this chat isn't saved. Sign in to keep your history.";
export const GUEST_LIMIT_REACHED_TEXT =
  "You've used today's free messages. Sign in to keep chatting.";

const GUEST_USAGE_STORAGE_KEY = 'nextgen_guest_daily_usage_v1';
const AUTH_ACTIVE_SESSION_KEY = 'nextgen_auth_session_active';
const GUEST_USAGE_EVENT = 'nextgen-guest-usage-changed';

export interface GuestDailyUsage {
  date: string;
  count: number;
}

export const GUEST_ALLOWED_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  'chat',
  'writing',
  'summarizer',
  'translator',
  'brainstorming',
]);

export const GUEST_LOCKED_SECTIONS: ReadonlySet<AppSection> = new Set<AppSection>([
  'model-arena',
  'history',
  'documents',
  'study-decks',
  'canvas',
  'studio',
  'maps',
  'analytics',
]);

let inMemorySignedInFlag: boolean | null = null;

export function setGuestSessionActive(isGuest: boolean): void {
  const signedIn = !isGuest;
  inMemorySignedInFlag = signedIn;
  if (typeof window === 'undefined') return;
  try {
    if (signedIn) {
      window.sessionStorage.setItem(AUTH_ACTIVE_SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(AUTH_ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors cleanly
  }
}

export function isGuestSessionActive(): boolean {
  if (inMemorySignedInFlag !== null) {
    return !inMemorySignedInFlag;
  }
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(AUTH_ACTIVE_SESSION_KEY) === '1') {
      return false;
    }
    const rawGate = window.sessionStorage.getItem('nextgen_ui_gate_user');
    if (rawGate) {
      const parsed = JSON.parse(rawGate) as { email?: string; displayName?: string };
      if (parsed.email && parsed.displayName) return false;
    }
  } catch {
    // Fall back to guest mode when session storage is unavailable or empty
  }
  return true;
}

export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeGuestDailyUsage(
  raw: Partial<GuestDailyUsage> | null | undefined,
  todayKey: string
): GuestDailyUsage {
  if (!raw || raw.date !== todayKey || typeof raw.count !== 'number' || !Number.isFinite(raw.count)) {
    return { date: todayKey, count: 0 };
  }
  const safeCount = Math.max(0, Math.floor(raw.count));
  return { date: todayKey, count: safeCount };
}

export function getRemainingFromUsage(
  usage: GuestDailyUsage,
  limit: number = GUEST_DAILY_MESSAGE_LIMIT
): number {
  return Math.max(0, limit - Math.max(0, usage.count));
}

export function loadGuestDailyUsage(now: Date = new Date()): GuestDailyUsage {
  const todayKey = getLocalDateKey(now);
  if (typeof window === 'undefined') {
    return { date: todayKey, count: 0 };
  }
  try {
    const raw = window.localStorage.getItem(GUEST_USAGE_STORAGE_KEY);
    if (!raw) return { date: todayKey, count: 0 };
    const parsed = JSON.parse(raw) as Partial<GuestDailyUsage>;
    const normalized = normalizeGuestDailyUsage(parsed, todayKey);
    if (parsed.date !== todayKey) {
      window.localStorage.setItem(GUEST_USAGE_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return { date: todayKey, count: 0 };
  }
}

export function getRemainingGuestMessages(now: Date = new Date()): number {
  return getRemainingFromUsage(loadGuestDailyUsage(now), GUEST_DAILY_MESSAGE_LIMIT);
}

export function isGuestLimitReached(now: Date = new Date()): boolean {
  return getRemainingGuestMessages(now) <= 0;
}

export function consumeGuestDailyMessage(now: Date = new Date()): {
  allowed: boolean;
  usage: GuestDailyUsage;
  remaining: number;
} {
  const current = loadGuestDailyUsage(now);
  if (current.count >= GUEST_DAILY_MESSAGE_LIMIT) {
    return {
      allowed: false,
      usage: current,
      remaining: 0,
    };
  }
  const next: GuestDailyUsage = {
    date: current.date,
    count: current.count + 1,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GUEST_USAGE_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(GUEST_USAGE_EVENT, { detail: next }));
    } catch {
      // Ignore storage errors cleanly
    }
  }
  return {
    allowed: true,
    usage: next,
    remaining: getRemainingFromUsage(next, GUEST_DAILY_MESSAGE_LIMIT),
  };
}

export function subscribeGuestUsage(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener(GUEST_USAGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(GUEST_USAGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function isGuestToolLocked(toolId: ToolId): boolean {
  return !GUEST_ALLOWED_TOOLS.has(toolId);
}

export function isGuestSectionLocked(section: AppSection): boolean {
  return GUEST_LOCKED_SECTIONS.has(section);
}

export function isGuestModelAllowed(provider: ProviderId, modelId: string): boolean {
  return provider === DEFAULT_PROVIDER && modelId === DEFAULT_GEMINI_MODEL;
}

export function formatGuestRemainingLabel(remaining: number): string {
  const safeRemaining = Math.max(0, Math.min(GUEST_DAILY_MESSAGE_LIMIT, remaining));
  return `${safeRemaining} of ${GUEST_DAILY_MESSAGE_LIMIT} free messages left today.`;
}
