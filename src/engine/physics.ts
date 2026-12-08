import {
  WATER_LEVEL,
  clamp,
  groundHeightAt,
  groundNormalAt,
  slopeAngleAt,
} from './terrainMath';
import type { ColliderBox, ColliderCircle } from './types';

export interface PlayerInputState {
  moveX: number; // -1..1 (right positive in camera space)
  moveZ: number; // -1..1 (forward positive in camera space)
  cameraYaw: number;
  sprint: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
}

export interface PlayerPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  isGrounded: boolean;
  isSprinting: boolean;
  isInWater: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  distanceMoved: number;
  justLandedStrength: number; // 0..1 for squash & audio
  justJumped: boolean;
}

export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.75;
export const GRAVITY = -25;
export const JUMP_SPEED = 9.6;
export const WALK_SPEED = 6.2;
export const SPRINT_SPEED = 11.4;
export const WATER_SPEED = 3.6;
export const MAX_CLIMB_SLOPE = 0.82; // ~47 degrees

export function createInitialPlayerState(x = 0, z = 4): PlayerPhysicsState {
  const y = groundHeightAt(x, z) + 0.05;
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI, // Facing north (-Z) toward outpost & mountains
    isGrounded: true,
    isSprinting: false,
    isInWater: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    distanceMoved: 0,
    justLandedStrength: 0,
    justJumped: false,
  };
}

export function stepPlayerPhysics(
  state: PlayerPhysicsState,
  input: PlayerInputState,
  dt: number,
  circleColliders: ColliderCircle[],
  boxColliders: ColliderBox[],
): void {
  const clampedDt = Math.min(dt, 0.05);
  state.justLandedStrength = 0;
  state.justJumped = false;

  if (input.jumpJustPressed) {
    state.jumpBufferTimer = 0.13;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - clampedDt);
  }

  if (state.isGrounded) {
    state.coyoteTimer = 0.1;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - clampedDt);
  }

  const groundY = groundHeightAt(state.x, state.z);
  const waterDepth = WATER_LEVEL - groundY;
  state.isInWater = state.y < WATER_LEVEL - 0.15 && waterDepth > 0.2;

  // Convert camera-relative input to world XZ vector
  const inputLen = Math.hypot(input.moveX, input.moveZ);
  const normX = inputLen > 1e-4 ? input.moveX / Math.max(1, inputLen) : 0;
  const normZ = inputLen > 1e-4 ? input.moveZ / Math.max(1, inputLen) : 0;

  const sinY = Math.sin(input.cameraYaw);
  const cosY = Math.cos(input.cameraYaw);
  // Camera looks along (-sinY, -cosY); right is (cosY, -sinY)
  const worldDirX = normZ * -sinY + normX * cosY;
  const worldDirZ = normZ * -cosY + normX * -sinY;

  const slope = slopeAngleAt(state.x, state.z);
  const slopeSlowdown = state.isGrounded ? clamp(1 - slope * 0.42, 0.45, 1) : 1;

  state.isSprinting = input.sprint && inputLen > 0.1 && !state.isInWater;
  const targetMaxSpeed = state.isInWater
    ? WATER_SPEED
    : (state.isSprinting ? SPRINT_SPEED : WALK_SPEED) * slopeSlowdown;

  const targetVx = worldDirX * targetMaxSpeed;
  const targetVz = worldDirZ * targetMaxSpeed;

  const accel = state.isGrounded ? 14 : 6.5;
  const blend = 1 - Math.exp(-accel * clampedDt);
  state.vx += (targetVx - state.vx) * blend;
  state.vz += (targetVz - state.vz) * blend;

  // Steep cliff slide when grounded on un-climbable slope
  if (state.isGrounded && slope > MAX_CLIMB_SLOPE) {
    const [nx, , nz] = groundNormalAt(state.x, state.z);
    const push = (slope - MAX_CLIMB_SLOPE) * 28;
    state.vx += nx * push * clampedDt;
    state.vz += nz * push * clampedDt;
  }

  // Smoothly turn player toward movement vector
  const horizSpeed = Math.hypot(state.vx, state.vz);
  if (inputLen > 0.1 && horizSpeed > 0.35) {
    const targetYaw = Math.atan2(state.vx, state.vz);
    let diff = targetYaw - state.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.yaw += diff * (1 - Math.exp(-13 * clampedDt));
  }

  // Jump trigger (with coyote time + jump buffer)
  if (state.jumpBufferTimer > 0 && (state.coyoteTimer > 0 || state.isInWater)) {
    state.vy = state.isInWater ? JUMP_SPEED * 0.72 : JUMP_SPEED;
    state.isGrounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    state.justJumped = true;
  }

  // Variable jump height cut when releasing jump early
  if (!input.jumpHeld && state.vy > 3.2) {
    state.vy *= 0.86;
  }

  // Apply gravity (softened buoyancy in water)
  if (state.isInWater && state.y < WATER_LEVEL - 0.55) {
    state.vy += (WATER_LEVEL - 0.45 - state.y) * 14 * clampedDt;
    state.vy *= Math.exp(-3.5 * clampedDt);
  } else {
    state.vy += GRAVITY * clampedDt;
    if (state.vy < -36) state.vy = -36;
  }

  const prevX = state.x;
  const prevZ = state.z;
  const wasGrounded = state.isGrounded;

  // Integrate positions
  state.x += state.vx * clampedDt;
  state.z += state.vz * clampedDt;
  state.y += state.vy * clampedDt;

  // World soft boundary (huge 1200m x 1200m explorable expanse, natural steep mountain rim beyond ±520m)
  const WORLD_LIMIT = 560;
  state.x = clamp(state.x, -WORLD_LIMIT, WORLD_LIMIT);
  state.z = clamp(state.z, -WORLD_LIMIT, WORLD_LIMIT);

  // Resolve horizontal collisions against trees, rocks, and buildings
  resolveCircleCollisions(state, circleColliders);
  resolveBoxCollisions(state, boxColliders);

  // Terrain ground clamp & step-down snap
  const newGroundY = groundHeightAt(state.x, state.z);
  const distWalked = Math.hypot(state.x - prevX, state.z - prevZ);

  if (state.y <= newGroundY) {
    if (!wasGrounded && state.vy < -4.5) {
      state.justLandedStrength = clamp((-state.vy - 4.5) / 14, 0.15, 1);
    }
    state.y = newGroundY;
    state.vy = 0;
    state.isGrounded = true;
  } else if (
    wasGrounded &&
    state.vy <= 0 &&
    state.y - newGroundY < 0.45
  ) {
    // Keep feet glued to terrain while walking downhill
    state.y = newGroundY;
    state.vy = 0;
    state.isGrounded = true;
  } else {
    state.isGrounded = false;
  }

  if (state.isGrounded && !state.isInWater) {
    state.distanceMoved += distWalked;
  }
}

