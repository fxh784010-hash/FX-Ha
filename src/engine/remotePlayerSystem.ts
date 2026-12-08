import * as THREE from 'three';
import {
  interpolateRemotePose,
  sanitizePlayerName,
} from '../multiplayer/multiplayerLogic';
import type { RemotePlayerSyncState } from '../multiplayer/multiplayerClient';

interface RemotePlayerActor {
  playerId: string;
  name: string;
  accentColor: number;
  inVehicleId: string;
  target: RemotePlayerSyncState;
  current: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    distanceMoved: number;
  };
  root: THREE.Group;
  bodyPivot: THREE.Group;
  upperPivot: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  nameplateSprite: THREE.Sprite;
  nameplateTexture: THREE.CanvasTexture;
  nameplateMaterial: THREE.SpriteMaterial;
  leanAngle: number;
  dispose: () => void;
}

function drawNameplateCanvas(
  canvas: HTMLCanvasElement,
  name: string,
  accentHex: number,
  inVehicle: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const label = inVehicle ? `🚗 ${name}` : name;
  ctx.font = '700 32px Cairo, "Plus Jakarta Sans", sans-serif';
  const metrics = ctx.measureText(label);
  const pillW = Math.min(w - 16, Math.max(150, Math.ceil(metrics.width) + 54));
  const pillH = 62;
  const rx = (w - pillW) / 2;
  const ry = (h - pillH) / 2;
  const radius = 18;

  // Dark backing for crisp contrast against sky & snow
  ctx.beginPath();
  ctx.moveTo(rx + radius, ry);
  ctx.lineTo(rx + pillW - radius, ry);
  ctx.quadraticCurveTo(rx + pillW, ry, rx + pillW, ry + radius);
  ctx.lineTo(rx + pillW, ry + pillH - radius);
  ctx.quadraticCurveTo(rx + pillW, ry + pillH, rx + pillW - radius, ry + pillH);
  ctx.lineTo(rx + radius, ry + pillH);
  ctx.quadraticCurveTo(rx, ry + pillH, rx, ry + pillH - radius);
  ctx.lineTo(rx, ry + radius);
  ctx.quadraticCurveTo(rx, ry, rx + radius, ry);
  ctx.closePath();

  ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
  ctx.fill();

  const colorHex = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = colorHex;
  ctx.stroke();

  // Small colored marker bar at top edge inside nameplate
  ctx.fillStyle = colorHex;
  ctx.fillRect(rx + 20, ry + 5, pillW - 40, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 2, pillW - 28);
}

