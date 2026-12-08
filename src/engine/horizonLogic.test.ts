import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAutoSprintState,
  updateAutoSprintOnStickMove,
  updateAutoSprintOnStickRelease,
} from './autoSprint';
import {
  createVehicleState,
  getVehicleExitPosition,
  stepVehiclePhysics,
} from './vehiclePhysics';
import { parseSaveData, serializeSaveData } from './saveSystem';
import { WATER_LEVEL, biomeAt, groundHeightAt, slopeAngleAt } from './terrainMath';
import type { SaveGameData } from './types';

test('auto-sprint locks when joystick pushed to top edge and survives release/jump', () => {
  let s = createAutoSprintState();
  s = updateAutoSprintOnStickMove(s, 0.05, 0.96, 0.08, true);
  assert.equal(s.locked, false);
  s = updateAutoSprintOnStickMove(s, 0.05, 0.98, 0.08, false);
  assert.equal(s.locked, true);

  // Release stick: auto-sprint stays locked (even across jumps!)
  s = updateAutoSprintOnStickRelease(s);
  assert.equal(s.locked, true);

  // Touching stick again cancels auto-sprint
  s = updateAutoSprintOnStickMove(s, 0.2, 0.5, 0.016, true);
  assert.equal(s.locked, false);
});

test('vehicle accelerates, steers, aligns to terrain, and exits safely to left', () => {
  const v = createVehicleState('rover-1', 'offroad_4x4', 'دفع رباعي', 'Offroad 4x4', 4, 2, 0, 24);
  const startZ = v.z;

  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(v, { throttle: 1, steer: 0.3, brake: false }, 1 / 60, [], []);
  }

  assert.ok(v.speed > 5, `Expected vehicle speed > 5, got ${v.speed}`);
  assert.ok(v.z > startZ + 1, 'Expected vehicle to move forward');
  assert.ok(Math.abs(v.y - groundHeightAt(v.x, v.z)) < 0.05);

  const exit = getVehicleExitPosition(v);
  assert.ok(Number.isFinite(exit.y));
  assert.ok(Math.hypot(exit.x - v.x, exit.z - v.z) > 2.0);
});

test('saveSystem serializes and validates save data while rejecting corrupted JSON', () => {
  const sample: SaveGameData = {
    version: 1,
    savedAt: 1700000000000,
    player: { x: 12, y: 4.5, z: -20, yaw: 1.5 },
    inVehicleId: null,
    lastVehicleId: 'rover-1',
    vehicleStates: [{ id: 'rover-1', x: 6, z: -6, yaw: 0.2 }],
    discoveredLandmarks: ['outpost-alpha', 'horizon-village'],
    completedMissions: ['visit-village'],
    settings: {
      quality: 'high',
      fpsCap: 60,
      showFps: true,
      muted: false,
    },
  };

  const json = serializeSaveData(sample);
  const parsed = parseSaveData(json);
  assert.ok(parsed);
  assert.equal(parsed.player.x, 12);
  assert.equal(parsed.lastVehicleId, 'rover-1');
  assert.equal(parsed.completedMissions[0], 'visit-village');

  assert.equal(parseSaveData('{bad json'), null);
  assert.equal(parseSaveData('{"version": 99}'), null);
});

test('Horizon Village plateau is dry, gentle, and classified as village biome', () => {
  const vy = groundHeightAt(-44, 34);
  const slope = slopeAngleAt(-44, 34);
  assert.ok(vy > WATER_LEVEL + 1.5);
  assert.ok(slope < 0.15, `Expected flat village plaza, got slope=${slope}`);
  assert.equal(biomeAt(-44, 34, vy), 'village');
});

import {
  GARAGE_REWARD_MONEY,
  VILLAGE_SPARE_PARTS,
  collectGarageSparePart,
  completeGarageRepairQuest,
  createInitialGarageQuest,
  getGarageQuestMarkers,
  startGarageRepairQuest,
} from './garageQuest';

test('garageQuest transitions from visit_garage -> collect_parts (3/3) -> return_garage -> completed with reward', () => {
  let q = createInitialGarageQuest();
  assert.equal(q.stage, 'visit_garage');
  assert.equal(getGarageQuestMarkers(q)[0]?.kind, 'garage');

  q = startGarageRepairQuest(q);
  assert.equal(q.stage, 'collect_parts');
  assert.equal(getGarageQuestMarkers(q).length, 3);

  q = collectGarageSparePart(q, VILLAGE_SPARE_PARTS[0].id);
  q = collectGarageSparePart(q, VILLAGE_SPARE_PARTS[0].id); // duplicate ignored
  assert.equal(q.partsCollected, 1);
  assert.equal(q.stage, 'collect_parts');

  q = collectGarageSparePart(q, VILLAGE_SPARE_PARTS[1].id);
  q = collectGarageSparePart(q, VILLAGE_SPARE_PARTS[2].id);
  assert.equal(q.partsCollected, 3);
  assert.equal(q.stage, 'return_garage');

  const done = completeGarageRepairQuest(q);
  assert.equal(done.nextState.stage, 'completed');
  assert.equal(done.rewardEarned, GARAGE_REWARD_MONEY);
  assert.equal(getGarageQuestMarkers(done.nextState).length, 0);
});

