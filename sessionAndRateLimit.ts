import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { maskApiKey } from '../../src/utils/validation.ts';
import type { ProviderId } from '../../src/shared/chatTypes.ts';

interface SessionKeyStoreEntry {
  keys: Partial<Record<ProviderId, string>>;
  lastAccessedAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessionStore = new Map<string, SessionKeyStoreEntry>();

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [token, entry] of sessionStore.entries()) {
    if (now - entry.lastAccessedAt > SESSION_TTL_MS) {
      sessionStore.delete(token);
    }
  }
}

export function getSessionTokenFromRequest(req: Request): string | null {
  const headerVal = req.header('x-nextgen-session');
  if (!headerVal || typeof headerVal !== 'string') return null;
  const trimmed = headerVal.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return trimmed;
}

export function ensureSessionToken(existingToken: string | null): string {
  pruneExpiredSessions();
  if (existingToken && sessionStore.has(existingToken)) {
    const entry = sessionStore.get(existingToken)!;
    entry.lastAccessedAt = Date.now();
    return existingToken;
  }
  const freshToken = crypto.randomUUID();
  sessionStore.set(freshToken, {
    keys: {},
    lastAccessedAt: Date.now(),
  });
  return freshToken;
}

export function setSessionProviderKey(
  token: string,
  provider: ProviderId,
  apiKey: string
): void {
  const entry = sessionStore.get(token) ?? { keys: {}, lastAccessedAt: Date.now() };
  entry.keys[provider] = apiKey;
  entry.lastAccessedAt = Date.now();
  sessionStore.set(token, entry);
}

export function clearSessionProviderKey(token: string | null, provider: ProviderId): void {
  if (!token) return;
  const entry = sessionStore.get(token);
  if (!entry) return;
  delete entry.keys[provider];
  entry.lastAccessedAt = Date.now();
}

export function getSessionProviderKey(
  token: string | null,
  provider: ProviderId
): string | null {
  if (!token) return null;
  const entry = sessionStore.get(token);
  if (!entry) return null;
  entry.lastAccessedAt = Date.now();
  return entry.keys[provider] ?? null;
}

export function getMaskedSessionKey(
  token: string | null,
  provider: ProviderId
): string | null {
  const key = getSessionProviderKey(token, provider);
  return key ? maskApiKey(key) : null;
}

// Simple sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);

    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many requests in a short window. Please wait a few seconds and try again.',
      });
      return;
    }

    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}
