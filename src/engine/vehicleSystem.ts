import * as THREE from 'three';
import {
  createVehicleState,
  stepVehiclePhysics,
  type VehicleInput,
  type VehiclePhysicsState,
} from './vehiclePhysics';
import { groundHeightAt, groundNormalAt } from './terrainMath';
import { WORLD_VEHICLES } from '../game/worldData';
import type { ColliderBox, ColliderCircle, VehicleSnapshot } from './types';

interface VehicleVisual {
  state: VehiclePhysicsState;
  root: THREE.Group;
  detailGroup: THREE.Group;
  frontWheels: THREE.Object3D[];
  allWheels: THREE.Object3D[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
}

interface TrafficVehicle {
  id: string;
  root: THREE.Group;
  detailGroup: THREE.Group;
  wheels: THREE.Object3D[];
  z: number;
  dir: 1 | -1;
  speed: number;
  maxSpeed: number;
  x: number;
  y: number;
  yaw: number;
}

export class VehicleManager {
  public group = new THREE.Group();
  public vehicles: VehicleVisual[] = [];
  private trafficCars: TrafficVehicle[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    contactShadowTex: THREE.CanvasTexture,
    savedVehicles?: Array<{ id: string; x: number; z: number; yaw: number }>,
  ) {
    for (const def of WORLD_VEHICLES) {
      const saved = savedVehicles?.find((s) => s.id === def.id);
      const state = createVehicleState(
        def.id,
        def.kind,
        def.nameAr,
        def.nameEn,
        saved ? saved.x : def.x,
        saved ? saved.z : def.z,
        saved ? saved.yaw : def.yaw,
        def.maxSpeed,
      );
      const visual = this.buildVehicleMesh(state, def.color, contactShadowTex);
      this.vehicles.push(visual);
      this.group.add(visual.root);
    }

    // Spawn 2 lightweight ambient AI traffic cars on the main asphalt highway
    this.spawnTrafficCar('traffic-north', -62, 1, 0xe2e8f0, 11.5, contactShadowTex);
    this.spawnTrafficCar('traffic-south', 58, -1, 0xb91c1c, 10.5, contactShadowTex);
  }

  private highwayXAt(z: number): number {
    return Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8;
  }

  private spawnTrafficCar(
    id: string,
    startZ: number,
    dir: 1 | -1,
    color: number,
    maxSpeed: number,
    contactShadowTex: THREE.CanvasTexture,
  ): void {
    const dummyState = createVehicleState(
      id,
      'traffic_sedan',
      'سيارة طريق',
      'Highway Sedan',
      this.highwayXAt(startZ) + dir * 1.65,
      startZ,
      dir > 0 ? 0 : Math.PI,
      maxSpeed,
    );
    const vis = this.buildVehicleMesh(dummyState, color, contactShadowTex);
    this.group.add(vis.root);
    this.trafficCars.push({
      id,
      root: vis.root,
      detailGroup: vis.detailGroup,
      wheels: vis.allWheels,
      z: startZ,
      dir,
      speed: maxSpeed,
      maxSpeed,
      x: dummyState.x,
      y: dummyState.y,
      yaw: dummyState.yaw,
    });
  }

