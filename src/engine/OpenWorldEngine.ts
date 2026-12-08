import * as THREE from 'three';
import {
  autoDetectQualityPreset,
  detectSoftwareWebGL,
  getQualitySettings,
} from './graphicsConfig';
import {
  createAutoQualityGovernor,
  stepAutoQualityGovernor,
  type AutoQualityGovernor,
} from './autoQuality';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { createSkyAndLighting, type SkyLightingRig } from './skyAndLighting';
import { createWaterSystem, type WaterSystem } from './waterSystem';
import {
  buildWorldLandmarks,
  createPropGeometryLibrary,
  type LandmarkBuildResult,
  type PropGeometryLibrary,
} from './proceduralProps';
import { WorldChunkManager } from './worldChunks';
import { createPlayerMesh, type PlayerMeshRig } from './playerMesh';
import {
  createInitialPlayerState,
  stepPlayerPhysics,
  type PlayerPhysicsState,
} from './physics';
import { ThirdPersonCameraRig } from './cameraRig';
import { ProceduralAudioEngine } from './audioEngine';
import { VehicleManager } from './vehicleSystem';
import { NpcManager } from './npcSystem';
import { RemotePlayerManager } from './remotePlayerSystem';
import { WeaponSystem } from './weaponSystem';
import {
  WEAPON_SPECS,
  createInitialWeaponState,
  raycastShootableTargets,
  startWeaponReload,
  stepWeaponTimers,
  switchActiveWeapon,
  toWeaponSnapshot,
  tryFireWeapon,
  type WeaponRuntimeState,
} from './weaponLogic';
import type { LocalPosePayload, RemotePlayerSyncState } from '../multiplayer/multiplayerClient';
import { getVehicleExitPosition } from './vehiclePhysics';
import {
  WORLD_LANDMARKS,
  biomeAt,
  findSafeRespawnPoint,
  getBiomeDisplayName,
  groundHeightAt,
} from './terrainMath';
import {
  VILLAGE_SPARE_PARTS,
  collectGarageSparePart,
  completeGarageRepairQuest,
  createInitialGarageQuest,
  getGarageQuestMarkers,
  startGarageRepairQuest,
} from './garageQuest';
import {
  DEFAULT_AUDIO_SETTINGS,
  INITIAL_MISSIONS,
  WORLD_HIDDEN_SITES,
  WORLD_TARGETS,
} from '../game/worldData';
import type {
  AudioSettings,
  ColliderCircle,
  DialogueSession,
  FpsCapOption,
  GameState,
  GarageQuestState,
  GraphicsSettings,
  MissionState,
  PlayerStateSnapshot,
  QualityPreset,
  SaveGameData,
  WeaponId,
} from './types';

export interface EngineCallbacks {
  onSnapshot: (snap: PlayerStateSnapshot) => void;
  onContextLost: (lost: boolean) => void;
  onOpenDialogue: (session: DialogueSession) => void;
  onLocalPose?: (pose: LocalPosePayload) => void;
  onReady?: () => void;
  onGraphicsChange?: (settings: GraphicsSettings) => void;
}

