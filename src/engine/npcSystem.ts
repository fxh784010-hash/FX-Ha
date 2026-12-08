import * as THREE from 'three';
import { WORLD_NPCS } from '../game/worldData';
import { groundHeightAt } from './terrainMath';
import {
  computeNpcSteeredStep,
  createNpcStuckState,
  resolveNpcBehaviorState,
  updateNpcStuckState,
  type NpcStuckState,
} from './npcLogic';
import type {
  ColliderBox,
  ColliderCircle,
  DialogueSession,
  InteractableEntity,
  NpcBehaviorState,
  WorldNpcDef,
} from './types';

interface NpcRuntime {
  def: WorldNpcDef;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  yaw: number;
  wpIndex: number;
  pauseTimer: number;
  walkPhase: number;
  workPhase: number;
  behaviorState: NpcBehaviorState;
  chatTimer: number;
  chatCooldown: number;
  chatTargetId: string | null;
  reactTimer: number;
  reactYaw: number;
  stuck: NpcStuckState;
  midAccum: number;
  collider: ColliderCircle;
}

interface SharedNpcAssets {
  shGeo: THREE.BufferGeometry;
  torsoGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  hatGeo: THREE.BufferGeometry;
  armGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  toolGeo: THREE.BufferGeometry;
  pantsMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  shMat: THREE.MeshBasicMaterial;
  toolMat: THREE.MeshStandardMaterial;
}