  private buildVehicleMesh(
    state: VehiclePhysicsState,
    bodyColor: number,
    contactShadowTex: THREE.CanvasTexture,
  ): VehicleVisual {
    const root = new THREE.Group();
    const detailGroup = new THREE.Group();
    root.add(detailGroup);
    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposables.push(m);
      return m;
    };

    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: bodyColor,
        roughness: 0.35,
        metalness: 0.45,
      }),
    );
    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        roughness: 0.72,
        metalness: 0.35,
      }),
    );
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16293d,
        roughness: 0.12,
        metalness: 0.85,
      }),
    );
    const tireMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x181a1f,
        roughness: 0.9,
        metalness: 0.05,
      }),
    );
    const rimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.25,
        metalness: 0.85,
      }),
    );
    const headlightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff7db,
        emissive: 0xffe4a0,
        emissiveIntensity: 0.8,
        roughness: 0.2,
      }),
    );
    const taillightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xb91c1c,
        emissiveIntensity: 0.6,
        roughness: 0.25,
      }),
    );

    const shGeo = trackGeo(new THREE.PlaneGeometry(2.6, 4.4));
    shGeo.rotateX(-Math.PI / 2);
    const shMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    const sh = new THREE.Mesh(shGeo, shMat);
    sh.position.y = 0.04;
    root.add(sh);

    // Chassis + Body Hull
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.36, 3.6)), frameMat);
    chassis.position.y = 0.56;
    chassis.castShadow = true;
    root.add(chassis);

    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 0.54, 3.45)), bodyMat);
    hull.position.y = 0.95;
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);

    // Cabin tailored slightly by vehicle type
    const cabinLen = state.kind === 'pickup' ? 1.25 : 1.75;
    const cabinZ = state.kind === 'pickup' ? 0.22 : -0.2;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.66, 0.6, cabinLen)), glassMat);
    cabin.position.set(0, 1.47, cabinZ);
    cabin.castShadow = true;
    root.add(cabin);

    const roofCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.1, cabinLen + 0.08)), bodyMat);
    roofCap.position.set(0, 1.81, cabinZ);
    roofCap.castShadow = true;
    root.add(roofCap);

    // LOD detailGroup: roof rack, bumpers, headlights & taillights
    if (state.kind === 'offroad_4x4') {
      const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.08, 1.3)), frameMat);
      rack.position.set(0, 1.9, -0.22);
      detailGroup.add(rack);
    } else if (state.kind === 'buggy') {
      const rollBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.12, 0.14)), frameMat);
      rollBar.position.set(0, 1.92, -1.05);
      detailGroup.add(rollBar);
    }

    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.08)), headlightMat);
      hl.position.set(sx, 0.96, 1.74);
      detailGroup.add(hl);

      const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.08)), taillightMat);
      tl.position.set(sx, 0.96, -1.74);
      detailGroup.add(tl);
    }

    const frontWheels: THREE.Object3D[] = [];
    const allWheels: THREE.Object3D[] = [];
    const wheelCoords: Array<[number, number, boolean]> = [
      [-0.95, 1.15, true],
      [0.95, 1.15, true],
      [-0.95, -1.15, false],
      [0.95, -1.15, false],
    ];

    for (const [wx, wz, isFront] of wheelCoords) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, 0.42, wz);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12)), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      spinGroup.add(tire);

      const rim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.32, 8)), rimMat);
      rim.rotation.z = Math.PI / 2;
      spinGroup.add(rim);

      steerPivot.add(spinGroup);
      root.add(steerPivot);
      allWheels.push(spinGroup);
      if (isFront) frontWheels.push(steerPivot);
    }

    return {
      state,
      root,
      detailGroup,
      frontWheels,
      allWheels,
      headlightMat,
      taillightMat,
    };
  }

  public getVehicleColliders(excludeId: string | null): ColliderCircle[] {
    const cols: ColliderCircle[] = [];
    for (const v of this.vehicles) {
      if (v.state.id === excludeId) continue;
      cols.push({
        id: v.state.id,
        x: v.state.x,
        z: v.state.z,
        radius: 1.55,
        minY: v.state.y - 0.5,
        maxY: v.state.y + 2.4,
        kind: 'vehicle',
      });
    }
    for (const tc of this.trafficCars) {
      cols.push({
        id: tc.id,
        x: tc.x,
        z: tc.z,
        radius: 1.5,
        minY: tc.y - 0.5,
        maxY: tc.y + 2.2,
        kind: 'vehicle',
      });
    }
    return cols;
  }

  public findNearestVehicle(px: number, pz: number, maxDist = 4.4): VehiclePhysicsState | null {
    let best: VehiclePhysicsState | null = null;
    let bestDist = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.state.x - px, v.state.z - pz);
      if (d < bestDist) {
        best = v.state;
        bestDist = d;
      }
    }
    return best;
  }

  public getVehicleById(id: string): VehiclePhysicsState | null {
    return this.vehicles.find((v) => v.state.id === id)?.state ?? null;
  }

  public update(
    activeVehicleId: string | null,
    input: VehicleInput,
    dt: number,
    daylight: number,
    circleColliders: ColliderCircle[],
    boxColliders: ColliderBox[],
    focusX = 0,
    focusZ = 0,
  ): number {
    const clampedDt = Math.min(dt, 0.05);
    let maxCollisionStrength = 0;

    for (const v of this.vehicles) {
      if (v.state.id === activeVehicleId) {
        stepVehiclePhysics(v.state, input, clampedDt, circleColliders, boxColliders);
        if (v.state.lastCollisionStrength > maxCollisionStrength) {
          maxCollisionStrength = v.state.lastCollisionStrength;
        }
      } else if (Math.abs(v.state.speed) > 0.05) {
        stepVehiclePhysics(
          v.state,
          { throttle: 0, steer: 0, brake: true },
          clampedDt,
          circleColliders,
          boxColliders,
        );
      }

      v.root.position.set(v.state.x, v.state.y, v.state.z);
      v.root.rotation.order = 'YXZ';
      v.root.rotation.y = v.state.yaw;
      v.root.rotation.x = v.state.pitch;
      v.root.rotation.z = v.state.roll;

      for (const fw of v.frontWheels) {
        fw.rotation.y = v.state.steerAngle;
      }
      for (const w of v.allWheels) {
        w.rotation.x = v.state.wheelSpin;
      }

      const nightBoost = 1 - daylight;
      v.headlightMat.emissiveIntensity = 0.6 + nightBoost * 2.2;
      v.taillightMat.emissiveIntensity =
        v.state.id === activeVehicleId && input.brake ? 2.6 : 0.6 + nightBoost * 0.8;

      // Distance LOD for distant parked vehicles
      const dist = Math.hypot(v.state.x - focusX, v.state.z - focusZ);
      v.detailGroup.visible = dist < 90;
      v.root.visible = dist < 240 || v.state.id === activeVehicleId;
    }

    // Update ambient highway traffic cars with yielding & distance LOD
    for (const tc of this.trafficCars) {
      const distToPlayer = Math.hypot(tc.x - focusX, tc.z - focusZ);
      const aheadBlocked = distToPlayer < 9.5;
      const targetSpd = aheadBlocked ? 0 : tc.maxSpeed;
      tc.speed += (targetSpd - tc.speed) * (1 - Math.exp(-4 * clampedDt));

      tc.z += tc.dir * tc.speed * clampedDt;
      if (tc.z > 125) tc.z = -125;
      if (tc.z < -125) tc.z = 125;

      const laneOffset = tc.dir > 0 ? 1.65 : -1.65;
      const nextX = this.highwayXAt(tc.z) + laneOffset;
      const dx = nextX - tc.x;
      const dz = tc.dir * Math.max(0.4, tc.speed * clampedDt);
      if (tc.speed > 0.25) {
        tc.yaw = Math.atan2(dx, dz);
      }
      tc.x = nextX;
      tc.y = groundHeightAt(tc.x, tc.z);

      const [nx, ny, nz] = groundNormalAt(tc.x, tc.z, 1.0);
      const forwardDot = nx * Math.sin(tc.yaw) + nz * Math.cos(tc.yaw);
      tc.root.position.set(tc.x, tc.y, tc.z);
      tc.root.rotation.order = 'YXZ';
      tc.root.rotation.y = tc.yaw;
      tc.root.rotation.x = Math.atan2(forwardDot, ny);

      for (const w of tc.wheels) {
        w.rotation.x += tc.speed * clampedDt * 2.1;
      }

      tc.detailGroup.visible = distToPlayer < 85;
      tc.root.visible = distToPlayer < 200;
    }
    return maxCollisionStrength;
  }

  public getSnapshots(): VehicleSnapshot[] {
    return this.vehicles.map((v) => ({
      id: v.state.id,
      kind: v.state.kind,
      nameAr: v.state.nameAr,
      nameEn: v.state.nameEn,
      x: v.state.x,
      y: v.state.y,
      z: v.state.z,
      yaw: v.state.yaw,
      speedKmh: Math.round(Math.abs(v.state.speed) * 3.6),
    }));
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