export class OpenWorldEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private settings: GraphicsSettings;
  private fpsCap: FpsCapOption;

  private textures: ProceduralTextureSet;
  private skyRig: SkyLightingRig;
  private water: WaterSystem;
  private propLib: PropGeometryLibrary;
  private landmarks: LandmarkBuildResult;
  private chunkMgr: WorldChunkManager;
  private vehicleMgr: VehicleManager;
  private npcMgr: NpcManager;
  private remotePlayerMgr: RemotePlayerManager;
  private playerRig: PlayerMeshRig;
  private cameraRig: ThirdPersonCameraRig;
  private audio: ProceduralAudioEngine;
  private weaponSys: WeaponSystem;
  private weaponState: WeaponRuntimeState;
  private autoGov: AutoQualityGovernor;

  private playerState: PlayerPhysicsState;
  private activeVehicleId: string | null = null;
  private lastVehicleId: string | null = null;
  private gameState: GameState = 'title';
  private timeOfDay = 10.5;
  private dayCycleSpeed = 0.08;
  private elapsed = 0;

  // Input buffers
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private touchDrive = { throttle: 0, steer: 0, brake: false };
  private autoSprintLocked = false;
  private touchJumpHeld = false;
  private jumpQueued = false;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownPos = { x: 0, y: 0 };

  // Loop & pacing
  private frameId = 0;
  private disposed = false;
  private readySent = false;
  private lastTime = performance.now();
  private lastRenderTime = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastHudPush = 0;
  private discoveredIds = new Set<string>(['outpost-alpha']);
  private discoveredHiddenIds = new Set<string>();
  private missions: MissionState[];
  private money = 0;
  private garageQuest: GarageQuestState = createInitialGarageQuest();
  private sparePartsGroup = new THREE.Group();
  private sparePartMeshes = new Map<string, THREE.Group>();
  private sparePartDisposables: Array<{ dispose: () => void }> = [];
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private collisionAudioCooldown = 0;
  private resizeObserver: ResizeObserver;

  // Reusable zero-GC buffers
  private npcCircles: ColliderCircle[] = [];
  private frameCircles: ColliderCircle[] = [];
  private nearbyChunkCircles: ColliderCircle[] = [];
  private lightSlots: Array<{ light: THREE.PointLight; distSq: number }> = [];
  private readonly _camDir = new THREE.Vector3();
  private readonly _muzzleWorld = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    initialSave?: SaveGameData | null,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();
    const savedQuality = initialSave?.settings.quality ?? 'auto';
    const isAuto = savedQuality === 'auto';
    const resolvedPreset = isAuto ? autoDetectQualityPreset(this.isSoftwareGl) : savedQuality;
    this.settings = getQualitySettings(resolvedPreset, this.isSoftwareGl, isAuto);
    this.autoGov = createAutoQualityGovernor(isAuto, resolvedPreset);
    this.fpsCap = initialSave?.settings.fpsCap ?? (this.isSoftwareGl ? 30 : 60);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.settings.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.settings.pixelRatio);
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.2, 850);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.skyRig = createSkyAndLighting(this.scene, this.renderer, this.settings);
    this.water = createWaterSystem(this.scene, this.textures.waterNormal);
    this.propLib = createPropGeometryLibrary();
    this.landmarks = buildWorldLandmarks(this.textures);
    this.landmarks.setShadowsEnabled(this.settings.shadowsEnabled);
    this.scene.add(this.landmarks.group);
    for (let i = 0; i < this.landmarks.lanternLights.length; i++) {
      this.lightSlots.push({ light: this.landmarks.lanternLights[i], distSq: Infinity });
    }

    this.chunkMgr = new WorldChunkManager(
      this.scene,
      this.textures,
      this.propLib,
      this.settings,
    );

    this.vehicleMgr = new VehicleManager(
      this.textures.contactShadow,
      initialSave?.vehicleStates,
    );
    this.scene.add(this.vehicleMgr.group);

    this.npcMgr = new NpcManager(this.textures.contactShadow, (session) => {
      this.callbacks.onOpenDialogue(session);
    });
    this.scene.add(this.npcMgr.group);

    this.remotePlayerMgr = new RemotePlayerManager(this.textures.contactShadow);
    this.scene.add(this.remotePlayerMgr.group);

    this.playerState = createInitialPlayerState(
      initialSave?.player.x ?? 0,
      initialSave?.player.z ?? 4,
    );
    if (initialSave) {
      this.playerState.y = Math.max(
        initialSave.player.y,
        groundHeightAt(this.playerState.x, this.playerState.z) + 0.05,
      );
      this.playerState.yaw = initialSave.player.yaw;
      initialSave.discoveredLandmarks.forEach((id) => this.discoveredIds.add(id));
      initialSave.discoveredHiddenIds?.forEach((id) => {
        this.discoveredHiddenIds.add(id);
        const mat = this.landmarks.hiddenRelicMats.get(id);
        if (mat) {
          mat.color.setHex(0x34d399);
          mat.emissive.setHex(0x10b981);
        }
      });
      this.lastVehicleId = initialSave.lastVehicleId;
      this.money = initialSave.money ?? 0;
      if (initialSave.garageQuest) {
        this.garageQuest = {
          ...initialSave.garageQuest,
          collectedPartIds: [...initialSave.garageQuest.collectedPartIds],
        };
      }
    }

    this.missions = INITIAL_MISSIONS.map((m) => ({
      ...m,
      completed: initialSave?.completedMissions.includes(m.id) ?? false,
    }));
    this.syncHiddenMissionTitle();

    this.buildSparePartPickups();
    this.syncSparePartVisibility();
    this.scene.add(this.sparePartsGroup);

    this.playerRig = createPlayerMesh(this.textures.contactShadow);
    this.scene.add(this.playerRig.root);

    this.weaponState = createInitialWeaponState(WORLD_TARGETS.length);
    this.weaponSys = new WeaponSystem();
    this.scene.add(this.weaponSys.worldGroup);
    this.weaponSys.attachToArm(this.playerRig.rightArm);

    if (initialSave?.inVehicleId) {
      const veh = this.vehicleMgr.getVehicleById(initialSave.inVehicleId);
      if (veh) {
        this.activeVehicleId = veh.id;
        this.lastVehicleId = veh.id;
        this.playerRig.setVisible(false);
        this.playerState.x = veh.x;
        this.playerState.y = veh.y;
        this.playerState.z = veh.z;
      }
    }
    this.weaponSys.setEquippedVisible(!this.activeVehicleId);

    this.cameraRig = new ThirdPersonCameraRig();
    this.cameraRig.resetBehindPlayer(
      this.playerState.x,
      this.playerState.y,
      this.playerState.z,
      this.playerState.yaw,
    );

    this.audio = new ProceduralAudioEngine();
    this.audio.setAudioSettings({
      ...DEFAULT_AUDIO_SETTINGS,
      ...(initialSave?.audio ?? {}),
      muted: initialSave?.settings.muted ?? false,
    });

    this.chunkMgr.initializeAround(this.playerState.x, this.playerState.z, this.settings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.pushHudSnapshot(true);
    this.lastTime = performance.now();
    this.lastRenderTime = this.lastTime;
    this.startLoop();
  }

  public getGraphicsSettings(): GraphicsSettings {
    return { ...this.settings };
  }

  private applyResolvedQuality(resolved: QualityPreset, isAuto: boolean): void {
    this.settings = getQualitySettings(resolved, this.isSoftwareGl, isAuto);
    this.renderer.setPixelRatio(this.settings.pixelRatio);
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.landmarks.setShadowsEnabled(this.settings.shadowsEnabled);
    this.skyRig.applyQuality(this.settings);
    this.chunkMgr.rebuildForQuality(this.playerState.x, this.playerState.z, this.settings);
  }

  public setQualityPreset(preset: QualityPreset | 'auto'): void {
    const isAuto = preset === 'auto';
    const resolved = isAuto ? autoDetectQualityPreset(this.isSoftwareGl) : preset;
    this.autoGov = createAutoQualityGovernor(isAuto, resolved);
    this.applyResolvedQuality(resolved, isAuto);
  }

  public setFpsCap(cap: FpsCapOption): void {
    this.fpsCap = cap;
  }

  public setGameState(state: GameState): void {
    this.gameState = state;
    this.audio.setPaused(state !== 'playing');
    if (state === 'playing') {
      this.keys.clear();
    } else {
      this.keys.clear();
      this.isDraggingCam = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    this.pushHudSnapshot(true);
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.pushHudSnapshot(true);
  }

  public setDayCycleSpeed(speed: number): void {
    this.dayCycleSpeed = speed;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setAudioSettings(partial: Partial<AudioSettings>): void {
    this.audio.setAudioSettings(partial);
  }

  public getAudioSettings(): AudioSettings {
    return this.audio.getAudioSettings();
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public upsertRemotePlayer(player: RemotePlayerSyncState): void {
    this.remotePlayerMgr.upsert(player);
  }

  public removeRemotePlayer(playerId: string): void {
    this.remotePlayerMgr.remove(playerId);
  }

  public clearRemotePlayers(): void {
    this.remotePlayerMgr.clear();
  }

  public notifyMultiplayerToast(messageAr: string): void {
    this.showToast(messageAr);
    this.pushHudSnapshot(true);
  }

  public getLocalPosePayload(): LocalPosePayload {
    return {
      x: this.playerState.x,
      y: this.playerState.y,
      z: this.playerState.z,
      yaw: this.playerState.yaw,
      vx: this.playerState.vx,
      vz: this.playerState.vz,
      isSprinting: this.playerState.isSprinting,
      isGrounded: this.activeVehicleId ? true : this.playerState.isGrounded,
      isInWater: this.playerState.isInWater,
      inVehicleId: this.activeVehicleId ?? '',
    };
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  public setTouchDrive(throttle: number, steer: number, brake: boolean): void {
    this.touchDrive.throttle = throttle;
    this.touchDrive.steer = steer;
    this.touchDrive.brake = brake;
  }

  public setAutoSprint(locked: boolean): void {
    this.autoSprintLocked = locked;
    this.pushHudSnapshot(true);
  }

  public setTouchJump(held: boolean, justPressed: boolean): void {
    this.touchJumpHeld = held;
    if (justPressed && !this.activeVehicleId) {
      this.jumpQueued = true;
      this.audio.unlock();
    }
  }

  public orbitCamera(dx: number, dy: number): void {
    this.cameraRig.orbitBy(dx, dy);
  }

  public clearNpcTalking(): void {
    this.npcMgr.clearTalking();
  }

  public completeMission(id: string): void {
    const m = this.missions.find((item) => item.id === id);
    if (m && !m.completed) {
      m.completed = true;
      this.audio.playSuccess();
      this.showToast(`أنجزت مهمة: ${m.titleAr} · ${m.titleEn}`);
      this.pushHudSnapshot(true);
    }
  }

  private syncHiddenMissionTitle(): void {
    const m = this.missions.find((item) => item.id === 'discover-hidden-sites');
    if (!m) return;
    const count = this.discoveredHiddenIds.size;
    const total = WORLD_HIDDEN_SITES.length;
    m.titleAr = `العثور على المواقع المخفية (${count}/${total})`;
    m.titleEn = `Discover Hidden Sites (${count}/${total})`;
    if (count >= total) m.completed = true;
  }

  public toggleVehicle(): void {
    if (this.activeVehicleId) {
      const veh = this.vehicleMgr.getVehicleById(this.activeVehicleId);
      if (veh) {
        const exitPos = getVehicleExitPosition(veh);
        this.playerState.x = exitPos.x;
        this.playerState.y = exitPos.y;
        this.playerState.z = exitPos.z;
        this.playerState.vx = 0;
        this.playerState.vy = 0;
        this.playerState.vz = 0;
        this.playerState.isGrounded = true;
        veh.speed = 0;
      }
      this.activeVehicleId = null;
      this.touchDrive = { throttle: 0, steer: 0, brake: false };
      this.autoSprintLocked = false;
      this.playerRig.setVisible(true);
      this.weaponSys.setEquippedVisible(true);
      this.audio.playVehicleDoor(false);
      this.audio.updateVehicleEngine(false, 0, 0, false);
      this.showToast('خرجت من المركبة · Exited Vehicle');
      this.pushHudSnapshot(true);
      return;
    }

    const nearVeh = this.vehicleMgr.findNearestVehicle(this.playerState.x, this.playerState.z, 4.4);
    if (nearVeh) {
      this.activeVehicleId = nearVeh.id;
      this.lastVehicleId = nearVeh.id;
      this.touchDrive = { throttle: 0, steer: 0, brake: false };
      this.autoSprintLocked = false;
      this.playerRig.setVisible(false);
      this.weaponSys.setEquippedVisible(false);
      this.audio.playVehicleDoor(true);
      this.audio.playEngineStart();
      this.completeMission('drive-vehicle');
      this.showToast(`ركبت ${nearVeh.nameAr} · Entered ${nearVeh.nameEn}`);
      this.pushHudSnapshot(true);
    }
  }

  public fireActiveWeapon(): void {
    if (this.gameState !== 'playing' || this.activeVehicleId) return;
    this.audio.unlock();
    const outcome = tryFireWeapon(this.weaponState, false);
    if (outcome === 'empty') {
      this.audio.playEmptyClick();
      this.reloadActiveWeapon();
      return;
    }
    if (outcome !== 'fired') return;

    // Face camera look direction crisply when firing while stationary
    if (Math.hypot(this.playerState.vx, this.playerState.vz) < 0.8) {
      this.playerState.yaw = this.cameraRig.yaw + Math.PI;
    }

    this.playerRig.root.updateMatrixWorld(true);
    this.weaponSys.getMuzzleWorldPosition(this._muzzleWorld);
    this.camera.getWorldDirection(this._camDir);

    const tPlayer = Math.max(
      0,
      (this.playerState.x - this.camera.position.x) * this._camDir.x +
        (this.playerState.y + 1.35 - this.camera.position.y) * this._camDir.y +
        (this.playerState.z - this.camera.position.z) * this._camDir.z,
    );
    const ox = this.camera.position.x + this._camDir.x * tPlayer;
    const oy = this.camera.position.y + this._camDir.y * tPlayer;
    const oz = this.camera.position.z + this._camDir.z * tPlayer;

    const spec = WEAPON_SPECS[this.weaponState.activeId];
    const hit = raycastShootableTargets(
      ox,
      oy,
      oz,
      this._camDir.x,
      this._camDir.y,
      this._camDir.z,
      this.weaponSys.getShootableTargets(),
      spec.range,
    );

    const endX = hit ? hit.hitX : ox + this._camDir.x * spec.range;
    const endY = hit ? hit.hitY : oy + this._camDir.y * spec.range;
    const endZ = hit ? hit.hitZ : oz + this._camDir.z * spec.range;

    this.weaponSys.triggerShotEffect(
      this._muzzleWorld.x,
      this._muzzleWorld.y,
      this._muzzleWorld.z,
      endX,
      endY,
      endZ,
      hit !== null,
    );
    this.audio.playWeaponShot(this.weaponState.activeId);
    this.npcMgr.notifyEventNear(this.playerState.x, this.playerState.z, 22, 1.4);

    if (hit) {
      const targetInfo = this.weaponSys.registerTargetHit(hit.targetId);
      const isNew = !this.weaponState.hitTargetIds.has(hit.targetId);
      this.weaponState.hitTargetIds.add(hit.targetId);
      const reward = isNew ? 25 : 10;
      this.money += reward;
      this.audio.playTargetHit(hit.dist);
      this.showToast(
        `إصابة ${targetInfo?.labelAr ?? 'الهدف'}! (+$${reward}) · ${this.weaponState.hitTargetIds.size}/${this.weaponState.totalTargets}`,
      );
    }

    this.pushHudSnapshot(true);
  }

  public reloadActiveWeapon(): void {
    if (this.gameState !== 'playing' || this.activeVehicleId) return;
    this.audio.unlock();
    if (startWeaponReload(this.weaponState, false)) {
      this.audio.playWeaponReload();
      this.pushHudSnapshot(true);
    }
  }

  public switchWeapon(target?: WeaponId): void {
    if (this.activeVehicleId) return;
    this.audio.unlock();
    const prev = this.weaponState.activeId;
    const next = switchActiveWeapon(this.weaponState, target);
    this.weaponSys.setActiveWeapon(next);
    if (next !== prev) {
      this.audio.playInteract();
      this.showToast(`السلاح النشط: ${WEAPON_SPECS[next].nameAr} · ${WEAPON_SPECS[next].nameEn}`);
    }
    this.pushHudSnapshot(true);
  }

  public triggerSafeRespawn(): void {
    const safe = findSafeRespawnPoint(this.playerState.x, this.playerState.z);
    if (this.activeVehicleId) {
      const veh = this.vehicleMgr.getVehicleById(this.activeVehicleId);
      if (veh) {
        veh.x = safe.x;
        veh.y = safe.y;
        veh.z = safe.z;
        veh.speed = 0;
      }
    }
    this.playerState.x = safe.x;
    this.playerState.y = safe.y;
    this.playerState.z = safe.z;
    this.playerState.vx = 0;
    this.playerState.vy = 0;
    this.playerState.vz = 0;
    this.playerState.isGrounded = true;
    this.audio.playInteract();
    this.showToast('تم نقلك إلى نقطة آمنة · Safe Respawn');
    this.pushHudSnapshot(true);
  }

  public restartWorld(): void {
    this.activeVehicleId = null;
    this.lastVehicleId = null;
    this.touchDrive = { throttle: 0, steer: 0, brake: false };
    this.autoSprintLocked = false;
    this.playerRig.setVisible(true);
    this.weaponState = createInitialWeaponState(WORLD_TARGETS.length);
    this.weaponSys.setActiveWeapon(this.weaponState.activeId);
    this.weaponSys.setEquippedVisible(true);
    this.weaponSys.resetTargets();
    this.playerState = createInitialPlayerState(0, 4);
    this.discoveredIds = new Set(['outpost-alpha']);
    this.discoveredHiddenIds.clear();
    for (const mat of this.landmarks.hiddenRelicMats.values()) {
      mat.color.setHex(0xa855f7);
      mat.emissive.setHex(0x9333ea);
    }
    this.missions = INITIAL_MISSIONS.map((m) => ({ ...m, completed: false }));
    this.syncHiddenMissionTitle();
    this.money = 0;
    this.garageQuest = createInitialGarageQuest();
    this.syncSparePartVisibility();
    this.audio.updateVehicleEngine(false, 0, 0, false);
    this.cameraRig.resetBehindPlayer(
      this.playerState.x,
      this.playerState.y,
      this.playerState.z,
      this.playerState.yaw,
    );
    this.chunkMgr.updateAround(this.playerState.x, this.playerState.z, this.settings, true);
    this.showToast('بداية رحلة جديدة · New Journey Started');
    this.pushHudSnapshot(true);
  }

  public triggerInteract(): void {
    if (this.activeVehicleId) {
      this.toggleVehicle();
      return;
    }

    const near = this.findNearestInteractable();
    if (near) {
      if (near.id === 'garage-workbench') {
        this.handleGarageWorkbenchInteract();
        this.pushHudSnapshot(true);
        return;
      }

      if (near.kind === 'discovery') {
        this.handleHiddenDiscovery(near.id);
        this.pushHudSnapshot(true);
        return;
      }

      if (near.onInteract) {
        near.onInteract();
        if (near.kind === 'npc') {
          this.audio.playNpcTalk();
        } else if (near.kind === 'door') {
          this.audio.playDoor();
        } else if (near.kind === 'gas_pump') {
          this.audio.playSuccess();
          this.completeMission('visit-gas-station');
          this.showToast('محطة وقود الأفق: تم فحص وتزويد المركبة بالوقود · Serviced!');
          this.pushHudSnapshot(true);
          return;
        } else {
          this.audio.playInteract();
        }

        if (near.id === 'summit-beacon') {
          this.completeMission('reach-beacon');
        } else if (near.id === 'village-hall-log') {
          this.completeMission('visit-village');
        }
        if (near.kind !== 'npc') {
          this.showToast(`${near.labelAr} · ${near.labelEn}`);
        }
        this.pushHudSnapshot(true);
        return;
      }
    }

    const nearVeh = this.vehicleMgr.findNearestVehicle(this.playerState.x, this.playerState.z, 4.4);
    if (nearVeh) {
      this.toggleVehicle();
    }
  }

  private handleHiddenDiscovery(siteId: string): void {
    const site = WORLD_HIDDEN_SITES.find((s) => s.id === siteId);
    if (!site) return;

    if (this.discoveredHiddenIds.has(siteId)) {
      this.audio.playInteract();
      this.showToast(`${site.nameAr} · تم اكتشافه مسبقًا`);
      return;
    }

    this.discoveredHiddenIds.add(siteId);
    this.money += site.rewardMoney;
    const mat = this.landmarks.hiddenRelicMats.get(siteId);
    if (mat) {
      mat.color.setHex(0x34d399);
      mat.emissive.setHex(0x10b981);
    }
    this.syncHiddenMissionTitle();
    if (this.discoveredHiddenIds.size >= WORLD_HIDDEN_SITES.length) {
      this.audio.playSuccess();
    } else {
      this.audio.playDiscovery();
    }
    this.showToast(`موقع أثري مخفي (${this.discoveredHiddenIds.size}/${WORLD_HIDDEN_SITES.length}): ${site.nameAr} (+$${site.rewardMoney})`);
  }

  private handleGarageWorkbenchInteract(): void {
    if (this.garageQuest.stage === 'visit_garage') {
      this.garageQuest = startGarageRepairQuest(this.garageQuest);
      this.syncSparePartVisibility();
      this.audio.playInteract();
      this.showToast('بدأت مهمة إصلاح السيارة! اجمع 3 قطع غيار داخل قرية الأفق');
      return;
    }

    if (this.garageQuest.stage === 'collect_parts') {
      this.audio.playInteract();
      this.showToast(
        `ابحث عن قطع الغيار داخل القرية (${this.garageQuest.partsCollected}/${this.garageQuest.totalParts})`,
      );
      return;
    }

    if (this.garageQuest.stage === 'return_garage') {
      const { nextState, rewardEarned } = completeGarageRepairQuest(this.garageQuest);
      this.garageQuest = nextState;
      this.money += rewardEarned;
      this.syncSparePartVisibility();
      this.audio.playSuccess();
      this.showToast(`تم إصلاح السيارة بنجاح! حصلت على مكافأة $${rewardEarned}`);
      return;
    }

    this.audio.playInteract();
    this.showToast('تم إنجاز مهمة المرآب مسبقًا · شكرًا لمساعدتك!');
  }

  private buildSparePartPickups(): void {
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.45,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const crateGeo = new THREE.BoxGeometry(0.65, 0.5, 0.65);
    const gearGeo = new THREE.OctahedronGeometry(0.32, 0);
    const ringGeo = new THREE.RingGeometry(0.65, 0.92, 16);
    this.sparePartDisposables.push(crateMat, ringMat, crateGeo, gearGeo, ringGeo);

    for (const part of VILLAGE_SPARE_PARTS) {
      const y = groundHeightAt(part.x, part.z);
      const holder = new THREE.Group();
      holder.position.set(part.x, y, part.z);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      holder.add(ring);

      const spinObj = new THREE.Group();
      spinObj.position.y = 0.85;
      const box = new THREE.Mesh(crateGeo, crateMat);
      box.castShadow = true;
      spinObj.add(box);

      const topGem = new THREE.Mesh(gearGeo, crateMat);
      topGem.position.y = 0.52;
      spinObj.add(topGem);

      holder.add(spinObj);
      holder.userData.spinObj = spinObj;
      this.sparePartsGroup.add(holder);
      this.sparePartMeshes.set(part.id, holder);
    }
  }

  private syncSparePartVisibility(): void {
    const active = this.garageQuest.stage === 'collect_parts';
    for (const part of VILLAGE_SPARE_PARTS) {
      const mesh = this.sparePartMeshes.get(part.id);
      if (mesh) {
        mesh.visible = active && !this.garageQuest.collectedPartIds.includes(part.id);
      }
    }
  }

  public exportSaveData(uiSettings: {
    quality: QualityPreset | 'auto';
    fpsCap: FpsCapOption;
    showFps: boolean;
    muted: boolean;
  }): SaveGameData {
    const audio = this.audio.getAudioSettings();
    return {
      version: 1,
      savedAt: Date.now(),
      player: {
        x: this.playerState.x,
        y: this.playerState.y,
        z: this.playerState.z,
        yaw: this.playerState.yaw,
      },
      inVehicleId: this.activeVehicleId,
      lastVehicleId: this.lastVehicleId,
      vehicleStates: this.vehicleMgr.vehicles.map((v) => ({
        id: v.state.id,
        x: v.state.x,
        z: v.state.z,
        yaw: v.state.yaw,
      })),
      discoveredLandmarks: Array.from(this.discoveredIds),
      discoveredHiddenIds: Array.from(this.discoveredHiddenIds),
      completedMissions: this.missions.filter((m) => m.completed).map((m) => m.id),
      money: this.money,
      garageQuest: {
        ...this.garageQuest,
        collectedPartIds: [...this.garageQuest.collectedPartIds],
      },
      audio: {
        masterVolume: audio.masterVolume,
        environmentVolume: audio.environmentVolume,
        vehicleVolume: audio.vehicleVolume,
        characterVolume: audio.characterVolume,
        weaponsVolume: audio.weaponsVolume ?? 0.8,
      },
      settings: uiSettings,
    };
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 3.2;
  }

  private findNearestInteractable() {
    let best = null;
    let bestDist = Infinity;
    const all = [...this.landmarks.interactables, ...this.npcMgr.interactables];
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      const d = Math.hypot(item.x - this.playerState.x, item.z - this.playerState.z);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    return best;
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.gameState !== 'playing') return;
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (
      !e.repeat &&
      (e.code === 'Space' ||
        e.code === 'KeyE' ||
        e.code === 'KeyF' ||
        e.code === 'KeyR' ||
        e.code === 'KeyQ' ||
        e.code === 'Digit1' ||
        e.code === 'Digit2')
    ) {
      this.audio.unlock();
    }
    if (!e.repeat && e.code === 'Space' && !this.activeVehicleId) {
      this.jumpQueued = true;
    }
    if (!e.repeat && e.code === 'KeyE') {
      this.triggerInteract();
    }
    if (!e.repeat && e.code === 'KeyF') {
      this.toggleVehicle();
    }
    if (!e.repeat && e.code === 'KeyR') {
      this.reloadActiveWeapon();
    }
    if (!e.repeat && e.code === 'KeyQ') {
      this.switchWeapon();
    }
    if (!e.repeat && e.code === 'Digit1') {
      this.switchWeapon('pistol');
    }
    if (!e.repeat && e.code === 'Digit2') {
      this.switchWeapon('carbine');
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.isDraggingCam = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.gameState !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.gameState !== 'playing') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.cameraRig.orbitBy(e.movementX, e.movementY);
      return;
    }
    if (this.isDraggingCam) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.cameraRig.orbitBy(dx, dy);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasDragging = this.isDraggingCam;
    this.isDraggingCam = false;
    if (
      wasDragging &&
      this.gameState === 'playing' &&
      !this.activeVehicleId &&
      e.button === 0 &&
      e.pointerType !== 'touch' &&
      Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) < 6
    ) {
      this.fireActiveWeapon();
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.gameState !== 'playing') return;
    this.cameraRig.zoomBy(e.deltaY);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private onContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private unbindEvents(): void {
    const canvas = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();

      // Honest FPS cap pacing for hardware WebGL when user selects 30/60/90/120
      if (!this.isSoftwareGl && this.fpsCap !== 'unlimited') {
        const minInterval = 1000 / this.fpsCap - 1.5;
        if (now - this.lastRenderTime < minInterval) {
          this.frameId = requestAnimationFrame(tick);
          return;
        }
      }

      const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.lastRenderTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (rawDt < 0.25) {
        this.fpsAccum += rawDt;
        this.fpsFrames += 1;
        if (this.fpsAccum >= 0.5) {
          this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
          this.fpsAccum = 0;
          this.fpsFrames = 0;
        }
      }

      this.stepFrame(dt, now, rawDt);
      this.renderer.render(this.scene, this.camera);
      if (!this.readySent) {
        this.readySent = true;
        this.callbacks.onReady?.();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepFrame(dt: number, nowMs: number, rawDt: number): void {
    if (this.gameState !== 'paused') {
      this.elapsed += dt;
      this.timeOfDay = (this.timeOfDay + dt * this.dayCycleSpeed) % 24;
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.collisionAudioCooldown > 0) {
      this.collisionAudioCooldown = Math.max(0, this.collisionAudioCooldown - dt);
    }

    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const daylight = THREE.MathUtils.clamp((Math.sin(sunAngle) + 0.18) / 0.55, 0, 1);

    // Dynamic PointLight culling: enable only nearest 3 lights within 46m during dusk/night
    const pxLight = this.playerState.x;
    const pzLight = this.playerState.z;
    const nightBoost = (1 - daylight) * 1.3 + 0.22;
    if (daylight >= 0.92) {
      for (let i = 0; i < this.lightSlots.length; i++) {
        this.lightSlots[i].light.visible = false;
      }
    } else {
      for (let i = 0; i < this.lightSlots.length; i++) {
        const l = this.lightSlots[i].light;
        const dx = (l.userData.wx as number) - pxLight;
        const dz = (l.userData.wz as number) - pzLight;
        this.lightSlots[i].distSq = dx * dx + dz * dz;
        l.visible = false;
      }
      this.lightSlots.sort((a, b) => a.distSq - b.distSq);
      const maxLights = this.settings.preset === 'low' ? 1 : 3;
      const maxRangeSq = 46 * 46;
      for (let i = 0; i < Math.min(maxLights, this.lightSlots.length); i++) {
        const slot = this.lightSlots[i];
        if (slot.distSq > maxRangeSq) break;
        slot.light.visible = true;
        slot.light.intensity = ((slot.light.userData.baseIntensity as number) || 1.8) * nightBoost;
      }
    }

    for (let i = 0; i < this.landmarks.fireMeshes.length; i++) {
      const m = this.landmarks.fireMeshes[i];
      if (m.visible) {
        m.rotation.y += dt * 1.4;
        m.scale.y = 0.92 + Math.sin(this.elapsed * 9 + i) * 0.12;
      }
    }
    for (let i = 0; i < this.landmarks.windmillRotors.length; i++) {
      this.landmarks.windmillRotors[i].rotation.z += dt * 1.15;
    }

    if (this.gameState === 'title') {
      const orbitAngle = this.elapsed * 0.14;
      const fx = Math.sin(orbitAngle) * 34;
      const fz = -24 + Math.cos(orbitAngle) * 34;
      this.camera.position.set(fx, 18 + Math.sin(this.elapsed * 0.35) * 2.5, fz);
      this.camera.lookAt(4, 5.5, -22);
      this.playerRig.updateAnimation(this.playerState, dt, this.elapsed);
      this.skyRig.update(this.timeOfDay, 0, -10, this.elapsed, this.settings);
      this.water.update(this.elapsed, 0, -10, daylight, this.settings);
      return;
    }

    if (this.gameState === 'playing') {
      const autoRes = stepAutoQualityGovernor(
        this.autoGov,
        rawDt,
        this.fpsCap,
        this.isSoftwareGl,
      );
      if (autoRes.nextPreset) {
        this.applyResolvedQuality(autoRes.nextPreset, true);
        this.callbacks.onGraphicsChange?.({ ...this.settings });
        this.showToast(`تم تعديل الجودة تلقائيًا (${autoRes.nextPreset.toUpperCase()}) لتحسين السلاسة`);
      }

      if (stepWeaponTimers(this.weaponState, dt)) {
        this.pushHudSnapshot(true);
      }
      this.weaponSys.update(dt);

      // Zero-GC collider assembly for NPCs & player
      const vehCols = this.vehicleMgr.getVehicleColliders(null);
      const lmCols = this.landmarks.circleColliders;
      const tgtCols = this.weaponSys.getTargetColliders();
      this.npcCircles.length = 0;
      for (let i = 0; i < lmCols.length; i++) this.npcCircles.push(lmCols[i]);
      for (let i = 0; i < tgtCols.length; i++) this.npcCircles.push(tgtCols[i]);
      for (let i = 0; i < vehCols.length; i++) this.npcCircles.push(vehCols[i]);

      this.npcMgr.update(
        dt,
        this.playerState.x,
        this.playerState.z,
        this.npcCircles,
        this.landmarks.boxColliders,
      );

      let moveX = this.touchMove.x;
      let moveZ = this.touchMove.y;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;

      const focusX = this.playerState.x;
      const focusZ = this.playerState.z;

      this.nearbyChunkCircles.length = 0;
      this.chunkMgr.getCollidersNear(focusX, focusZ, 20, this.nearbyChunkCircles);
      const npcColList = this.npcMgr.getColliders();

      this.frameCircles.length = 0;
      for (let i = 0; i < lmCols.length; i++) this.frameCircles.push(lmCols[i]);
      for (let i = 0; i < tgtCols.length; i++) this.frameCircles.push(tgtCols[i]);
      for (let i = 0; i < npcColList.length; i++) this.frameCircles.push(npcColList[i]);
      for (let i = 0; i < vehCols.length; i++) {
        if (vehCols[i].id !== this.activeVehicleId) this.frameCircles.push(vehCols[i]);
      }
      for (let i = 0; i < this.nearbyChunkCircles.length; i++) {
        this.frameCircles.push(this.nearbyChunkCircles[i]);
      }

      if (this.activeVehicleId) {
        const veh = this.vehicleMgr.getVehicleById(this.activeVehicleId);
        const throttle = Math.max(-1, Math.min(1, moveZ + this.touchDrive.throttle));
        const steer = Math.max(-1, Math.min(1, moveX + this.touchDrive.steer));
        const brakeHeld = this.keys.has('Space') || this.touchJumpHeld || this.touchDrive.brake;
        this.jumpQueued = false;

        const collisionStrength = this.vehicleMgr.update(
          this.activeVehicleId,
          { throttle, steer, brake: brakeHeld },
          dt,
          daylight,
          this.frameCircles,
          this.landmarks.boxColliders,
          focusX,
          focusZ,
        );

        if (veh) {
          this.playerState.x = veh.x;
          this.playerState.y = veh.y;
          this.playerState.z = veh.z;
          this.playerState.yaw = veh.yaw;
          this.playerState.vx = Math.sin(veh.yaw) * veh.speed;
          this.playerState.vz = Math.cos(veh.yaw) * veh.speed;
          this.playerState.isSprinting = Math.abs(veh.speed) > 12;

          if (collisionStrength > 0 && this.collisionAudioCooldown <= 0) {
            this.collisionAudioCooldown = 0.28;
            this.audio.playVehicleCollision(collisionStrength);
            this.npcMgr.notifyEventNear(veh.x, veh.z, 16, 1.8);
          }

          this.audio.updateVehicleEngine(
            true,
            Math.abs(veh.speed) / veh.maxSpeed,
            throttle,
            brakeHeld,
          );
          this.chunkMgr.updateAround(veh.x, veh.z, this.settings, false);
          this.cameraRig.updateForVehicle(
            this.camera,
            veh.x,
            veh.y,
            veh.z,
            veh.yaw,
            veh.speed,
            dt,
            this.landmarks.boxColliders,
          );
        }
      } else {
        // On-foot movement with PUBG/Free-Fire auto-sprint lock support
        const hasManualStick = Math.hypot(this.touchMove.x, this.touchMove.y) > 0.08;
        if (this.autoSprintLocked && !hasManualStick && Math.abs(moveX) < 0.05 && Math.abs(moveZ) < 0.05) {
          moveZ = 1;
        }
        const sprint =
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          this.autoSprintLocked;
        const jumpHeld = this.keys.has('Space') || this.touchJumpHeld;
        const jumpJustPressed = this.jumpQueued;
        this.jumpQueued = false;

        stepPlayerPhysics(
          this.playerState,
          {
            moveX,
            moveZ,
            cameraYaw: this.cameraRig.yaw,
            sprint,
            jumpHeld,
            jumpJustPressed,
          },
          dt,
          this.frameCircles,
          this.landmarks.boxColliders,
        );

        if (this.playerState.justJumped) {
          this.audio.playJump();
        } else if (this.playerState.justLandedStrength > 0) {
          this.audio.playLand(this.playerState.justLandedStrength);
        }

        // Keep idle/moving vehicles updated gently (lighting, traffic & distance LOD)
        this.vehicleMgr.update(
          null,
          { throttle: 0, steer: 0, brake: true },
          dt,
          daylight,
          this.frameCircles,
          this.landmarks.boxColliders,
          focusX,
          focusZ,
        );
        this.audio.updateVehicleEngine(false, 0, 0, false);

        this.chunkMgr.updateAround(this.playerState.x, this.playerState.z, this.settings, false);
        const reloadProgress =
          this.weaponState.isReloading && this.weaponState.reloadDuration > 0
            ? Math.min(
                1,
                Math.max(0, 1 - this.weaponState.reloadTimer / this.weaponState.reloadDuration),
              )
            : 0;
        this.playerRig.updateAnimation(this.playerState, dt, this.elapsed, {
          armed: true,
          aimHoldTimer: this.weaponState.aimHoldTimer,
          fireAnimTimer: this.weaponState.fireAnimTimer,
          isReloading: this.weaponState.isReloading,
          reloadProgress,
        });
        this.cameraRig.update(
          this.camera,
          this.playerState.x,
          this.playerState.y,
          this.playerState.z,
          this.playerState.isSprinting,
          dt,
          this.landmarks.boxColliders,
        );
      }

      // Animate & collect Garage Spare Parts in Horizon Village
      if (this.garageQuest.stage === 'collect_parts') {
        for (const part of VILLAGE_SPARE_PARTS) {
          const holder = this.sparePartMeshes.get(part.id);
          if (!holder || !holder.visible) continue;
          const spinObj = holder.userData.spinObj as THREE.Object3D | undefined;
          if (spinObj) {
            spinObj.rotation.y += dt * 2.2;
            spinObj.position.y = 0.85 + Math.sin(this.elapsed * 3.5) * 0.14;
          }
          const distToPart = Math.hypot(this.playerState.x - part.x, this.playerState.z - part.z);
          if (distToPart < 2.5) {
            this.garageQuest = collectGarageSparePart(this.garageQuest, part.id);
            this.syncSparePartVisibility();
            this.audio.playInteract();
            if (this.garageQuest.stage === 'return_garage') {
              this.showToast('جمعت كل قطع الغيار (3/3)! عد إلى المرآب لتسليمها');
            } else {
              this.showToast(
                `تم جمع ${part.labelAr} (${this.garageQuest.partsCollected}/${this.garageQuest.totalParts})`,
              );
            }
            this.pushHudSnapshot(true);
            break;
          }
        }
      }

      // Check landmark discovery & exploration missions
      for (let i = 0; i < WORLD_LANDMARKS.length; i++) {
        const lm = WORLD_LANDMARKS[i];
        const d = Math.hypot(this.playerState.x - lm.x, this.playerState.z - lm.z);
        if (d < 22) {
          if (!this.discoveredIds.has(lm.id)) {
            this.discoveredIds.add(lm.id);
            this.audio.playDiscovery();
            this.showToast(`اكتشفت معلمًا جديدًا: ${lm.nameAr} · ${lm.nameEn}`);
          }
          if (lm.id === 'horizon-village') this.completeMission('visit-village');
          if (lm.id === 'horizon-gas-station') this.completeMission('visit-gas-station');
          if (lm.id === 'horizon-farmland') this.completeMission('visit-farmland');
          if (lm.id === 'desert-camp') this.completeMission('explore-oasis');
          if (lm.id === 'summit-beacon' && d < 8) this.completeMission('reach-beacon');
        }
      }

      const currentBiome = biomeAt(this.playerState.x, this.playerState.z, this.playerState.y);
      this.audio.update(
        dt,
        this.playerState.x,
        this.playerState.z,
        this.playerState.y,
        currentBiome,
        this.playerState.isInWater,
        this.playerState.isGrounded,
        this.playerState.isSprinting,
        this.activeVehicleId ? 0 : this.playerState.distanceMoved,
        this.timeOfDay,
      );

      this.remotePlayerMgr.update(dt, this.elapsed, this.playerState.x, this.playerState.z);
      this.callbacks.onLocalPose?.(this.getLocalPosePayload());
    }

    this.skyRig.update(
      this.timeOfDay,
      this.playerState.x,
      this.playerState.z,
      this.elapsed,
      this.settings,
    );
    this.water.update(
      this.elapsed,
      this.playerState.x,
      this.playerState.z,
      daylight,
      this.settings,
    );

    if (nowMs - this.lastHudPush >= 100) {
      this.lastHudPush = nowMs;
      this.pushHudSnapshot(false);
    }
  }

  private pushHudSnapshot(force: boolean): void {
    if (force) this.lastHudPush = performance.now();
    const b = biomeAt(this.playerState.x, this.playerState.z, this.playerState.y);
    const bName = getBiomeDisplayName(b);
    const near = this.activeVehicleId ? null : this.findNearestInteractable();
    const nearVeh = this.activeVehicleId
      ? null
      : this.vehicleMgr.findNearestVehicle(this.playerState.x, this.playerState.z, 4.4);

    const vehSnaps = this.vehicleMgr.getSnapshots();
    const activeVehSnap = this.activeVehicleId
      ? vehSnaps.find((v) => v.id === this.activeVehicleId) ?? null
      : null;

    let nearLabelEn = near?.labelEn ?? '';
    let nearLabelAr = near?.labelAr ?? '';
    if (near?.id === 'garage-workbench') {
      if (this.garageQuest.stage === 'visit_garage') {
        nearLabelAr = 'بدء مهمة إصلاح السيارة';
        nearLabelEn = 'Start Car Repair Quest';
      } else if (this.garageQuest.stage === 'collect_parts') {
        nearLabelAr = `جمع قطع الغيار (${this.garageQuest.partsCollected}/${this.garageQuest.totalParts})`;
        nearLabelEn = `Collect Spare Parts (${this.garageQuest.partsCollected}/${this.garageQuest.totalParts})`;
      } else if (this.garageQuest.stage === 'return_garage') {
        nearLabelAr = 'تسليم قطع الغيار ($500)';
        nearLabelEn = 'Complete Repair ($500)';
      } else {
        nearLabelAr = 'تم إصلاح السيارة';
        nearLabelEn = 'Garage Repaired';
      }
    }

    this.callbacks.onSnapshot({
      x: this.playerState.x,
      y: this.playerState.y,
      z: this.playerState.z,
      yaw: this.cameraRig.yaw,
      speed: Math.hypot(this.playerState.vx, this.playerState.vz),
      isGrounded: this.playerState.isGrounded,
      isSprinting: this.playerState.isSprinting,
      autoSprintLocked: this.autoSprintLocked,
      isInWater: this.playerState.isInWater,
      inVehicle: activeVehSnap,
      nearbyVehicle: nearVeh
        ? { id: nearVeh.id, nameAr: nearVeh.nameAr, nameEn: nearVeh.nameEn }
        : null,
      biome: b,
      biomeLabelAr: bName.ar,
      biomeLabelEn: bName.en,
      timeOfDay: this.timeOfDay,
      fps: this.currentFps,
      nearbyInteractable: near
        ? {
            id: near.id,
            kind: near.kind,
            labelEn: nearLabelEn,
            labelAr: nearLabelAr,
            active: near.active,
          }
        : null,
      discoveredCount: this.discoveredIds.size,
      totalLandmarks: WORLD_LANDMARKS.length,
      discoveredHiddenIds: Array.from(this.discoveredHiddenIds),
      hiddenFoundCount: this.discoveredHiddenIds.size,
      totalHiddenCount: WORLD_HIDDEN_SITES.length,
      missions: this.missions.map((m) => ({ ...m })),
      money: this.money,
      garageQuest: {
        ...this.garageQuest,
        collectedPartIds: [...this.garageQuest.collectedPartIds],
      },
      questMarkers: getGarageQuestMarkers(this.garageQuest),
      vehicles: vehSnaps,
      remotePlayers: this.remotePlayerMgr.getMapMarkers(),
      weapon: toWeaponSnapshot(this.weaponState),
      toastMessage: this.toastMessage,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.audio.dispose();
    this.weaponSys.dispose();
    this.sparePartDisposables.forEach((d) => d.dispose());
    this.chunkMgr.dispose();
    this.npcMgr.dispose();
    this.remotePlayerMgr.dispose();
    this.vehicleMgr.dispose();
    this.landmarks.dispose();
    this.propLib.dispose();
    this.water.dispose();
    this.skyRig.dispose();
    this.playerRig.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