function createRemotePlayerActor(
  contactShadowTex: THREE.CanvasTexture,
  initial: RemotePlayerSyncState,
): RemotePlayerActor {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: initial.accentColor,
    roughness: 0.58,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.25,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x263140,
    roughness: 0.82,
    metalness: 0.05,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe4b898,
    roughness: 0.56,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x241d18,
    roughness: 0.85,
    metalness: 0.0,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.85,
    metalness: 0.12,
  });

  const geos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const shadowGeo = track(new THREE.CircleGeometry(0.66, 16));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const upperPivot = new THREE.Group();
  upperPivot.position.y = 0.78;
  bodyPivot.add(upperPivot);

  const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.1, 0.28)), trimMat);
  belt.position.y = 0.04;
  upperPivot.add(belt);

  const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.56, 0.3)), jacketMat);
  torso.position.y = 0.34;
  torso.castShadow = true;
  upperPivot.add(torso);

  const pack = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.48, 0.2)), packMat);
  pack.position.set(0, 0.34, -0.24);
  pack.castShadow = true;
  upperPivot.add(pack);

  const bedroll = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.085, 0.085, 0.42, 10)),
    jacketMat,
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.65, -0.24);
  upperPivot.add(bedroll);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.84;
  upperPivot.add(headGroup);

  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.195, 14, 12)), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const cap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.208, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    jacketMat,
  );
  cap.rotation.x = -0.18;
  headGroup.add(cap);

  const capBrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.03, 0.14)), trimMat);
  capBrim.position.set(0, 0.06, 0.18);
  capBrim.rotation.x = 0.12;
  headGroup.add(capBrim);

  for (const ex of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 6, 6)), hairMat);
    eye.position.set(ex, 0.01, 0.182);
    headGroup.add(eye);
  }

  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 0.54, 0);
    const sleeve = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.075, 0.34, 4, 8)), jacketMat);
    sleeve.position.y = -0.19;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 8, 8)), skinMat);
    hand.position.y = -0.42;
    pivot.add(hand);

    upperPivot.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const makeLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0.76, 0);
    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.09, 0.42, 4, 8)), pantsMat);
    thigh.position.y = -0.28;
    thigh.castShadow = true;
    pivot.add(thigh);

    const boot = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.17, 0.27)), bootMat);
    boot.position.set(0, -0.66, 0.04);
    boot.castShadow = true;
    pivot.add(boot);

    bodyPivot.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Floating 3D Nameplate Sprite
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const safeName = sanitizePlayerName(initial.name);
  drawNameplateCanvas(canvas, safeName, initial.accentColor, Boolean(initial.inVehicleId));

  const nameplateTexture = new THREE.CanvasTexture(canvas);
  nameplateTexture.colorSpace = THREE.SRGBColorSpace;
  nameplateTexture.minFilter = THREE.LinearFilter;
  nameplateTexture.magFilter = THREE.LinearFilter;

  const nameplateMaterial = new THREE.SpriteMaterial({
    map: nameplateTexture,
    transparent: true,
    depthWrite: false,
  });
  const nameplateSprite = new THREE.Sprite(nameplateMaterial);
  nameplateSprite.position.set(0, 2.38, 0);
  nameplateSprite.scale.set(2.45, 0.62, 1);
  root.add(nameplateSprite);

  root.position.set(initial.x, initial.y, initial.z);
  bodyPivot.rotation.y = initial.yaw;

  return {
    playerId: initial.playerId,
    name: safeName,
    accentColor: initial.accentColor,
    inVehicleId: initial.inVehicleId,
    target: { ...initial },
    current: {
      x: initial.x,
      y: initial.y,
      z: initial.z,
      yaw: initial.yaw,
      distanceMoved: 0,
    },
    root,
    bodyPivot,
    upperPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    nameplateSprite,
    nameplateTexture,
    nameplateMaterial,
    leanAngle: 0,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      jacketMat.dispose();
      trimMat.dispose();
      pantsMat.dispose();
      packMat.dispose();
      skinMat.dispose();
      hairMat.dispose();
      bootMat.dispose();
      shadowMat.dispose();
      nameplateMaterial.dispose();
      nameplateTexture.dispose();
    },
  };
}

export class RemotePlayerManager {
  public readonly group = new THREE.Group();
  private contactShadowTex: THREE.CanvasTexture;
  private actors = new Map<string, RemotePlayerActor>();

  constructor(contactShadowTex: THREE.CanvasTexture) {
    this.contactShadowTex = contactShadowTex;
  }

  public upsert(player: RemotePlayerSyncState): void {
    const existing = this.actors.get(player.playerId);
    if (!existing) {
      const actor = createRemotePlayerActor(this.contactShadowTex, player);
      this.actors.set(player.playerId, actor);
      this.group.add(actor.root);
      return;
    }

    existing.target = { ...player };
    const cleanName = sanitizePlayerName(player.name);
    const inVeh = Boolean(player.inVehicleId);
    const wasInVeh = Boolean(existing.inVehicleId);
    if (cleanName !== existing.name || inVeh !== wasInVeh) {
      existing.name = cleanName;
      existing.inVehicleId = player.inVehicleId;
      const canvas = existing.nameplateTexture.image as HTMLCanvasElement;
      drawNameplateCanvas(canvas, cleanName, existing.accentColor, inVeh);
      existing.nameplateTexture.needsUpdate = true;
    }
  }

  public remove(playerId: string): void {
    const existing = this.actors.get(playerId);
    if (!existing) return;
    this.group.remove(existing.root);
    existing.dispose();
    this.actors.delete(playerId);
  }

  public clear(): void {
    for (const actor of this.actors.values()) {
      this.group.remove(actor.root);
      actor.dispose();
    }
    this.actors.clear();
  }

