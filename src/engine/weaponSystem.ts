import * as THREE from 'three';
import { WORLD_TARGETS } from '../game/worldData';
import { groundHeightAt } from './terrainMath';
import type { ShootableSphereTarget } from './weaponLogic';
import type { ColliderCircle, WeaponId } from './types';

interface TargetRuntime {
  id: string;
  labelAr: string;
  kind: 'bullseye' | 'crate';
  root: THREE.Group;
  hinge: THREE.Group;
  faceMat: THREE.MeshStandardMaterial;
  sphere: ShootableSphereTarget;
  knockedTimer: number;
  wobbleVel: number;
  tiltAngle: number;
  collider: ColliderCircle;
}

interface TracerSlot {
  mesh: THREE.Mesh;
  spark: THREE.Mesh;
  life: number;
  maxLife: number;
}

const _pStart = new THREE.Vector3();
const _pEnd = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();

export class WeaponSystem {
  public readonly worldGroup = new THREE.Group();
  public readonly weaponMount = new THREE.Group();
  private pistolGroup = new THREE.Group();
  private carbineGroup = new THREE.Group();
  private muzzleFlash: THREE.Mesh;
  private muzzleTimer = 0;

  private targets: TargetRuntime[] = [];
  private shootableList: ShootableSphereTarget[] = [];
  private colliders: ColliderCircle[] = [];
  private tracers: TracerSlot[] = [];
  private tracerIndex = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposables.push(m);
      return m;
    };

    const gunMetalMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.78 }),
    );
    const gripMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f2e22, roughness: 0.78, metalness: 0.08 }),
    );
    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.4 }),
    );

    // Mount anchored at right hand pointing cleanly down local -Y (which aims forward +Z when arm raises)
    this.weaponMount.position.set(0, -0.44, 0.03);
    this.weaponMount.rotation.x = Math.PI / 2;

    // 1. Tactical Pistol (Low-Poly composite)
    const pSlide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.075, 0.28)), gunMetalMat);
    pSlide.position.set(0, 0.04, 0.07);
    const pGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.14, 0.075)), gripMat);
    pGrip.position.set(0, -0.04, -0.01);
    pGrip.rotation.x = 0.22;
    const pSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.02, 0.03)), accentMat);
    pSight.position.set(0, 0.085, 0.19);
    this.pistolGroup.add(pSlide, pGrip, pSight);

    // 2. Horizon Carbine (Low-Poly composite rifle)
    const cBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.095, 0.42)), gunMetalMat);
    cBody.position.set(0, 0.04, 0.08);
    const cBarrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.34, 7)),
      gunMetalMat,
    );
    cBarrel.rotation.x = Math.PI / 2;
    cBarrel.position.set(0, 0.05, 0.42);
    const cStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.11, 0.24)), gripMat);
    cStock.position.set(0, 0.01, -0.22);
    const cGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.13, 0.065)), gripMat);
    cGrip.position.set(0, -0.05, -0.02);
    cGrip.rotation.x = 0.24;
    const cMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.16, 0.068)), accentMat);
    cMag.position.set(0, -0.06, 0.14);
    cMag.rotation.x = -0.15;
    this.carbineGroup.add(cBody, cBarrel, cStock, cGrip, cMag);
    this.carbineGroup.visible = false;

    // 3. Muzzle flash star
    const flashMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.muzzleFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.09, 0)), flashMat);
    this.muzzleFlash.scale.set(0.9, 0.9, 1.8);
    this.muzzleFlash.position.set(0, 0.05, 0.32);
    this.muzzleFlash.visible = false;

    this.weaponMount.add(this.pistolGroup, this.carbineGroup, this.muzzleFlash);

    // 4. Pooled zero-GC tracer beams & impact sparks (6 slots)
    const tracerGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 1, 5));
    const tracerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.88,
      }),
    );
    const sparkGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    const sparkMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.95,
      }),
    );

    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.visible = false;
      const spark = new THREE.Mesh(sparkGeo, sparkMat);
      spark.visible = false;
      this.worldGroup.add(mesh, spark);
      this.tracers.push({ mesh, spark, life: 0, maxLife: 0.08 });
    }

    // 5. Interactive Frontier Shooting Range Targets
    const postMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.86 }));
    const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }));
    const postGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.15, 0.16));
    const boardGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 0.14, 14));
    boardGeo.rotateX(Math.PI / 2);
    const ringGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.4, 0.16, 12));
    ringGeo.rotateX(Math.PI / 2);
    const crateGeo = trackGeo(new THREE.BoxGeometry(1.05, 1.05, 1.05));

    for (const def of WORLD_TARGETS) {
      const gy = groundHeightAt(def.x, def.z);
      const root = new THREE.Group();
      root.position.set(def.x, gy, def.z);
      // Face toward Frontier Outpost / player spawn area (-X, -Z)
      root.rotation.y = Math.atan2(-def.x, -def.z);

      const hinge = new THREE.Group();
      root.add(hinge);

      const faceMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: def.kind === 'bullseye' ? 0xef4444 : 0xd97706,
          emissive: def.kind === 'bullseye' ? 0x7f1d1d : 0x451a03,
          emissiveIntensity: 0.25,
          roughness: 0.55,
        }),
      );

      if (def.kind === 'bullseye') {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 0.58;
        post.castShadow = true;
        hinge.add(post);

        const board = new THREE.Mesh(boardGeo, rimMat);
        board.position.y = 1.38;
        board.castShadow = true;
        hinge.add(board);

        const center = new THREE.Mesh(ringGeo, faceMat);
        center.position.y = 1.38;
        hinge.add(center);
      } else {
        const crate = new THREE.Mesh(crateGeo, faceMat);
        crate.position.y = 0.54;
        crate.castShadow = true;
        crate.receiveShadow = true;
        hinge.add(crate);

        const trim = new THREE.Mesh(ringGeo, rimMat);
        trim.position.set(0, 0.54, 0.48);
        trim.scale.set(0.65, 0.65, 0.25);
        hinge.add(trim);
      }

      this.worldGroup.add(root);

      const centerY = def.kind === 'bullseye' ? gy + 1.38 : gy + 0.65;
      const sphere: ShootableSphereTarget = {
        id: def.id,
        x: def.x,
        y: centerY,
        z: def.z,
        radius: def.kind === 'bullseye' ? 0.85 : 0.9,
        active: true,
      };
      const collider: ColliderCircle = {
        id: `${def.id}-col`,
        x: def.x,
        z: def.z,
        radius: 0.72,
        minY: gy - 0.3,
        maxY: gy + 2.0,
        kind: 'prop',
      };

      this.targets.push({
        id: def.id,
        labelAr: def.labelAr,
        kind: def.kind,
        root,
        hinge,
        faceMat,
        sphere,
        knockedTimer: 0,
        wobbleVel: 0,
        tiltAngle: 0,
        collider,
      });
      this.shootableList.push(sphere);
      this.colliders.push(collider);
    }
  }

  public attachToArm(rightArm: THREE.Object3D): void {
    rightArm.add(this.weaponMount);
  }

  public setActiveWeapon(id: WeaponId): void {
    this.pistolGroup.visible = id === 'pistol';
    this.carbineGroup.visible = id === 'carbine';
    this.muzzleFlash.position.z = id === 'pistol' ? 0.28 : 0.62;
  }

  public setEquippedVisible(visible: boolean): void {
    this.weaponMount.visible = visible;
  }

  public getShootableTargets(): ShootableSphereTarget[] {
    return this.shootableList;
  }

  public getTargetColliders(): ColliderCircle[] {
    return this.colliders;
  }

  public getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.weaponMount.updateMatrixWorld(true);
    return this.muzzleFlash.getWorldPosition(out);
  }

  public triggerShotEffect(
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number,
    showImpact: boolean,
  ): void {
    this.muzzleFlash.visible = true;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.muzzleTimer = 0.055;

    const slot = this.tracers[this.tracerIndex];
    this.tracerIndex = (this.tracerIndex + 1) % this.tracers.length;

    _pStart.set(startX, startY, startZ);
    _pEnd.set(endX, endY, endZ);
    const dist = _pStart.distanceTo(_pEnd);
    if (dist > 0.2) {
      _mid.addVectors(_pStart, _pEnd).multiplyScalar(0.5);
      _dir.subVectors(_pEnd, _pStart).normalize();
      _quat.setFromUnitVectors(_up, _dir);

      slot.mesh.position.copy(_mid);
      slot.mesh.quaternion.copy(_quat);
      slot.mesh.scale.set(1, dist, 1);
      slot.mesh.visible = true;
    }

    if (showImpact) {
      slot.spark.position.copy(_pEnd);
      slot.spark.scale.setScalar(1.2);
      slot.spark.visible = true;
    } else {
      slot.spark.visible = false;
    }
    slot.life = slot.maxLife;
  }

  public registerTargetHit(targetId: string): { labelAr: string } | null {
    const t = this.targets.find((item) => item.id === targetId);
    if (!t) return null;
    t.knockedTimer = 3.2;
    t.sphere.active = false;
    t.wobbleVel = -11;
    t.faceMat.color.setHex(0x34d399);
    t.faceMat.emissive.setHex(0x059669);
    t.faceMat.emissiveIntensity = 0.9;
    return { labelAr: t.labelAr };
  }

  public resetTargets(): void {
    for (const t of this.targets) {
      t.knockedTimer = 0;
      t.tiltAngle = 0;
      t.wobbleVel = 0;
      t.hinge.rotation.x = 0;
      t.sphere.active = true;
      t.faceMat.color.setHex(t.kind === 'bullseye' ? 0xef4444 : 0xd97706);
      t.faceMat.emissive.setHex(t.kind === 'bullseye' ? 0x7f1d1d : 0x451a03);
      t.faceMat.emissiveIntensity = 0.25;
    }
  }

  public update(dt: number): void {
    const clamped = Math.min(dt, 0.05);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= clamped;
      if (this.muzzleTimer <= 0) {
        this.muzzleFlash.visible = false;
      }
    }

    for (let i = 0; i < this.tracers.length; i++) {
      const slot = this.tracers[i];
      if (slot.life > 0) {
        slot.life -= clamped;
        const alpha = Math.max(0, slot.life / slot.maxLife);
        if (slot.spark.visible) {
          slot.spark.scale.setScalar(0.5 + (1 - alpha) * 1.4);
        }
        if (slot.life <= 0) {
          slot.mesh.visible = false;
          slot.spark.visible = false;
        }
      }
    }

    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (t.knockedTimer > 0) {
        t.knockedTimer -= clamped;
        t.tiltAngle = THREE.MathUtils.damp(t.tiltAngle, -1.42, 16, clamped);
        t.hinge.rotation.x = t.tiltAngle;
        if (t.knockedTimer <= 0) {
          t.sphere.active = true;
          t.faceMat.color.setHex(t.kind === 'bullseye' ? 0xef4444 : 0xd97706);
          t.faceMat.emissive.setHex(t.kind === 'bullseye' ? 0x7f1d1d : 0x451a03);
          t.faceMat.emissiveIntensity = 0.25;
        }
      } else if (Math.abs(t.tiltAngle) > 0.002) {
        t.tiltAngle = THREE.MathUtils.damp(t.tiltAngle, 0, 10, clamped);
        t.hinge.rotation.x = t.tiltAngle;
      }
    }
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
