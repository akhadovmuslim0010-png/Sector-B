/**
 * Pure, transport-agnostic authoritative room protocol and failover engine.
 * Shared by the Node WebSocket relay server (`server.ts`) and unit tests.
 */

export const WS_GLOBAL_ROOM_ID = 'PUBLIC';
export const WS_ROOM_CODE_MIN = 4;
export const WS_ROOM_CODE_MAX = 8;
export const WS_MAX_ROOMS = 200;
export const WS_MAX_PLAYERS_PER_ROOM = 16;
export const WS_MAX_NPCS_PER_SNAPSHOT = 48;
export const WS_MAX_NICKNAME_LEN = 18;
export const WS_MIN_NICKNAME_LEN = 2;
export const WS_MAX_MESSAGE_BYTES = 65536;
export const WS_STALE_TIMEOUT_MS = 25000;

export type RoomRole = 'host' | 'client';
export type RoomWeaponId = 'm4a1x' | 'm870' | 'g18';
export type RoomNpcAnimState = 'idle' | 'run' | 'attack' | 'dead';
export type RoomAiState =
  | 'PATROL'
  | 'COMBAT_STRAFE'
  | 'COVER_HIDE'
  | 'COVER_PEEK'
  | 'AMBUSH_HOLD'
  | 'ANGLE_CLEAR'
  | 'SEARCH'
  | 'OVERWATCH';

export interface RoomNpcState {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  team: 'blu' | 'red';
  archetype: 'rifleman' | 'rusher' | 'heavy';
  state: RoomNpcAnimState;
  name: string;
  aiState?: RoomAiState;
  crouchFactor?: number;
  lean?: -1 | 0 | 1;
  isReloading?: boolean;
  swatRole?: 'point' | 'flank' | 'rear';
}

export interface RoomPlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  crouching: boolean;
  sprinting: boolean;
  weaponId: RoomWeaponId;
  firing: boolean;
  alive: boolean;
}

export interface RoomWorldSnapshot {
  npcs: RoomNpcState[];
  wave: number;
  bluScore: number;
  redScore: number;
  captureProgress: number;
  objectiveTimer: number;
}

export interface RoomSendFn {
  (packet: Record<string, unknown>): void;
}

interface RoomClientRecord {
  id: string;
  roomKey: string;
  reconnectKey: string;
  joinedAt: number;
  lastSeenAt: number;
  state: RoomPlayerState;
  send: RoomSendFn;
  close?: () => void;
}

interface RoomState {
  key: string;
  displayCode: string;
  isPublic: boolean;
  leaderId: string;
  clients: Map<string, RoomClientRecord>;
  joinOrder: string[];
  latestWorld: RoomWorldSnapshot;
  dirtyPlayers: boolean;
  createdAt: number;
}

const VALID_WEAPONS = new Set<string>(['m4a1x', 'm870', 'g18']);
const VALID_TEAMS = new Set<string>(['blu', 'red']);
const VALID_ARCHETYPES = new Set<string>(['rifleman', 'rusher', 'heavy']);
const VALID_NPC_STATES = new Set<string>(['idle', 'run', 'attack', 'dead']);
const VALID_AI_STATES = new Set<string>([
  'PATROL',
  'COMBAT_STRAFE',
  'COVER_HIDE',
  'COVER_PEEK',
  'AMBUSH_HOLD',
  'ANGLE_CLEAR',
  'SEARCH',
  'OVERWATCH',
]);
const VALID_SWAT_ROLES = new Set<string>(['point', 'flank', 'rear']);
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeSafeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeRoomNickname(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, WS_MAX_NICKNAME_LEN);
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, WS_ROOM_CODE_MAX);
}

export function generateRoomCode(length = 6, rand: () => number = Math.random): string {
  const n = Math.max(WS_ROOM_CODE_MIN, Math.min(WS_ROOM_CODE_MAX, Math.floor(length)));
  let out = '';
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(rand() * ROOM_ALPHABET.length) % ROOM_ALPHABET.length;
    out += ROOM_ALPHABET[idx];
  }
  return out;
}