  public update(dt: number, elapsed: number, focusX: number, focusZ: number): void {
    const nowMs = performance.now();

    for (const actor of this.actors.values()) {
      const timeSinceSample = Math.max(0, (nowMs - actor.target.lastSampleMs) / 1000);
      const next = interpolateRemotePose(
        actor.current,
        actor.target,
        dt,
        timeSinceSample,
      );

      actor.current.x = next.x;
      actor.current.y = next.y;
      actor.current.z = next.z;
      actor.current.yaw = next.yaw;
      actor.current.distanceMoved += next.stepDistance;

      actor.root.position.set(next.x, next.y, next.z);
      actor.bodyPivot.rotation.y = next.yaw;

      const distToCameraPlayer = Math.hypot(next.x - focusX, next.z - focusZ);
      actor.nameplateSprite.visible = distToCameraPlayer < 165;

      const horizSpeed = Math.max(next.speed, dt > 0 ? next.stepDistance / dt : 0);
      const isMoving = horizSpeed > 0.35;

      const targetLean = actor.target.isSprinting && isMoving ? 0.18 : isMoving ? 0.06 : 0;
      actor.leanAngle = THREE.MathUtils.damp(actor.leanAngle, targetLean, 10, dt);
      actor.upperPivot.rotation.x = actor.leanAngle;

      if (!actor.target.isGrounded && !actor.target.isInWater) {
        actor.leftLeg.rotation.x = THREE.MathUtils.damp(actor.leftLeg.rotation.x, 0.5, 10, dt);
        actor.rightLeg.rotation.x = THREE.MathUtils.damp(actor.rightLeg.rotation.x, -0.38, 10, dt);
        actor.leftArm.rotation.x = THREE.MathUtils.damp(actor.leftArm.rotation.x, -0.7, 10, dt);
        actor.rightArm.rotation.x = THREE.MathUtils.damp(actor.rightArm.rotation.x, -0.7, 10, dt);
        actor.bodyPivot.position.y = THREE.MathUtils.damp(actor.bodyPivot.position.y, 0, 12, dt);
      } else if (isMoving) {
        const strideFreq = actor.target.isSprinting ? 2.6 : 2.15;
        const swing = Math.sin(actor.current.distanceMoved * strideFreq);
        const amp = THREE.MathUtils.clamp(horizSpeed / 7.5, 0.35, 1.08);
        actor.leftLeg.rotation.x = swing * 0.78 * amp;
        actor.rightLeg.rotation.x = -swing * 0.78 * amp;
        actor.leftArm.rotation.x = -swing * 0.68 * amp;
        actor.rightArm.rotation.x = swing * 0.68 * amp;
        actor.bodyPivot.position.y =
          Math.abs(Math.cos(actor.current.distanceMoved * strideFreq)) * 0.08 * amp;
      } else {
        const breathe = Math.sin(elapsed * 2.2 + next.x) * 0.025;
        actor.leftLeg.rotation.x = THREE.MathUtils.damp(actor.leftLeg.rotation.x, 0, 12, dt);
        actor.rightLeg.rotation.x = THREE.MathUtils.damp(actor.rightLeg.rotation.x, 0, 12, dt);
        actor.leftArm.rotation.x = THREE.MathUtils.damp(actor.leftArm.rotation.x, breathe, 10, dt);
        actor.rightArm.rotation.x = THREE.MathUtils.damp(actor.rightArm.rotation.x, -breathe, 10, dt);
        actor.bodyPivot.position.y = breathe * 0.4;
      }
    }
  }

  public getMapMarkers(): Array<{
    playerId: string;
    name: string;
    x: number;
    z: number;
    accentColor: number;
  }> {
    const out: Array<{
      playerId: string;
      name: string;
      x: number;
      z: number;
      accentColor: number;
    }> = [];
    for (const actor of this.actors.values()) {
      out.push({
        playerId: actor.playerId,
        name: actor.name,
        x: actor.current.x,
        z: actor.current.z,
        accentColor: actor.accentColor,
      });
    }
    return out;
  }

  public dispose(): void {
    this.clear();
  }
}