export class NpcManager {
  public group = new THREE.Group();
  public npcs: NpcRuntime[] = [];
  public interactables: InteractableEntity[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private talkingNpcId: string | null = null;
  private npcById = new Map<string, NpcRuntime>();
  private shared: SharedNpcAssets;
  private colliders: ColliderCircle[] = [];
  private animTime = 0;

  constructor(
    contactShadowTex: THREE.CanvasTexture,
    onOpenDialogue: (session: DialogueSession) => void,
  ) {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposables.push(m);
      return m;
    };

    const shGeo = trackGeo(new THREE.CircleGeometry(0.55, 14));
    shGeo.rotateX(-Math.PI / 2);

    this.shared = {
      shGeo,
      torsoGeo: trackGeo(new THREE.BoxGeometry(0.46, 0.58, 0.28)),
      headGeo: trackGeo(new THREE.SphereGeometry(0.18, 12, 10)),
      hatGeo: trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 10)),
      armGeo: trackGeo(new THREE.CapsuleGeometry(0.065, 0.34, 4, 6)),
      legGeo: trackGeo(new THREE.CapsuleGeometry(0.08, 0.42, 4, 6)),
      toolGeo: trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.42)),
      pantsMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 })),
      skinMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xdfb190, roughness: 0.6 })),
      shMat: trackMat(
        new THREE.MeshBasicMaterial({
          map: contactShadowTex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      ),
      toolMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 })),
    };

    for (const def of WORLD_NPCS) {
      const runtime = this.createNpc(def);
      this.npcs.push(runtime);
      this.colliders.push(runtime.collider);
      this.npcById.set(def.id, runtime);
      this.group.add(runtime.root);

      const entity: InteractableEntity = {
        id: def.id,
        kind: 'npc',
        labelEn: `Talk to ${def.nameEn}`,
        labelAr: `تحدث مع ${def.nameAr}`,
        x: runtime.x,
        y: runtime.y,
        z: runtime.z,
        radius: 3.6,
        active: false,
        onInteract: () => {
          this.talkingNpcId = def.id;
          runtime.behaviorState = 'Talking';
          onOpenDialogue({
            npcId: def.id,
            speakerAr: def.nameAr,
            speakerEn: def.nameEn,
            roleAr: def.roleAr,
            locationAr: def.locationAr,
            behaviorState: runtime.behaviorState,
            lines: def.lines,
            currentLine: 0,
            missionId: def.missionId,
          });
        },
      };
      this.interactables.push(entity);
    }
  }

  public clearTalking(): void {
    this.talkingNpcId = null;
  }

  public notifyEventNear(eventX: number, eventZ: number, radius = 16, duration = 1.6): void {
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.def.policy === 'bench_sit') continue;
      const d = Math.hypot(eventX - n.x, eventZ - n.z);
      if (d <= radius) {
        n.reactTimer = duration;
        n.reactYaw = Math.atan2(eventX - n.x, eventZ - n.z);
      }
    }
  }

  private createNpc(def: WorldNpcDef): NpcRuntime {
    const [sx, sz] = def.waypoints[0];
    const sy = groundHeightAt(sx, sz);

    const root = new THREE.Group();
    root.position.set(sx, sy, sz);

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const coatMat = new THREE.MeshStandardMaterial({ color: def.coatColor, roughness: 0.72 });
    const hatMat = new THREE.MeshStandardMaterial({ color: def.hatColor, roughness: 0.78 });
    this.disposables.push(coatMat, hatMat);

    const sh = new THREE.Mesh(this.shared.shGeo, this.shared.shMat);
    sh.position.y = 0.03;
    root.add(sh);

    const torso = new THREE.Mesh(this.shared.torsoGeo, coatMat);
    torso.position.y = 1.04;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(this.shared.headGeo, this.shared.skinMat);
    head.position.y = 1.5;
    head.castShadow = true;
    bodyGroup.add(head);

    const hat = new THREE.Mesh(this.shared.hatGeo, hatMat);
    hat.position.y = 1.65;
    bodyGroup.add(hat);

    const makeLimb = (
      x: number,
      y: number,
      len: number,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
    ) => {
      const p = new THREE.Group();
      p.position.set(x, y, 0);
      const m = new THREE.Mesh(geo, mat);
      m.position.y = -len * 0.55;
      m.castShadow = true;
      p.add(m);
      bodyGroup.add(p);
      return p;
    };

    const leftArm = makeLimb(-0.3, 1.28, 0.34, this.shared.armGeo, coatMat);
    const rightArm = makeLimb(0.3, 1.28, 0.34, this.shared.armGeo, coatMat);
    const leftLeg = makeLimb(-0.13, 0.74, 0.42, this.shared.legGeo, this.shared.pantsMat);
    const rightLeg = makeLimb(0.13, 0.74, 0.42, this.shared.legGeo, this.shared.pantsMat);

    if (def.policy === 'garage_work' || def.policy === 'farm_work') {
      const tool = new THREE.Mesh(this.shared.toolGeo, this.shared.toolMat);
      tool.position.set(0, -0.34, 0.16);
      rightArm.add(tool);
    }

    const initialState: NpcBehaviorState =
      def.policy === 'bench_sit'
        ? 'Sitting'
        : def.policy === 'garage_work'
          ? 'Working'
          : 'Walking';

    const startYaw = def.seatYaw ?? 0;
    if (initialState === 'Sitting') {
      bodyGroup.position.y = -0.28;
      leftLeg.rotation.x = -Math.PI / 2;
      rightLeg.rotation.x = -Math.PI / 2;
    }
    root.rotation.y = startYaw;

    return {
      def,
      root,
      bodyGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      x: sx,
      y: sy,
      z: sz,
      yaw: startYaw,
      wpIndex: 1 % def.waypoints.length,
      pauseTimer: 0.5,
      walkPhase: 0,
      workPhase: Math.random() * 6.28,
      behaviorState: initialState,
      chatTimer: 0,
      chatCooldown: 6 + Math.random() * 6,
      chatTargetId: null,
      reactTimer: 0,
      reactYaw: startYaw,
      stuck: createNpcStuckState(),
      midAccum: 0,
      collider: {
        id: `${def.id}-col`,
        x: sx,
        z: sz,
        radius: 0.42,
        minY: sy - 0.5,
        maxY: sy + 1.8,
        kind: 'npc',
      },
    };
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    circleColliders: ColliderCircle[] = [],
    boxColliders: ColliderBox[] = [],
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.animTime += clampedDt;

    // Trigger occasional organic NPC-to-NPC chats when nearby roaming villagers pass
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      if (a.chatCooldown > 0) a.chatCooldown -= clampedDt;
      if (
        a.def.waypoints.length <= 1 ||
        a.chatTimer > 0 ||
        a.chatCooldown > 0 ||
        a.reactTimer > 0 ||
        this.talkingNpcId === a.def.id
      ) {
        continue;
      }
      if (Math.hypot(playerX - a.x, playerZ - a.z) > 60) continue;

      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j];
        if (
          b.def.waypoints.length <= 1 ||
          b.chatTimer > 0 ||
          b.chatCooldown > 0 ||
          b.reactTimer > 0 ||
          this.talkingNpcId === b.def.id
        ) {
          continue;
        }
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < 3.2 && d > 0.8) {
          a.chatTimer = 3.8;
          b.chatTimer = 3.8;
          a.chatTargetId = b.def.id;
          b.chatTargetId = a.def.id;
          a.chatCooldown = 22;
          b.chatCooldown = 22;
          break;
        }
      }
    }

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const distToPlayer = Math.hypot(playerX - n.x, playerZ - n.z);

      // Distance LOD & culling: hide beyond 115m, freeze AI beyond 70m, throttle 32m..70m (~12Hz)
      n.root.visible = distToPlayer < 115;
      if (distToPlayer > 70) {
        continue;
      }

      let stepDt = clampedDt;
      if (distToPlayer > 32) {
        n.midAccum += clampedDt;
        if (n.midAccum < 0.08) continue;
        stepDt = Math.min(0.12, n.midAccum);
        n.midAccum = 0;
      } else {
        n.midAccum = 0;
      }

      if (n.reactTimer > 0) n.reactTimer = Math.max(0, n.reactTimer - stepDt);
      if (n.chatTimer > 0) {
        n.chatTimer = Math.max(0, n.chatTimer - stepDt);
        if (n.chatTimer === 0) n.chatTargetId = null;
      }

      const isDialogueOpen = this.talkingNpcId === n.def.id;
      const state = resolveNpcBehaviorState({
        policy: n.def.policy,
        isDialogueOpen,
        distToPlayer,
        reactTimer: n.reactTimer,
        chatTimer: n.chatTimer,
        pauseTimer: n.pauseTimer,
        waypointCount: n.def.waypoints.length,
      });
      n.behaviorState = state;

      const rotateToward = (targetYaw: number, speedRate = 8) => {
        let diff = targetYaw - n.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        n.yaw += diff * (1 - Math.exp(-speedRate * stepDt));
      };

      if (state === 'Sitting') {
        n.bodyGroup.position.y = THREE.MathUtils.damp(n.bodyGroup.position.y, -0.28, 12, stepDt);
        n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, -Math.PI / 2, 12, stepDt);
        n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, -Math.PI / 2, 12, stepDt);
        n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, -0.22, 8, stepDt);
        n.rightArm.rotation.x = THREE.MathUtils.damp(
          n.rightArm.rotation.x,
          -0.25 + Math.sin(this.animTime * 2) * 0.08,
          8,
          stepDt,
        );
        rotateToward(n.def.seatYaw ?? 0, 6);
      } else {
        n.bodyGroup.position.y = THREE.MathUtils.damp(n.bodyGroup.position.y, 0, 12, stepDt);

        if (state === 'Talking') {
          let lookYaw = Math.atan2(playerX - n.x, playerZ - n.z);
          if (!isDialogueOpen && distToPlayer >= 2.8 && n.chatTargetId) {
            const partner = this.npcById.get(n.chatTargetId);
            if (partner) {
              lookYaw = Math.atan2(partner.x - n.x, partner.z - n.z);
            }
          }
          rotateToward(lookYaw, 8);
          n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, 0, 10, stepDt);
          n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, 0, 10, stepDt);
          const gesture = Math.sin(this.animTime * 5 + i) * 0.25 - 0.18;
          n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, gesture * 0.5, 10, stepDt);
          n.rightArm.rotation.x = THREE.MathUtils.damp(n.rightArm.rotation.x, gesture, 10, stepDt);
        } else if (state === 'Reacting') {
          rotateToward(n.reactYaw, 10);
          n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, 0, 10, stepDt);
          n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, 0, 10, stepDt);
          n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, -0.35, 10, stepDt);
          n.rightArm.rotation.x = THREE.MathUtils.damp(n.rightArm.rotation.x, -0.35, 10, stepDt);
        } else if (state === 'Working') {
          if (n.pauseTimer > 0) n.pauseTimer = Math.max(0, n.pauseTimer - stepDt);
          if (n.def.seatYaw !== undefined) rotateToward(n.def.seatYaw, 6);
          n.workPhase += stepDt * 5.2;
          n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, 0, 10, stepDt);
          n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, 0, 10, stepDt);
          n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, -0.35, 8, stepDt);
          n.rightArm.rotation.x = -0.65 + Math.sin(n.workPhase) * 0.45;
        } else if (state === 'Idle') {
          if (n.pauseTimer > 0) n.pauseTimer = Math.max(0, n.pauseTimer - stepDt);
          n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, 0, 10, stepDt);
          n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, 0, 10, stepDt);
          n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, 0, 10, stepDt);
          n.rightArm.rotation.x = THREE.MathUtils.damp(n.rightArm.rotation.x, 0, 10, stepDt);
        } else {
          // Walking with smooth obstacle avoidance + stuck-detour recovery (prevents spinning in place)
          const [tx, tz] = n.def.waypoints[n.wpIndex];
          const dist = Math.hypot(tx - n.x, tz - n.z);

          if (dist < 0.6) {
            n.wpIndex = (n.wpIndex + 1) % n.def.waypoints.length;
            n.stuck.stuckTimer = 0;
            n.stuck.detourTimer = 0;
            n.pauseTimer =
              n.def.policy === 'stall_pace'
                ? 3.0
                : n.def.policy === 'patrol'
                  ? 2.0
                  : n.def.policy === 'station_work' || n.def.policy === 'farm_work'
                    ? 3.4
                    : n.def.policy === 'garage_loop'
                      ? 1.4
                      : 2.4;
          } else {
            const detour = n.stuck.detourTimer > 0 ? n.stuck.detourSign : 0;
            const moved = computeNpcSteeredStep(
              n.x,
              n.z,
              tx,
              tz,
              n.def.speed,
              stepDt,
              circleColliders,
              boxColliders,
              n.def.id,
              detour,
            );
            const dxActual = moved.nx - n.x;
            const dzActual = moved.nz - n.z;
            const stepLen = Math.hypot(dxActual, dzActual);
            n.x = moved.nx;
            n.z = moved.nz;
            n.y = groundHeightAt(n.x, n.z);

            const stuckRes = updateNpcStuckState(n.stuck, stepLen, n.def.speed, stepDt);
            if (stuckRes.shouldSkipWaypoint) {
              n.wpIndex = (n.wpIndex + 1) % n.def.waypoints.length;
            }

            if (stepLen > 0.004) {
              rotateToward(Math.atan2(dxActual, dzActual), 7);
              n.walkPhase += stepLen * 2.8;
              const swing = Math.sin(n.walkPhase) * 0.5;
              n.leftLeg.rotation.x = swing;
              n.rightLeg.rotation.x = -swing;
              n.leftArm.rotation.x = -swing * 0.7;
              n.rightArm.rotation.x = swing * 0.7;
            } else {
              n.leftLeg.rotation.x = THREE.MathUtils.damp(n.leftLeg.rotation.x, 0, 10, stepDt);
              n.rightLeg.rotation.x = THREE.MathUtils.damp(n.rightLeg.rotation.x, 0, 10, stepDt);
              n.leftArm.rotation.x = THREE.MathUtils.damp(n.leftArm.rotation.x, 0, 10, stepDt);
              n.rightArm.rotation.x = THREE.MathUtils.damp(n.rightArm.rotation.x, 0, 10, stepDt);
            }
          }
        }
      }

      n.root.position.set(n.x, n.y, n.z);
      n.root.rotation.y = n.yaw;

      n.collider.x = n.x;
      n.collider.z = n.z;
      n.collider.minY = n.y - 0.5;
      n.collider.maxY = n.y + 1.8;

      const inter = this.interactables[i];
      inter.x = n.x;
      inter.y = n.y;
      inter.z = n.z;
    }
  }

  public getColliders(): ColliderCircle[] {
    return this.colliders;
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
