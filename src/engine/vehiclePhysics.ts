import {
  WATER_LEVEL,
  clamp,
  groundHeightAt,
  groundNormalAt,
  slopeAngleAt,
} from './terrainMath';
import type { ColliderBox, ColliderCircle, VehicleKind } from './types';

export interface VehiclePhysicsState {
  id: string;
  kind: VehicleKind;
  nameAr: string;
  nameEn: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number; // Forward m/s (negative = reverse)
  steerAngle: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
  maxSpeed: number;
  radius: number;
  lastCollisionStrength: number;
}

export interface VehicleInput {
  throttle: number; // -1..1
  steer: number; // -1..1 (right positive)
  brake: boolean;
}

export function createVehicleState(
  id: string,
  kind: VehicleKind,
  nameAr: string,
  nameEn: string,
  x: number,
  z: number,
  yaw: number,
  maxSpeed = 24,
): VehiclePhysicsState {
  return {
    id,
    kind,
    nameAr,
    nameEn,
    x,
    y: groundHeightAt(x, z),
    z,
    yaw,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    maxSpeed,
    radius: 1.55,
    lastCollisionStrength: 0,
  };
}

export function stepVehiclePhysics(
  v: VehiclePhysicsState,
  input: VehicleInput,
  dt: number,
  circleColliders: ColliderCircle[],
  boxColliders: ColliderBox[],
): void {
  const clampedDt = Math.min(dt, 0.05);
  v.lastCollisionStrength = 0;
  const inWater = v.y < WATER_LEVEL - 0.15;
  const effectiveMax = inWater ? v.maxSpeed * 0.42 : v.maxSpeed;

  // Acceleration / Braking / Coasting friction
  if (input.brake) {
    const decel = 22 * clampedDt;
    if (Math.abs(v.speed) <= decel) v.speed = 0;
    else v.speed -= Math.sign(v.speed) * decel;
  } else if (Math.abs(input.throttle) > 0.05) {
    const accel = input.throttle > 0 ? 14 : 9.5;
    v.speed += input.throttle * accel * clampedDt;
    v.speed = clamp(v.speed, -effectiveMax * 0.45, effectiveMax);
  } else {
    v.speed *= Math.exp(-2.2 * clampedDt);
    if (Math.abs(v.speed) < 0.05) v.speed = 0;
  }

  // Smooth steering proportional to velocity
  const targetSteer = -input.steer * 0.55;
  v.steerAngle += (targetSteer - v.steerAngle) * (1 - Math.exp(-10 * clampedDt));

  if (Math.abs(v.speed) > 0.2) {
    const speedFactor = clamp(Math.abs(v.speed) / 6, 0.25, 1.0);
    const reverseSign = v.speed >= 0 ? 1 : -1;
    v.yaw += v.steerAngle * 2.4 * speedFactor * reverseSign * clampedDt;
  }

  const sinY = Math.sin(v.yaw);
  const cosY = Math.cos(v.yaw);

  // Slope resistance
  const slope = slopeAngleAt(v.x, v.z);
  if (slope > 0.72) {
    v.speed *= 0.9;
  }

  const nextX = clamp(v.x + sinY * v.speed * clampedDt, -550, 550);
  const nextZ = clamp(v.z + cosY * v.speed * clampedDt, -550, 550);

  v.x = nextX;
  v.z = nextZ;

  // Collisions against trees, rocks, and buildings
  for (let i = 0; i < circleColliders.length; i++) {
    const c = circleColliders[i];
    if (c.id === v.id) continue;
    const dx = v.x - c.x;
    const dz = v.z - c.z;
    const minDist = v.radius + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.001;
      const push = minDist - dist;
      v.x += (dx / dist) * push;
      v.z += (dz / dist) * push;
      if (Math.abs(v.speed) > 2.4) {
        v.lastCollisionStrength = Math.max(
          v.lastCollisionStrength,
          clamp(Math.abs(v.speed) / v.maxSpeed, 0.2, 1),
        );
      }
      v.speed *= 0.45;
    }
  }

  for (let i = 0; i < boxColliders.length; i++) {
    const b = boxColliders[i];
    const cx = clamp(v.x, b.minX, b.maxX);
    const cz = clamp(v.z, b.minZ, b.maxZ);
    const dx = v.x - cx;
    const dz = v.z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < v.radius * v.radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const push = v.radius - dist;
      v.x += (dx / dist) * push;
      v.z += (dz / dist) * push;
      if (Math.abs(v.speed) > 2.4) {
        v.lastCollisionStrength = Math.max(
          v.lastCollisionStrength,
          clamp(Math.abs(v.speed) / v.maxSpeed, 0.25, 1),
        );
      }
      v.speed *= 0.35;
    }
  }

  // Terrain ground alignment + pitch/roll smoothing
  const groundY = groundHeightAt(v.x, v.z);
  v.y = groundY;
  v.wheelSpin += v.speed * clampedDt * 2.1;

  const [nx, ny, nz] = groundNormalAt(v.x, v.z, 1.1);
  // Project normal onto vehicle forward & right axes
  const forwardDot = nx * sinY + nz * cosY;
  const rightDot = nx * cosY - nz * sinY;
  const targetPitch = Math.atan2(forwardDot, ny);
  const targetRoll = -Math.atan2(rightDot, ny);
  const alignAlpha = 1 - Math.exp(-10 * clampedDt);
  v.pitch += (targetPitch - v.pitch) * alignAlpha;
  v.roll += (targetRoll - v.roll) * alignAlpha;
}

export function getVehicleExitPosition(v: VehiclePhysicsState): { x: number; y: number; z: number } {
  const leftX = -Math.cos(v.yaw);
  const leftZ = Math.sin(v.yaw);
  const ex = v.x + leftX * 2.4;
  const ez = v.z + leftZ * 2.4;
  return {
    x: ex,
    y: groundHeightAt(ex, ez) + 0.15,
    z: ez,
  };
}
