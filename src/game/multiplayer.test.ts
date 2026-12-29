import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_ROOM_ID,
  PeerMultiplayer,
  buildWsUrl,
  deriveNpcAnimState,
  findStalePeerIds,
  formatDistanceMeters,
  generatePrivateRoomCode,
  getReconnectDelayMs,
  getRemoteNameplateYOffset,
  isChannelCongested,
  lerpAngleRad,
  mergePlayerRoster,
  projectNameplateToScreen,
  roomCodeToPeerId,
  sanitizeNickname,
  shouldAbortPeerConnect,
  shouldHandlePeerDisconnect,
  validateNickname,
  type MpPacket,
  type PlayerNetState,
} from './multiplayer';
import { MultiplayerRoomManager } from './roomProtocol';
import {
  ENEMY_CORPSE_DESPAWN_SEC,
  HEALTH_REGEN_DELAY_SEC,
  HEALTH_REGEN_PER_SEC,
  WEAPON_DROP_DESPAWN_SEC,
  shouldDespawnDeadEnemy,
  stepHealthRegen,
} from './rules';
import { getTranslations, localizeMpError } from './i18n';

function makePlayer(id: string, name: string, x = 0, z = 0): PlayerNetState {
  return {
    id,
    name,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    hp: 100,
    maxHp: 100,
    crouching: false,
    sprinting: false,
    weaponId: 'm4a1x',
    firing: false,
    alive: true,
  };
}

test('sanitizeNickname preserves Azerbaijani/Unicode letters, spaces, digits and clamps length', () => {
  assert.equal(sanitizeNickname('  Qara  Qurd!@#'), 'Qara Qurd');
  assert.equal(sanitizeNickname('Əsgər_01-Şahin'), 'Əsgər_01-Şahin');
  assert.equal(sanitizeNickname('Волк 77'), 'Волк 77');
  assert.equal(sanitizeNickname('A'.repeat(40)).length, 18);
});

test('validateNickname requires at least 2 trimmed characters', () => {
  assert.deepEqual(validateNickname(''), {
    ok: false,
    value: '',
    errorKey: 'nicknameRequired',
  });
  assert.deepEqual(validateNickname('   '), {
    ok: false,
    value: '',
    errorKey: 'nicknameRequired',
  });
  assert.deepEqual(validateNickname('X'), {
    ok: false,
    value: 'X',
    errorKey: 'nicknameTooShort',
  });
  assert.deepEqual(validateNickname('  Kənan  '), {
    ok: true,
    value: 'Kənan',
  });
});

test('all languages localize nickname validation errors', () => {
  for (const lang of ['az', 'tr', 'en', 'ru'] as const) {
    const t = getTranslations(lang);
    assert.ok(t.title.nicknameLabel.length > 0);
    assert.ok(t.title.nicknamePlaceholder.length > 0);
    assert.equal(localizeMpError(lang, 'nicknameRequired'), t.mp.errors.nicknameRequired);
    assert.equal(localizeMpError(lang, 'nicknameTooShort'), t.mp.errors.nicknameTooShort);
  }
});

test('formatDistanceMeters and nameplate projection work accurately', () => {
  assert.equal(formatDistanceMeters(0), '0 m');
  assert.equal(formatDistanceMeters(14.4), '14 m');
  assert.equal(formatDistanceMeters(14.6), '15 m');
  assert.equal(formatDistanceMeters(-5), '0 m');
  assert.equal(formatDistanceMeters(22.2, 'м'), '22 м');

  assert.equal(getRemoteNameplateYOffset(false, true), 2.14);
  assert.equal(getRemoteNameplateYOffset(true, true), 1.56);
  assert.equal(getRemoteNameplateYOffset(false, false), 0.92);

  const center = projectNameplateToScreen(0, 0, 0.2, 1440, 900);
  assert.equal(center.visible, true);
  assert.equal(center.x, 720);
  assert.equal(center.y, 450);

  // Behind camera or way offscreen should be hidden
  assert.equal(projectNameplateToScreen(0, 0, 1.2, 1440, 900).visible, false);
  assert.equal(projectNameplateToScreen(0, 0, -1.2, 1440, 900).visible, false);
  assert.equal(projectNameplateToScreen(1.5, 0, 0.2, 1440, 900).visible, false);
});