export function sanitizePlayerState(raw: unknown, forcedId: string, fallbackName = 'Player'): RoomPlayerState {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const cleanedName = sanitizeRoomNickname(src.name);
  const name = cleanedName.length >= WS_MIN_NICKNAME_LEN ? cleanedName : fallbackName;
  const maxHp = Math.round(clampNum(src.maxHp, 1, 500, 100));
  const hp = Math.round(clampNum(src.hp, 0, maxHp, maxHp));
  const weaponRaw = typeof src.weaponId === 'string' ? src.weaponId : 'm4a1x';
  const weaponId: RoomWeaponId = VALID_WEAPONS.has(weaponRaw) ? (weaponRaw as RoomWeaponId) : 'm4a1x';

  return {
    id: forcedId,
    name,
    x: Math.round(clampNum(src.x, -500, 500, 0) * 100) / 100,
    y: Math.round(clampNum(src.y, -50, 120, 0) * 100) / 100,
    z: Math.round(clampNum(src.z, -500, 500, 0) * 100) / 100,
    yaw: Math.round(clampNum(src.yaw, -100, 100, 0) * 1000) / 1000,
    pitch: Math.round(clampNum(src.pitch, -2, 2, 0) * 1000) / 1000,
    hp,
    maxHp,
    crouching: Boolean(src.crouching),
    sprinting: Boolean(src.sprinting),
    weaponId,
    firing: Boolean(src.firing),
    alive: hp > 0 && src.alive !== false,
  };
}

export function sanitizeNpcSnapshot(rawList: unknown): RoomNpcState[] {
  if (!Array.isArray(rawList)) return [];
  const out: RoomNpcState[] = [];
  const limit = Math.min(rawList.length, WS_MAX_NPCS_PER_SNAPSHOT);
  for (let i = 0; i < limit; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const src = item as Record<string, unknown>;
    const id = sanitizeSafeString(src.id, 48);
    if (!id) continue;
    const team = VALID_TEAMS.has(String(src.team)) ? (String(src.team) as 'blu' | 'red') : 'red';
    const archetype = VALID_ARCHETYPES.has(String(src.archetype))
      ? (String(src.archetype) as 'rifleman' | 'rusher' | 'heavy')
      : 'rifleman';
    const state = VALID_NPC_STATES.has(String(src.state))
      ? (String(src.state) as RoomNpcAnimState)
      : 'idle';
    const maxHp = Math.round(clampNum(src.maxHp, 1, 2000, 100));
    const hp = Math.round(clampNum(src.hp, 0, maxHp, maxHp));
    const leanNum = clampNum(src.lean, -1, 1, 0);
    const lean: -1 | 0 | 1 = leanNum < -0.5 ? -1 : leanNum > 0.5 ? 1 : 0;

    const npc: RoomNpcState = {
      id,
      x: Math.round(clampNum(src.x, -500, 500, 0) * 100) / 100,
      y: Math.round(clampNum(src.y, -50, 120, 0) * 100) / 100,
      z: Math.round(clampNum(src.z, -500, 500, 0) * 100) / 100,
      rotY: Math.round(clampNum(src.rotY, -100, 100, 0) * 1000) / 1000,
      hp,
      maxHp,
      team,
      archetype,
      state,
      name: sanitizeSafeString(src.name, 28) || (team === 'blu' ? 'Ally' : 'Enemy'),
    };
    if (typeof src.aiState === 'string' && VALID_AI_STATES.has(src.aiState)) {
      npc.aiState = src.aiState as RoomAiState;
    }
    if (src.crouchFactor !== undefined) {
      npc.crouchFactor = Math.round(clampNum(src.crouchFactor, 0, 1, 0) * 100) / 100;
    }
    if (src.lean !== undefined) {
      npc.lean = lean;
    }
    if (src.isReloading !== undefined) {
      npc.isReloading = Boolean(src.isReloading);
    }
    if (typeof src.swatRole === 'string' && VALID_SWAT_ROLES.has(src.swatRole)) {
      npc.swatRole = src.swatRole as 'point' | 'flank' | 'rear';
    }
    out.push(npc);
  }
  return out;
}

function emptyWorldSnapshot(): RoomWorldSnapshot {
  return {
    npcs: [],
    wave: 1,
    bluScore: 0,
    redScore: 0,
    captureProgress: 0.25,
    objectiveTimer: 45,
  };
}

export class MultiplayerRoomManager {
  private rooms = new Map<string, RoomState>();
  private clientToRoom = new Map<string, string>();
  private nextSeq = 1;

  public getStats(): { rooms: number; players: number } {
    return {
      rooms: this.rooms.size,
      players: this.clientToRoom.size,
    };
  }

  public getRoomInfo(roomKey: string): { leaderId: string; playerIds: string[]; displayCode: string } | null {
    const room = this.rooms.get(roomKey);
    if (!room) return null;
    return {
      leaderId: room.leaderId,
      playerIds: Array.from(room.clients.keys()),
      displayCode: room.displayCode,
    };
  }

