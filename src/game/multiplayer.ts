/**
 * Single-file serverless P2P multiplayer engine powered by PeerJS (CDN 1.5.2).
 *
 * Implements:
 * - Smart Public Quick Match (`GLOBAL_ROOM_ID`): tries Host first, falls back to Client on `unavailable-id`,
 *   with automatic stale-host failover retry if the old host vanished before signaling cleared its ID.
 * - Private Host: generates short 6-character code and exposes copyable ID.
 * - Private Join: joins friend's private room by short code.
 * - Separate high-frequency player sync (20 Hz) and throttled NPC sync (10 Hz) with backpressure guard
 *   so reliable WebRTC channels never stall player roster/position updates behind large NPC packets.
 * - Immediate `player_hello` & host-side `players_sync` push on join, nickname change, leave, and stale prune.
 * - Idempotent connection activation (handles already-open PeerJS sockets) and stale-close socket guards.
 */

export const GLOBAL_ROOM_ID = 'fps-game-public-lobby-v1';
export const PRIVATE_ROOM_PREFIX = 'sektor-b-room-';
export const PEERJS_CDN_URL = 'https://unpkg.com/peerjs@1.5.2/dist/peerjs.min.js';
export const NICKNAME_STORAGE_KEY = 'sektor_b_nickname_v1';
export const PLAYER_SYNC_INTERVAL_MS = 50; // 20 Hz lightweight player updates
export const NPC_SYNC_INTERVAL_MS = 100; // 10 Hz NPC snapshots to prevent SCTP head-of-line blocking
export const PEER_STALE_TIMEOUT_MS = 15000; // Prune silently dropped peers after 15s of silence
export const MAX_BUFFERED_AMOUNT_BYTES = 65536; // Skip optional sync ticks when WebRTC send queue backs up

// Backwards-compatible alias
export const SYNC_INTERVAL_MS = PLAYER_SYNC_INTERVAL_MS;

export const PEER_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export type MpRole = 'offline' | 'host' | 'client';
export type MpMode = 'offline' | 'public' | 'private_host' | 'private_join';
export type MpConnStatus = 'idle' | 'connecting' | 'connected' | 'error';
export type NpcAnimState = 'idle' | 'run' | 'attack' | 'dead';

export interface NpcNetState {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  team: 'blu' | 'red';
  archetype: 'rifleman' | 'rusher' | 'heavy';
  state: NpcAnimState;
  name: string;
  // Synchronized tactical cover, deep concealment crouch, lean & SWAT formation fields
  aiState?: 'PATROL' | 'COMBAT_STRAFE' | 'COVER_HIDE' | 'COVER_PEEK' | 'AMBUSH_HOLD' | 'ANGLE_CLEAR' | 'SEARCH' | 'OVERWATCH';
  crouchFactor?: number;
  lean?: -1 | 0 | 1;
  isReloading?: boolean;
  swatRole?: 'point' | 'flank' | 'rear';
}

export interface PlayerNetState {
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
  weaponId: 'm4a1x' | 'm870' | 'g18';
  firing: boolean;
  alive: boolean;
}

export type LobbySize = 2 | 3 | 4;

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
}

export interface LobbyCounts {
  2: number;
  3: number;
  4: number;
}

export interface MpSnapshot {
  active: boolean;
  role: MpRole;
  mode: MpMode;
  status: MpConnStatus;
  roomCode: string;
  peerId: string;
  playerCount: number;
  errorMessage: string | null;
  inLobby: boolean;
  lobbyTarget: LobbySize;
  lobbyPlayers: LobbyPlayerInfo[];
  lobbyCounts: LobbyCounts;
}

export type MpPacket =
  | {
      type: 'welcome';
      assignedId: string;
      roomCode: string;
      npcs: NpcNetState[];
      players: PlayerNetState[];
      wave: number;
      bluScore: number;
      redScore: number;
      captureProgress: number;
      objectiveTimer: number;
      inLobby?: boolean;
      started?: boolean;
      targetPlayers?: LobbySize;
      lobbyPlayers?: LobbyPlayerInfo[];
      lobbyCounts?: LobbyCounts;
    }
  | {
      type: 'lobby_update';
      targetPlayers: LobbySize;
      leaderId: string;
      players: LobbyPlayerInfo[];
      counts: LobbyCounts;
    }
  | {
      type: 'match_start';
      roomCode: string;
      targetPlayers: LobbySize;
      leaderId: string;
      players: PlayerNetState[];
    }
  | {
      type: 'player_hello';
      state: PlayerNetState;
    }
  | {
      type: 'npcs_sync';
      npcs: NpcNetState[];
      wave: number;
      bluScore: number;
      redScore: number;
      captureProgress: number;
      objectiveTimer: number;
    }
  | {
      type: 'players_sync';
      players: PlayerNetState[];
    }
  | {
      type: 'player_state';
      state: PlayerNetState;
    }
  | {
      type: 'hit';
      targetId: string;
      damage: number;
      headshot: boolean;
      weaponName: string;
      shooterId: string;
    }
  | {
      type: 'hit_confirmed';
      targetId: string;
      hp: number;
      dead: boolean;
      headshot: boolean;
      killerName: string;
      weaponName: string;
      shooterId: string;
    }
  | {
      type: 'player_damage';
      targetId: string;
      damage: number;
      fromName: string;
      attackerX: number;
      attackerZ: number;
    }
  | {
      type: 'peer_left';
      peerId: string;
    }
  | {
      type: 'match_reset';
    }
  | {
      type: 'role_change';
      role: 'host' | 'client';
      leaderId: string;
    }
  | {
      type: 'set_lobby_size';
      targetPlayers: LobbySize;
    };

// Minimal PeerJS 1.5.2 global ambient types (no npm package required)
interface PeerJsDataConnection {
  peer: string;
  open: boolean;
  dataChannel?: { bufferedAmount?: number };
  send: (data: unknown) => void;
  close: () => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
}

interface PeerJsInstance {
  id: string;
  destroyed: boolean;
  disconnected?: boolean;
  reconnect?: () => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
  connect: (id: string, opts?: { reliable?: boolean; serialization?: string }) => PeerJsDataConnection;
  destroy: () => void;
}

type PeerJsCtor = new (id?: string, opts?: Record<string, unknown>) => PeerJsInstance;

declare global {
  interface Window {
    Peer?: PeerJsCtor;
  }
}

// --- Pure testable multiplayer math, nickname & roster helpers ---

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const NICKNAME_MIN_LEN = 2;
export const NICKNAME_MAX_LEN = 18;

/**
 * Strip control characters, collapse repeated spaces, and clamp max length
 * while preserving Unicode letters (Azerbaijani, Turkish, Cyrillic, Latin), digits, `-`, `_`, and single spaces.
 */
export function sanitizeNickname(raw: string): string {
  const cleaned = String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s+/, '');
  return cleaned.slice(0, NICKNAME_MAX_LEN);
}

/**
 * Validate a player nickname required before joining or creating any multiplayer room.
 */
export function validateNickname(raw: string): {
  ok: boolean;
  value: string;
  errorKey?: 'nicknameRequired' | 'nicknameTooShort';
} {
  const value = sanitizeNickname(raw).trim();
  if (!value) {
    return { ok: false, value: '', errorKey: 'nicknameRequired' };
  }
  if (value.length < NICKNAME_MIN_LEN) {
    return { ok: false, value, errorKey: 'nicknameTooShort' };
  }
  return { ok: true, value };
}

export function loadSavedNickname(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    const saved = window.localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (!saved) return '';
    return sanitizeNickname(saved).trim();
  } catch {
    return '';
  }
}