test('mergePlayerRoster deduplicates host and late-joining clients', () => {
  const host = makePlayer('host-1', 'Host');
  const clients = new Map<string, PlayerNetState>([
    ['client-a', makePlayer('client-a', 'Əli', 5, 10)],
    ['client-b', makePlayer('client-b', 'Turan', -3, 12)],
    ['host-1', makePlayer('host-1', 'Spoofed')],
  ]);
  const merged = mergePlayerRoster(host, clients);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((p) => p.id === 'host-1')?.name, 'Host');
  assert.equal(merged.find((p) => p.id === 'client-a')?.name, 'Əli');
  assert.equal(merged.find((p) => p.id === 'client-b')?.name, 'Turan');
});

test('stale disconnect guard, stale peer pruning and backpressure helper', () => {
  const oldSock = { id: 'old' };
  const newSock = { id: 'new' };
  assert.equal(shouldHandlePeerDisconnect(newSock, oldSock), false);
  assert.equal(shouldHandlePeerDisconnect(newSock, newSock), true);
  assert.equal(shouldHandlePeerDisconnect(undefined, oldSock), false);

  const seen = new Map<string, number>([
    ['alive', 10000],
    ['dead', 1000],
  ]);
  assert.deepEqual(findStalePeerIds(seen, 20000, 15000), ['dead']);

  assert.equal(isChannelCongested(undefined), false);
  assert.equal(isChannelCongested(4096), false);
  assert.equal(isChannelCongested(100000), true);
});

test('room code and angle helpers stay valid', () => {
  const code = generatePrivateRoomCode(6, () => 0.25);
  assert.equal(code.length, 6);
  assert.equal(roomCodeToPeerId(''), GLOBAL_ROOM_ID);
  assert.equal(roomCodeToPeerId('a7k9m2'), 'sektor-b-room-A7K9M2');
  assert.equal(deriveNpcAnimState(false, 5, true), 'dead');
  assert.equal(deriveNpcAnimState(true, 0, true), 'attack');
  assert.equal(deriveNpcAnimState(true, 2.5, false), 'run');
  assert.equal(deriveNpcAnimState(true, 0.1, false), 'idle');
  assert.ok(Math.abs(lerpAngleRad(Math.PI - 0.1, -Math.PI + 0.1, 0.5)) > 3.0);
});

