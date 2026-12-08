import { WORLD_HIDDEN_SITES, WORLD_LANDMARKS } from '../game/worldData';
import type { BiomeId } from './types';

export { WORLD_LANDMARKS, WORLD_HIDDEN_SITES };

export const WATER_LEVEL = 0;
export const CHUNK_SIZE = 64;
export const WORLD_SEED = 7429;

// Fast deterministic 2D noise helpers
function hash2(ix: number, iz: number): number {
  let n = ix * 374761393 + iz * 668265263 + WORLD_SEED * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz) * 2 - 1;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return total / norm;
}

export function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq));
    total += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return total / norm;
}

/**
 * Computes road centerline and blend factor at (x, z).
 * - Main Asphalt Highway: sweeping S-curve through valley + loop
 * - Dirt Trail: branches west to Lakeside Dock & Pine Cabin, east to Desert Oasis
 */
export function roadInfoAt(x: number, z: number): {
  kind: 'asphalt' | 'dirt' | 'none';
  blend: number;
  targetHeight: number;
} {
  // Primary Asphalt Road: gently meandering N-S highway with gentle scenic curves
  const highwayCenterX = Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8;
  const distHighway = Math.abs(x - highwayCenterX);
  const highwayHalfWidth = 3.6;
  const highwayShoulder = 6.2;

  // Dirt trail branching West toward Lakeside & Pinewood Cabin, and East toward Desert Oasis
  const dirtBranchZ = 18 + Math.sin(x * 0.024) * 20;
  const distDirtEW =
    x > -140 && x < 165 ? Math.abs(z - dirtBranchZ) : 999;

  // Secondary dirt trail curving toward Lakeside Dock (-74, -56)
  const dockTrailX = -24 + Math.sin((z + 10) * 0.03) * 12 - Math.max(0, -z) * 0.65;
  const distDockTrail = z < 5 && z > -75 ? Math.abs(x - dockTrailX) : 999;

  // Farm Dirt Road connecting Horizon Village (-44, 34) south to Horizon Rural Farm (-54, 108)
  const farmNorthX = -46 - smoothstepRange(46, 108, z) * 8 + Math.sin(z * 0.05) * 2.5;
  const distFarmNorth = z >= 44 && z <= 112 ? Math.abs(x - farmNorthX) : 999;

  // Cross-trail connecting Rural Farm (-54, 108) east to Main Asphalt Highway near Gas Station (19, 82)
  const farmEastZ = 108 - smoothstepRange(-54, 21, x) * 26;
  const distFarmEast = x >= -54 && x <= 21 ? Math.abs(z - farmEastZ) : 999;

  const minDirtDist = Math.min(distDirtEW, distDockTrail, distFarmNorth, distFarmEast);
  const dirtHalfWidth = 2.3;
  const dirtShoulder = 4.6;

  if (distHighway < highwayShoulder) {
    const blend = 1 - smoothstepRange(highwayHalfWidth, highwayShoulder, distHighway);
    const targetHeight = baseNaturalHeightAt(highwayCenterX, z);
    return {
      kind: distHighway < highwayHalfWidth + 0.5 ? 'asphalt' : 'none',
      blend,
      targetHeight: Math.max(WATER_LEVEL + 2.2, targetHeight),
    };
  }

  if (minDirtDist < dirtShoulder) {
    const blend = 1 - smoothstepRange(dirtHalfWidth, dirtShoulder, minDirtDist);
    const baseH = baseNaturalHeightAt(x, z);
    return {
      kind: minDirtDist < dirtHalfWidth + 0.4 ? 'dirt' : 'none',
      blend: blend * 0.88,
      targetHeight: Math.max(WATER_LEVEL + 2.0, baseH),
    };
  }

  return { kind: 'none', blend: 0, targetHeight: 0 };
}

/**
 * Desert moisture/temperature mask (0 = lush/alpine, 1 = arid desert).
 */
export function desertFactorAt(x: number, z: number): number {
  const raw = smoothstepRange(35, 130, x) * smoothstepRange(-35, 85, z);
  const noiseShift = fbm2D(x * 0.005 + 12.4, z * 0.005 - 7.1, 2) * 0.22;
  return clamp(raw + noiseShift * raw, 0, 1);
}

