import { isValidPlayerId, sanitizePlayerName } from './multiplayerLogic';

const SESSION_PLAYER_ID_KEY = 'fx_lost_horizon_session_uid_v1';
const NICKNAME_STORAGE_KEY = 'fx_lost_horizon_nickname_v1';

function createUniquePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fx-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `fx-${time}-${rand}`;
}

/**
 * Unique ID per active browser session/tab so:
 * - Refreshing or reconnecting in the same session preserves exact playerId (prevents duplicates).
 * - Two different devices OR two separate windows/tabs each get their own distinct playerId.
 */
export function getOrCreateLocalPlayerId(): string {
  if (typeof window === 'undefined') return createUniquePlayerId();
  try {
    const existing = window.sessionStorage?.getItem(SESSION_PLAYER_ID_KEY);
    if (isValidPlayerId(existing)) {
      return existing;
    }
    const created = createUniquePlayerId();
    window.sessionStorage?.setItem(SESSION_PLAYER_ID_KEY, created);
    return created;
  } catch {
    return createUniquePlayerId();
  }
}

export function loadSavedNickname(): string {
  if (typeof window === 'undefined') return 'مستكشف';
  try {
    const stored = window.localStorage?.getItem(NICKNAME_STORAGE_KEY);
    return stored ? sanitizePlayerName(stored) : 'مستكشف';
  } catch {
    return 'مستكشف';
  }
}

export function persistNickname(name: string): string {
  const safe = sanitizePlayerName(name);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(NICKNAME_STORAGE_KEY, safe);
    } catch {
      // Ignore quota errors
    }
  }
  return safe;
}