test('PeerMultiplayer host immediately pushes late joiners to earlier clients (and ignores stale close)', async () => {
  type Handler = (...args: any[]) => void;
  class FakeConn {
    peer: string;
    open: boolean;
    sent: MpPacket[] = [];
    handlers = new Map<string, Handler[]>();
    constructor(peer: string, open = true) {
      this.peer = peer;
      this.open = open;
    }
    on(event: string, cb: Handler) {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    }
    emit(event: string, ...args: any[]) {
      for (const cb of this.handlers.get(event) ?? []) cb(...args);
    }
    send(data: unknown) {
      this.sent.push(data as MpPacket);
    }
    close() {
      this.open = false;
      this.emit('close');
    }
  }

  let latestHostPeer: FakePeer | null = null;
  class FakePeer {
    id: string;
    destroyed = false;
    handlers = new Map<string, Handler[]>();
    constructor(id?: string) {
      this.id = id || 'anon';
      latestHostPeer = this;
      queueMicrotask(() => this.emit('open', this.id));
    }
    on(event: string, cb: Handler) {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    }
    emit(event: string, ...args: any[]) {
      for (const cb of this.handlers.get(event) ?? []) cb(...args);
    }
    connect() {
      return new FakeConn(GLOBAL_ROOM_ID, true);
    }
    destroy() {
      this.destroyed = true;
    }
  }

  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = {
    Peer: FakePeer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };

  const mp = new PeerMultiplayer({
    onStatusChange: () => {},
    getLocalPlayerState: (peerId) => makePlayer(peerId, 'Lider'),
    getHostWorldState: () => ({
      npcs: [],
      wave: 1,
      bluScore: 0,
      redScore: 0,
      captureProgress: 0,
      objectiveTimer: 45,
    }),
  });

  try {
    const role = await mp.joinPublicMatch();
    assert.equal(role, 'host');
    const hostPeer = latestHostPeer as FakePeer | null;
    assert.ok(hostPeer);

    // Client A joins first (simulate already-open socket race!)
    const connA = new FakeConn('client-a', true);
    hostPeer.emit('connection', connA);
    connA.emit('data', { type: 'player_hello', state: makePlayer('client-a', 'Kənan', 4, 5) });

    // Client B joins AFTER Client A
    const connB = new FakeConn('client-b', true);
    hostPeer.emit('connection', connB);
    connB.emit('data', { type: 'player_hello', state: makePlayer('client-b', 'Turan', 8, 9) });

    // Verify earlier Client A immediately received a players_sync containing BOTH Client A and newcomer Client B!
    const lastSyncToA = [...connA.sent].reverse().find((p) => p.type === 'players_sync');
    assert.ok(lastSyncToA && lastSyncToA.type === 'players_sync');
    assert.deepEqual(
      lastSyncToA.players.map((p) => p.name).sort(),
      ['Kənan', 'Lider', 'Turan'].sort()
    );

    // Verify newcomer Client B also received all 3 players
    const lastSyncToB = [...connB.sent].reverse().find((p) => p.type === 'players_sync');
    assert.ok(lastSyncToB && lastSyncToB.type === 'players_sync');
    assert.equal(lastSyncToB.players.length, 3);

    // Reconnect Client A on a new socket, then close the OLD socket — must NOT evict Client A!
    const connA2 = new FakeConn('client-a', true);
    hostPeer.emit('connection', connA2);
    connA2.emit('data', { type: 'player_hello', state: makePlayer('client-a', 'Kənan', 6, 7) });
    connA.close(); // stale socket close

    const afterStaleClose = [...connB.sent].reverse().find((p) => p.type === 'players_sync');
    assert.ok(afterStaleClose && afterStaleClose.type === 'players_sync');
    assert.equal(afterStaleClose.players.length, 3);
    assert.equal(
      connB.sent.some((p) => p.type === 'peer_left' && p.peerId === 'client-a'),
      false
    );
  } finally {
    mp.disconnect(false);
    (globalThis as any).window = prevWindow;
  }
});

test('WS url builder, exponential reconnect delay, and PeerJS error abort guard', () => {
  assert.equal(buildWsUrl('https:', 'example.com'), 'wss://example.com/ws');
  assert.equal(buildWsUrl('http:', 'localhost:3000'), 'ws://localhost:3000/ws');

  assert.equal(getReconnectDelayMs(0), 500);
  assert.equal(getReconnectDelayMs(1), 1000);
  assert.equal(getReconnectDelayMs(2), 2000);
  assert.equal(getReconnectDelayMs(3), 4000);
  assert.equal(getReconnectDelayMs(9), 4000);

  // Non-fatal signaling blip must NOT abort an in-flight connect
  assert.equal(shouldAbortPeerConnect('webrtc', false), false);
  assert.equal(shouldAbortPeerConnect('disconnected', false), false);
  // Fatal error aborts only if data channel isn't already open
  assert.equal(shouldAbortPeerConnect('peer-unavailable', false), true);
  assert.equal(shouldAbortPeerConnect('network', false), true);
  assert.equal(shouldAbortPeerConnect('peer-unavailable', true), false);
});

