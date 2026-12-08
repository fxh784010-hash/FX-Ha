import type { SaveGameData } from './types';

export const SAVE_STORAGE_KEY = 'fx_lost_horizon_save_v1';

export function isValidSaveData(raw: unknown): raw is SaveGameData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return false;
  const player = obj.player as Record<string, unknown> | undefined;
  if (
    !player ||
    typeof player.x !== 'number' ||
    typeof player.y !== 'number' ||
    typeof player.z !== 'number' ||
    typeof player.yaw !== 'number' ||
    !Number.isFinite(player.x) ||
    !Number.isFinite(player.y) ||
    !Number.isFinite(player.z)
  ) {
    return false;
  }
  if (obj.money !== undefined && (typeof obj.money !== 'number' || !Number.isFinite(obj.money))) {
    return false;
  }
  if (obj.discoveredHiddenIds !== undefined && !Array.isArray(obj.discoveredHiddenIds)) {
    return false;
  }
  if (obj.audio !== undefined) {
    if (!obj.audio || typeof obj.audio !== 'object') return false;
    const a = obj.audio as Record<string, unknown>;
    for (const k of ['masterVolume', 'environmentVolume', 'vehicleVolume', 'characterVolume']) {
      if (typeof a[k] !== 'number' || !Number.isFinite(a[k])) return false;
    }
    if (
      a.weaponsVolume !== undefined &&
      (typeof a.weaponsVolume !== 'number' || !Number.isFinite(a.weaponsVolume))
    ) {
      return false;
    }
  }
  return Array.isArray(obj.discoveredLandmarks) && Array.isArray(obj.completedMissions);
}

export function serializeSaveData(data: SaveGameData): string {
  return JSON.stringify(data);
}

export function parseSaveData(raw: string | null): SaveGameData | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidSaveData(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadSavedGame(): SaveGameData | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return parseSaveData(window.localStorage.getItem(SAVE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function persistSavedGame(data: SaveGameData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveData(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearSavedGame(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
