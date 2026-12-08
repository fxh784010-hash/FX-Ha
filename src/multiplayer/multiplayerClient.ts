import { Callbacks, Client, CloseCode, type Room } from '@colyseus/sdk';
import {
  HorizonRoomState,
  type HorizonRoomStateType,
  type RemotePlayerData,
} from './HorizonState';
import { getOrCreateLocalPlayerId, loadSavedNickname, persistNickname } from './identity';
import {
  MULTIPLAYER_ROOM_NAME,
  computeReconnectDelayMs,
  pickAvatarColor,
  sanitizePlayerName,
  sanitizeRoomTitle,
  shouldAcceptRemotePlayer,
} from './multiplayerLogic';

export type MultiplayerMode = 'offline' | 'online';

export type MultiplayerConnectionStatus =
  | 'offline'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface MultiplayerRoomInfo {
  roomId: string;
  roomTitle: string;
  roomType: 'public' | 'private';
  playerCount: number;
  maxClients: number;
}

export interface PublicRoomListing {
  roomId: string;
  roomTitle: string;
  roomType: 'public' | 'private';
  clients: number;
  maxClients: number;
  locked: boolean;
}

export interface RemotePlayerSyncState {
  playerId: string;
  sessionId: string;
  name: string;
  accentColor: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  isSprinting: boolean;
  isGrounded: boolean;
  isInWater: boolean;
  inVehicleId: string;
  lastSampleMs: number;
}

export interface LocalPosePayload {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  isSprinting: boolean;
  isGrounded: boolean;
  isInWater: boolean;
  inVehicleId: string;
}

export interface MultiplayerHudSnapshot {
  mode: MultiplayerMode;
  status: MultiplayerConnectionStatus;
  localPlayerId: string;
  localPlayerName: string;
  roomInfo: MultiplayerRoomInfo | null;
  remotePlayers: RemotePlayerSyncState[];
  errorMessage: string | null;
  reconnectAttempt: number;
}

export interface MultiplayerCallbacks {
  onHudChange: (snapshot: MultiplayerHudSnapshot) => void;
  onRemoteUpsert: (player: RemotePlayerSyncState) => void;
  onRemoteRemove: (playerId: string) => void;
  onRemoteClear: () => void;
  onNotice?: (messageAr: string) => void;
}

const MAX_RECONNECT_ATTEMPTS = 6;

export class MultiplayerClient {
  private callbacks: MultiplayerCallbacks;
  private localPlayerId: string;
  private localPlayerName: string;
  private mode: MultiplayerMode = 'offline';
  private status: MultiplayerConnectionStatus = 'offline';
  private roomInfo: MultiplayerRoomInfo | null = null;
  private remotePlayers = new Map<string, RemotePlayerSyncState>();
  private errorMessage: string | null = null;
  private reconnectAttempt = 0;

  private sdk: Client | null = null;
  private room: Room<any, HorizonRoomStateType> | null = null;
  private lastReconnectionToken: string | null = null;
  private lastJoinConfig:
    | { kind: 'public'; roomTitle?: string }
    | { kind: 'create'; roomTitle: string; isPrivate: boolean }
    | { kind: 'byId'; roomId: string }
    | null = null;
  private lastPose: LocalPosePayload = {
    x: 0,
    y: 4,
    z: 4,
    yaw: 0,
    vx: 0,
    vz: 0,
    isSprinting: false,
    isGrounded: true,
    isInWater: false,
    inVehicleId: '',
  };