test('MultiplayerRoomManager syncs late joiners, promotes new leader on disconnect, deduplicates reconnects, and relays PvP', () => {
  const rm = new MultiplayerRoomManager();
  const inbox = new Map<string, Array<Record<string, unknown>>>();
  const makeSender = (id: string) => {
    inbox.set(id, []);
    return (pkt: Record<string, unknown>) => {
      inbox.get(id)?.push(pkt);
    };
  };

  // Player 1 joins public 3-player lobby -> becomes host
  const j1 = rm.joinRoom({
    clientId: 'p1',
    mode: 'public',
    targetPlayers: 3,
    reconnectKey: 'rk-1',
    playerState: makePlayer('p1', 'Rəşad', 1, 2),
    send: makeSender('p1'),
    nowMs: 1000,
  });
  assert.equal(j1.ok, true);
  if (j1.ok) {
    assert.equal(j1.role, 'host');
    assert.equal(j1.inLobby, true);
  }

  // Player 2 joins -> client (still waiting 2/3)
  const j2 = rm.joinRoom({
    clientId: 'p2',
    mode: 'public',
    targetPlayers: 3,
    reconnectKey: 'rk-2',
    playerState: makePlayer('p2', 'Murad', 4, 5),
    send: makeSender('p2'),
    nowMs: 1100,
  });
  assert.equal(j2.ok, true);
  if (j2.ok) {
    assert.equal(j2.role, 'client');
    assert.equal(j2.inLobby, true);
  }

  // Player 3 joins LATER -> 3/3 fills lobby -> match_start fires for ALL players and all 3 see each other
  const j3 = rm.joinRoom({
    clientId: 'p3',
    mode: 'public',
    targetPlayers: 3,
    reconnectKey: 'rk-3',
    playerState: makePlayer('p3', 'Orxan', 9, 8),
    send: makeSender('p3'),
    nowMs: 1200,
  });
  assert.equal(j3.ok, true);
  if (j3.ok) assert.equal(j3.started, true);
  for (const id of ['p1', 'p2', 'p3']) {
    const syncs = (inbox.get(id) ?? []).filter((m) => m.type === 'players_sync');
    const latest = syncs[syncs.length - 1];
    assert.ok(latest);
    const names = (latest.players as PlayerNetState[]).map((p) => p.name).sort();
    assert.deepEqual(names, ['Murad', 'Orxan', 'Rəşad']);
    const startMsg = (inbox.get(id) ?? []).find((m) => m.type === 'match_start');
    assert.ok(startMsg, `expected match_start for ${id}`);
  }

  // Player 3 switches network (reconnects with same reconnectKey 'rk-3' and new socket 'p3b')
  const j3b = rm.joinRoom({
    clientId: 'p3b',
    mode: 'public',
    reconnectKey: 'rk-3',
    playerState: makePlayer('p3b', 'Orxan', 10, 9),
    send: makeSender('p3b'),
    nowMs: 1300,
  });
  assert.equal(j3b.ok, true);
  assert.equal(rm.getStats().players, 3); // no ghost player!

  // Direct PvP hit from p3b -> p2 relays clamped player_damage with authoritative sender name
  rm.handlePacket('p3b', { type: 'hit', targetId: 'p2', damage: 999, weaponName: 'M4A1-X' }, 1400);
  const dmgToP2 = [...(inbox.get('p2') ?? [])].reverse().find((m) => m.type === 'player_damage');
  assert.ok(dmgToP2);
  assert.equal(dmgToP2.damage, 120);
  assert.equal(dmgToP2.fromName, 'Orxan');

  // Leader (p1) leaves -> p2 is automatically promoted to host without dropping p3b
  rm.leaveRoom('p1');
  const roleToP2 = [...(inbox.get('p2') ?? [])].reverse().find((m) => m.type === 'role_change');
  assert.ok(roleToP2);
  assert.equal(roleToP2.role, 'host');
  assert.equal(roleToP2.leaderId, 'p2');

  // New leader p2 sends npcs_sync -> relayed to p3b; stale p1 npcs_sync ignored
  rm.handlePacket(
    'p2',
    {
      type: 'npcs_sync',
      npcs: [{ id: 'n1', x: 5, y: 0, z: 6, rotY: 0, hp: 80, maxHp: 100, team: 'red', archetype: 'rifleman', state: 'run', name: 'Bot' }],
      wave: 2,
      bluScore: 1,
      redScore: 0,
      captureProgress: 0.5,
      objectiveTimer: 30,
    },
    1500
  );
  const npcToP3b = [...(inbox.get('p3b') ?? [])].reverse().find((m) => m.type === 'npcs_sync');
  assert.ok(npcToP3b);
  assert.equal(npcToP3b.wave, 2);

  // Private room invalid & missing code errors
  assert.deepEqual(
    rm.joinRoom({ clientId: 'px', mode: 'private_join', roomCode: 'A1', send: () => {} }),
    { ok: false, errorKey: 'invalidCode' }
  );
  assert.deepEqual(
    rm.joinRoom({ clientId: 'px', mode: 'private_join', roomCode: 'ZZZZ99', send: () => {} }),
    { ok: false, errorKey: 'peerUnavailable' }
  );

  // Stale pruning removes silent client and keeps room healthy
  const pruned = rm.pruneStale(30000, 10000);
  assert.equal(pruned.length, 2); // p2 & p3b both silent > 10s
  assert.equal(rm.getStats().rooms, 0);
});

