export const MULTIPLAYER_ROOM_NAME = 'horizon_world';
export const MAX_ROOM_PLAYERS = 16;

export const AVATAR_ACCENT_PALETTE: readonly number[] = [
  0x0ea5e9, // Sky blue
  0x10b981, // Emerald
  0xa855f7, // Violet
  0xe11d48, // Crimson
  0xeab308, // Gold
  0x14b8a6, // Teal
  0x6366f1, // Indigo
  0xf97316, // Amber-orange
];

export interface RemotePoseSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

export interface InterpolatedPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  stepDistance: number;
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'مستكشف';
  const cleaned = raw
    .replace(/[<>\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : 'مستكشف';
}

export function sanitizeRoomTitle(raw: unknown): string {
  if (typeof raw !== 'string') return 'غرفة الأفق';
  const cleaned = raw
    .replace(/[<>\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
  return cleaned.length > 0 ? cleaned : 'غرفة الأفق';
}

export function isValidPlayerId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(raw);
}

export function pickAvatarColor(playerId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < playerId.length; i++) {
    hash ^= playerId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % AVATAR_ACCENT_PALETTE.length;
  return AVATAR_ACCENT_PALETTE[idx];
}

export function clampWorldCoordinate(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function interpolateRemotePose(
  current: { x: number; y: number; z: number; yaw: number },
  target: RemotePoseSample,
  dt: number,
  timeSinceNetSampleSec = 0,
): InterpolatedPose {
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  // Cap dead-reckoning lookahead so a lagging player never coasts indefinitely
  const lead = Math.max(0, Math.min(timeSinceNetSampleSec, 0.14));
  const targetX = target.x + target.vx * lead;
  const targetZ = target.z + target.vz * lead;
  const targetY = target.y;

  const distSq =
    (targetX - current.x) * (targetX - current.x) +
    (targetY - current.y) * (targetY - current.y) +
    (targetZ - current.z) * (targetZ - current.z);

  // Snap immediately if spawning far away / safe-respawned (> 18m)
  if (distSq > 18 * 18) {
    return {
      x: target.x,
      y: target.y,
      z: target.z,
      yaw: target.yaw,
      speed: Math.hypot(target.vx, target.vz),
      stepDistance: 0,
    };
  }

  const posAlpha = 1 - Math.exp(-13 * safeDt);
  const yawAlpha = 1 - Math.exp(-15 * safeDt);

  const nextX = current.x + (targetX - current.x) * posAlpha;
  const nextY = current.y + (targetY - current.y) * posAlpha;
  const nextZ = current.z + (targetZ - current.z) * posAlpha;
  const nextYaw = current.yaw + normalizeAngleDiff(target.yaw, current.yaw) * yawAlpha;
  const stepDistance = Math.hypot(nextX - current.x, nextZ - current.z);

  return {
    x: nextX,
    y: nextY,
    z: nextZ,
    yaw: nextYaw,
    speed: Math.hypot(target.vx, target.vz),
    stepDistance,
  };
}

export function shouldAcceptRemotePlayer(
  remotePlayerId: string,
  remoteSessionId: string,
  localPlayerId: string,
  localSessionId: string,
): boolean {
  if (!remotePlayerId || remotePlayerId === localPlayerId) return false;
  if (localSessionId && remoteSessionId === localSessionId) return false;
  return true;
}

export function computeReconnectDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(10_000, 1000 * Math.pow(2, safeAttempt));
}
