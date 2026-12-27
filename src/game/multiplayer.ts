/**
 * Single-file serverless P2P multiplayer engine powered by PeerJS (CDN 1.5.2).
 *
 * Implements:
 * - Smart Public Quick Match (`GLOBAL_ROOM_ID`): tries Host first, falls back to Client on `unavailable-id`.
 * - Private Host: generates short 6-character code and exposes copyable ID.
 * - Private Join: joins friend's private room by short code.
 * - Host-Authoritative NPC Sync: Host broadcasts all NPCs every 50ms (`idle | run | attack | dead`).
 * - Hit/Damage Validation: Clients send `{ type: 'hit', targetId, damage }`, Host deducts HP and broadcasts.
 */

export const GLOBAL_ROOM_ID = 'fps-game-public-lobby-v1';
export const PRIVATE_ROOM_PREFIX = 'sektor-b-room-';
export const PEERJS_CDN_URL = 'https://unpkg.com/peerjs@1.5.2/dist/peerjs.min.js';
export const SYNC_INTERVAL_MS = 50;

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

export interface MpSnapshot {
  active: boolean;
  role: MpRole;
  mode: MpMode;
  status: MpConnStatus;
  roomCode: string;
  peerId: string;
  playerCount: number;
  errorMessage: string | null;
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
    };

// Minimal PeerJS 1.5.2 global ambient types (no npm package required)
interface PeerJsDataConnection {
  peer: string;
  open: boolean;
  send: (data: unknown) => void;
  close: () => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
}

interface PeerJsInstance {
  id: string;
  destroyed: boolean;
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

// --- Pure testable multiplayer math & room helpers ---

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
  };
}

let peerLoadPromise: Promise<PeerJsCtor> | null = null;

/**
 * Guarantee PeerJS 1.5.2 constructor is available from the requested CDN script.
 */
function ensurePeerJsLoaded(): Promise<PeerJsCtor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Brauzer mühiti tapılmadı'));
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
        reject(new Error('PeerJS CDN yüklənmədi'));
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
        reject(new Error('PeerJS CDN yüklənə bilmədi'));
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
}

export class PeerMultiplayer {
  private cb: PeerMultiplayerCallbacks;
  private peer: PeerJsInstance | null = null;
  private hostConn: PeerJsDataConnection | null = null;
  private clientConns = new Map<string, PeerJsDataConnection>();
  private clientStates = new Map<string, PlayerNetState>();
  private syncTimer: number | null = null;
  private status: MpSnapshot = offlineMpSnapshot();
  private sessionSeq = 0;

  constructor(callbacks: PeerMultiplayerCallbacks) {
    this.cb = callbacks;
  }