test('public lobby switches between 2/3/4 queues, isolates started matches, and auto-starts when target count reached', () => {
  const rm = new MultiplayerRoomManager();
  const inbox = new Map<string, Array<Record<string, unknown>>>();
  const makeSender = (id: string) => {
    inbox.set(id, []);
    return (pkt: Record<string, unknown>) => {
      inbox.get(id)?.push(pkt);
    };
  };

  // A starts in 2-player lobby, B starts in 4-player lobby
  const a = rm.joinRoom({ clientId: 'a', mode: 'public', targetPlayers: 2, playerState: makePlayer('a', 'Əli'), send: makeSender('a') });
  const b = rm.joinRoom({ clientId: 'b', mode: 'public', targetPlayers: 4, playerState: makePlayer('b', 'Vəli'), send: makeSender('b') });
  assert.equal(a.ok && a.inLobby, true);
  assert.equal(b.ok && b.inLobby, true);
  assert.deepEqual(rm.getLobbyCounts(), { 2: 1, 3: 0, 4: 1 });

  // B switches from 4 -> 2, meeting A -> auto-starts immediately!
  assert.equal(rm.setLobbySize('b', 2), true);
  assert.deepEqual(rm.getLobbyCounts(), { 2: 0, 3: 0, 4: 0 });
  assert.ok((inbox.get('a') ?? []).some((m) => m.type === 'match_start'));
  assert.ok((inbox.get('b') ?? []).some((m) => m.type === 'match_start'));

  // C joins 2-player lobby AFTER A+B started -> gets fresh waiting room without disturbing A+B
  const c = rm.joinRoom({ clientId: 'c', mode: 'public', targetPlayers: 2, playerState: makePlayer('c', 'Həsən'), send: makeSender('c') });
  assert.equal(c.ok && c.inLobby, true);
  assert.equal(rm.getStats().rooms, 2);
  assert.deepEqual(rm.getLobbyCounts(), { 2: 1, 3: 0, 4: 0 });
});

test('stepHealthRegen waits 10s without damage then heals 5x slower (2 HP/s) up to maxHp', () => {
  assert.equal(HEALTH_REGEN_DELAY_SEC, 10);
  assert.equal(HEALTH_REGEN_PER_SEC, 2);

  // Under 10 seconds -> no healing
  const early = stepHealthRegen(55, 100, 9.2, 0.5);
  assert.equal(early.hp, 55);
  assert.equal(early.healed, false);

  // Crossing 10 seconds -> starts healing smoothly at 2 HP/s
  const healed = stepHealthRegen(55, 100, 10.0, 1.0);
  assert.equal(healed.hp, 57);
  assert.equal(healed.healed, true);

  // Clamped at maxHp
  const full = stepHealthRegen(98, 100, 12, 5);
  assert.equal(full.hp, 100);

  // Dead player never regenerates
  const dead = stepHealthRegen(0, 100, 15, 2);
  assert.equal(dead.hp, 0);
  assert.equal(dead.healed, false);
});