import { computeSpatialAttenuation, isNightTime } from './audioEngine';
import { computeNpcSteeredStep, resolveNpcBehaviorState } from './npcLogic';
import {
  INITIAL_MISSIONS,
  WORLD_BUILDINGS,
  WORLD_HIDDEN_SITES,
  WORLD_LANDMARKS,
  WORLD_NPCS,
  WORLD_VEHICLES,
} from '../game/worldData';

test('audio spatial attenuation fades smoothly with distance and detects nighttime accurately', () => {
  assert.equal(computeSpatialAttenuation(4, 8, 64), 1);
  assert.equal(computeSpatialAttenuation(64, 8, 64), 0);
  const mid = computeSpatialAttenuation(36, 8, 64);
  assert.ok(mid > 0.2 && mid < 0.3, `Expected ~0.25 attenuation at midpoint, got ${mid}`);

  assert.equal(isNightTime(22.5), true);
  assert.equal(isNightTime(3.0), true);
  assert.equal(isNightTime(12.0), false);
});

test('NPC state machine transitions cleanly across Sitting, Working, Talking, Reacting, Walking, and Idle', () => {
  assert.equal(
    resolveNpcBehaviorState({
      policy: 'bench_sit',
      isDialogueOpen: false,
      distToPlayer: 12,
      reactTimer: 0,
      chatTimer: 0,
      pauseTimer: 0,
      waypointCount: 1,
    }),
    'Sitting',
  );
  assert.equal(
    resolveNpcBehaviorState({
      policy: 'garage_work',
      isDialogueOpen: false,
      distToPlayer: 8,
      reactTimer: 0,
      chatTimer: 0,
      pauseTimer: 0,
      waypointCount: 1,
    }),
    'Working',
  );
  assert.equal(
    resolveNpcBehaviorState({
      policy: 'plaza_wander',
      isDialogueOpen: false,
      distToPlayer: 10,
      reactTimer: 1.1,
      chatTimer: 0,
      pauseTimer: 0,
      waypointCount: 4,
    }),
    'Reacting',
  );
  assert.equal(
    resolveNpcBehaviorState({
      policy: 'plaza_wander',
      isDialogueOpen: false,
      distToPlayer: 10,
      reactTimer: 0,
      chatTimer: 2.0,
      pauseTimer: 0,
      waypointCount: 4,
    }),
    'Talking',
  );
  assert.equal(
    resolveNpcBehaviorState({
      policy: 'plaza_wander',
      isDialogueOpen: false,
      distToPlayer: 15,
      reactTimer: 0,
      chatTimer: 0,
      pauseTimer: 0,
      waypointCount: 4,
    }),
    'Walking',
  );

  // Obstacle avoidance prevents NPC from clipping inside a building box collider
  const stepped = computeNpcSteeredStep(
    -0.4,
    0,
    5,
    0,
    2.0,
    0.05,
    [],
    [{ id: 'wall', minX: 0, maxX: 2, minZ: -2, maxZ: 2, minY: 0, maxY: 4, kind: 'building' }],
    'npc-test',
  );
  assert.ok(stepped.nx <= -0.45 || Math.abs(stepped.nz) > 0, 'Expected NPC steering to avoid wall box');
});

test('vehicle records collision impulse when hitting obstacle at driving speed', () => {
  const v = createVehicleState('rover-test', 'offroad_4x4', 'تست', 'Test', 0, 0, 0, 24);
  v.speed = 14;
  stepVehiclePhysics(
    v,
    { throttle: 1, steer: 0, brake: false },
    0.05,
    [{ id: 'rock-1', x: 0, z: 1.5, radius: 1.2, minY: 0, maxY: 5, kind: 'rock' }],
    [],
  );
  assert.ok(v.lastCollisionStrength > 0.2, `Expected collision impulse > 0.2, got ${v.lastCollisionStrength}`);
});

test('worldData has unique IDs across all landmarks, hidden sites, buildings, NPCs, vehicles, and missions', () => {
  const checkUnique = (label: string, ids: string[]) => {
    assert.equal(new Set(ids).size, ids.length, `Duplicate IDs detected in ${label}`);
  };
  checkUnique('landmarks', WORLD_LANDMARKS.map((x) => x.id));
  checkUnique('hiddenSites', WORLD_HIDDEN_SITES.map((x) => x.id));
  checkUnique('buildings', WORLD_BUILDINGS.map((x) => x.id));
  checkUnique('npcs', WORLD_NPCS.map((x) => x.id));
  checkUnique('vehicles', WORLD_VEHICLES.map((x) => x.id));
  checkUnique('missions', INITIAL_MISSIONS.map((x) => x.id));
});

