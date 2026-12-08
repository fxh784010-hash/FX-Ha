import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYER_RADIUS,
  createInitialPlayerState,
  stepPlayerPhysics,
} from './physics';
import { groundHeightAt } from './terrainMath';

test('player survives idle frames without sinking below terrain', () => {
  const player = createInitialPlayerState(0, 4);
  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(
      player,
      {
        moveX: 0,
        moveZ: 0,
        cameraYaw: 0,
        sprint: false,
        jumpHeld: false,
        jumpJustPressed: false,
      },
      1 / 60,
      [],
      [],
    );
  }
  const terrainY = groundHeightAt(player.x, player.z);
  assert.ok(Math.abs(player.y - terrainY) < 0.01);
  assert.equal(player.isGrounded, true);
});

test('player moves forward, jumps with gravity, and lands cleanly', () => {
  const player = createInitialPlayerState(0, 4);
  const startZ = player.z;

  // Jump once
  stepPlayerPhysics(
    player,
    {
      moveX: 0,
      moveZ: 1,
      cameraYaw: 0,
      sprint: true,
      jumpHeld: true,
      jumpJustPressed: true,
    },
    1 / 60,
    [],
    [],
  );
  assert.equal(player.justJumped, true);
  assert.equal(player.isGrounded, false);
  assert.ok(player.vy > 5);

  // Simulate 1.2 seconds of air + landing
  for (let i = 0; i < 72; i++) {
    stepPlayerPhysics(
      player,
      {
        moveX: 0,
        moveZ: 1,
        cameraYaw: 0,
        sprint: true,
        jumpHeld: false,
        jumpJustPressed: false,
      },
      1 / 60,
      [],
      [],
    );
  }

  assert.ok(player.z < startZ - 2, 'Expected player to advance north');
  assert.equal(player.isGrounded, true);
});

test('circle and box colliders block player penetration', () => {
  const player = createInitialPlayerState(0, 4);
  const treeCollider = [
    {
      id: 'tree-1',
      x: 0,
      z: 3,
      radius: 0.6,
      minY: 0,
      maxY: 12,
      kind: 'tree' as const,
    },
  ];

  // Push straight into tree along -Z
  for (let i = 0; i < 40; i++) {
    stepPlayerPhysics(
      player,
      {
        moveX: 0,
        moveZ: 1,
        cameraYaw: 0,
        sprint: false,
        jumpHeld: false,
        jumpJustPressed: false,
      },
      1 / 60,
      treeCollider,
      [],
    );
  }

  const dist = Math.hypot(player.x - 0, player.z - 3);
  assert.ok(dist >= PLAYER_RADIUS + 0.6 - 0.02, `Penetrated tree: dist=${dist}`);

  // Also test box collider push-out
  const boxPlayer = createInitialPlayerState(0, 4);
  const houseBox = [
    {
      id: 'house-1',
      minX: -2,
      maxX: 2,
      minZ: 0,
      maxZ: 2.5,
      minY: 0,
      maxY: 10,
      kind: 'building' as const,
    },
  ];
  for (let i = 0; i < 40; i++) {
    stepPlayerPhysics(
      boxPlayer,
      {
        moveX: 0,
        moveZ: 1,
        cameraYaw: 0,
        sprint: false,
        jumpHeld: false,
        jumpJustPressed: false,
      },
      1 / 60,
      [],
      houseBox,
    );
  }
  assert.ok(boxPlayer.z >= 2.5 + PLAYER_RADIUS - 0.02, `Penetrated house box: z=${boxPlayer.z}`);
});