test('dead enemies and dropped weapons despawn after 10 seconds', () => {
  assert.equal(ENEMY_CORPSE_DESPAWN_SEC, 10);
  assert.equal(WEAPON_DROP_DESPAWN_SEC, 10);
  assert.equal(shouldDespawnDeadEnemy('red', true, 12), false);
  assert.equal(shouldDespawnDeadEnemy('red', false, 9.9), false);
  assert.equal(shouldDespawnDeadEnemy('red', false, 10.0), true);
  assert.equal(shouldDespawnDeadEnemy('blu', false, 15), false);
});

test('PeerMultiplayer PeerJS fallback opens public waiting lobby (2/3/4), syncs lobby_update, and starts when full', async () => {
  type Handler = (...args: any[]) => void;
  class FakeConn {
    peer: string;
    open: boolean;
    sent: MpPacket[] = [];
    handlers = new Map<string, Handler[]>();
    constructor(peer: string, open = true) {
      this.peer = peer;
      this.open = open;
    }
    on(event: string, cb: Handler) {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    }
    emit(event: string, ...args: any[]) {
      for (const cb of this.handlers.get(event) ?? []) cb(...args);
    }
    send(data: unknown) {
      this.sent.push(data as MpPacket);
    }
    close() {
      this.open = false;
      this.emit('close');
    }
  }

  let latestHostPeer: FakePeer | null = null;
  class FakePeer {
    id: string;
    destroyed = false;
    handlers = new Map<string, Handler[]>();
    constructor(id?: string) {
      this.id = id || 'anon';
      latestHostPeer = this;
      queueMicrotask(() => this.emit('open', this.id));
    }
    on(event: string, cb: Handler) {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    }
    emit(event: string, ...args: any[]) {
      for (const cb of this.handlers.get(event) ?? []) cb(...args);
    }
    connect() {
      return new FakeConn(GLOBAL_ROOM_ID, true);
    }
    destroy() {
      this.destroyed = true;
    }
  }

  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = {
    Peer: FakePeer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };

  let startedCount = 0;
  const mp = new PeerMultiplayer({
    onStatusChange: () => {},
    getLocalPlayerState: (peerId) => makePlayer(peerId, 'Lider'),
    getHostWorldState: () => ({
      npcs: [],
      wave: 1,
      bluScore: 0,
      redScore: 0,
      captureProgress: 0,
      objectiveTimer: 45,
    }),
    onMatchStart: () => {
      startedCount += 1;
    },
  });

  try {
    const role = await mp.joinPublicMatch(3);
    assert.equal(role, 'host');
    const hostSnap = mp.getSnapshot();
    assert.equal(hostSnap.inLobby, true);
    assert.equal(hostSnap.lobbyTarget, 3);
    assert.equal(hostSnap.lobbyPlayers.length, 1);
    assert.equal(hostSnap.lobbyCounts[3], 1);
    assert.equal(startedCount, 0);

    const hostPeer = latestHostPeer as FakePeer | null;
    assert.ok(hostPeer);
    const connA = new FakeConn('client-a', true);
    hostPeer.emit('connection', connA);
    connA.emit('data', { type: 'player_hello', state: makePlayer('client-a', 'Əli', 2, 3) });

    const waitingSnap = mp.getSnapshot();
    assert.equal(waitingSnap.inLobby, true);
    assert.equal(waitingSnap.lobbyPlayers.length, 2);
    assert.deepEqual(
      waitingSnap.lobbyPlayers.map((p) => p.name).sort(),
      ['Lider', 'Əli'].sort()
    );
    assert.equal(startedCount, 0);
    assert.ok(connA.sent.some((p) => p.type === 'lobby_update'));

    // Switching queue 3 -> 2 while 2 players are already waiting starts the match immediately
    mp.setPublicLobbySize(2);
    assert.equal(mp.getSnapshot().inLobby, false);
    assert.equal(startedCount, 1);
    assert.ok(connA.sent.some((p) => p.type === 'match_start'));
  } finally {
    mp.disconnect(false);
    (globalThis as any).window = prevWindow;
  }
});

