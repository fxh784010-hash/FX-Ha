import { randomUUID } from 'node:crypto';
import { CloseCode, Room, type Client } from 'colyseus';
import {
  HorizonRoomState,
  RemotePlayerSchema,
  type HorizonRoomStateType,
} from '../src/multiplayer/HorizonState.ts';
import {
  MAX_ROOM_PLAYERS,
  clampWorldCoordinate,
  isValidPlayerId,
  pickAvatarColor,
  sanitizePlayerName,
  sanitizeRoomTitle,
} from '../src/multiplayer/multiplayerLogic.ts';

export interface HorizonJoinOptions {
  playerId?: string;
  name?: string;
  roomTitle?: string;
  roomType?: 'public' | 'private';
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
}

export interface HorizonMovePayload {
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  vx?: number;
  vz?: number;
  isSprinting?: boolean;
  isGrounded?: boolean;
  isInWater?: boolean;
  inVehicleId?: string;
}

export interface HorizonRoomMetadata {
  roomTitle: string;
  roomType: 'public' | 'private';
  playerCount: number;
  maxClients: number;
  createdAt: number;
}

export class HorizonRoom extends Room<{ state: HorizonRoomStateType }> {
  public maxClients = MAX_ROOM_PLAYERS;
  public autoDispose = true;
  private sessionToPlayerId = new Map<string, string>();
  private evictedSessionIds = new Set<string>();
  private createdAt = Date.now();

  public onCreate(options: HorizonJoinOptions = {}): void {
    const state = new HorizonRoomState();
    const roomType: 'public' | 'private' = options.roomType === 'private' ? 'private' : 'public';
    const defaultTitle =
      roomType === 'private' ? 'غرفة خاصة · Private Room' : 'العالم العام · Public Horizon';
    state.roomType = roomType;
    state.roomTitle = sanitizeRoomTitle(options.roomTitle ?? defaultTitle);
    state.maxClients = MAX_ROOM_PLAYERS;
    state.playerCount = 0;

    this.setState(state);
    this.patchRate = 50; // 20 Hz delta patches for smooth remote motion

    if (roomType === 'private') {
      void this.setPrivate(true, true);
    }
    void this.syncRoomMetadata();

    this.onMessage('move', (client, payload: HorizonMovePayload) => {
      if (!payload || typeof payload !== 'object') return;
      const playerId = this.sessionToPlayerId.get(client.sessionId);
      if (!playerId) return;
      const player = this.state.players.get(playerId);
      if (!player) return;

      player.x = clampWorldCoordinate(payload.x, -560, 560, player.x);
      player.y = clampWorldCoordinate(payload.y, -25, 220, player.y);
      player.z = clampWorldCoordinate(payload.z, -560, 560, player.z);
      player.yaw = clampWorldCoordinate(payload.yaw, -100, 100, player.yaw);
      player.vx = clampWorldCoordinate(payload.vx, -65, 65, 0);
      player.vz = clampWorldCoordinate(payload.vz, -65, 65, 0);
      player.isSprinting = Boolean(payload.isSprinting);
      player.isGrounded = payload.isGrounded !== false;
      player.isInWater = Boolean(payload.isInWater);
      player.inVehicleId =
        typeof payload.inVehicleId === 'string'
          ? payload.inVehicleId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
          : '';
      player.updatedAt = Date.now();
    });

    this.onMessage('update_name', (client, payload: { name?: string }) => {
      if (!payload || typeof payload !== 'object') return;
      const playerId = this.sessionToPlayerId.get(client.sessionId);
      if (!playerId) return;
      const player = this.state.players.get(playerId);
      if (!player) return;
      player.name = sanitizePlayerName(payload.name);
      player.updatedAt = Date.now();
    });
  }

  public onJoin(client: Client, options: HorizonJoinOptions = {}): void {
    const playerId = isValidPlayerId(options?.playerId)
      ? options.playerId
      : `fx-${randomUUID()}`;
    const safeName = sanitizePlayerName(options?.name);

    // Prevent any duplicate session for the same playerId inside this room
    for (const [existingSid, existingPid] of this.sessionToPlayerId.entries()) {
      if (existingPid === playerId && existingSid !== client.sessionId) {
        this.evictedSessionIds.add(existingSid);
        this.sessionToPlayerId.delete(existingSid);
        const staleClient = this.clients.find((c) => c.sessionId === existingSid);
        if (staleClient) {
          staleClient.leave(CloseCode.SERVER_SHUTDOWN);
        }
      }
    }

    this.sessionToPlayerId.set(client.sessionId, playerId);

    const existing = this.state.players.get(playerId);
    const player = existing ?? new RemotePlayerSchema();
    player.playerId = playerId;
    player.sessionId = client.sessionId;
    player.name = safeName;
    player.accentColor = pickAvatarColor(playerId);
    player.x = clampWorldCoordinate(options?.x, -560, 560, 0);
    player.y = clampWorldCoordinate(options?.y, -25, 220, 4);
    player.z = clampWorldCoordinate(options?.z, -560, 560, 4);
    player.yaw = clampWorldCoordinate(options?.yaw, -100, 100, 0);
    player.vx = 0;
    player.vz = 0;
    player.isSprinting = false;
    player.isGrounded = true;
    player.isInWater = false;
    player.inVehicleId = '';
    player.updatedAt = Date.now();

    if (!existing) {
      this.state.players.set(playerId, player);
    }

    this.state.playerCount = this.state.players.size;
    void this.syncRoomMetadata();

    client.send('welcome', {
      playerId,
      sessionId: client.sessionId,
      roomId: this.roomId,
      roomTitle: this.state.roomTitle,
      roomType: this.state.roomType,
    });
  }

  public async onLeave(client: Client, code: number): Promise<void> {
    if (this.evictedSessionIds.delete(client.sessionId)) {
      return;
    }

    const playerId = this.sessionToPlayerId.get(client.sessionId);
    this.sessionToPlayerId.delete(client.sessionId);
    if (!playerId) return;

    const isConsented =
      code === CloseCode.CONSENTED || code === CloseCode.SERVER_SHUTDOWN;

    if (!isConsented) {
      try {
        const reconnected = await this.allowReconnection(client, 2);
        this.sessionToPlayerId.set(reconnected.sessionId, playerId);
        const existing = this.state.players.get(playerId);
        if (existing) {
          existing.sessionId = reconnected.sessionId;
          existing.updatedAt = Date.now();
        }
        return;
      } catch {
        // Reconnection grace period expired; clean up if no newer session claimed playerId
      }
    }

    this.removePlayerIfOwnedBySession(playerId, client.sessionId);
  }

  private removePlayerIfOwnedBySession(playerId: string, sessionId: string): void {
    const current = this.state.players.get(playerId);
    if (current && current.sessionId === sessionId) {
      this.state.players.delete(playerId);
    }
    this.state.playerCount = this.state.players.size;
    void this.syncRoomMetadata();
  }

  private async syncRoomMetadata(): Promise<void> {
    const meta: HorizonRoomMetadata = {
      roomTitle: this.state.roomTitle,
      roomType: this.state.roomType === 'private' ? 'private' : 'public',
      playerCount: this.state.playerCount,
      maxClients: this.maxClients,
      createdAt: this.createdAt,
    };
    try {
      await this.setMetadata(meta, true);
    } catch {
      // Room may already be disposing
    }
  }
}