export function saveNickname(raw: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const value = sanitizeNickname(raw).trim();
    if (value) {
      window.localStorage.setItem(NICKNAME_STORAGE_KEY, value);
    } else {
      window.localStorage.removeItem(NICKNAME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

/**
 * Format Euclidean distance in meters for compact overhead player labels.
 */
export function formatDistanceMeters(distanceMeters: number, unit = 'm'): string {
  const safe = Number.isFinite(distanceMeters) ? Math.max(0, Math.round(distanceMeters)) : 0;
  return `${safe} ${unit}`;
}

/**
 * Guard against stale socket close/error callbacks evicting a newer live connection for the same peer ID.
 */
export function shouldHandlePeerDisconnect<T>(currentConn: T | undefined, eventConn: T): boolean {
  return currentConn !== undefined && currentConn === eventConn;
}

/**
 * Combine authoritative Host state + all connected Client states into a deduplicated roster array.
 */
export function mergePlayerRoster(
  localState: PlayerNetState,
  clientStates: ReadonlyMap<string, PlayerNetState>
): PlayerNetState[] {
  const byId = new Map<string, PlayerNetState>();
  if (localState.id) {
    byId.set(localState.id, localState);
  }
  clientStates.forEach((st, peerId) => {
    if (peerId && peerId !== localState.id) {
      byId.set(peerId, { ...st, id: peerId });
    }
  });
  return Array.from(byId.values());
}

/**
 * Return IDs of peers whose last packet is older than the stale timeout threshold.
 */
export function findStalePeerIds(
  lastSeenMap: ReadonlyMap<string, number>,
  nowMs: number,
  timeoutMs = PEER_STALE_TIMEOUT_MS
): string[] {
  const stale: string[] = [];
  lastSeenMap.forEach((lastMs, peerId) => {
    if (nowMs - lastMs > timeoutMs) {
      stale.push(peerId);
    }
  });
  return stale;
}

/**
 * Decide whether a remote WebRTC DataChannel is congested and should skip a non-critical sync tick.
 */
export function isChannelCongested(
  bufferedAmount: number | undefined,
  maxBytes = MAX_BUFFERED_AMOUNT_BYTES
): boolean {
  return typeof bufferedAmount === 'number' && bufferedAmount > maxBytes;
}

/**
 * Derive same-origin WebSocket relay URL from window.location protocol and host.
 */
export function buildWsUrl(protocol: string, host: string): string {
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws`;
}

/**
 * Exponential backoff delay for transient WebSocket reconnects (capped at 4s).
 */
export function getReconnectDelayMs(attempt: number): number {
  const idx = Math.max(0, Math.min(4, Math.floor(attempt)));
  return Math.min(4000, 500 * Math.pow(2, idx));
}

const FATAL_PEER_CONNECT_ERRORS = new Set([
  'peer-unavailable',
  'invalid-id',
  'unavailable-id',
  'network',
  'server-error',
  'socket-error',
  'socket-closed',
]);

/**
 * Only abort an in-flight PeerJS client connect on fatal signaling errors while no data channel is open.
 */
export function shouldAbortPeerConnect(errType: string | undefined, connOpen: boolean): boolean {
  if (connOpen) return false;
  return typeof errType === 'string' && FATAL_PEER_CONNECT_ERRORS.has(errType);
}

/**
 * Convert projected clip-space NDC coordinates to viewport CSS pixels for overhead player nameplates.
 */
export function projectNameplateToScreen(
  ndcX: number,
  ndcY: number,
  ndcZ: number,
  viewportW: number,
  viewportH: number
): { visible: boolean; x: number; y: number } {
  if (
    !Number.isFinite(ndcX) ||
    !Number.isFinite(ndcY) ||
    !Number.isFinite(ndcZ) ||
    ndcZ < -1 ||
    ndcZ > 1 ||
    ndcX < -1.12 ||
    ndcX > 1.12 ||
    ndcY < -1.12 ||
    ndcY > 1.12
  ) {
    return { visible: false, x: 0, y: 0 };
  }
  return {
    visible: true,
    x: (ndcX * 0.5 + 0.5) * viewportW,
    y: (-ndcY * 0.5 + 0.5) * viewportH,
  };
}

/**
 * Compute world-space height offset above a remote soldier's feet for the overhead nameplate.
 */
export function getRemoteNameplateYOffset(crouching: boolean, alive: boolean): number {
  if (!alive) return 0.92;
  return crouching ? 1.56 : 2.14;
}

/**
 * Generate a short unambiguous uppercase room code (default 6 characters).
 */
export function generatePrivateRoomCode(length = 6, rand: () => number = Math.random): string {
  const n = Math.max(4, Math.min(8, Math.floor(length)));
  let out = '';
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(rand() * ROOM_ALPHABET.length) % ROOM_ALPHABET.length;
    out += ROOM_ALPHABET[idx];
  }
  return out;
}

/**
 * Normalize a user-entered room code or public lobby constant into a deterministic PeerJS ID.
 */
export function roomCodeToPeerId(rawCode: string): string {
  const trimmed = rawCode.trim();
  if (!trimmed) return GLOBAL_ROOM_ID;
  if (trimmed === GLOBAL_ROOM_ID || trimmed.startsWith(PRIVATE_ROOM_PREFIX)) {
    return trimmed;
  }
  const clean = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return GLOBAL_ROOM_ID;
  return `${PRIVATE_ROOM_PREFIX}${clean}`;
}

/**
 * Derive authoritative NPC animation state from alive flag, movement speed, and weapon fire state.
 */
export function deriveNpcAnimState(alive: boolean, moveSpeed: number, firing: boolean): NpcAnimState {
  if (!alive) return 'dead';
  if (firing) return 'attack';
  if (moveSpeed > 0.35) return 'run';
  return 'idle';
}

/**
 * Shortest-arc linear interpolation for yaw angles (radians).
 */
export function lerpAngleRad(from: number, to: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * clamped;
}

export function offlineMpSnapshot(): MpSnapshot {
  return {
    active: false,
    role: 'offline',
    mode: 'offline',
    status: 'idle',
    roomCode: '',
    peerId: '',
    playerCount: 1,
    errorMessage: null,
    inLobby: false,
    lobbyTarget: 2,
    lobbyPlayers: [],
    lobbyCounts: { 2: 0, 3: 0, 4: 0 },
  };
}

let peerLoadPromise: Promise<PeerJsCtor> | null = null;

/**
 * Guarantee PeerJS 1.5.2 constructor is available from the requested CDN script.
 */
function ensurePeerJsLoaded(): Promise<PeerJsCtor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('noBrowser'));
  }
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerLoadPromise) return peerLoadPromise;

  peerLoadPromise = new Promise<PeerJsCtor>((resolve, reject) => {
    const start = Date.now();
    const poll = () => {
      if (window.Peer) {
        resolve(window.Peer);
        return;
      }
      if (Date.now() - start > 9000) {
        peerLoadPromise = null;
        reject(new Error('cdnTimeout'));
        return;
      }
      window.setTimeout(poll, 80);
    };

    const existing = document.querySelector(`script[src="${PEERJS_CDN_URL}"]`);
    if (!existing) {
      const s = document.createElement('script');
      s.src = PEERJS_CDN_URL;
      s.async = true;
      s.onload = () => {
        if (window.Peer) resolve(window.Peer);
      };
      s.onerror = () => {
        peerLoadPromise = null;
        reject(new Error('cdnFailed'));
      };
      document.head.appendChild(s);
    }
    poll();
  });

  return peerLoadPromise;
}

export interface PeerMultiplayerCallbacks {
  onStatusChange: (snap: MpSnapshot) => void;
  getLocalPlayerState: (peerId: string) => PlayerNetState;
  getHostWorldState: () => {
    npcs: NpcNetState[];
    wave: number;
    bluScore: number;
    redScore: number;
    captureProgress: number;
    objectiveTimer: number;
  };
  onWelcome?: (msg: Extract<MpPacket, { type: 'welcome' }>) => void;
  onNpcsSync?: (msg: Extract<MpPacket, { type: 'npcs_sync' }>) => void;
  onPlayersSync?: (players: PlayerNetState[]) => void;
  onHitRequest?: (msg: Extract<MpPacket, { type: 'hit' }>, fromPeerId: string) => void;
  onHitConfirmed?: (msg: Extract<MpPacket, { type: 'hit_confirmed' }>) => void;
  onPlayerDamage?: (msg: Extract<MpPacket, { type: 'player_damage' }>) => void;
  onPeerLeft?: (peerId: string) => void;
  onMatchReset?: () => void;
  onRoleChange?: (role: 'host' | 'client', leaderId: string) => void;
  onMatchStart?: (msg: Extract<MpPacket, { type: 'match_start' }>) => void;
}

type TransportKind = 'none' | 'ws' | 'peerjs';

const WS_CONNECT_TIMEOUT_MS = 4500;
const WS_MAX_RECONNECT_ATTEMPTS = 4;
const WS_PING_INTERVAL_MS = 12000;

function makeReconnectKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `rk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export class PeerMultiplayer {
  private cb: PeerMultiplayerCallbacks;
  private transport: TransportKind = 'none';
  private ws: WebSocket | null = null;
  private wsReconnectTimer: number | null = null;
  private wsPingTimer: number | null = null;
  private wsReconnectAttempts = 0;
  private wsReconnectKey = makeReconnectKey();
  private wsDesiredJoin: {
    mode: 'public' | 'private_host' | 'private_join';
    roomCode: string;
    targetPlayers: LobbySize;
  } | null = null;
  private peer: PeerJsInstance | null = null;
  private hostConn: PeerJsDataConnection | null = null;
  private clientConns = new Map<string, PeerJsDataConnection>();
  private clientStates = new Map<string, PlayerNetState>();
  private clientLastSeen = new Map<string, number>();
  private peerLobbyStarted = false;
  private syncTimer: number | null = null;
  private lastNpcBroadcastAt = 0;
  private lastPruneAt = 0;
  private status: MpSnapshot = offlineMpSnapshot();
  private sessionSeq = 0;

  constructor(callbacks: PeerMultiplayerCallbacks) {
    this.cb = callbacks;
  }

  public getSnapshot(): MpSnapshot {
    return {
      ...this.status,
      lobbyPlayers: this.status.lobbyPlayers.slice(),
      lobbyCounts: { ...this.status.lobbyCounts },
    };
  }

  public isActive(): boolean {
    return this.status.active && this.status.status === 'connected';
  }

  public isHost(): boolean {
    return this.status.role === 'host';
  }

  public isClient(): boolean {
    return this.status.role === 'client';
  }

  public getPeerId(): string {
    return this.status.peerId;
  }

  /**
   * Immediately push the local player's current state (used on spawn/reset/nickname change).
   */
  public pushLocalPlayerState(): void {
    if (!this.isActive()) return;
    if (this.transport === 'ws') {
      this.sendWs(
        {
          type: 'player_hello',
          state: this.cb.getLocalPlayerState(this.status.peerId),
        },
        false
      );
      return;
    }
    if (this.status.role === 'host') {
      this.broadcastPlayersNow();
    } else if (this.status.role === 'client' && this.hostConn && this.hostConn.open) {
      this.safeSend(
        this.hostConn,
        {
          type: 'player_state',
          state: this.cb.getLocalPlayerState(this.status.peerId),
        },
        false
      );
    }
  }

  /**
   * Switch the player's target public lobby queue size (2 / 3 / 4) while waiting in the lobby.
   */
  public setPublicLobbySize(size: LobbySize): void {
    const safeSize: LobbySize = size === 3 ? 3 : size === 4 ? 4 : 2;
    this.updateStatus({ lobbyTarget: safeSize });
    if (this.wsDesiredJoin && this.wsDesiredJoin.mode === 'public') {
      this.wsDesiredJoin.targetPlayers = safeSize;
    }
    if (this.transport === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN && this.status.inLobby) {
      this.sendWs({ type: 'set_lobby_size', targetPlayers: safeSize }, false);
      return;
    }
    if (this.transport === 'peerjs' && this.status.mode === 'public' && this.status.inLobby) {
      if (this.status.role === 'host') {
        this.syncPeerPublicLobby();
      } else if (this.status.role === 'client' && this.hostConn && this.hostConn.open) {
        this.safeSend(this.hostConn, { type: 'set_lobby_size', targetPlayers: safeSize }, false);
      }
    }
  }

  private updateStatus(patch: Partial<MpSnapshot>): void {
    const prev = this.status;
    this.status = { ...prev, ...patch };
    const playersChanged =
      prev.lobbyPlayers.length !== this.status.lobbyPlayers.length ||
      prev.lobbyPlayers.some((p, i) => {
        const next = this.status.lobbyPlayers[i];
        return !next || p.id !== next.id || p.name !== next.name || p.isHost !== next.isHost;
      });
    const countsChanged =
      prev.lobbyCounts[2] !== this.status.lobbyCounts[2] ||
      prev.lobbyCounts[3] !== this.status.lobbyCounts[3] ||
      prev.lobbyCounts[4] !== this.status.lobbyCounts[4];
    if (
      prev.active !== this.status.active ||
      prev.role !== this.status.role ||
      prev.mode !== this.status.mode ||
      prev.status !== this.status.status ||
      prev.roomCode !== this.status.roomCode ||
      prev.peerId !== this.status.peerId ||
      prev.playerCount !== this.status.playerCount ||
      prev.errorMessage !== this.status.errorMessage ||
      prev.inLobby !== this.status.inLobby ||
      prev.lobbyTarget !== this.status.lobbyTarget ||
      playersChanged ||
      countsChanged
    ) {
      this.cb.onStatusChange(this.getSnapshot());
    }
  }

  private makePeerOptions(): Record<string, unknown> {
    return {
      debug: 0,
      config: PEER_ICE_CONFIG,
    };
  }

  private tryClaimHost(
    PeerCtor: PeerJsCtor,
    desiredId: string,
    roomCode: string,
    mode: MpMode,
    seq: number,
    timeoutMs = 8000
  ): Promise<'host' | 'taken' | 'error'> {
    return new Promise<'host' | 'taken' | 'error'>((resolve) => {
      let settled = false;
      const done = (res: 'host' | 'taken' | 'error') => {
        if (!settled) {
          settled = true;
          resolve(res);
        }
      };

      let peer: PeerJsInstance;
      try {
        peer = new PeerCtor(desiredId, this.makePeerOptions());
      } catch {
        done('error');
        return;
      }
      this.peer = peer;

      const timer = window.setTimeout(() => {
        if (!settled) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          done('error');
        }
      }, timeoutMs);

      peer.on('open', (id: string) => {
        if (seq !== this.sessionSeq) {
          window.clearTimeout(timer);
          peer.destroy();
          done('error');
          return;
        }
        window.clearTimeout(timer);
        this.becomeHost(id, roomCode, mode);
        done('host');
      });

      peer.on('error', (err: { type?: string }) => {
        window.clearTimeout(timer);
        if (err?.type === 'unavailable-id') {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          done('taken');
          return;
        }
        if (!settled) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          done('error');
        }
      });
    });
  }

  /**
   * Public/Quick Match:
   * Connects via same-origin WebSocket relay (`/ws`) so players behind 4G/5G CGNAT,
   * symmetric NAT, or strict Wi-Fi all connect reliably with automatic leader failover.
   * Falls back to PeerJS P2P only if `/ws` is unreachable (e.g., static-only hosting).
   */
  public async joinPublicMatch(targetPlayers: LobbySize = 2): Promise<MpRole> {
    const safeTarget: LobbySize = targetPlayers === 3 ? 3 : targetPlayers === 4 ? 4 : 2;
    const seq = ++this.sessionSeq;
    this.disconnect(false);
    this.updateStatus({
      active: true,
      mode: 'public',
      role: 'offline',
      status: 'connecting',
      roomCode: 'ÜMUMİ',
      peerId: '',
      playerCount: 1,
      errorMessage: null,
      inLobby: false,
      lobbyTarget: safeTarget,
      lobbyPlayers: [],
      lobbyCounts: { 2: 0, 3: 0, 4: 0 },
    });

    let wsRes = await this.connectViaWebSocket('public', '', seq, false, safeTarget);
    if (seq !== this.sessionSeq) return 'offline';
    if (wsRes.status === 'unavailable') {
      // One quick retry so Cloud Run / proxy cold-starts never split incognito tabs onto PeerJS
      await new Promise((r) => window.setTimeout(r, 450));
      if (seq !== this.sessionSeq) return 'offline';
      wsRes = await this.connectViaWebSocket('public', '', seq, false, safeTarget);
      if (seq !== this.sessionSeq) return 'offline';
    }
    if (wsRes.status === 'connected') return wsRes.role;
    if (wsRes.status === 'app_error') return 'offline';

    // Fallback: serverless PeerJS P2P only when /ws endpoint is completely unavailable
    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return 'offline';
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'connectionError',
      });
      return 'offline';
    }
    if (seq !== this.sessionSeq) return 'offline';

    this.transport = 'peerjs';
    const hostRes = await this.tryClaimHost(PeerCtor, GLOBAL_ROOM_ID, 'ÜMUMİ', 'public', seq);
    if (seq !== this.sessionSeq) return 'offline';
    if (hostRes === 'host') return 'host';

    if (hostRes === 'taken') {
      const clientRes = await this.connectAsClient(PeerCtor, GLOBAL_ROOM_ID, 'ÜMUMİ', 'public', seq, true);
      if (seq !== this.sessionSeq) return 'offline';
      if (clientRes === 'client') return 'client';

      if (clientRes === 'stale_host') {
        const retryHost = await this.tryClaimHost(PeerCtor, GLOBAL_ROOM_ID, 'ÜMUMİ', 'public', seq, 6500);
        if (seq !== this.sessionSeq) return 'offline';
        if (retryHost === 'host') return 'host';
        if (retryHost === 'taken') {
          const retryClient = await this.connectAsClient(PeerCtor, GLOBAL_ROOM_ID, 'ÜMUMİ', 'public', seq, false);
          if (seq !== this.sessionSeq) return 'offline';
          if (retryClient === 'client') return 'client';
        }
      }
      if (this.status.status !== 'error') {
        this.updateStatus({ status: 'error', errorMessage: 'publicJoinFailed' });
      }
      return 'offline';
    }

    this.updateStatus({
      status: 'error',
      errorMessage: 'publicJoinFailed',
    });
    return 'offline';
  }

  /**
   * Private Host: create a short 6-character code room via `/ws` (fallback: PeerJS).
   */
  public async hostPrivateRoom(): Promise<{ role: MpRole; roomCode: string }> {
    const seq = ++this.sessionSeq;
    this.disconnect(false);
    this.updateStatus({
      active: true,
      mode: 'private_host',
      role: 'offline',
      status: 'connecting',
      roomCode: '',
      peerId: '',
      playerCount: 1,
      errorMessage: null,
    });

    const wsRes = await this.connectViaWebSocket('private_host', '', seq);
    if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };
    if (wsRes.status === 'connected') return { role: wsRes.role, roomCode: wsRes.roomCode };
    if (wsRes.status === 'app_error') return { role: 'offline', roomCode: '' };

    const code = generatePrivateRoomCode(6);
    this.updateStatus({ roomCode: code });

    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'connectionError',
      });
      return { role: 'offline', roomCode: '' };
    }
    if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };

    this.transport = 'peerjs';
    const targetId = roomCodeToPeerId(code);
    const res = await this.tryClaimHost(PeerCtor, targetId, code, 'private_host', seq, 9000);
    if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };
    if (res !== 'host') {
      this.updateStatus({
        status: 'error',
        errorMessage: 'privateCreateFailed',
      });
      return { role: 'offline', roomCode: '' };
    }
    return { role: 'host', roomCode: code };
  }

  /**
   * Private Join: connect to a friend's short code via `/ws` (fallback: PeerJS).
   */
  public async joinPrivateRoom(rawCode: string): Promise<MpRole> {
    const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 4) {
      this.updateStatus({
        active: true,
        mode: 'private_join',
        role: 'offline',
        status: 'error',
        roomCode: cleanCode,
        errorMessage: 'invalidCode',
      });
      return 'offline';
    }

    const seq = ++this.sessionSeq;
    this.disconnect(false);
    this.updateStatus({
      active: true,
      mode: 'private_join',
      role: 'offline',
      status: 'connecting',
      roomCode: cleanCode,
      peerId: '',
      playerCount: 1,
      errorMessage: null,
    });

    const wsRes = await this.connectViaWebSocket('private_join', cleanCode, seq);
    if (seq !== this.sessionSeq) return 'offline';
    if (wsRes.status === 'connected') return wsRes.role;
    if (wsRes.status === 'app_error') return 'offline';

    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return 'offline';
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'connectionError',
      });
      return 'offline';
    }
    if (seq !== this.sessionSeq) return 'offline';

    this.transport = 'peerjs';
    const targetId = roomCodeToPeerId(cleanCode);
    const res = await this.connectAsClient(PeerCtor, targetId, cleanCode, 'private_join', seq, false);
    return res === 'client' ? 'client' : 'offline';
  }

  private connectViaWebSocket(
    mode: 'public' | 'private_host' | 'private_join',
    roomCode: string,
    seq: number,
    isReconnect = false,
    targetPlayers: LobbySize = 2
  ): Promise<
    | { status: 'connected'; role: 'host' | 'client'; roomCode: string }
    | { status: 'app_error' }
    | { status: 'unavailable' }
  > {
    if (typeof window === 'undefined' || !window.location || typeof WebSocket === 'undefined') {
      return Promise.resolve({ status: 'unavailable' });
    }

    const wsUrl = buildWsUrl(window.location.protocol, window.location.host);
    this.wsDesiredJoin = { mode, roomCode, targetPlayers };

    return new Promise((resolve) => {
      let settled = false;
      let opened = false;
      let receivedWelcome = false;

      const done = (
        res:
          | { status: 'connected'; role: 'host' | 'client'; roomCode: string }
          | { status: 'app_error' }
          | { status: 'unavailable' }
      ) => {
        if (!settled) {
          settled = true;
          resolve(res);
        }
      };

      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        done({ status: 'unavailable' });
        return;
      }

      this.ws = socket;
      const timer = window.setTimeout(() => {
        if (!settled && !receivedWelcome) {
          if (this.ws === socket) {
            this.ws = null;
          }
          try {
            socket.close();
          } catch {
            // ignore
          }
          done({ status: 'unavailable' });
        }
      }, WS_CONNECT_TIMEOUT_MS);

      socket.addEventListener('open', () => {
        if (seq !== this.sessionSeq || this.ws !== socket) {
          window.clearTimeout(timer);
          try {
            socket.close();
          } catch {
            // ignore
          }
          done({ status: 'unavailable' });
          return;
        }
        opened = true;
        this.transport = 'ws';
        this.sendWsOn(
          socket,
          {
            type: 'join',
            mode,
            roomCode: roomCode || undefined,
            targetPlayers: mode === 'public' ? targetPlayers : undefined,
            reconnectKey: this.wsReconnectKey,
            state: this.cb.getLocalPlayerState(''),
          },
          false
        );
      });

      socket.addEventListener('message', (event) => {
        if (seq !== this.sessionSeq || this.ws !== socket) return;
        type WsIncoming =
          | { type: 'pong' }
          | { type: 'error'; errorKey?: string }
          | (MpPacket & { role?: 'host' | 'client'; leaderId?: string });
        let msg: WsIncoming | null = null;
        try {
          msg = JSON.parse(String(event.data)) as WsIncoming;
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

        if (msg.type === 'pong') return;

        if (msg.type === 'error') {
          window.clearTimeout(timer);
          this.stopWsTimers();
          if (this.ws === socket) this.ws = null;
          this.transport = 'none';
          this.wsDesiredJoin = null;
          try {
            socket.close();
          } catch {
            // ignore
          }
          this.updateStatus({
            status: 'error',
            role: 'offline',
            errorMessage: msg.errorKey || 'joinFailed',
          });
          done({ status: 'app_error' });
          return;
        }

        if (msg.type === 'welcome') {
          window.clearTimeout(timer);
          receivedWelcome = true;
          this.wsReconnectAttempts = 0;
          this.lastNpcBroadcastAt = 0;
          const assignedRole: 'host' | 'client' = msg.role === 'host' ? 'host' : 'client';
          const displayCode =
            msg.roomCode === 'PUBLIC' || !msg.roomCode ? 'ÜMUMİ' : msg.roomCode;
          const nextTarget: LobbySize =
            msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : msg.targetPlayers === 2 ? 2 : targetPlayers;
          const inLobby = Boolean(msg.inLobby);
          this.wsDesiredJoin = {
            mode: mode === 'public' ? 'public' : 'private_join',
            roomCode: mode === 'public' ? '' : msg.roomCode || roomCode,
            targetPlayers: nextTarget,
          };
          this.updateStatus({
            active: true,
            role: assignedRole,
            mode,
            status: 'connected',
            roomCode: displayCode,
            peerId: msg.assignedId,
            playerCount: Math.max(1, msg.players.length),
            errorMessage: null,
            inLobby,
            lobbyTarget: nextTarget,
            lobbyPlayers: Array.isArray(msg.lobbyPlayers) ? msg.lobbyPlayers : [],
            lobbyCounts: msg.lobbyCounts ? { ...msg.lobbyCounts } : this.status.lobbyCounts,
          });
          this.startWsLoops();
          if (isReconnect) {
            this.cb.onRoleChange?.(assignedRole, msg.leaderId || '');
          }
          this.cb.onWelcome?.({ ...msg, roomCode: displayCode });
          done({ status: 'connected', role: assignedRole, roomCode: displayCode });
          return;
        }

        if (msg.type === 'lobby_update') {
          const nextTarget: LobbySize =
            msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : 2;
          this.updateStatus({
            lobbyTarget: nextTarget,
            lobbyPlayers: Array.isArray(msg.players) ? msg.players : [],
            lobbyCounts: msg.counts ? { ...msg.counts } : this.status.lobbyCounts,
            playerCount: Math.max(1, Array.isArray(msg.players) ? msg.players.length : 1),
          });
          return;
        }

        if (msg.type === 'match_start') {
          const displayCode =
            msg.roomCode === 'PUBLIC' || !msg.roomCode ? 'ÜMUMİ' : msg.roomCode;
          const nextTarget: LobbySize =
            msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : 2;
          this.lastNpcBroadcastAt = 0;
          this.updateStatus({
            inLobby: false,
            roomCode: displayCode,
            lobbyTarget: nextTarget,
            playerCount: Math.max(1, msg.players.length),
            errorMessage: null,
          });
          this.cb.onPlayersSync?.(msg.players);
          this.cb.onMatchStart?.({ ...msg, roomCode: displayCode });
          return;
        }

        if (msg.type === 'role_change') {
          const nextRole: 'host' | 'client' = msg.role === 'host' ? 'host' : 'client';
          const prevRole = this.status.role;
          this.lastNpcBroadcastAt = 0;
          this.updateStatus({ role: nextRole, errorMessage: null });
          if (prevRole !== nextRole) {
            this.cb.onRoleChange?.(nextRole, msg.leaderId || '');
          }
          return;
        }

        this.handleClientReceive(msg);
      });

      socket.addEventListener('close', () => {
        window.clearTimeout(timer);
        if (seq !== this.sessionSeq) return;
        if (this.ws !== socket) return;
        this.ws = null;
        this.stopWsTimers();

        if (!receivedWelcome) {
          this.transport = 'none';
          done({ status: 'unavailable' });
          return;
        }

        // Unexpected drop after joining: automatically reconnect with exponential backoff
        if (this.wsDesiredJoin && this.wsReconnectAttempts < WS_MAX_RECONNECT_ATTEMPTS) {
          const attempt = this.wsReconnectAttempts++;
          const delay = getReconnectDelayMs(attempt);
          this.updateStatus({ errorMessage: 'signalDisconnected' });
          const target = { ...this.wsDesiredJoin };
          this.wsReconnectTimer = window.setTimeout(() => {
            this.wsReconnectTimer = null;
            if (seq !== this.sessionSeq || !this.wsDesiredJoin) return;
            void this.connectViaWebSocket(target.mode, target.roomCode, seq, true, target.targetPlayers).then((res) => {
              if (seq !== this.sessionSeq) return;
              if (res.status === 'unavailable') {
                if (this.wsReconnectAttempts < WS_MAX_RECONNECT_ATTEMPTS && this.wsDesiredJoin) {
                  this.scheduleWsRetry(seq);
                } else {
                  this.updateStatus({
                    status: 'error',
                    errorMessage: 'hostDisconnected',
                    playerCount: 1,
                  });
                }
              }
            });
          }, delay);
          return;
        }

        if (opened) {
          this.updateStatus({
            status: 'error',
            errorMessage: 'hostDisconnected',
            playerCount: 1,
          });
        }
      });

      socket.addEventListener('error', () => {
        if (!receivedWelcome && !opened) {
          window.clearTimeout(timer);
          if (this.ws === socket) this.ws = null;
          this.transport = 'none';
          done({ status: 'unavailable' });
        }
      });
    });
  }

  private scheduleWsRetry(seq: number): void {
    if (!this.wsDesiredJoin || seq !== this.sessionSeq) return;
    if (this.wsReconnectAttempts >= WS_MAX_RECONNECT_ATTEMPTS) {
      this.updateStatus({
        status: 'error',
        errorMessage: 'hostDisconnected',
        playerCount: 1,
      });
      return;
    }
    const delay = getReconnectDelayMs(this.wsReconnectAttempts++);
    const target = { ...this.wsDesiredJoin };
    this.wsReconnectTimer = window.setTimeout(() => {
      this.wsReconnectTimer = null;
      if (seq !== this.sessionSeq || !this.wsDesiredJoin) return;
      void this.connectViaWebSocket(target.mode, target.roomCode, seq, true, target.targetPlayers).then((res) => {
        if (seq !== this.sessionSeq) return;
        if (res.status === 'unavailable') {
          this.scheduleWsRetry(seq);
        }
      });
    }, delay);
  }

  private startWsLoops(): void {
    this.stopSyncLoop();
    this.stopWsPingLoop();
    this.syncTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.sendWs(
        {
          type: 'player_state',
          state: this.cb.getLocalPlayerState(this.status.peerId),
        },
        true
      );
      if (this.status.role === 'host') {
        const now = Date.now();
        if (now - this.lastNpcBroadcastAt >= NPC_SYNC_INTERVAL_MS) {
          this.lastNpcBroadcastAt = now;
          const world = this.cb.getHostWorldState();
          this.sendWs(
            {
              type: 'npcs_sync',
              npcs: world.npcs,
              wave: world.wave,
              bluScore: world.bluScore,
              redScore: world.redScore,
              captureProgress: world.captureProgress,
              objectiveTimer: world.objectiveTimer,
            },
            true
          );
        }
      }
    }, PLAYER_SYNC_INTERVAL_MS);

    this.wsPingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendWs({ type: 'ping', t: Date.now() }, false);
      }
    }, WS_PING_INTERVAL_MS);
  }

  private stopWsPingLoop(): void {
    if (this.wsPingTimer !== null) {
      window.clearInterval(this.wsPingTimer);
      this.wsPingTimer = null;
    }
  }

  private stopWsTimers(): void {
    this.stopSyncLoop();
    this.stopWsPingLoop();
    if (this.wsReconnectTimer !== null) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
  }

  private sendWs(packet: unknown, allowDropIfCongested: boolean): void {
    if (this.ws) {
      this.sendWsOn(this.ws, packet, allowDropIfCongested);
    }
  }

  private sendWsOn(socket: WebSocket, packet: unknown, allowDropIfCongested: boolean): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (allowDropIfCongested && isChannelCongested(socket.bufferedAmount)) return;
    try {
      socket.send(JSON.stringify(packet));
    } catch {
      // Ignore transient errors on closing sockets
    }
  }

  private collectPeerLobbyPlayers(): LobbyPlayerInfo[] {
    const local = this.cb.getLocalPlayerState(this.status.peerId);
    const list: LobbyPlayerInfo[] = [];
    if (this.status.peerId) {
      list.push({
        id: this.status.peerId,
        name: local.name || 'Host',
        isHost: true,
      });
    }
    this.clientConns.forEach((_conn, peerId) => {
      if (!peerId || peerId === this.status.peerId) return;
      const st = this.clientStates.get(peerId);
      list.push({
        id: peerId,
        name: st?.name || 'Player',
        isHost: false,
      });
    });
    return list;
  }

  private buildPeerLobbyCounts(players: LobbyPlayerInfo[], target: LobbySize): LobbyCounts {
    const counts: LobbyCounts = { 2: 0, 3: 0, 4: 0 };
    counts[target] = players.length;
    return counts;
  }

  private syncPeerPublicLobby(): void {
    if (this.transport !== 'peerjs' || this.status.role !== 'host' || this.status.mode !== 'public') {
      return;
    }
    if (this.peerLobbyStarted) return;

    const target = this.status.lobbyTarget;
    const lobbyPlayers = this.collectPeerLobbyPlayers();
    const counts = this.buildPeerLobbyCounts(lobbyPlayers, target);

    if (lobbyPlayers.length >= target) {
      this.peerLobbyStarted = true;
      const players = this.collectAllPlayerStates();
      this.updateStatus({
        inLobby: false,
        lobbyPlayers,
        lobbyCounts: { 2: 0, 3: 0, 4: 0 },
        playerCount: Math.max(1, players.length),
        errorMessage: null,
      });
      const startPacket: Extract<MpPacket, { type: 'match_start' }> = {
        type: 'match_start',
        roomCode: this.status.roomCode,
        targetPlayers: target,
        leaderId: this.status.peerId,
        players,
      };
      this.broadcast(startPacket, false);
      this.cb.onPlayersSync?.(players);
      this.cb.onMatchStart?.(startPacket);
      return;
    }

    this.updateStatus({
      inLobby: true,
      lobbyPlayers,
      lobbyCounts: counts,
      playerCount: Math.max(1, lobbyPlayers.length),
    });
    this.broadcast(
      {
        type: 'lobby_update',
        targetPlayers: target,
        leaderId: this.status.peerId,
        players: lobbyPlayers,
        counts,
      },
      false
    );
  }

  private becomeHost(id: string, roomCode: string, mode: MpMode): void {
    const peer = this.peer;
    if (!peer) return;

    this.lastNpcBroadcastAt = 0;
    this.lastPruneAt = Date.now();
    const isPublicLobby = mode === 'public';
    this.peerLobbyStarted = !isPublicLobby;
    const localName = this.cb.getLocalPlayerState(id).name || 'Host';
    const initialTarget = this.status.lobbyTarget;
    const initialLobbyPlayers: LobbyPlayerInfo[] = isPublicLobby
      ? [{ id, name: localName, isHost: true }]
      : [];
    const initialLobbyCounts: LobbyCounts = isPublicLobby
      ? this.buildPeerLobbyCounts(initialLobbyPlayers, initialTarget)
      : { 2: 0, 3: 0, 4: 0 };

    this.updateStatus({
      active: true,
      role: 'host',
      mode,
      status: 'connected',
      roomCode,
      peerId: id,
      playerCount: 1,
      errorMessage: null,
      inLobby: isPublicLobby,
      lobbyTarget: initialTarget,
      lobbyPlayers: initialLobbyPlayers,
      lobbyCounts: initialLobbyCounts,
    });

    peer.on('connection', (conn: PeerJsDataConnection) => {
      this.registerClientConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.status.role === 'host' && this.peer === peer && !peer.destroyed) {
        this.updateStatus({ errorMessage: 'signalDisconnected' });
        try {
          peer.reconnect?.();
        } catch {
          // ignore reconnect failure
        }
      }
    });

    peer.on('open', () => {
      if (this.status.role === 'host' && this.status.errorMessage === 'signalDisconnected') {
        this.updateStatus({ errorMessage: null });
      }
    });

    // Authoritative 50ms (20 Hz) player sync + 100ms (10 Hz) NPC world sync loop
    this.stopSyncLoop();
    this.syncTimer = window.setInterval(() => {
      this.broadcastHostTick();
    }, PLAYER_SYNC_INTERVAL_MS);
  }

  private activateClientConnection(conn: PeerJsDataConnection): void {
    const existing = this.clientConns.get(conn.peer);
    if (existing === conn) return;

    // Register the new socket BEFORE closing any stale duplicate so synchronous 'close' handlers
    // see the newer socket via shouldHandlePeerDisconnect and never emit a bogus peer_left.
    this.clientConns.set(conn.peer, conn);
    this.clientLastSeen.set(conn.peer, Date.now());
    if (existing && existing !== conn) {
      try {
        existing.close();
      } catch {
        // ignore
      }
    }
    const players = this.collectAllPlayerStates();
    const lobbyPlayers = this.collectPeerLobbyPlayers();
    const isPublicWaiting = this.status.mode === 'public' && !this.peerLobbyStarted;
    const willStartNow = isPublicWaiting && lobbyPlayers.length >= this.status.lobbyTarget;
    const target = this.status.lobbyTarget;
    const counts = isPublicWaiting
      ? this.buildPeerLobbyCounts(lobbyPlayers, target)
      : { 2: 0, 3: 0, 4: 0 };

    this.updateStatus({ playerCount: Math.max(1 + this.clientConns.size, players.length) });

    // Send full initial world snapshot to the newly connected client
    const world = this.cb.getHostWorldState();
    const welcome: MpPacket = {
      type: 'welcome',
      assignedId: conn.peer,
      roomCode: this.status.roomCode,
      npcs: world.npcs,
      players,
      wave: world.wave,
      bluScore: world.bluScore,
      redScore: world.redScore,
      captureProgress: world.captureProgress,
      objectiveTimer: world.objectiveTimer,
      inLobby: isPublicWaiting && !willStartNow,
      started: this.peerLobbyStarted || willStartNow,
      targetPlayers: target,
      lobbyPlayers,
      lobbyCounts: counts,
    };
    this.safeSend(conn, welcome, false);

    // Immediately inform all clients of the active roster so newcomers appear right away
    this.broadcastPlayersNow();

    if (isPublicWaiting) {
      this.syncPeerPublicLobby();
    }
  }

  private registerClientConnection(conn: PeerJsDataConnection): void {
    let closed = false;

    const handleClose = () => {
      if (closed) return;
      if (!shouldHandlePeerDisconnect(this.clientConns.get(conn.peer), conn)) return;
      closed = true;
      this.removeClientRecord(conn.peer);
    };

    conn.on('open', () => {
      this.activateClientConnection(conn);
    });

    // Fast-path: if PeerJS already marked the DataConnection open before attaching listener
    if (conn.open) {
      this.activateClientConnection(conn);
    }

    conn.on('data', (raw: unknown) => {
      const msg = raw as MpPacket;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      // Ensure connection is registered even if 'data' raced ahead of 'open'
      if (this.clientConns.get(conn.peer) !== conn) {
        this.activateClientConnection(conn);
      }
      this.clientLastSeen.set(conn.peer, Date.now());

      if (msg.type === 'player_state' || msg.type === 'player_hello') {
        const prev = this.clientStates.get(conn.peer);
        const nextState: PlayerNetState = { ...msg.state, id: conn.peer };
        this.clientStates.set(conn.peer, nextState);

        // Immediately push updated roster when a peer announces itself or updates its nickname/life state
        const isRosterChange =
          msg.type === 'player_hello' ||
          !prev ||
          prev.name !== nextState.name ||
          prev.alive !== nextState.alive;
        if (isRosterChange) {
          this.broadcastPlayersNow();
          if (this.status.mode === 'public' && !this.peerLobbyStarted) {
            this.syncPeerPublicLobby();
          }
        }
      } else if (msg.type === 'set_lobby_size') {
        if (this.status.mode === 'public' && !this.peerLobbyStarted) {
          const safeSize: LobbySize =
            msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : 2;
          this.updateStatus({ lobbyTarget: safeSize });
          this.syncPeerPublicLobby();
        }
      } else if (msg.type === 'hit') {
        this.cb.onHitRequest?.(msg, conn.peer);
      }
    });

    conn.on('close', handleClose);
    conn.on('error', () => {
      // Only evict on fatal disconnect; transient PeerJS error events can fire on open channels
      if (!conn.open) {
        handleClose();
      }
    });
  }

  private removeClientRecord(peerId: string): void {
    const conn = this.clientConns.get(peerId);
    if (conn) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.clientConns.delete(peerId);
    this.clientStates.delete(peerId);
    this.clientLastSeen.delete(peerId);
    const players = this.collectAllPlayerStates();
    this.updateStatus({ playerCount: Math.max(1 + this.clientConns.size, players.length) });
    this.broadcast({ type: 'peer_left', peerId }, false);
    this.broadcastPlayersNow();
    if (this.status.mode === 'public' && !this.peerLobbyStarted) {
      this.syncPeerPublicLobby();
    }
    this.cb.onPeerLeft?.(peerId);
  }

  private connectAsClient(
    PeerCtor: PeerJsCtor,
    hostPeerId: string,
    roomCode: string,
    mode: MpMode,
    seq: number,
    allowStaleHostRetry: boolean
  ): Promise<'client' | 'stale_host' | 'offline'> {
    return new Promise<'client' | 'stale_host' | 'offline'>((resolve) => {
      let settled = false;
      const done = (r: 'client' | 'stale_host' | 'offline') => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };

      let peer: PeerJsInstance;
      try {
        peer = new PeerCtor(undefined, this.makePeerOptions());
      } catch {
        this.updateStatus({ status: 'error', errorMessage: 'networkError' });
        done('offline');
        return;
      }
      this.peer = peer;

      const timer = window.setTimeout(() => {
        if (!settled) {
          if (allowStaleHostRetry) {
            this.disconnect(false);
            done('stale_host');
            return;
          }
          this.updateStatus({
            status: 'error',
            errorMessage: 'roomTimeout',
          });
          this.disconnect(false);
          done('offline');
        }
      }, 9500);

      peer.on('open', (myId: string) => {
        if (seq !== this.sessionSeq) {
          window.clearTimeout(timer);
          peer.destroy();
          done('offline');
          return;
        }
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        const activateClientSocket = () => {
          window.clearTimeout(timer);
          if (settled) return;
          if (seq !== this.sessionSeq) {
            done('offline');
            return;
          }
          const isPublic = mode === 'public';
          this.updateStatus({
            active: true,
            role: 'client',
            mode,
            status: 'connected',
            roomCode,
            peerId: myId,
            playerCount: 2,
            errorMessage: null,
            inLobby: isPublic,
          });

          // Send immediate hello packet carrying nickname & spawn position so earlier players see us immediately
          this.safeSend(
            conn,
            {
              type: 'player_hello',
              state: this.cb.getLocalPlayerState(myId),
            },
            false
          );

          // Client sends local player state every 50ms (20 Hz)
          this.stopSyncLoop();
          this.syncTimer = window.setInterval(() => {
            if (this.hostConn && this.hostConn.open) {
              this.safeSend(
                this.hostConn,
                {
                  type: 'player_state',
                  state: this.cb.getLocalPlayerState(this.status.peerId),
                },
                true
              );
            }
          }, PLAYER_SYNC_INTERVAL_MS);

          done('client');
        };

        conn.on('open', activateClientSocket);
        if (conn.open) {
          activateClientSocket();
        }

        conn.on('data', (raw: unknown) => {
          if (!settled && conn.open) activateClientSocket();
          this.handleClientReceive(raw as MpPacket);
        });

        conn.on('close', () => {
          window.clearTimeout(timer);
          if (seq !== this.sessionSeq) return;
          if (this.hostConn !== conn) return;
          this.stopSyncLoop();
          this.updateStatus({
            status: 'error',
            errorMessage: 'hostDisconnected',
            playerCount: 1,
          });
          done('offline');
        });

        conn.on('error', () => {
          window.clearTimeout(timer);
          if (!settled && !conn.open) {
            if (allowStaleHostRetry) {
              this.disconnect(false);
              done('stale_host');
              return;
            }
            this.updateStatus({
              status: 'error',
              errorMessage: 'joinFailed',
            });
            done('offline');
          }
        });
      });

      peer.on('error', (err: { type?: string }) => {
        if (settled) return;
        const connOpen = Boolean(this.hostConn && this.hostConn.open);
        if (!shouldAbortPeerConnect(err?.type, connOpen)) {
          return;
        }
        window.clearTimeout(timer);
        if (allowStaleHostRetry && err?.type === 'peer-unavailable') {
          this.disconnect(false);
          done('stale_host');
          return;
        }
        const msg = err?.type === 'peer-unavailable' ? 'peerUnavailable' : 'networkError';
        this.updateStatus({
          status: 'error',
          errorMessage: msg,
        });
        done('offline');
      });
    });
  }

  private handleClientReceive(msg: MpPacket): void {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (msg.type === 'welcome') {
      const assignedId = msg.assignedId || this.status.peerId;
      const hasLobbyState = msg.inLobby !== undefined || msg.started !== undefined;
      const nextInLobby = hasLobbyState
        ? Boolean(msg.inLobby) && !msg.started
        : this.status.inLobby;
      const nextTarget: LobbySize =
        msg.targetPlayers === 3
          ? 3
          : msg.targetPlayers === 4
            ? 4
            : msg.targetPlayers === 2
              ? 2
              : this.status.lobbyTarget;
      this.updateStatus({
        peerId: assignedId,
        roomCode: msg.roomCode || this.status.roomCode,
        playerCount: Math.max(1, msg.players.length),
        inLobby: nextInLobby,
        lobbyTarget: nextTarget,
        lobbyPlayers: Array.isArray(msg.lobbyPlayers) ? msg.lobbyPlayers : this.status.lobbyPlayers,
        lobbyCounts: msg.lobbyCounts ? { ...msg.lobbyCounts } : this.status.lobbyCounts,
      });
      // Echo our state once more using the exact ID the Host tracks us under
      if (this.hostConn && this.hostConn.open) {
        this.safeSend(
          this.hostConn,
          {
            type: 'player_hello',
            state: this.cb.getLocalPlayerState(assignedId),
          },
          false
        );
      }
      this.cb.onWelcome?.(msg);
      if (this.status.mode === 'public' && msg.started === true && !nextInLobby) {
        this.cb.onMatchStart?.({
          type: 'match_start',
          roomCode: msg.roomCode || this.status.roomCode,
          targetPlayers: nextTarget,
          leaderId: '',
          players: msg.players,
        });
      }
    } else if (msg.type === 'lobby_update') {
      const nextTarget: LobbySize =
        msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : 2;
      this.updateStatus({
        inLobby: true,
        lobbyTarget: nextTarget,
        lobbyPlayers: Array.isArray(msg.players) ? msg.players : [],
        lobbyCounts: msg.counts ? { ...msg.counts } : this.status.lobbyCounts,
        playerCount: Math.max(1, Array.isArray(msg.players) ? msg.players.length : 1),
      });
    } else if (msg.type === 'match_start') {
      const nextTarget: LobbySize =
        msg.targetPlayers === 3 ? 3 : msg.targetPlayers === 4 ? 4 : 2;
      this.updateStatus({
        inLobby: false,
        roomCode: msg.roomCode || this.status.roomCode,
        lobbyTarget: nextTarget,
        playerCount: Math.max(1, msg.players.length),
        errorMessage: null,
      });
      this.cb.onPlayersSync?.(msg.players);
      this.cb.onMatchStart?.(msg);
    } else if (msg.type === 'npcs_sync') {
      this.cb.onNpcsSync?.(msg);
    } else if (msg.type === 'players_sync') {
      this.updateStatus({ playerCount: Math.max(1, msg.players.length) });
      this.cb.onPlayersSync?.(msg.players);
    } else if (msg.type === 'hit_confirmed') {
      this.cb.onHitConfirmed?.(msg);
    } else if (msg.type === 'player_damage') {
      this.cb.onPlayerDamage?.(msg);
    } else if (msg.type === 'hit') {
      if (this.status.role === 'host') {
        this.cb.onHitRequest?.(msg, msg.shooterId || '');
      }
    } else if (msg.type === 'peer_left') {
      this.cb.onPeerLeft?.(msg.peerId);
    } else if (msg.type === 'match_reset') {
      this.cb.onMatchReset?.();
    }
  }

  private collectAllPlayerStates(): PlayerNetState[] {
    return mergePlayerRoster(this.cb.getLocalPlayerState(this.status.peerId), this.clientStates);
  }

  public broadcastPlayersNow(): void {
    if (this.transport === 'ws') {
      this.pushLocalPlayerState();
      return;
    }
    if (this.status.role !== 'host') return;
    const players = this.collectAllPlayerStates();
    this.updateStatus({ playerCount: Math.max(1 + this.clientConns.size, players.length) });
    if (this.clientConns.size === 0) return;
    this.broadcast({ type: 'players_sync', players }, true);
  }

  private broadcastHostTick(): void {
    if (this.status.role !== 'host') return;
    const now = Date.now();

    // Periodically prune peers that silently disconnected without emitting 'close'
    if (now - this.lastPruneAt >= 2000) {
      this.lastPruneAt = now;
      const staleIds = findStalePeerIds(this.clientLastSeen, now, PEER_STALE_TIMEOUT_MS);
      for (const id of staleIds) {
        this.removeClientRecord(id);
      }
    }

    if (this.clientConns.size === 0) return;

    // 1. Lightweight player roster & transforms every 50ms (20 Hz)
    const players = this.collectAllPlayerStates();
    this.broadcast({ type: 'players_sync', players }, true);
    this.updateStatus({ playerCount: Math.max(1 + this.clientConns.size, players.length) });

    // 2. Larger NPC snapshot every 100ms (10 Hz) so reliable SCTP never starves player sync
    if (now - this.lastNpcBroadcastAt >= NPC_SYNC_INTERVAL_MS) {
      this.lastNpcBroadcastAt = now;
      const world = this.cb.getHostWorldState();
      this.broadcast(
        {
          type: 'npcs_sync',
          npcs: world.npcs,
          wave: world.wave,
          bluScore: world.bluScore,
          redScore: world.redScore,
          captureProgress: world.captureProgress,
          objectiveTimer: world.objectiveTimer,
        },
        true
      );
    }
  }

  public broadcast(packet: MpPacket, allowDropIfCongested = false): void {
    if (this.status.role !== 'host') return;
    if (this.transport === 'ws') {
      if (packet.type === 'players_sync' || packet.type === 'peer_left') return;
      this.sendWs(packet, allowDropIfCongested);
      return;
    }
    this.clientConns.forEach((conn) => {
      this.safeSend(conn, packet, allowDropIfCongested);
    });
  }

  public sendToHost(packet: MpPacket, allowDropIfCongested = false): void {
    if (this.transport === 'ws') {
      this.sendWs(packet, allowDropIfCongested);
      return;
    }
    if (this.status.role === 'client' && this.hostConn && this.hostConn.open) {
      this.safeSend(this.hostConn, packet, allowDropIfCongested);
    }
  }

  public sendToPeer(peerId: string, packet: MpPacket): void {
    if (this.transport === 'ws') {
      if (packet.type === 'player_damage') {
        this.sendWs({ ...packet, targetId: peerId }, false);
      } else {
        this.sendWs(packet, false);
      }
      return;
    }
    const conn = this.clientConns.get(peerId);
    if (conn) this.safeSend(conn, packet, false);
  }

  private safeSend(conn: PeerJsDataConnection, data: unknown, allowDropIfCongested: boolean): void {
    if (!conn.open) return;
    if (allowDropIfCongested && isChannelCongested(conn.dataChannel?.bufferedAmount)) {
      return;
    }
    try {
      conn.send(data);
    } catch {
      // Ignore transient send failures on closing sockets
    }
  }

  private stopSyncLoop(): void {
    if (this.syncTimer !== null) {
      window.clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
  }

  public disconnect(emitOffline = true): void {
    this.stopWsTimers();
    this.wsDesiredJoin = null;
    this.wsReconnectAttempts = 0;

    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(JSON.stringify({ type: 'leave' }));
        }
      } catch {
        // ignore
      }
      try {
        sock.close();
      } catch {
        // ignore
      }
    }

    this.transport = 'none';

    this.clientConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.clientConns.clear();
    this.clientStates.clear();
    this.clientLastSeen.clear();
    this.peerLobbyStarted = false;

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    if (emitOffline) {
      this.status = offlineMpSnapshot();
      this.cb.onStatusChange(this.getSnapshot());
    }
  }
}