/**
 * Forest density factor (0..1) outside desert, roads, and high peaks.
 */
export function forestFactorAt(x: number, z: number): number {
  const n = fbm2D(x * 0.009 - 4.2, z * 0.009 + 9.3, 3) * 0.5 + 0.5;
  return clamp((n - 0.36) * 1.85, 0, 1);
}

/**
 * Natural heightfield BEFORE road flattening or landmark pad smoothing.
 */
export function baseNaturalHeightAt(x: number, z: number): number {
  const rolling = fbm2D(x * 0.006, z * 0.006, 4) * 14;
  const detail = fbm2D(x * 0.025 + 31.7, z * 0.025 - 19.3, 3) * 2.4;

  // Dramatic mountain ranges to the North (z < -42) and far outer ring (dist > 155)
  const distFromCenter = Math.hypot(x, z);
  const northMountainMask = smoothstepRange(-42, -145, z);
  const outerRimMask = smoothstepRange(155, 320, distFromCenter);
  const mountainMask = clamp(Math.max(northMountainMask, outerRimMask * 0.92), 0, 1);

  const ridges = ridgedFbm2D(x * 0.0065 + 5.2, z * 0.0065 + 8.1, 4);
  const mountainHeight = mountainMask * (ridges * 102 + 20);

  // Desert sand dunes in SE region
  const desert = desertFactorAt(x, z);
  const dunes =
    desert *
    (Math.sin(x * 0.075 + fbm2D(x * 0.015, z * 0.015, 2) * 2.5) * 2.6 +
      ridgedFbm2D(x * 0.012, z * 0.012, 2) * 6.5);

  // Alpine Lake basin centered at (-98, -60) + meandering river heading South-West, staying clear of highway
  const lakeDist = Math.hypot((x + 98) * 0.9, z + 60);
  const lakeCarve = (1 - smoothstepRange(22, 54, lakeDist)) * 13.5;

  const riverCenterX = -98 - Math.max(0, z + 60) * 0.25 + Math.sin(z * 0.03) * 14;
  const riverDist = z > -65 ? Math.abs(x - riverCenterX) : 999;
  const riverCarve = (1 - smoothstepRange(5, 18, riverDist)) * 8.5 * smoothstepRange(-72, -45, z);

  // Gentle valley clearing around spawn (0, 0) so spawn vista is open & welcoming
  const spawnClear = 1 - smoothstepRange(12, 42, Math.hypot(x, z));

  let h =
    Math.max(
      WATER_LEVEL + 1.35,
      6.2 + rolling * (0.58 - spawnClear * 0.3) + detail * (0.8 - spawnClear * 0.45),
    ) +
    mountainHeight +
    dunes;
  h -= lakeCarve + riverCarve;

  // Blend spawn valley gently toward ~3.8m
  h = lerp(h, 3.8 + detail * 0.22, spawnClear * 0.72);
  return h;
}

/**
 * Final playable terrain height at any world coordinate (x, z).
 * Smoothly blends roads and flat landmark pads into the natural terrain.
 */
export function groundHeightAt(x: number, z: number): number {
  let h = baseNaturalHeightAt(x, z);

  // Smoothly flatten plateaus for landmarks, village, gas station, farmland, and hidden sites
  for (let i = 0; i < WORLD_LANDMARKS.length; i++) {
    const lm = WORLD_LANDMARKS[i];
    const d = Math.hypot(x - lm.x, z - lm.z);
    const padRadius =
      lm.kind === 'village'
        ? 22
        : lm.kind === 'farm'
          ? 20
          : lm.kind === 'gas_station'
            ? 14
            : lm.kind === 'dock'
              ? 9
              : 11;
    const falloffRadius =
      lm.kind === 'village'
        ? 33
        : lm.kind === 'farm'
          ? 30
          : lm.kind === 'gas_station'
            ? 24
            : lm.kind === 'dock'
              ? 18
              : 22;
    if (d < falloffRadius) {
      const t = 1 - smoothstepRange(padRadius, falloffRadius, d);
      let targetPadH =
        lm.kind === 'dock'
          ? WATER_LEVEL + 0.9
          : Math.max(WATER_LEVEL + 2.1, baseNaturalHeightAt(lm.x, lm.z));
      if (lm.kind === 'gas_station') {
        const hwX = Math.sin(lm.z * 0.015) * 22 + Math.cos(lm.z * 0.007) * 8 - 8;
        targetPadH = Math.max(WATER_LEVEL + 2.2, baseNaturalHeightAt(hwX, lm.z));
      }
      h = lerp(h, targetPadH, t * 0.94);
    }
  }

  // Smooth small shrines/ruin pads for hidden exploration sites
  for (let i = 0; i < WORLD_HIDDEN_SITES.length; i++) {
    const hs = WORLD_HIDDEN_SITES[i];
    const d = Math.hypot(x - hs.x, z - hs.z);
    if (d < 14) {
      const t = 1 - smoothstepRange(6, 14, d);
      const targetH = Math.max(WATER_LEVEL + 2.6, baseNaturalHeightAt(hs.x, hs.z));
      h = lerp(h, targetH, t * 0.9);
    }
  }

  // Road carving & smoothing
  const road = roadInfoAt(x, z);
  if (road.blend > 0.001) {
    h = lerp(h, road.targetHeight, road.blend);
  }

  return h;
}