  public getSnapshot(): MpSnapshot {
    return { ...this.status };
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

  private updateStatus(patch: Partial<MpSnapshot>): void {
    this.status = { ...this.status, ...patch };
    this.cb.onStatusChange(this.getSnapshot());
  }

  /**
   * Public/Quick Match:
   * Try creating `new Peer(GLOBAL_ROOM_ID)` to become Host.
   * If `unavailable-id` fires, spin up an anonymous Peer and connect as Client.
   */
  public async joinPublicMatch(): Promise<MpRole> {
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
    });

    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return 'offline';
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Bağlantı xətası',
      });
      return 'offline';
    }
    if (seq !== this.sessionSeq) return 'offline';

    // 1. Try claiming fixed GLOBAL_ROOM_ID as Host
    const hostOk = await new Promise<'host' | 'taken' | 'error'>((resolve) => {
      let settled = false;
      const done = (res: 'host' | 'taken' | 'error') => {
        if (!settled) {
          settled = true;
          resolve(res);
        }
      };

      const peer = new PeerCtor(GLOBAL_ROOM_ID, { debug: 0 });
      this.peer = peer;

      const timer = window.setTimeout(() => done('error'), 8000);

      peer.on('open', (id: string) => {
        if (seq !== this.sessionSeq) {
          peer.destroy();
          done('error');
          return;
        }
        window.clearTimeout(timer);
        this.becomeHost(id, 'ÜMUMİ', 'public');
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

    if (seq !== this.sessionSeq) return 'offline';
    if (hostOk === 'host') return 'host';

    if (hostOk === 'taken') {
      // 2. Room already exists -> join as anonymous Client connecting to GLOBAL_ROOM_ID!
      return this.connectAsClient(PeerCtor, GLOBAL_ROOM_ID, 'ÜMUMİ', 'public', seq);
    }

    this.updateStatus({
      status: 'error',
      errorMessage: 'Ümumi otağa qoşulmaq mümkün olmadı',
    });
    return 'offline';
  }

  /**
   * Private Host: generate short 6-character code and listen for friends.
   */
  public async hostPrivateRoom(): Promise<{ role: MpRole; roomCode: string }> {
    const seq = ++this.sessionSeq;
    this.disconnect(false);
    const code = generatePrivateRoomCode(6);
    this.updateStatus({
      active: true,
      mode: 'private_host',
      role: 'offline',
      status: 'connecting',
      roomCode: code,
      peerId: '',
      playerCount: 1,
      errorMessage: null,
    });

    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Bağlantı xətası',
      });
      return { role: 'offline', roomCode: '' };
    }
    if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };

    const targetId = roomCodeToPeerId(code);
    const ok = await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (v: boolean) => {
        if (!settled) {
          settled = true;
          resolve(v);
        }
      };
      const peer = new PeerCtor(targetId, { debug: 0 });
      this.peer = peer;
      const timer = window.setTimeout(() => done(false), 9000);

      peer.on('open', (id: string) => {
        window.clearTimeout(timer);
        if (seq !== this.sessionSeq) {
          peer.destroy();
          done(false);
          return;
        }
        this.becomeHost(id, code, 'private_host');
        done(true);
      });

      peer.on('error', () => {
        window.clearTimeout(timer);
        if (!settled) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          done(false);
        }
      });
    });

    if (seq !== this.sessionSeq) return { role: 'offline', roomCode: '' };
    if (!ok) {
      this.updateStatus({
        status: 'error',
        errorMessage: 'Özəl otaq yaradılmadı. Yenidən cəhd edin.',
      });
      return { role: 'offline', roomCode: '' };
    }
    return { role: 'host', roomCode: code };
  }

  /**
   * Private Join: connect as Client to a friend's short code.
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
        errorMessage: 'Düzgün otaq kodu daxil edin (məs: A7K9M2)',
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

    let PeerCtor: PeerJsCtor;
    try {
      PeerCtor = await ensurePeerJsLoaded();
    } catch (err) {
      if (seq !== this.sessionSeq) return 'offline';
      this.updateStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Bağlantı xətası',
      });
      return 'offline';
    }
    if (seq !== this.sessionSeq) return 'offline';

    const targetId = roomCodeToPeerId(cleanCode);
    return this.connectAsClient(PeerCtor, targetId, cleanCode, 'private_join', seq);
  }

  private becomeHost(id: string, roomCode: string, mode: MpMode): void {
    const peer = this.peer;
    if (!peer) return;

    this.updateStatus({
      active: true,
      role: 'host',
      mode,
      status: 'connected',
      roomCode,
      peerId: id,
      playerCount: 1,
      errorMessage: null,
    });

    peer.on('connection', (conn: PeerJsDataConnection) => {
      this.registerClientConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.status.role === 'host') {
        this.updateStatus({ errorMessage: 'Siqnal serveri ilə əlaqə kəsildi' });
      }
    });

    // Authoritative 50ms (20 Hz) world state broadcast loop
    this.stopSyncLoop();
    this.syncTimer = window.setInterval(() => {
      this.broadcastHostTick();
    }, SYNC_INTERVAL_MS);
  }

  private registerClientConnection(conn: PeerJsDataConnection): void {
    conn.on('open', () => {
      this.clientConns.set(conn.peer, conn);
      this.updateStatus({ playerCount: 1 + this.clientConns.size });

      // Send full initial world snapshot so new client syncs instantly
      const world = this.cb.getHostWorldState();
      const players = this.collectAllPlayerStates();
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
      };
      this.safeSend(conn, welcome);
    });

    conn.on('data', (raw: unknown) => {
      const msg = raw as MpPacket;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      if (msg.type === 'player_state') {
        this.clientStates.set(conn.peer, { ...msg.state, id: conn.peer });
      } else if (msg.type === 'hit') {
        this.cb.onHitRequest?.(msg, conn.peer);
      }
    });

    const handleClose = () => {
      this.clientConns.delete(conn.peer);
      this.clientStates.delete(conn.peer);
      this.updateStatus({ playerCount: 1 + this.clientConns.size });
      this.broadcast({ type: 'peer_left', peerId: conn.peer });
      this.cb.onPeerLeft?.(conn.peer);
    };
    conn.on('close', handleClose);
    conn.on('error', handleClose);
  }

  private connectAsClient(
    PeerCtor: PeerJsCtor,
    hostPeerId: string,
    roomCode: string,
    mode: MpMode,
    seq: number
  ): Promise<MpRole> {
    return new Promise<MpRole>((resolve) => {
      let settled = false;
      const done = (r: MpRole) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };

      const peer = new PeerCtor(undefined, { debug: 0 });
      this.peer = peer;
      const timer = window.setTimeout(() => {
        if (!settled) {
          this.updateStatus({
            status: 'error',
            errorMessage: 'Otaq tapılmadı və ya cavab vermir',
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

        conn.on('open', () => {
          window.clearTimeout(timer);
          if (seq !== this.sessionSeq) {
            done('offline');
            return;
          }
          this.updateStatus({
            active: true,
            role: 'client',
            mode,
            status: 'connected',
            roomCode,
            peerId: myId,
            playerCount: 2,
            errorMessage: null,
          });

          // Client sends local player state every 50ms (20 Hz)
          this.stopSyncLoop();
          this.syncTimer = window.setInterval(() => {
            if (this.hostConn && this.hostConn.open) {
              this.safeSend(this.hostConn, {
                type: 'player_state',
                state: this.cb.getLocalPlayerState(this.status.peerId),
              });
            }
          }, SYNC_INTERVAL_MS);

          done('client');
        });

        conn.on('data', (raw: unknown) => {
          this.handleClientReceive(raw as MpPacket);
        });

        conn.on('close', () => {
          window.clearTimeout(timer);
          if (seq !== this.sessionSeq) return;
          this.stopSyncLoop();
          this.updateStatus({
            status: 'error',
            errorMessage: 'Host bağlantısı kəsildi',
            playerCount: 1,
          });
          done('offline');
        });

        conn.on('error', () => {
          window.clearTimeout(timer);
          if (!settled) {
            this.updateStatus({
              status: 'error',
              errorMessage: 'Otağa qoşulmaq mümkün olmadı',
            });
            done('offline');
          }
        });
      });

      peer.on('error', (err: { type?: string }) => {
        window.clearTimeout(timer);
        if (!settled) {
          const msg =
            err?.type === 'peer-unavailable'
              ? 'Bu kodla aktiv otaq tapılmadı'
              : 'Şəbəkə bağlantısı xətası';
          this.updateStatus({
            status: 'error',
            errorMessage: msg,
          });
          done('offline');
        }
      });
    });
  }

  private handleClientReceive(msg: MpPacket): void {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (msg.type === 'welcome') {
      this.updateStatus({
        roomCode: msg.roomCode || this.status.roomCode,
        playerCount: Math.max(1, msg.players.length),
      });
      this.cb.onWelcome?.(msg);
    } else if (msg.type === 'npcs_sync') {
      this.cb.onNpcsSync?.(msg);
    } else if (msg.type === 'players_sync') {
      this.updateStatus({ playerCount: Math.max(1, msg.players.length) });
      this.cb.onPlayersSync?.(msg.players);
    } else if (msg.type === 'hit_confirmed') {
      this.cb.onHitConfirmed?.(msg);
    } else if (msg.type === 'player_damage') {
      this.cb.onPlayerDamage?.(msg);
    } else if (msg.type === 'peer_left') {
      this.cb.onPeerLeft?.(msg.peerId);
    } else if (msg.type === 'match_reset') {
      this.cb.onMatchReset?.();
    }
  }

  private collectAllPlayerStates(): PlayerNetState[] {
    const out: PlayerNetState[] = [this.cb.getLocalPlayerState(this.status.peerId)];
    this.clientStates.forEach((st) => {
      out.push(st);
    });
    return out;
  }

  private broadcastHostTick(): void {
    if (this.status.role !== 'host' || this.clientConns.size === 0) return;
    const world = this.cb.getHostWorldState();
    this.broadcast({
      type: 'npcs_sync',
      npcs: world.npcs,
      wave: world.wave,
      bluScore: world.bluScore,
      redScore: world.redScore,
      captureProgress: world.captureProgress,
      objectiveTimer: world.objectiveTimer,
    });
    const players = this.collectAllPlayerStates();
    this.broadcast({
      type: 'players_sync',
      players,
    });
    this.updateStatus({ playerCount: players.length });
  }

  public broadcast(packet: MpPacket): void {
    if (this.status.role !== 'host') return;
    this.clientConns.forEach((conn) => {
      this.safeSend(conn, packet);
    });
  }

  public sendToHost(packet: MpPacket): void {
    if (this.status.role === 'client' && this.hostConn && this.hostConn.open) {
      this.safeSend(this.hostConn, packet);
    }
  }

  public sendToPeer(peerId: string, packet: MpPacket): void {
    const conn = this.clientConns.get(peerId);
    if (conn) this.safeSend(conn, packet);
  }

  private safeSend(conn: PeerJsDataConnection, data: unknown): void {
    if (!conn.open) return;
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
    this.stopSyncLoop();
    this.clientConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.clientConns.clear();
    this.clientStates.clear();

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
