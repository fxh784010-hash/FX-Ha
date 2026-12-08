import { clamp } from './terrainMath';
import type { ColliderBox, ColliderCircle, NpcBehaviorState, WorldNpcDef } from './types';

export interface NpcStateEvalInput {
  policy: WorldNpcDef['policy'];
  isDialogueOpen: boolean;
  distToPlayer: number;
  reactTimer: number;
  chatTimer: number;
  pauseTimer: number;
  waypointCount: number;
}

export function resolveNpcBehaviorState(input: NpcStateEvalInput): NpcBehaviorState {
  if (input.isDialogueOpen || input.distToPlayer < 2.8) return 'Talking';
  if (input.reactTimer > 0) return 'Reacting';
  if (input.chatTimer > 0) return 'Talking';
  if (input.policy === 'bench_sit') return 'Sitting';
  if (input.policy === 'garage_work') return 'Working';
  if ((input.policy === 'station_work' || input.policy === 'farm_work') && input.pauseTimer > 0) {
    return 'Working';
  }
  if (input.waypointCount <= 1 || input.pauseTimer > 0) return 'Idle';
  return 'Walking';
}

export interface NpcStuckState {
  stuckTimer: number;
  detourTimer: number;
  detourSign: 1 | -1;
}

export function createNpcStuckState(): NpcStuckState {
  return {
    stuckTimer: 0,
    detourTimer: 0,
    detourSign: 1,
  };
}

/**
 * Tracks actual horizontal displacement while walking so blocked NPCs pick a tangent
 * detour instead of spinning or stalling against obstacles/vehicles.
 */
export function updateNpcStuckState(
  state: NpcStuckState,
  movedDist: number,
  targetSpeed: number,
  dt: number,
): { shouldSkipWaypoint: boolean } {
  if (state.detourTimer > 0) {
    state.detourTimer = Math.max(0, state.detourTimer - dt);
  }
  const expected = Math.max(0.05, targetSpeed * dt);
  if (movedDist < expected * 0.22) {
    state.stuckTimer += dt;
    if (state.stuckTimer >= 0.95) {
      state.stuckTimer = 0;
      if (state.detourTimer <= 0) {
        state.detourTimer = 1.15;
        state.detourSign = state.detourSign === 1 ? -1 : 1;
        return { shouldSkipWaypoint: false };
      }
      // Still blocked after detour -> advance to next waypoint cleanly
      state.detourTimer = 0;
      return { shouldSkipWaypoint: true };
    }
  } else {
    state.stuckTimer = Math.max(0, state.stuckTimer - dt * 1.5);
  }
  return { shouldSkipWaypoint: false };
}

/**
 * Computes a collision-avoiding step vector toward (tx, tz) around buildings, props, and parked cars.
 */
export function computeNpcSteeredStep(
  x: number,
  z: number,
  tx: number,
  tz: number,
  speed: number,
  dt: number,
  circleColliders: ColliderCircle[],
  boxColliders: ColliderBox[],
  selfId: string,
  detourSign: 1 | -1 | 0 = 0,
): { nx: number; nz: number; moveX: number; moveZ: number } {
  const dx = tx - x;
  const dz = tz - z;
  const dist = Math.hypot(dx, dz) || 1;
  let dirX = dx / dist;
  let dirZ = dz / dist;

  if (detourSign !== 0) {
    // Tangent sidestep around blocking obstacle while maintaining subtle forward bias
    const perpX = -dirZ * detourSign;
    const perpZ = dirX * detourSign;
    dirX = dirX * 0.25 + perpX * 0.95;
    dirZ = dirZ * 0.25 + perpZ * 0.95;
  }

  // Soft steering repulsion away from nearby circular obstacles (trees, stalls, parked cars)
  const avoidRadius = 1.1;
  for (let i = 0; i < circleColliders.length; i++) {
    const c = circleColliders[i];
    if (c.id === selfId || c.id === `${selfId}-col`) continue;
    const ox = x - c.x;
    const oz = z - c.z;
    const od = Math.hypot(ox, oz);
    const limit = c.radius + avoidRadius;
    if (od > 0.001 && od < limit) {
      const push = ((limit - od) / limit) * 1.45;
      dirX += (ox / od) * push;
      dirZ += (oz / od) * push;
    }
  }

  // Soft steering away from building walls
  for (let i = 0; i < boxColliders.length; i++) {
    const b = boxColliders[i];
    const cx = clamp(x, b.minX, b.maxX);
    const cz = clamp(z, b.minZ, b.maxZ);
    const ox = x - cx;
    const oz = z - cz;
    const od = Math.hypot(ox, oz);
    if (od > 0.001 && od < 1.15) {
      const push = ((1.15 - od) / 1.15) * 1.8;
      dirX += (ox / od) * push;
      dirZ += (oz / od) * push;
    }
  }

  const len = Math.hypot(dirX, dirZ) || 1;
  dirX /= len;
  dirZ /= len;

  const step = Math.min(dist, speed * dt);
  let nx = x + dirX * step;
  let nz = z + dirZ * step;

  // Hard penetration resolution against walls so NPCs never clip through buildings
  for (let i = 0; i < boxColliders.length; i++) {
    const b = boxColliders[i];
    const cx = clamp(nx, b.minX, b.maxX);
    const cz = clamp(nz, b.minZ, b.maxZ);
    const ox = nx - cx;
    const oz = nz - cz;
    const distSq = ox * ox + oz * oz;
    const r = 0.55;
    if (distSq < r * r) {
      const d = Math.sqrt(distSq) || 0.001;
      nx += (ox / d) * (r - d);
      nz += (oz / d) * (r - d);
    }
  }

  // Hard penetration resolution against nearby vehicles/trees so NPCs never clip inside parked cars
  for (let i = 0; i < circleColliders.length; i++) {
    const c = circleColliders[i];
    if (c.id === selfId || c.id === `${selfId}-col`) continue;
    const ox = nx - c.x;
    const oz = nz - c.z;
    const minDist = c.radius + 0.45;
    const distSq = ox * ox + oz * oz;
    if (distSq < minDist * minDist) {
      const d = Math.sqrt(distSq) || 0.001;
      nx = c.x + (ox / d) * minDist;
      nz = c.z + (oz / d) * minDist;
    }
  }

  return { nx, nz, moveX: dirX, moveZ: dirZ };
}
