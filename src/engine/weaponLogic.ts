import type { WeaponId, WeaponSnapshot } from './types';

export interface WeaponSpec {
  id: WeaponId;
  nameAr: string;
  nameEn: string;
  magSize: number;
  initialReserve: number;
  cooldownSec: number;
  reloadSec: number;
  range: number;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    nameAr: 'مسدس تكتيكي',
    nameEn: 'Tactical Pistol',
    magSize: 12,
    initialReserve: 84,
    cooldownSec: 0.24,
    reloadSec: 1.05,
    range: 85,
  },
  carbine: {
    id: 'carbine',
    nameAr: 'بندقية أفق',
    nameEn: 'Horizon Carbine',
    magSize: 24,
    initialReserve: 144,
    cooldownSec: 0.13,
    reloadSec: 1.4,
    range: 120,
  },
};

export interface WeaponInventorySlot {
  ammoInMag: number;
  reserveAmmo: number;
}

export interface WeaponRuntimeState {
  activeId: WeaponId;
  slots: Record<WeaponId, WeaponInventorySlot>;
  cooldownTimer: number;
  reloadTimer: number;
  reloadDuration: number;
  isReloading: boolean;
  fireAnimTimer: number;
  aimHoldTimer: number;
  hitTargetIds: Set<string>;
  totalTargets: number;
}

export function createInitialWeaponState(totalTargets = 6): WeaponRuntimeState {
  return {
    activeId: 'pistol',
    slots: {
      pistol: {
        ammoInMag: WEAPON_SPECS.pistol.magSize,
        reserveAmmo: WEAPON_SPECS.pistol.initialReserve,
      },
      carbine: {
        ammoInMag: WEAPON_SPECS.carbine.magSize,
        reserveAmmo: WEAPON_SPECS.carbine.initialReserve,
      },
    },
    cooldownTimer: 0,
    reloadTimer: 0,
    reloadDuration: WEAPON_SPECS.pistol.reloadSec,
    isReloading: false,
    fireAnimTimer: 0,
    aimHoldTimer: 0,
    hitTargetIds: new Set<string>(),
    totalTargets,
  };
}

export function switchActiveWeapon(state: WeaponRuntimeState, target?: WeaponId): WeaponId {
  const next: WeaponId =
    target ?? (state.activeId === 'pistol' ? 'carbine' : 'pistol');
  if (next === state.activeId) return state.activeId;
  state.activeId = next;
  state.isReloading = false;
  state.reloadTimer = 0;
  state.cooldownTimer = 0.12;
  state.aimHoldTimer = Math.max(state.aimHoldTimer, 0.8);
  return next;
}

export type FireAttemptOutcome = 'fired' | 'empty' | 'blocked';

export function tryFireWeapon(state: WeaponRuntimeState, inVehicle: boolean): FireAttemptOutcome {
  if (inVehicle || state.isReloading || state.cooldownTimer > 0) {
    return 'blocked';
  }
  const spec = WEAPON_SPECS[state.activeId];
  const slot = state.slots[state.activeId];
  state.aimHoldTimer = 1.65;

  if (slot.ammoInMag <= 0) {
    state.cooldownTimer = 0.2;
    return 'empty';
  }

  slot.ammoInMag -= 1;
  state.cooldownTimer = spec.cooldownSec;
  state.fireAnimTimer = Math.min(0.14, spec.cooldownSec);
  return 'fired';
}

export function startWeaponReload(state: WeaponRuntimeState, inVehicle = false): boolean {
  if (inVehicle || state.isReloading) return false;
  const spec = WEAPON_SPECS[state.activeId];
  const slot = state.slots[state.activeId];
  if (slot.ammoInMag >= spec.magSize) return false;

  // Resupply reserve seamlessly when exhausted so free-roam players never soft-lock
  if (slot.reserveAmmo <= 0) {
    slot.reserveAmmo = spec.initialReserve;
  }

  state.isReloading = true;
  state.reloadDuration = spec.reloadSec;
  state.reloadTimer = spec.reloadSec;
  state.aimHoldTimer = Math.max(state.aimHoldTimer, spec.reloadSec + 0.4);
  return true;
}

export function stepWeaponTimers(state: WeaponRuntimeState, dt: number): boolean {
  const clamped = Math.max(0, Math.min(dt, 0.1));
  if (state.cooldownTimer > 0) state.cooldownTimer = Math.max(0, state.cooldownTimer - clamped);
  if (state.fireAnimTimer > 0) state.fireAnimTimer = Math.max(0, state.fireAnimTimer - clamped);
  if (state.aimHoldTimer > 0) state.aimHoldTimer = Math.max(0, state.aimHoldTimer - clamped);

  if (state.isReloading) {
    state.reloadTimer = Math.max(0, state.reloadTimer - clamped);
    if (state.reloadTimer <= 0) {
      const spec = WEAPON_SPECS[state.activeId];
      const slot = state.slots[state.activeId];
      const needed = spec.magSize - slot.ammoInMag;
      const take = Math.min(needed, slot.reserveAmmo);
      slot.ammoInMag += take;
      slot.reserveAmmo -= take;
      state.isReloading = false;
      return true;
    }
  }
  return false;
}

export function toWeaponSnapshot(state: WeaponRuntimeState): WeaponSnapshot {
  const spec = WEAPON_SPECS[state.activeId];
  const slot = state.slots[state.activeId];
  return {
    activeId: state.activeId,
    nameAr: spec.nameAr,
    nameEn: spec.nameEn,
    ammoInMag: slot.ammoInMag,
    magSize: spec.magSize,
    reserveAmmo: slot.reserveAmmo,
    isReloading: state.isReloading,
    reloadProgress:
      state.isReloading && state.reloadDuration > 0
        ? Math.min(1, Math.max(0, 1 - state.reloadTimer / state.reloadDuration))
        : 0,
    targetsHit: state.hitTargetIds.size,
    totalTargets: state.totalTargets,
  };
}

export interface ShootableSphereTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  active: boolean;
}

export interface RaycastTargetHit {
  targetId: string;
  dist: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

/**
 * Pure 3D ray-sphere intersection against shootable world targets.
 */
export function raycastShootableTargets(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  targets: ShootableSphereTarget[],
  maxRange: number,
): RaycastTargetHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  let bestDist = maxRange;
  let best: RaycastTargetHit | null = null;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t.active) continue;
    const ocX = t.x - ox;
    const ocY = t.y - oy;
    const ocZ = t.z - oz;
    const proj = ocX * nx + ocY * ny + ocZ * nz;
    if (proj < 0 || proj > bestDist + t.radius) continue;

    const closestX = ox + nx * proj;
    const closestY = oy + ny * proj;
    const closestZ = oz + nz * proj;
    const perpSq =
      (closestX - t.x) * (closestX - t.x) +
      (closestY - t.y) * (closestY - t.y) +
      (closestZ - t.z) * (closestZ - t.z);
    if (perpSq > t.radius * t.radius) continue;

    const offset = Math.sqrt(Math.max(0, t.radius * t.radius - perpSq));
    const hitDist = Math.max(0.2, proj - offset);
    if (hitDist <= bestDist) {
      bestDist = hitDist;
      best = {
        targetId: t.id,
        dist: hitDist,
        hitX: ox + nx * hitDist,
        hitY: oy + ny * hitDist,
        hitZ: oz + nz * hitDist,
      };
    }
  }

  return best;
}
