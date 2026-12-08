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
): { nx: number; nz: number; moveX: number; moveZ: number } {
  const dx = tx - x;
  const dz = tz - z;
  const dist = Math.hypot(dx, dz) || 1;
  let dirX = dx / dist;
  let dirZ = dz / dist;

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

  return { nx, nz, moveX: dirX, moveZ: dirZ };
}