function resolveCircleCollisions(
  state: PlayerPhysicsState,
  colliders: ColliderCircle[],
): void {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (state.y + PLAYER_HEIGHT < c.minY || state.y > c.maxY) continue;
    const dx = state.x - c.x;
    const dz = state.z - c.z;
    const minDist = PLAYER_RADIUS + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = minDist - dist;
        state.x += (dx / dist) * push;
        state.z += (dz / dist) * push;
      } else {
        state.x += minDist;
      }
    }
  }
}

function resolveBoxCollisions(
  state: PlayerPhysicsState,
  boxes: ColliderBox[],
): void {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (state.y + PLAYER_HEIGHT < b.minY || state.y > b.maxY - 0.1) continue;

    // Allow standing on flat roofs/docks if feet are near maxY
    if (state.y >= b.maxY - 0.35 && state.vy <= 0) {
      if (
        state.x > b.minX - PLAYER_RADIUS * 0.5 &&
        state.x < b.maxX + PLAYER_RADIUS * 0.5 &&
        state.z > b.minZ - PLAYER_RADIUS * 0.5 &&
        state.z < b.maxZ + PLAYER_RADIUS * 0.5
      ) {
        state.y = b.maxY;
        state.vy = 0;
        state.isGrounded = true;
        continue;
      }
    }

    const closestX = clamp(state.x, b.minX, b.maxX);
    const closestZ = clamp(state.z, b.minZ, b.maxZ);
    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = PLAYER_RADIUS - dist;
        state.x += (dx / dist) * push;
        state.z += (dz / dist) * push;
      } else {
        // Player center is inside box; push out along shortest axis
        const penLeft = Math.abs(state.x - b.minX);
        const penRight = Math.abs(b.maxX - state.x);
        const penTop = Math.abs(state.z - b.minZ);
        const penBottom = Math.abs(b.maxZ - state.z);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) state.x = b.minX - PLAYER_RADIUS;
        else if (minPen === penRight) state.x = b.maxX + PLAYER_RADIUS;
        else if (minPen === penTop) state.z = b.minZ - PLAYER_RADIUS;
        else state.z = b.maxZ + PLAYER_RADIUS;
      }
    }
  }
}
