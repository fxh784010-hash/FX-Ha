import { schema, t, type SchemaType } from '@colyseus/schema';

export const RemotePlayerSchema = schema(
  {
    playerId: t.string().default(''),
    sessionId: t.string().default(''),
    name: t.string().default('Explorer'),
    accentColor: t.uint32().default(0x0ea5e9),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(4),
    yaw: t.float32().default(0),
    vx: t.float32().default(0),
    vz: t.float32().default(0),
    isSprinting: t.boolean().default(false),
    isGrounded: t.boolean().default(true),
    isInWater: t.boolean().default(false),
    inVehicleId: t.string().default(''),
    updatedAt: t.float64().default(0),
  },
  'RemotePlayerSchema',
);

export type RemotePlayerData = SchemaType<typeof RemotePlayerSchema>;

export const HorizonRoomState = schema(
  {
    roomTitle: t.string().default('العالم العام · Public Horizon'),
    roomType: t.string().default('public'),
    maxClients: t.uint8().default(16),
    playerCount: t.uint8().default(0),
    players: t.map(RemotePlayerSchema),
  },
  'HorizonRoomState',
);

export type HorizonRoomStateType = SchemaType<typeof HorizonRoomState>;