  public getClientRoomKey(clientId: string): string | undefined {
    return this.clientToRoom.get(clientId);
  }

  private getOrCreateRoom(key: string, displayCode: string, isPublic: boolean, nowMs: number): RoomState | null {
    const existing = this.rooms.get(key);
    if (existing) return existing;
    if (this.rooms.size >= WS_MAX_ROOMS) return null;
    const room: RoomState = {
      key,
      displayCode,
      isPublic,
      leaderId: '',
      clients: new Map<string, RoomClientRecord>(),
      joinOrder: [],
      latestWorld: emptyWorldSnapshot(),
      dirtyPlayers: false,
      createdAt: nowMs,
    };
    this.rooms.set(key, room);
    return room;
  }

  private createUniquePrivateCode(): string {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode(6);
      if (!this.rooms.has(`priv:${code}`)) {
        return code;
      }
    }
    return generateRoomCode(8);
  }

  private collectRoster(room: RoomState): RoomPlayerState[] {
    const out: RoomPlayerState[] = [];
    for (const id of room.joinOrder) {
      const rec = room.clients.get(id);
      if (rec) out.push(rec.state);
    }
    return out;
  }

  private broadcastRoom(room: RoomState, packet: Record<string, unknown>, excludeClientId?: string): void {
    room.clients.forEach((client, id) => {
      if (excludeClientId && id === excludeClientId) return;
      client.send(packet);
    });
  }

  private broadcastRoster(room: RoomState): void {
    room.dirtyPlayers = false;
    const players = this.collectRoster(room);
    this.broadcastRoom(room, { type: 'players_sync', players });
  }

  private emitRoleUpdate(room: RoomState): void {
    room.clients.forEach((client, id) => {
      client.send({
        type: 'role_change',
        role: id === room.leaderId ? 'host' : 'client',
        leaderId: room.leaderId,
      });
    });
  }

  private removeClientRecord(room: RoomState, clientId: string, notifyPeers: boolean): void {
    const rec = room.clients.get(clientId);
    if (!rec) return;

    room.clients.delete(clientId);
    room.joinOrder = room.joinOrder.filter((id) => id !== clientId);
    if (this.clientToRoom.get(clientId) === room.key) {
      this.clientToRoom.delete(clientId);
    }

    if (room.clients.size === 0) {
      this.rooms.delete(room.key);
      return;
    }

    const wasLeader = room.leaderId === clientId;
    if (wasLeader) {
      room.leaderId = room.joinOrder[0] || '';
    }

    if (notifyPeers) {
      this.broadcastRoom(room, { type: 'peer_left', peerId: clientId });
      this.broadcastRoster(room);
      if (wasLeader && room.leaderId) {
        this.emitRoleUpdate(room);
      }
    }
  }

  /**
   * Handle a client join request (public lobby, create private room, or join private room).
   */
  public joinRoom(opts: {
    clientId: string;
    mode: 'public' | 'private_host' | 'private_join';
    roomCode?: string;
    reconnectKey?: string;
    playerState?: unknown;
    send: RoomSendFn;
    close?: () => void;
    nowMs?: number;
  }): { ok: true; role: RoomRole; roomCode: string; roomKey: string } | { ok: false; errorKey: string } {
    const nowMs = opts.nowMs ?? Date.now();

    // Ensure client isn't lingering in another room
    if (this.clientToRoom.has(opts.clientId)) {
      this.leaveRoom(opts.clientId);
    }

    let roomKey = '';
    let displayCode = '';
    let isPublic = false;

    if (opts.mode === 'public') {
      roomKey = 'public:lobby';
      displayCode = WS_GLOBAL_ROOM_ID;
      isPublic = true;
    } else if (opts.mode === 'private_host') {
      const code = this.createUniquePrivateCode();
      roomKey = `priv:${code}`;
      displayCode = code;
      isPublic = false;
    } else if (opts.mode === 'private_join') {
      const clean = normalizeRoomCode(opts.roomCode);
      if (clean.length < WS_ROOM_CODE_MIN) {
        return { ok: false, errorKey: 'invalidCode' };
      }
      roomKey = `priv:${clean}`;
      if (!this.rooms.has(roomKey)) {
        return { ok: false, errorKey: 'peerUnavailable' };
      }
      displayCode = clean;
      isPublic = false;
    } else {
      return { ok: false, errorKey: 'joinFailed' };
    }

    const room = this.getOrCreateRoom(roomKey, displayCode, isPublic, nowMs);
    if (!room) {
      return { ok: false, errorKey: isPublic ? 'publicJoinFailed' : 'privateCreateFailed' };
    }

    const cleanReconnectKey = sanitizeSafeString(opts.reconnectKey, 64);
    // Deduplicate same reconnect session silently so phones switching Wi-Fi/4G don't leave ghost players
    if (cleanReconnectKey) {
      const staleIds: string[] = [];
      room.clients.forEach((existing, id) => {
        if (existing.reconnectKey === cleanReconnectKey && id !== opts.clientId) {
          staleIds.push(id);
        }
      });
      for (const staleId of staleIds) {
        const oldClient = room.clients.get(staleId);
        this.removeClientRecord(room, staleId, true);
        try {
          oldClient?.close?.();
        } catch {
          // ignore close errors on stale sockets
        }
      }
    }

    if (room.clients.size >= WS_MAX_PLAYERS_PER_ROOM) {
      return { ok: false, errorKey: isPublic ? 'publicJoinFailed' : 'joinFailed' };
    }

    const initialState = sanitizePlayerState(
      opts.playerState,
      opts.clientId,
      `Player ${this.nextSeq++}`
    );

    const record: RoomClientRecord = {
      id: opts.clientId,
      roomKey: room.key,
      reconnectKey: cleanReconnectKey,
      joinedAt: nowMs,
      lastSeenAt: nowMs,
      state: initialState,
      send: opts.send,
      close: opts.close,
    };

    room.clients.set(opts.clientId, record);
    room.joinOrder.push(opts.clientId);
    this.clientToRoom.set(opts.clientId, room.key);

    if (!room.leaderId || !room.clients.has(room.leaderId)) {
      room.leaderId = opts.clientId;
    }

    const role: RoomRole = room.leaderId === opts.clientId ? 'host' : 'client';
    const players = this.collectRoster(room);

    record.send({
      type: 'welcome',
      assignedId: opts.clientId,
      roomCode: room.displayCode,
      role,
      leaderId: room.leaderId,
      npcs: room.latestWorld.npcs,
      players,
      wave: room.latestWorld.wave,
      bluScore: room.latestWorld.bluScore,
      redScore: room.latestWorld.redScore,
      captureProgress: room.latestWorld.captureProgress,
      objectiveTimer: room.latestWorld.objectiveTimer,
    });

    // Push updated roster immediately to EVERY player in the room so earlier players see newcomers at once
    this.broadcastRoster(room);

    return { ok: true, role, roomCode: room.displayCode, roomKey: room.key };
  }

  public leaveRoom(clientId: string): void {
    const roomKey = this.clientToRoom.get(clientId);
    if (!roomKey) return;
    const room = this.rooms.get(roomKey);
    if (!room) {
      this.clientToRoom.delete(clientId);
      return;
    }
    this.removeClientRecord(room, clientId, true);
  }

  public touchClient(clientId: string, nowMs = Date.now()): void {
    const roomKey = this.clientToRoom.get(clientId);
    if (!roomKey) return;
    const rec = this.rooms.get(roomKey)?.clients.get(clientId);
    if (rec) rec.lastSeenAt = nowMs;
  }

  public handlePacket(clientId: string, raw: unknown, nowMs = Date.now()): void {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as Record<string, unknown>;
    const type = typeof msg.type === 'string' ? msg.type : '';
    const roomKey = this.clientToRoom.get(clientId);
    if (!roomKey) return;
    const room = this.rooms.get(roomKey);
    if (!room) return;
    const sender = room.clients.get(clientId);
    if (!sender) return;

    sender.lastSeenAt = nowMs;

    if (type === 'player_hello' || type === 'player_state') {
      const prev = sender.state;
      const next = sanitizePlayerState(msg.state, clientId, prev.name);
      sender.state = next;
      const rosterChanged =
        type === 'player_hello' ||
        prev.name !== next.name ||
        prev.alive !== next.alive;
      if (rosterChanged) {
        this.broadcastRoster(room);
      } else {
        room.dirtyPlayers = true;
      }
      return;
    }

    if (type === 'npcs_sync') {
      if (room.leaderId !== clientId) return;
      const npcs = sanitizeNpcSnapshot(msg.npcs);
      const snapshot: RoomWorldSnapshot = {
        npcs,
        wave: Math.round(clampNum(msg.wave, 1, 999, room.latestWorld.wave)),
        bluScore: Math.round(clampNum(msg.bluScore, 0, 9999, room.latestWorld.bluScore)),
        redScore: Math.round(clampNum(msg.redScore, 0, 9999, room.latestWorld.redScore)),
        captureProgress: Math.round(clampNum(msg.captureProgress, 0, 1, room.latestWorld.captureProgress) * 1000) / 1000,
        objectiveTimer: Math.round(clampNum(msg.objectiveTimer, 0, 999, room.latestWorld.objectiveTimer) * 100) / 100,
      };
      room.latestWorld = snapshot;
      this.broadcastRoom(
        room,
        {
          type: 'npcs_sync',
          npcs: snapshot.npcs,
          wave: snapshot.wave,
          bluScore: snapshot.bluScore,
          redScore: snapshot.redScore,
          captureProgress: snapshot.captureProgress,
          objectiveTimer: snapshot.objectiveTimer,
        },
        clientId
      );
      return;
    }

    if (type === 'hit') {
      const targetId = sanitizeSafeString(msg.targetId, 64);
      if (!targetId || targetId === clientId) return;
      const weaponName = sanitizeSafeString(msg.weaponName, 24) || 'M4A1-X';
      const headshot = Boolean(msg.headshot);

      // Direct PvP relay so player-vs-player damage isn't delayed or lost during leader failover
      const targetPlayer = room.clients.get(targetId);
      if (targetPlayer) {
        const damage = Math.round(clampNum(msg.damage, 1, 120, 0));
        if (damage <= 0) return;
        targetPlayer.send({
          type: 'player_damage',
          targetId,
          damage,
          fromName: sender.state.name,
          attackerX: sender.state.x,
          attackerZ: sender.state.z,
        });
        return;
      }

      // NPC hit forwarded to authoritative room leader
      const leader = room.clients.get(room.leaderId);
      if (leader && leader.id !== clientId) {
        const damage = Math.round(clampNum(msg.damage, 1, 200, 0));
        if (damage <= 0) return;
        leader.send({
          type: 'hit',
          targetId,
          damage,
          headshot,
          weaponName,
          shooterId: clientId,
        });
      }
      return;
    }

    if (type === 'hit_confirmed') {
      if (room.leaderId !== clientId) return;
      const targetId = sanitizeSafeString(msg.targetId, 64);
      if (!targetId) return;
      this.broadcastRoom(
        room,
        {
          type: 'hit_confirmed',
          targetId,
          hp: Math.round(clampNum(msg.hp, 0, 2000, 0)),
          dead: Boolean(msg.dead),
          headshot: Boolean(msg.headshot),
          killerName: sanitizeSafeString(msg.killerName, WS_MAX_NICKNAME_LEN) || sender.state.name,
          weaponName: sanitizeSafeString(msg.weaponName, 24) || 'M4A1-X',
          shooterId: sanitizeSafeString(msg.shooterId, 64),
        },
        clientId
      );
      return;
    }

    if (type === 'player_damage') {
      if (room.leaderId !== clientId) return;
      const targetId = sanitizeSafeString(msg.targetId, 64);
      const target = room.clients.get(targetId);
      if (!target) return;
      const damage = Math.round(clampNum(msg.damage, 1, 120, 0));
      if (damage <= 0) return;
      target.send({
        type: 'player_damage',
        targetId,
        damage,
        fromName: sanitizeSafeString(msg.fromName, WS_MAX_NICKNAME_LEN) || sender.state.name,
        attackerX: Math.round(clampNum(msg.attackerX, -500, 500, sender.state.x) * 100) / 100,
        attackerZ: Math.round(clampNum(msg.attackerZ, -500, 500, sender.state.z) * 100) / 100,
      });
      return;
    }

    if (type === 'match_reset') {
      if (room.leaderId !== clientId) return;
      room.latestWorld = emptyWorldSnapshot();
      this.broadcastRoom(room, { type: 'match_reset' }, clientId);
      return;
    }
  }

  public flushSyncTick(): void {
    this.rooms.forEach((room) => {
      if (!room.dirtyPlayers) return;
      if (room.clients.size <= 1) {
        room.dirtyPlayers = false;
        return;
      }
      this.broadcastRoster(room);
    });
  }

  public pruneStale(nowMs = Date.now(), timeoutMs = WS_STALE_TIMEOUT_MS): string[] {
    const pruned: string[] = [];
    const roomsSnapshot = Array.from(this.rooms.values());
    for (const room of roomsSnapshot) {
      const staleClients: RoomClientRecord[] = [];
      room.clients.forEach((client) => {
        if (nowMs - client.lastSeenAt > timeoutMs) {
          staleClients.push(client);
        }
      });
      for (const c of staleClients) {
        pruned.push(c.id);
        this.removeClientRecord(room, c.id, true);
        try {
          c.close?.();
        } catch {
          // ignore
        }
      }
    }
    return pruned;
  }
}
