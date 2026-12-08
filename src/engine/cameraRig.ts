import * as THREE from 'three';
import { groundHeightAt } from './terrainMath';
import type { ColliderBox } from './types';

export class ThirdPersonCameraRig {
  public yaw = 0; // 0 looks North (-Z)
  public pitch = 0.34; // Radians above horizon
  public distance = 6.8;

  private targetPos = new THREE.Vector3(0, 5, 4);
  private currentPos = new THREE.Vector3(0, 8, 12);
  private lookAnchor = new THREE.Vector3();
  private desiredCamPos = new THREE.Vector3();
  private rayDir = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private currentFov = 60;

  public resetBehindPlayer(px: number, py: number, pz: number, playerYaw: number): void {
    this.yaw = playerYaw + Math.PI;
    this.pitch = 0.34;
    this.lookAnchor.set(px, py + 1.45, pz);
    this.targetPos.copy(this.lookAnchor);
    this.currentPos.set(
      px + Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
      py + 1.45 + Math.sin(this.pitch) * this.distance,
      pz + Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance,
    );
  }

  public orbitBy(dx: number, dy: number): void {
    this.yaw -= dx * 0.0055;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0045, -0.18, 1.18);
  }

  public zoomBy(deltaY: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance + deltaY * 0.005, 3.6, 13.5);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    px: number,
    py: number,
    pz: number,
    isSprinting: boolean,
    dt: number,
    boxColliders: ColliderBox[],
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.lookAnchor.set(px, py + 1.45, pz);

    const followAlpha = 1 - Math.exp(-14 * clampedDt);
    this.targetPos.lerp(this.lookAnchor, followAlpha);

    const cosP = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosP * this.distance;
    const offsetY = Math.sin(this.pitch) * this.distance;
    const offsetZ = Math.cos(this.yaw) * cosP * this.distance;

    this.desiredCamPos.set(
      this.targetPos.x + offsetX,
      this.targetPos.y + offsetY,
      this.targetPos.z + offsetZ,
    );

    // Prevent camera from penetrating mountains/terrain along the boom ray
    let safeDist = this.distance;
    const steps = 8;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = THREE.MathUtils.lerp(this.targetPos.x, this.desiredCamPos.x, t);
      const sy = THREE.MathUtils.lerp(this.targetPos.y, this.desiredCamPos.y, t);
      const sz = THREE.MathUtils.lerp(this.targetPos.z, this.desiredCamPos.z, t);
      const terrainY = groundHeightAt(sx, sz) + 0.55;
      if (sy < terrainY) {
        if (s === steps) {
          this.desiredCamPos.y = terrainY;
        } else {
          safeDist = Math.min(safeDist, this.distance * (t - 0.06));
        }
      }
    }

    // Prevent camera from clipping inside building boxes
    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      if (
        this.desiredCamPos.x > b.minX - 0.3 &&
        this.desiredCamPos.x < b.maxX + 0.3 &&
        this.desiredCamPos.z > b.minZ - 0.3 &&
        this.desiredCamPos.z < b.maxZ + 0.3 &&
        this.desiredCamPos.y > b.minY &&
        this.desiredCamPos.y < b.maxY + 0.3
      ) {
        this.desiredCamPos.y = b.maxY + 0.5;
      }
    }

    if (safeDist < this.distance) {
      const ratio = Math.max(2.2, safeDist) / this.distance;
      this.desiredCamPos.lerpVectors(this.targetPos, this.desiredCamPos, ratio);
      const endTerrain = groundHeightAt(this.desiredCamPos.x, this.desiredCamPos.z) + 0.55;
      if (this.desiredCamPos.y < endTerrain) this.desiredCamPos.y = endTerrain;
    }

    const camAlpha = 1 - Math.exp(-16 * clampedDt);
    this.currentPos.lerp(this.desiredCamPos, camAlpha);

    // Final safety clamp on camera position above ground
    const camGround = groundHeightAt(this.currentPos.x, this.currentPos.z) + 0.45;
    if (this.currentPos.y < camGround) {
      this.currentPos.y = camGround;
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.targetPos);

    // Subtle sprint FOV kick
    const targetFov = isSprinting ? 67 : 60;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7, clampedDt);
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }

  public updateForVehicle(
    camera: THREE.PerspectiveCamera,
    vx: number,
    vy: number,
    vz: number,
    vehicleYaw: number,
    speed: number,
    dt: number,
    boxColliders: ColliderBox[],
  ): void {
    const clampedDt = Math.min(dt, 0.05);

    // Gentle chase-cam alignment behind vehicle when moving forward
    if (speed > 2.5) {
      const targetYaw = vehicleYaw + Math.PI;
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * (1 - Math.exp(-1.8 * clampedDt));
    }

    const chaseDist = Math.max(this.distance, 8.8);
    const chasePitch = THREE.MathUtils.clamp(this.pitch, 0.14, 0.95);
    this.lookAnchor.set(vx, vy + 1.85, vz);

    const followAlpha = 1 - Math.exp(-12 * clampedDt);
    this.targetPos.lerp(this.lookAnchor, followAlpha);

    const cosP = Math.cos(chasePitch);
    this.desiredCamPos.set(
      this.targetPos.x + Math.sin(this.yaw) * cosP * chaseDist,
      this.targetPos.y + Math.sin(chasePitch) * chaseDist,
      this.targetPos.z + Math.cos(this.yaw) * cosP * chaseDist,
    );

    const terrainY = groundHeightAt(this.desiredCamPos.x, this.desiredCamPos.z) + 0.75;
    if (this.desiredCamPos.y < terrainY) {
      this.desiredCamPos.y = terrainY;
    }

    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      if (
        this.desiredCamPos.x > b.minX - 0.3 &&
        this.desiredCamPos.x < b.maxX + 0.3 &&
        this.desiredCamPos.z > b.minZ - 0.3 &&
        this.desiredCamPos.z < b.maxZ + 0.3 &&
        this.desiredCamPos.y > b.minY &&
        this.desiredCamPos.y < b.maxY + 0.3
      ) {
        this.desiredCamPos.y = b.maxY + 0.55;
      }
    }

    const camAlpha = 1 - Math.exp(-14 * clampedDt);
    this.currentPos.lerp(this.desiredCamPos, camAlpha);
    const camGround = groundHeightAt(this.currentPos.x, this.currentPos.z) + 0.6;
    if (this.currentPos.y < camGround) {
      this.currentPos.y = camGround;
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.targetPos);

    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / 24, 0, 1);
    const targetFov = 61 + speedRatio * 9;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 6, clampedDt);
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }
}