export function groundNormalAt(x: number, z: number, eps = 0.6): [number, number, number] {
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function slopeAngleAt(x: number, z: number): number {
  const [, ny] = groundNormalAt(x, z);
  return Math.acos(clamp(ny, -1, 1));
}

export function waterProximityAt(x: number, z: number): number {
  const lakeDist = Math.hypot((x + 98) * 0.9, z + 60);
  const riverCenterX = -98 - Math.max(0, z + 60) * 0.25 + Math.sin(z * 0.03) * 14;
  const riverDist = z > -65 ? Math.abs(x - riverCenterX) : 999;
  const minDist = Math.min(Math.max(0, lakeDist - 24), Math.max(0, riverDist - 6));
  return 1 - smoothstepRange(4, 48, minDist);
}

export function biomeAt(x: number, z: number, y = groundHeightAt(x, z)): BiomeId {
  if (y < WATER_LEVEL - 0.15) return 'water';
  if (Math.hypot(x - -44, z - 34) < 25) return 'village';
  if (Math.hypot(x - -54, z - 108) < 22) return 'farmland';
  const road = roadInfoAt(x, z);
  if (road.kind === 'asphalt') return 'road_asphalt';
  if (road.kind === 'dirt') return 'road_dirt';

  if (y < WATER_LEVEL + 1.1) return 'shore';
  if (y > 42) return 'alpine_peak';

  const slope = slopeAngleAt(x, z);
  if (y > 22 || slope > 0.58) return 'mountain';

  const desert = desertFactorAt(x, z);
  if (desert > 0.48) return 'desert';

  const forest = forestFactorAt(x, z);
  if (forest > 0.45) return 'forest';

  return 'plains';
}

export function getBiomeDisplayName(biome: BiomeId): { ar: string; en: string } {
  switch (biome) {
    case 'village':
      return { ar: 'قرية الأفق', en: 'Horizon Village' };
    case 'farmland':
      return { ar: 'المزرعة الريفية', en: 'Rural Farmland' };
    case 'alpine_peak':
      return { ar: 'القمم الثلجية', en: 'Alpine Peaks' };
    case 'mountain':
      return { ar: 'المرتفعات الجبلية', en: 'Mountain Ridge' };
    case 'forest':
      return { ar: 'الغابة الكثيفة', en: 'Deep Forest' };
    case 'desert':
      return { ar: 'الصحراء الذهبية', en: 'Golden Desert' };
    case 'shore':
      return { ar: 'ضفاف البحيرة', en: 'Lakeshore' };
    case 'water':
      return { ar: 'المياه', en: 'Deep Water' };
    case 'road_asphalt':
      return { ar: 'الطريق الأسفلتي', en: 'Asphalt Highway' };
    case 'road_dirt':
      return { ar: 'الممر الترابي', en: 'Dirt Trail' };
    case 'plains':
    default:
      return { ar: 'السهول الخضراء', en: 'Emerald Plains' };
  }
}

function srgbToLinear(c: number): number {
  const v = clamp(c, 0, 1);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Deterministic RGB vertex color (linear space) for terrain shading based on height, slope, and biome.
 */
export function terrainColorAt(x: number, z: number, y: number, ny: number): [number, number, number] {
  const road = roadInfoAt(x, z);
  const desert = desertFactorAt(x, z);
  const forest = forestFactorAt(x, z);
  const micro = valueNoise2D(x * 0.25, z * 0.25) * 0.045;

  // Base emerald meadow (sRGB ~0.27, 0.48, 0.22)
  let r = 0.27 + micro;
  let g = 0.48 + micro * 1.1;
  let b = 0.21 + micro * 0.5;

  // Forest moss tint
  if (forest > 0.2) {
    const ft = clamp((forest - 0.2) * 1.25, 0, 1);
    r = lerp(r, 0.18 + micro, ft);
    g = lerp(g, 0.37 + micro, ft);
    b = lerp(b, 0.16 + micro, ft);
  }

  // Desert golden sand blend
  if (desert > 0.05) {
    r = lerp(r, 0.8 + micro, desert);
    g = lerp(g, 0.65 + micro, desert);
    b = lerp(b, 0.38 + micro * 0.5, desert);
  }

  // Shore / wet sand near water
  if (y < WATER_LEVEL + 1.35) {
    const shoreT = clamp((WATER_LEVEL + 1.35 - y) / 1.8, 0, 1);
    r = lerp(r, 0.62 + micro, shoreT);
    g = lerp(g, 0.54 + micro, shoreT);
    b = lerp(b, 0.36, shoreT);
  }
  if (y < WATER_LEVEL - 0.4) {
    const bedT = clamp((-0.4 - y) / 3.5, 0, 1);
    r = lerp(r, 0.16, bedT);
    g = lerp(g, 0.25, bedT);
    b = lerp(b, 0.28, bedT);
  }

  // Steep rocky cliffs
  const cliffT = smoothstepRange(0.84, 0.64, ny);
  if (cliffT > 0.01) {
    const rockR = lerp(0.39, 0.56, desert) + micro;
    const rockG = lerp(0.38, 0.44, desert) + micro;
    const rockB = lerp(0.37, 0.33, desert) + micro;
    r = lerp(r, rockR, cliffT);
    g = lerp(g, rockG, cliffT);
    b = lerp(b, rockB, cliffT);
  }

  // High altitude alpine snow
  if (y > 30) {
    const snowT = smoothstepRange(30, 44, y) * smoothstepRange(0.5, 0.8, ny);
    r = lerp(r, 0.92, snowT);
    g = lerp(g, 0.95, snowT);
    b = lerp(b, 0.98, snowT);
  }

  // Road shoulder / dirt blend
  if (road.blend > 0.01) {
    if (road.kind === 'asphalt' || road.blend > 0.6) {
      const isHighway = Math.abs(x - (Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8)) < 6.4;
      if (isHighway) {
        r = lerp(r, 0.22, road.blend);
        g = lerp(g, 0.23, road.blend);
        b = lerp(b, 0.25, road.blend);
      } else {
        r = lerp(r, 0.5 + micro, road.blend);
        g = lerp(g, 0.39 + micro, road.blend);
        b = lerp(b, 0.26 + micro, road.blend);
      }
    } else {
      r = lerp(r, 0.46 + micro, road.blend * 0.7);
      g = lerp(g, 0.37 + micro, road.blend * 0.7);
      b = lerp(b, 0.25 + micro, road.blend * 0.7);
    }
  }

  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

/**
 * Finds a safe, dry, flat-ish respawn location near (x, z), falling back to spawn highway.
 */
export function findSafeRespawnPoint(x: number, z: number): { x: number; y: number; z: number } {
  const radii = [0, 8, 16, 28, 45];
  for (const r of radii) {
    const steps = r === 0 ? 1 : 12;
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const cx = x + Math.cos(angle) * r;
      const cz = z + Math.sin(angle) * r;
      const cy = groundHeightAt(cx, cz);
      const slope = slopeAngleAt(cx, cz);
      if (cy > WATER_LEVEL + 1.2 && slope < 0.45) {
        return { x: cx, y: cy + 0.15, z: cz };
      }
    }
  }

  // Fallback to guaranteed safe spawn point on main valley highway
  const spawnX = 0;
  const spawnZ = 4;
  return { x: spawnX, y: groundHeightAt(spawnX, spawnZ) + 0.2, z: spawnZ };
}