import {
  createAutoQualityGovernor,
  getAutoQualityTargetFloor,
  stepAutoQualityGovernor,
} from './autoQuality';
import {
  WEAPON_SPECS,
  createInitialWeaponState,
  raycastShootableTargets,
  startWeaponReload,
  stepWeaponTimers,
  switchActiveWeapon,
  toWeaponSnapshot,
  tryFireWeapon,
} from './weaponLogic';
import { createNpcStuckState, updateNpcStuckState } from './npcLogic';

test('AutoQualityGovernor steps down quality only after 3 consecutive low-FPS windows post-warmup', () => {
  assert.equal(getAutoQualityTargetFloor(30), 22);
  assert.equal(getAutoQualityTargetFloor(60), 26);

  const gov = createAutoQualityGovernor(true, 'high');
  // Warmup (2.5s): no step-down even at low FPS (0.1s per frame = 10 FPS)
  for (let i = 0; i < 25; i++) {
    const r = stepAutoQualityGovernor(gov, 0.1, 60, false);
    assert.equal(r.nextPreset, null);
  }

  // 2 low-FPS windows (15 FPS = ~0.066s * 15 frames = 1.0s each) -> still holds high
  for (let w = 0; w < 2; w++) {
    for (let f = 0; f < 16; f++) {
      const r = stepAutoQualityGovernor(gov, 0.066, 60, false);
      assert.equal(r.nextPreset, null);
    }
  }

  // 3rd consecutive low-FPS window triggers smooth step down to 'medium'
  let steppedTo: string | null = null;
  for (let f = 0; f < 18; f++) {
    const r = stepAutoQualityGovernor(gov, 0.066, 60, false);
    if (r.nextPreset) steppedTo = r.nextPreset;
  }
  assert.equal(steppedTo, 'medium');
  assert.equal(gov.currentPreset, 'medium');
});

test('weaponLogic handles firing, magazine depletion, reload, switching, and 3D ray-sphere hits', () => {
  const ws = createInitialWeaponState(6);
  assert.equal(ws.activeId, 'pistol');
  assert.equal(tryFireWeapon(ws, true), 'blocked'); // cannot shoot while driving
  assert.equal(tryFireWeapon(ws, false), 'fired');
  assert.equal(ws.slots.pistol.ammoInMag, WEAPON_SPECS.pistol.magSize - 1);

  // Switch to carbine and let 0.12s equip cooldown settle
  assert.equal(switchActiveWeapon(ws, 'carbine'), 'carbine');
  stepWeaponTimers(ws, 0.08);
  stepWeaponTimers(ws, 0.08);
  assert.equal(tryFireWeapon(ws, false), 'fired');
  assert.equal(ws.slots.carbine.ammoInMag, WEAPON_SPECS.carbine.magSize - 1);

  // Deplete remaining carbine magazine -> returns 'empty' on next trigger pull
  ws.slots.carbine.ammoInMag = 0;
  ws.cooldownTimer = 0;
  assert.equal(tryFireWeapon(ws, false), 'empty');

  // Reload restores full mag cleanly after reloadSec
  assert.equal(startWeaponReload(ws, false), true);
  assert.equal(toWeaponSnapshot(ws).isReloading, true);
  let completed = false;
  for (let i = 0; i < 20; i++) {
    if (stepWeaponTimers(ws, 0.1)) {
      completed = true;
      break;
    }
  }
  assert.equal(completed, true);
  assert.equal(ws.slots.carbine.ammoInMag, WEAPON_SPECS.carbine.magSize);

  // Raycast hits closest active target along ray and ignores inactive targets
  const hit = raycastShootableTargets(
    0,
    1.5,
    0,
    1,
    0,
    0,
    [
      { id: 't-inactive', x: 10, y: 1.5, z: 0, radius: 1, active: false },
      { id: 't-far', x: 40, y: 1.5, z: 0, radius: 1, active: true },
      { id: 't-near', x: 20, y: 1.5, z: 0, radius: 0.9, active: true },
    ],
    80,
  );
  assert.ok(hit);
  assert.equal(hit.targetId, 't-near');
  assert.ok(Math.abs(hit.dist - 19.1) < 0.05);
});

test('NPC stuck recovery flips detour direction before skipping blocked waypoint', () => {
  const stuck = createNpcStuckState();
  // First 1.0s blocked -> activates tangent detour (no waypoint skip yet)
  let res = { shouldSkipWaypoint: false };
  for (let i = 0; i < 10; i++) {
    res = updateNpcStuckState(stuck, 0.001, 2.0, 0.1);
  }
  assert.equal(res.shouldSkipWaypoint, false);
  assert.ok(stuck.detourTimer > 0);
  assert.equal(stuck.detourSign, -1);

  // Wait another ~1.0s while still blocked inside detour window -> skips waypoint cleanly
  for (let i = 0; i < 10; i++) {
    res = updateNpcStuckState(stuck, 0.001, 2.0, 0.1);
    if (res.shouldSkipWaypoint) break;
  }
  assert.equal(res.shouldSkipWaypoint, true);
});