  private manualDisconnect = false;
  private reconnectTimer: number | null = null;
  private lastSendMs = 0;
  private lastSentMoving = false;
  private lastSentGrounded = true;
  private lastSentVehicle = '';
  private joinedAtMs = 0;
  private disposed = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.localPlayerId = getOrCreateLocalPlayerId();
    this.localPlayerName = loadSavedNickname();
  }

  public getSnapshot(): MultiplayerHudSnapshot {
    return {
      mode: this.mode,
      status: this.status,
      localPlayerId: this.localPlayerId,
      localPlayerName: this.localPlayerName,
      roomInfo: this.roomInfo ? { ...this.roomInfo } : null,
      remotePlayers: Array.from(this.remotePlayers.values()),
      errorMessage: this.errorMessage,
      reconnectAttempt: this.reconnectAttempt,
    };
  }

  public setLocalPlayerName(rawName: string): string {
    this.localPlayerName = persistNickname(rawName);
    if (this.room && this.status === 'connected') {
      try {
        this.room.send('update_name', { name: this.localPlayerName });
      } catch {
        // Ignore transient send error
      }
    }
    this.emitHud();
    return this.localPlayerName;
  }

  private resolveEndpoints(): { httpBase: string; wsBase: string } {
    const customUrl = (import.meta.env.VITE_MULTIPLAYER_URL as string | undefined)?.trim();
    if (customUrl) {
      const cleanHttp = customUrl.replace(/\/+$/, '');
      const wsBase = cleanHttp.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
      return { httpBase: cleanHttp, wsBase };
    }
    if (typeof window !== 'undefined' && window.location) {
      const origin = window.location.origin;
      const wsBase = origin.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
      return { httpBase: origin, wsBase };
    }
    return { httpBase: '', wsBase: '' };
  }

  public async checkServerHealth(): Promise<boolean> {
    const { httpBase } = this.resolveEndpoints();
    if (!httpBase) return false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`${httpBase}/api/multiplayer/health`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const body = (await res.json()) as { ok?: boolean };
      return body.ok === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  public async listPublicRooms(): Promise<PublicRoomListing[]> {
    const { httpBase } = this.resolveEndpoints();
    if (!httpBase) return [];
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`${httpBase}/api/multiplayer/rooms`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { ok?: boolean; rooms?: PublicRoomListing[] };
      return Array.isArray(body.rooms) ? body.rooms : [];
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  public async joinPublicRoom(playerName: string, initialPose?: Partial<LocalPosePayload>): Promise<boolean> {
    this.lastJoinConfig = { kind: 'public', roomTitle: 'العالم العام · Public Horizon' };
    return this.connectWithAction(playerName, initialPose, (sdk, opts) =>
      sdk.joinOrCreate<HorizonRoomStateType>(MULTIPLAYER_ROOM_NAME, { ...opts, roomType: 'public' }, HorizonRoomState),
    );
  }

  public async createCustomRoom(
    playerName: string,
    roomTitle: string,
    isPrivate: boolean,
    initialPose?: Partial<LocalPosePayload>,
  ): Promise<boolean> {
    const safeTitle = sanitizeRoomTitle(roomTitle);
    this.lastJoinConfig = { kind: 'create', roomTitle: safeTitle, isPrivate };
    return this.connectWithAction(playerName, initialPose, (sdk, opts) =>
      sdk.create<HorizonRoomStateType>(
        MULTIPLAYER_ROOM_NAME,
        {
          ...opts,
          roomTitle: safeTitle,
          roomType: isPrivate ? 'private' : 'public',
        },
        HorizonRoomState,
      ),
    );
  }

  public async joinRoomById(
    roomId: string,
    playerName: string,
    initialPose?: Partial<LocalPosePayload>,
  ): Promise<boolean> {
    const cleanId = roomId.trim();
    if (!cleanId) {
      this.status = 'error';
      this.errorMessage = 'الرجاء إدخال رمز الغرفة · Enter a valid Room ID';
      this.emitHud();
      return false;
    }
    this.lastJoinConfig = { kind: 'byId', roomId: cleanId };
    return this.connectWithAction(playerName, initialPose, (sdk, opts) =>
      sdk.joinById<HorizonRoomStateType>(cleanId, opts, HorizonRoomState),
    );
  }

  private async connectWithAction(
    playerName: string,
    initialPose: Partial<LocalPosePayload> | undefined,
    action: (sdk: Client, options: Record<string, unknown>) => Promise<Room<any, HorizonRoomStateType>>,
  ): Promise<boolean> {
    this.clearReconnectTimer();
    await this.leaveCurrentRoomQuietly();

    const safeName = persistNickname(playerName);
    this.localPlayerName = safeName;
    if (initialPose) {
      this.lastPose = { ...this.lastPose, ...initialPose };
    }

    const { wsBase } = this.resolveEndpoints();
    if (!wsBase) {
      this.mode = 'online';
      this.status = 'error';
      this.errorMessage = 'تعذر تحديد عنوان الخادم · Server endpoint unavailable';
      this.emitHud();
      return false;
    }

    this.manualDisconnect = false;
    this.mode = 'online';
    this.status = 'connecting';
    this.errorMessage = null;
    this.reconnectAttempt = 0;
    this.emitHud();

    try {
      const sdk = new Client(wsBase);
      this.sdk = sdk;
      const room = await action(sdk, {
        playerId: this.localPlayerId,
        name: safeName,
        x: this.lastPose.x,
        y: this.lastPose.y,
        z: this.lastPose.z,
        yaw: this.lastPose.yaw,
      });

      if (this.manualDisconnect || this.disposed) {
        await room.leave(true);
        return false;
      }

      this.attachRoom(room);
      return true;
    } catch (err) {
      this.status = 'error';
      this.roomInfo = null;
      this.errorMessage = this.formatConnectError(err);
      this.emitHud();
      return false;
    }
  }

  private attachRoom(room: Room<any, HorizonRoomStateType>): void {
    this.room = room;
    this.lastReconnectionToken = room.reconnectionToken;
    this.joinedAtMs = performance.now();
    this.status = 'connected';
    this.reconnectAttempt = 0;
    this.errorMessage = null;

    this.remotePlayers.clear();
    this.callbacks.onRemoteClear();

    this.roomInfo = {
      roomId: room.roomId,
      roomTitle: room.state?.roomTitle || 'العالم العام · Public Horizon',
      roomType: room.state?.roomType === 'private' ? 'private' : 'public',
      playerCount: Math.max(1, room.state?.playerCount || 1),
      maxClients: room.state?.maxClients || 16,
    };

    const $ = Callbacks.get(room);

    $.listen('roomTitle', (title) => {
      if (this.roomInfo && typeof title === 'string') {
        this.roomInfo.roomTitle = title;
        this.emitHud();
      }
    });

    $.listen('roomType', (rtype) => {
      if (this.roomInfo) {
        this.roomInfo.roomType = rtype === 'private' ? 'private' : 'public';
        this.emitHud();
      }
    });

    $.listen('playerCount', (count) => {
      if (this.roomInfo && typeof count === 'number') {
        this.roomInfo.playerCount = Math.max(1, count);
        this.emitHud();
      }
    });

    $.onAdd('players', (player: RemotePlayerData, key: string) => {
      const pid = player.playerId || key;
      if (!shouldAcceptRemotePlayer(pid, player.sessionId, this.localPlayerId, room.sessionId)) {
        return;
      }

      this.upsertFromSchema(pid, player);

      if (performance.now() - this.joinedAtMs > 600) {
        this.callbacks.onNotice?.(`انضم اللاعب ${sanitizePlayerName(player.name)} إلى الغرفة`);
      }

      $.onChange(player, () => {
        if (!shouldAcceptRemotePlayer(pid, player.sessionId, this.localPlayerId, room.sessionId)) {
          return;
        }
        this.upsertFromSchema(pid, player);
      });
    });

    $.onRemove('players', (player: RemotePlayerData | undefined, key: string) => {
      const pid = player?.playerId || key;
      if (!pid || pid === this.localPlayerId) return;
      if (this.remotePlayers.has(pid)) {
        const leftName = this.remotePlayers.get(pid)?.name ?? 'لاعب';
        this.remotePlayers.delete(pid);
        this.callbacks.onRemoteRemove(pid);
        this.callbacks.onNotice?.(`غادر اللاعب ${leftName} الغرفة`);
        this.emitHud();
      }
    });

    room.onMessage('welcome', (payload: { roomId?: string; roomTitle?: string; roomType?: string }) => {
      if (this.roomInfo && payload) {
        if (payload.roomId) this.roomInfo.roomId = payload.roomId;
        if (payload.roomTitle) this.roomInfo.roomTitle = payload.roomTitle;
        if (payload.roomType) {
          this.roomInfo.roomType = payload.roomType === 'private' ? 'private' : 'public';
        }
        this.emitHud();
      }
    });

    room.onError((_code, message) => {
      this.errorMessage = message || 'خطأ في اتصال الغرفة';
      this.emitHud();
    });

    room.onLeave((code) => {
      if (this.room !== room) return;
      this.room = null;
      this.remotePlayers.clear();
      this.callbacks.onRemoteClear();

      if (this.manualDisconnect || this.disposed || code === CloseCode.CONSENTED) {
        this.mode = 'offline';
        this.status = 'offline';
        this.roomInfo = null;
        this.errorMessage = null;
        this.emitHud();
        return;
      }

      // Network drop or server hiccup -> NEVER claim Online; transition to reconnecting
      this.status = 'reconnecting';
      this.errorMessage = 'انقطع الاتصال بالخادم — جاري إعادة الاتصال...';
      this.callbacks.onNotice?.('انقطع الاتصال بالخادم، جاري إعادة الاتصال...');
      this.emitHud();
      this.scheduleReconnect();
    });

    // Send initial pose immediately after joining
    this.sendLocalPose(this.lastPose, true);
    this.emitHud();
  }

  private upsertFromSchema(pid: string, player: RemotePlayerData): void {
    const isNew = !this.remotePlayers.has(pid);
    const synced: RemotePlayerSyncState = {
      playerId: pid,
      sessionId: player.sessionId,
      name: sanitizePlayerName(player.name),
      accentColor: player.accentColor || pickAvatarColor(pid),
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      vx: player.vx,
      vz: player.vz,
      isSprinting: Boolean(player.isSprinting),
      isGrounded: Boolean(player.isGrounded),
      isInWater: Boolean(player.isInWater),
      inVehicleId: player.inVehicleId || '',
      lastSampleMs: performance.now(),
    };
    this.remotePlayers.set(pid, synced);
    this.callbacks.onRemoteUpsert(synced);
    if (isNew) {
      this.emitHud();
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    if (this.manualDisconnect || this.disposed) return;

    if (this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      this.status = 'error';
      this.errorMessage = 'تعذّر إعادة الاتصال بالخادم. تحقق من الإنترنت وحاول مجددًا.';
      this.emitHud();
      return;
    }

    const delay = computeReconnectDelayMs(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.emitHud();

    this.reconnectTimer = window.setTimeout(() => {
      void this.tryReconnectOnce();
    }, delay);
  }

  public async retryReconnectNow(): Promise<boolean> {
    if (this.status === 'connected' || this.status === 'connecting') return true;
    this.reconnectAttempt = 0;
    return this.tryReconnectOnce();
  }

  private async tryReconnectOnce(): Promise<boolean> {
    if (this.manualDisconnect || this.disposed) return false;
    const { wsBase } = this.resolveEndpoints();
    if (!wsBase) return false;

    this.status = 'reconnecting';
    this.emitHud();

    try {
      const sdk = this.sdk ?? new Client(wsBase);
      this.sdk = sdk;

      let room: Room<any, HorizonRoomStateType> | null = null;
      if (this.lastReconnectionToken) {
        try {
          room = await sdk.reconnect<HorizonRoomStateType>(
            this.lastReconnectionToken,
            HorizonRoomState,
          );
        } catch {
          room = null;
        }
      }

      if (!room) {
        const joinOpts = {
          playerId: this.localPlayerId,
          name: this.localPlayerName,
          x: this.lastPose.x,
          y: this.lastPose.y,
          z: this.lastPose.z,
          yaw: this.lastPose.yaw,
        };
        if (this.roomInfo?.roomId) {
          try {
            room = await sdk.joinById<HorizonRoomStateType>(
              this.roomInfo.roomId,
              joinOpts,
              HorizonRoomState,
            );
          } catch {
            room = null;
          }
        }
        if (!room && this.lastJoinConfig?.kind === 'public') {
          room = await sdk.joinOrCreate<HorizonRoomStateType>(
            MULTIPLAYER_ROOM_NAME,
            { ...joinOpts, roomType: 'public' },
            HorizonRoomState,
          );
        } else if (!room && this.lastJoinConfig?.kind === 'byId') {
          room = await sdk.joinById<HorizonRoomStateType>(
            this.lastJoinConfig.roomId,
            joinOpts,
            HorizonRoomState,
          );
        }
      }

      if (!room) {
        this.scheduleReconnect();
        return false;
      }

      this.attachRoom(room);
      this.callbacks.onNotice?.('تمت إعادة الاتصال بالخادم بنجاح!');
      return true;
    } catch {
      this.scheduleReconnect();
      return false;
    }
  }

  public sendLocalPose(pose: LocalPosePayload, force = false): void {
    this.lastPose = pose;
    if (!this.room || this.status !== 'connected') return;

    const now = performance.now();
    const isMoving = Math.hypot(pose.vx, pose.vz) > 0.15;
    const stateEdge =
      isMoving !== this.lastSentMoving ||
      pose.isGrounded !== this.lastSentGrounded ||
      pose.inVehicleId !== this.lastSentVehicle;

    if (!force && !stateEdge && now - this.lastSendMs < 50) {
      return;
    }

    this.lastSendMs = now;
    this.lastSentMoving = isMoving;
    this.lastSentGrounded = pose.isGrounded;
    this.lastSentVehicle = pose.inVehicleId;

    try {
      this.room.send('move', {
        x: Math.round(pose.x * 1000) / 1000,
        y: Math.round(pose.y * 1000) / 1000,
        z: Math.round(pose.z * 1000) / 1000,
        yaw: Math.round(pose.yaw * 1000) / 1000,
        vx: Math.round(pose.vx * 100) / 100,
        vz: Math.round(pose.vz * 100) / 100,
        isSprinting: pose.isSprinting,
        isGrounded: pose.isGrounded,
        isInWater: pose.isInWater,
        inVehicleId: pose.inVehicleId,
      });
    } catch {
      // Ignore closed/closing socket errors; onLeave handles state
    }
  }

  public async disconnectToOffline(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    await this.leaveCurrentRoomQuietly();
    this.mode = 'offline';
    this.status = 'offline';
    this.roomInfo = null;
    this.errorMessage = null;
    this.reconnectAttempt = 0;
    this.remotePlayers.clear();
    this.callbacks.onRemoteClear();
    this.emitHud();
  }

  private async leaveCurrentRoomQuietly(): Promise<void> {
    const active = this.room;
    this.room = null;
    this.lastReconnectionToken = null;
    if (active) {
      try {
        await active.leave(true);
      } catch {
        // Ignore already-closed errors
      }
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private formatConnectError(err: unknown): string {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/not found|4212|no room/i.test(msg)) {
      return 'الغرفة غير موجودة أو أُغلقت · Room not found';
    }
    if (/locked|full/i.test(msg)) {
      return 'الغرفة ممتلئة حاليًا · Room is full';
    }
    return 'تعذّر الاتصال بخادم اللعب الجماعي · Server unreachable';
  }

  private emitHud(): void {
    this.callbacks.onHudChange(this.getSnapshot());
  }

  public dispose(): void {
    this.disposed = true;
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    void this.leaveCurrentRoomQuietly();
    this.remotePlayers.clear();
  }
}
