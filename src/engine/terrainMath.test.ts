import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WATER_LEVEL,
  WORLD_LANDMARKS,
  biomeAt,
  findSafeRespawnPoint,
  groundHeightAt,
  roadInfoAt,
  slopeAngleAt,
} from './terrainMath';

test('groundHeightAt is deterministic and finite everywhere', () => {
  const h1 = groundHeightAt(12.5, -34.2);
  const h2 = groundHeightAt(12.5, -34.2);
  assert.equal(h1, h2);
  assert.ok(Number.isFinite(h1));
});

test('spawn area is dry, above water, and gentle slope', () => {
  const spawnY = groundHeightAt(0, 4);
  const slope = slopeAngleAt(0, 4);
  assert.ok(spawnY > WATER_LEVEL + 1.0, `Expected spawnY > 1, got ${spawnY}`);
  assert.ok(slope < 0.35, `Expected gentle spawn slope, got ${slope}`);
});

test('north mountains reach high alpine altitudes', () => {
  let maxNorth = -Infinity;
  for (let x = -120; x <= 120; x += 20) {
    for (let z = -220; z <= -120; z += 20) {
      maxNorth = Math.max(maxNorth, groundHeightAt(x, z));
    }
  }
  assert.ok(maxNorth > 30, `Expected alpine peaks > 30m, got ${maxNorth}`);
});

test('crystal lake basin drops below WATER_LEVEL', () => {
  const lakeY = groundHeightAt(-98, -60);
  assert.ok(lakeY < WATER_LEVEL - 1, `Expected lake depth < -1, got ${lakeY}`);
  assert.equal(biomeAt(-98, -60, lakeY), 'water');
});

test('southeast quadrant transitions to desert biome', () => {
  const desertBiome = biomeAt(130, 88);
  assert.equal(desertBiome, 'desert');
});

test('main asphalt highway stays above water and classifies as road_asphalt', () => {
  const z = 0;
  const centerX = Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8;
  const info = roadInfoAt(centerX, z);
  assert.equal(info.kind, 'asphalt');
  assert.ok(groundHeightAt(centerX, z) > WATER_LEVEL + 0.5);
});

test('findSafeRespawnPoint recovers player from deep lake onto dry gentle ground', () => {
  const safe = findSafeRespawnPoint(-98, -60);
  assert.ok(safe.y > WATER_LEVEL + 1.0);
  assert.ok(slopeAngleAt(safe.x, safe.z) < 0.45);
});

import { WORLD_HIDDEN_SITES } from '../game/worldData';

test('all landmarks and hidden sites sit on valid finite terrain above water', () => {
  for (const lm of WORLD_LANDMARKS) {
    const y = groundHeightAt(lm.x, lm.z);
    assert.ok(Number.isFinite(y));
    if (lm.kind !== 'dock') {
      assert.ok(y > WATER_LEVEL + 0.5, `Landmark ${lm.id} too low: ${y}`);
    }
  }
  for (const hs of WORLD_HIDDEN_SITES) {
    const y = groundHeightAt(hs.x, hs.z);
    assert.ok(Number.isFinite(y));
    assert.ok(y > WATER_LEVEL + 1.5, `Hidden site ${hs.id} too low: ${y}`);
    assert.ok(slopeAngleAt(hs.x, hs.z) < 0.35, `Hidden site ${hs.id} too steep`);
  }
});

test('Gas Station forecourt and Rural Farmland are flat, dry, and connected by dirt trails', () => {
  const gasY = groundHeightAt(32, 74);
  assert.ok(gasY > WATER_LEVEL + 1.5);
  assert.ok(slopeAngleAt(32, 74) < 0.15, `Expected flat gas station pad, got ${slopeAngleAt(32, 74)}`);

  const farmY = groundHeightAt(-54, 108);
  assert.ok(farmY > WATER_LEVEL + 1.5);
  assert.ok(slopeAngleAt(-54, 108) < 0.15, `Expected flat farm plateau, got ${slopeAngleAt(-54, 108)}`);
  assert.equal(biomeAt(-54, 108, farmY), 'farmland');

  // Farm east connector road at x = -10 leads smoothly toward highway
  const roadZ = 108 - ((Math.max(0, Math.min(1, (-10 - -54) / (21 - -54))) ** 2) * (3 - 2 * Math.max(0, Math.min(1, (-10 - -54) / (21 - -54))))) * 26;
  assert.equal(roadInfoAt(-10, roadZ).kind, 'dirt');
});

