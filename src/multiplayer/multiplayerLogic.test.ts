import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clampWorldCoordinate,
  computeReconnectDelayMs,
  interpolateRemotePose,
  isValidPlayerId,
  normalizeAngleDiff,
  pickAvatarColor,
  sanitizePlayerName,
  sanitizeRoomTitle,
  shouldAcceptRemotePlayer,
} from './multiplayerLogic.ts';

describe('Multiplayer logic & validation', () => {
  it('sanitizes player names and room titles safely', () => {
    assert.equal(sanitizePlayerName('  Hamza  '), 'Hamza');
    assert.equal(sanitizePlayerName(''), 'مستكشف');
    assert.equal(sanitizePlayerName('   '), 'مستكشف');
    assert.equal(sanitizePlayerName('A'.repeat(40)).length, 20);
    assert.equal(sanitizePlayerName('<script>alert(1)</script>'), 'scriptalert(1)/scrip');

    assert.equal(sanitizeRoomTitle('  غرفة الأفق  '), 'غرفة الأفق');
    assert.equal(sanitizeRoomTitle(''), 'غرفة الأفق');
    assert.equal(sanitizeRoomTitle('R'.repeat(45)).length, 28);
  });

  it('validates unique player IDs and deterministic avatar colors', () => {
    assert.equal(isValidPlayerId('fxh_abc12345_xyz987'), true);
    assert.equal(isValidPlayerId(''), false);
    assert.equal(isValidPlayerId('short'), false);
    assert.equal(isValidPlayerId('bad id with spaces!'), false);

    const c1 = pickAvatarColor('player-alpha-1234');
    const c2 = pickAvatarColor('player-alpha-1234');
    assert.equal(c1, c2);
    assert.ok(c1 > 0);
  });

  it('prevents duplicate local/self avatars from rendering as remote players', () => {
    assert.equal(shouldAcceptRemotePlayer('p1', 's1', 'p1', 's2'), false);
    assert.equal(shouldAcceptRemotePlayer('p2', 's1', 'p1', 's1'), false);
    assert.equal(shouldAcceptRemotePlayer('', 's2', 'p1', 's1'), false);
    assert.equal(shouldAcceptRemotePlayer('p2', 's2', 'p1', 's1'), true);
  });

  it('clamps coordinates within world boundaries and computes shortest angle diff', () => {
    assert.equal(clampWorldCoordinate(999, -250, 250, 0), 250);
    assert.equal(clampWorldCoordinate(-999, -250, 250, 0), -250);
    assert.equal(clampWorldCoordinate(Number.NaN, -250, 250, 5), 5);

    const diff = normalizeAngleDiff(Math.PI * 1.9, 0.1);
    assert.ok(Math.abs(diff) < 0.6);
  });

  it('interpolates remote poses smoothly and snaps on large teleports', () => {
    const smooth = interpolateRemotePose(
      { x: 0, y: 0, z: 0, yaw: 0 },
      { x: 4, y: 2, z: 0, yaw: 1, vx: 1.5, vz: 0 },
      0.016,
      0.04,
    );
    assert.ok(smooth.x > 0 && smooth.x < 4.5);
    assert.ok(smooth.y > 0 && smooth.y < 2);
    assert.ok(smooth.stepDistance > 0);

    const snapped = interpolateRemotePose(
      { x: 0, y: 0, z: 0, yaw: 0 },
      { x: 50, y: 8, z: -20, yaw: 2.2, vx: 0, vz: 0 },
      0.016,
    );
    assert.equal(snapped.x, 50);
    assert.equal(snapped.y, 8);
    assert.equal(snapped.z, -20);
    assert.equal(snapped.yaw, 2.2);
  });

  it('computes bounded exponential backoff reconnect delays', () => {
    assert.equal(computeReconnectDelayMs(0), 1000);
    assert.equal(computeReconnectDelayMs(1), 2000);
    assert.equal(computeReconnectDelayMs(2), 4000);
    assert.equal(computeReconnectDelayMs(10), 10000);
  });
});
