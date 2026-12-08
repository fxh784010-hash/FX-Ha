export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export type FpsCapOption = 30 | 60 | 90 | 120 | 'unlimited';

export type GameState = 'title' | 'playing' | 'paused';

export type BiomeId =
  | 'alpine_peak'
  | 'mountain'
  | 'forest'
  | 'plains'
  | 'farmland'
  | 'desert'
  | 'shore'
  | 'water'
  | 'road_asphalt'
  | 'road_dirt'
  | 'village';

export type NpcBehaviorState =
  | 'Idle'
  | 'Walking'
  | 'Talking'
  | 'Working'
  | 'Sitting'
  | 'Reacting';

export type WeaponId = 'pistol' | 'carbine';

export interface WeaponSnapshot {
  activeId: WeaponId;
  nameAr: string;
  nameEn: string;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  targetsHit: number;
  totalTargets: number;
}

export interface WorldTargetDef {
  id: string;
  x: number;
  z: number;
  kind: 'bullseye' | 'crate';
  labelAr: string;
}

export interface AudioSettings {
  masterVolume: number;
  environmentVolume: number;
  vehicleVolume: number;
  characterVolume: number;
  weaponsVolume?: number;
  muted: boolean;
}

export interface GraphicsSettings {
  preset: QualityPreset;
  isAutoDetected: boolean;
  isSoftwareGl: boolean;
  pixelRatio: number;
  shadowMapSize: 0 | 512 | 1024 | 2048;
  shadowsEnabled: boolean;
  chunkRadius: number;
  fogDensity: number;
  foliageMultiplier: number;
  lodHighDistance: number;
  lodMedDistance: number;
  waterReflections: boolean;
  antialias: boolean;
}

export interface ColliderCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  kind: 'tree' | 'rock' | 'prop' | 'npc' | 'vehicle';
}

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  kind: 'building' | 'wall';
}

export interface WorldLandmark {
  id: string;
  nameEn: string;
  nameAr: string;
  x: number;
  z: number;
  kind:
    | 'outpost'
    | 'cabin'
    | 'dock'
    | 'desert_camp'
    | 'beacon'
    | 'village'
    | 'garage'
    | 'gas_station'
    | 'farm'
    | 'hidden';
  discovered?: boolean;
}

export interface WorldBuildingDef {
  id: string;
  nameAr: string;
  x: number;
  z: number;
  w: number;
  h: number;
  color: string;
}

export interface WorldNpcDef {
  id: string;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  locationAr: string;
  coatColor: number;
  hatColor: number;
  policy:
    | 'patrol'
    | 'stall_pace'
    | 'garage_loop'
    | 'trail_stroll'
    | 'garage_work'
    | 'plaza_wander'
    | 'bench_sit'
    | 'station_work'
    | 'farm_work';
  waypoints: Array<[number, number]>;
  speed: number;
  seatYaw?: number;
  lines: Array<{ ar: string; en: string }>;
  missionId?: string;
}

export interface WorldVehicleDef {
  id: string;
  kind: VehicleKind;
  nameAr: string;
  nameEn: string;
  x: number;
  z: number;
  yaw: number;
  color: number;
  maxSpeed: number;
}

export interface WorldHiddenSiteDef {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  x: number;
  z: number;
  rewardMoney: number;
}

export interface InteractableEntity {
  id: string;
  kind:
    | 'campfire'
    | 'beacon'
    | 'signpost'
    | 'dock_bell'
    | 'npc'
    | 'vehicle'
    | 'door'
    | 'garage'
    | 'gas_pump'
    | 'discovery';
  labelEn: string;
  labelAr: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  active: boolean;
  onInteract?: () => void;
}

export interface DialogueSession {
  npcId: string;
  speakerAr: string;
  speakerEn: string;
  roleAr: string;
  locationAr: string;
  behaviorState?: NpcBehaviorState;
  lines: Array<{ ar: string; en: string }>;
  currentLine: number;
  missionId?: string;
}

export type VehicleKind = 'offroad_4x4' | 'pickup' | 'buggy' | 'traffic_sedan';

export interface VehicleSnapshot {
  id: string;
  kind: VehicleKind;
  nameAr: string;
  nameEn: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
}

export interface MissionState {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  targetX: number;
  targetZ: number;
  completed: boolean;
}

export type GarageQuestStage = 'visit_garage' | 'collect_parts' | 'return_garage' | 'completed';

export interface GaragePartSpawn {
  id: string;
  labelAr: string;
  x: number;
  z: number;
}

export interface GarageQuestState {
  stage: GarageQuestStage;
  partsCollected: number;
  totalParts: number;
  collectedPartIds: string[];
  rewardMoney: number;
}

export interface QuestTargetMarker {
  x: number;
  z: number;
  labelAr: string;
  kind: 'garage' | 'part';
}

export interface RemotePlayerMarker {
  playerId: string;
  name: string;
  x: number;
  z: number;
  accentColor: number;
}

export interface PlayerStateSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  isGrounded: boolean;
  isSprinting: boolean;
  autoSprintLocked: boolean;
  isInWater: boolean;
  inVehicle: VehicleSnapshot | null;
  nearbyVehicle: {
    id: string;
    nameAr: string;
    nameEn: string;
  } | null;
  biome: BiomeId;
  biomeLabelAr: string;
  biomeLabelEn: string;
  timeOfDay: number;
  fps: number;
  nearbyInteractable: {
    id: string;
    kind: InteractableEntity['kind'];
    labelEn: string;
    labelAr: string;
    active: boolean;
  } | null;
  discoveredCount: number;
  totalLandmarks: number;
  discoveredHiddenIds: string[];
  hiddenFoundCount: number;
  totalHiddenCount: number;
  missions: MissionState[];
  money: number;
  garageQuest: GarageQuestState;
  questMarkers: QuestTargetMarker[];
  vehicles: VehicleSnapshot[];
  remotePlayers: RemotePlayerMarker[];
  weapon: WeaponSnapshot;
  toastMessage: string | null;
}

export interface SaveGameData {
  version: 1;
  savedAt: number;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  inVehicleId: string | null;
  lastVehicleId: string | null;
  vehicleStates: Array<{
    id: string;
    x: number;
    z: number;
    yaw: number;
  }>;
  discoveredLandmarks: string[];
  discoveredHiddenIds?: string[];
  completedMissions: string[];
  money?: number;
  garageQuest?: GarageQuestState;
  audio?: Omit<AudioSettings, 'muted'>;
  settings: {
    quality: QualityPreset | 'auto';
    fpsCap: FpsCapOption;
    showFps: boolean;
    muted: boolean;
  };
}
