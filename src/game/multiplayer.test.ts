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

  // Player 1 joins public lobby -> becomes host
  const j1 = rm.joinRoom({
    clientId: 'p1',
    mode: 'public',
    reconnectKey: 'rk-1',
    playerState: makePlayer('p1', 'Rəşad', 1, 2),
    send: makeSender('p1'),
    nowMs: 1000,
  });
  assert.equal(j1.ok, true);
  if (j1.ok) assert.equal(j1.role, 'host');

  // Player 2 joins -> client
  const j2 = rm.joinRoom({
    clientId: 'p2',
    mode: 'public',
    reconnectKey: 'rk-2',
    playerState: makePlayer('p2', 'Murad', 4, 5),
    send: makeSender('p2'),
    nowMs: 1100,
  });
  assert.equal(j2.ok, true);
  if (j2.ok) assert.equal(j2.role, 'client');

  // Player 3 joins LATER -> Player 1 & Player 2 must BOTH see Player 3 immediately
  const j3 = rm.joinRoom({
    clientId: 'p3',
    mode: 'public',
    reconnectKey: 'rk-3',
    playerState: makePlayer('p3', 'Orxan', 9, 8),
    send: makeSender('p3'),
    nowMs: 1200,
  });
  assert.equal(j3.ok, true);
  for (const id of ['p1', 'p2', 'p3']) {
    const syncs = (inbox.get(id) ?? []).filter((m) => m.type === 'players_sync');
    const latest = syncs[syncs.length - 1];
    assert.ok(latest);
    const names = (latest.players as PlayerNetState[]).map((p) => p.name).sort();
    assert.deepEqual(names, ['Murad', 'Orxan', 'Rəşad']);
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
