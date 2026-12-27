import type { MpSnapshot } from './multiplayer';

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'victory' | 'defeat' | null;

export type WeaponId = 'm4a1x' | 'm870' | 'g18';

export type EnemyArchetype = 'rifleman' | 'rusher' | 'heavy';

export type Team = 'blu' | 'red';

export type SectorId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export type SectorOwner = 'blu' | 'neutral' | 'red';

export interface SectorHudState {
  id: SectorId;
  name: string;
  x: number;
  z: number;
  radius: number;
  owner: SectorOwner;
  progress: number; // -1 (Hostile Red) to +1 (Friendly Blue)
  contested: boolean;
}

export interface WalkableSurface {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y0: number; // height at min edge of rampAxis (or slab height)
  y1: number; // height at max edge of rampAxis (or slab height)
  rampAxis: 'none' | 'x' | 'z';
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  label: string;
  fireMode: 'auto' | 'pump' | 'semi';
  damage: number;
  headshotMultiplier: number;
  rpm: number;
  magSize: number;
  reserveStart: number;
  reloadTime: number;
  pellets: number;
  hipSpread: number;
  adsSpread: number;
  moveSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilKickZ: number;
  recoilRecover: number;
  adsFov: number;
  range: number;
  penetrationLabel: string;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  m4a1x: {
    id: 'm4a1x',
    name: 'M4A1-X',
    label: 'Avtomat',
    fireMode: 'auto',
    damage: 28,
    headshotMultiplier: 2.35,
    rpm: 680,
    magSize: 30,
    reserveStart: 120,
    reloadTime: 1.85,
    pellets: 1,
    hipSpread: 0.022,
    adsSpread: 0.0028,
    moveSpread: 0.018,
    recoilPitch: 0.016,
    recoilYaw: 0.007,
    recoilKickZ: 0.055,
    recoilRecover: 10.5,
    adsFov: 44,
    range: 120,
    penetrationLabel: '5.56 NATO',
  },
  m870: {
    id: 'm870',
    name: 'M870',
    label: 'Pompalı',
    fireMode: 'pump',
    damage: 19,
    headshotMultiplier: 1.75,
    rpm: 82,
    magSize: 8,
    reserveStart: 32,
    reloadTime: 2.15,
    pellets: 8,
    hipSpread: 0.075,
    adsSpread: 0.044,
    moveSpread: 0.02,
    recoilPitch: 0.052,
    recoilYaw: 0.018,
    recoilKickZ: 0.11,
    recoilRecover: 6.5,
    adsFov: 56,
    range: 42,
    penetrationLabel: '12 Gauge',
  },
  g18: {
    id: 'g18',
    name: 'G18',
    label: 'Avtomat Tapança',
    fireMode: 'auto',
    damage: 21,
    headshotMultiplier: 2.15,
    rpm: 860,
    magSize: 20,
    reserveStart: 80,
    reloadTime: 1.45,
    pellets: 1,
    hipSpread: 0.022,
    adsSpread: 0.0045,
    moveSpread: 0.015,
    recoilPitch: 0.018,
    recoilYaw: 0.011,
    recoilKickZ: 0.042,
    recoilRecover: 14.0,
    adsFov: 54,
    range: 65,
    penetrationLabel: '9x19 mm Auto',
  },
};

export interface RectCollider {
  id: string;
  x: number; // center X
  z: number; // center Z
  w: number; // full width X
  d: number; // full depth Z
  h: number; // height Y (used for cover / LOS)
  baseY?: number; // optional floor/elevation Y in world space (defaults to terrain height)
  kind:
    | 'building'
    | 'sandbag'
    | 'car'
    | 'barrier'
    | 'crate'
    | 'rubble'
    | 'container'
    | 'watchtower'
    | 'truck'
    | 'bunker'
    | 'warehouse';
  rotY?: number;
  variant?: 'olive' | 'rust' | 'slate' | 'desert';
  buildingId?: string;
  roomId?: string;
}

export interface MinimapActor {
  x: number;
  z: number;
  team: Team;
  alive: boolean;
  archetype?: EnemyArchetype;
  firing?: boolean;
  isRemotePlayer?: boolean;
}

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  team: Team;
  time: number;
}

export type SurfaceType = 'asphalt' | 'concrete' | 'water';

export type HapticEventKind =
  | 'fire_m4a1x'
  | 'fire_m870'
  | 'fire_g18'
  | 'dry_fire'
  | 'reload_start'
  | 'reload_mag'
  | 'reload_bolt'
  | 'weapon_switch'
  | 'ads_in'
  | 'ads_out'
  | 'hit'
  | 'kill'
  | 'headshot'
  | 'grenade_throw'
  | 'grenade_bounce'
  | 'explosion'
  | 'player_hurt'
  | 'armor_break'
  | 'footstep_walk'
  | 'footstep_sprint'
  | 'jump'
  | 'land'
  | 'bullet_whiz';

export interface HudSnapshot {
  state: GameState;
  outcome: GameOutcome;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  crouching: boolean;
  sprinting: boolean;
  ads: boolean;
  weaponId: WeaponId;
  weaponName: string;
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  suppressed?: boolean;
  hasBayonet?: boolean;
  grenades: number;
  bluScore: number;
  redScore: number;
  targetScore: number;
  objectiveTimer: number;
  captureProgress: number; // -1 (RED) to +1 (BLU)
  playerInZone: boolean;
  wave: number;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  score: number;
  bestScore: number;
  elapsed: number;
  headingDeg: number; // 0 = North (-Z)
  crosshairSpread: number; // px offset
  hitMarker: 'none' | 'hit' | 'kill' | 'headshot';
  hitMarkerAlpha: number;
  damageFlash: number;
  lowHpVignette: number;
  pointerLocked: boolean;
  muted: boolean;
  hapticsEnabled: boolean;
  gamepadConnected: boolean;
  hapticPulse: number; // 0..1 decaying tactile impulse for keyboard/desktop visual recoil feedback
  hapticKind: 'none' | 'fire' | 'heavy' | 'hit' | 'hurt' | 'step' | 'whiz';
  surfaceType: SurfaceType;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapActors: MinimapActor[];
  killFeed: KillFeedItem[];
  damageDirAngle: number | null; // relative angle in radians for hit direction indicator
  damageDirAlpha: number;
  objectiveLabel: string;
  enemyWaveRemaining: number;
  interactHint: string | null;
  sectors: SectorHudState[];
  activeSectorId: SectorId | null;
  mp: MpSnapshot;
  fps: number;
  frameMs: number;
  shadowsEnabled: boolean;
  perfMode: 'auto' | 'high' | 'medium' | 'low';
  perfTier: 'high' | 'medium' | 'low';
  perfBenchmarking: boolean;
  perfLastAvgFps: number;
  perfLastAvgFrameMs: number;
  activeRooms?: number;
  totalRooms?: number;
}

export interface RunStats {
  outcome: GameOutcome;
  score: number;
  bestScore: number;
  kills: number;
  headshots: number;
  accuracy: number;
  bluScore: number;
  redScore: number;
  elapsed: number;
  wave: number;
}

// 500m x 500m playable operational zone (surrounded by continuous 920m mountain perimeter)
export const WORLD_BOUNDS = {
  minX: -248,
  maxX: 248,
  minZ: -248,
  maxZ: 248,
};

export const OBJECTIVE_B = {
  x: 0,
  z: -8,
  radius: 6.2,
};

// Single source of truth for arena geometry, physics collision, LOS, and minimap!
export const ARENA_COLLIDERS: RectCollider[] = [
  // === EXTERIOR FLANKING MILITARY COMPLEXES BORDERING CENTRAL OPERATIONS HQ ===
  { id: 'bldg-l4', x: -24.0, z: -44, w: 9.0, d: 12, h: 15, kind: 'building' },
  { id: 'bldg-r4', x: 24.0, z: -44, w: 9.0, d: 12, h: 14, kind: 'building' },

  // Outer perimeter military outposts framing West/East approach avenues
  { id: 'bldg-l5', x: -46.0, z: 12, w: 9.5, d: 14, h: 10.5, kind: 'building' },
  { id: 'bldg-l6', x: -46.0, z: -18, w: 10.0, d: 16, h: 11.5, kind: 'building' },
  { id: 'bldg-r5', x: 46.0, z: 8, w: 9.5, d: 15, h: 11.0, kind: 'building' },
  { id: 'bldg-r6', x: 46.0, z: -22, w: 9.0, d: 16, h: 12.0, kind: 'building' },

  // Operations Complex South Breach Courtyard Cover (outside the main HQ, Depot, and Hangar entrances at z = +10)
  { id: 'sb-fl', x: -5.4, z: 13.5, w: 4.8, d: 1.35, h: 1.15, kind: 'sandbag' },
  { id: 'sb-mr', x: 5.4, z: 13.5, w: 4.8, d: 1.35, h: 1.15, kind: 'sandbag' },
  { id: 'car-fl', x: -9.8, z: 19.2, w: 2.3, d: 4.8, h: 1.48, kind: 'car', rotY: 0.25 },
  { id: 'barrier-fr', x: 9.8, z: 15.6, w: 3.4, d: 1.15, h: 1.25, kind: 'barrier' },
  { id: 'crate-fr', x: 11.2, z: 18.2, w: 2.0, d: 2.2, h: 1.2, kind: 'crate' },

  // West/East perimeter guard bunkers flanking the expanded Depot & Hangar wings + interior Atrium cover
  { id: 'bunk-wl', x: -31.8, z: 3.6, w: 2.2, d: 7.4, h: 3.0, kind: 'bunker' },
  { id: 'bunk-er', x: 31.8, z: 3.6, w: 2.2, d: 7.4, h: 3.0, kind: 'bunker' },
  { id: 'sb-br', x: 4.2, z: -8.6, w: 2.8, d: 1.15, h: 1.15, kind: 'sandbag' },

  // === SOUTH STAGING CHECKPOINT (open flanks toward wider 500m map) ===
  { id: 'chk-truck-s', x: 10.5, z: 38.0, w: 2.8, d: 7.2, h: 3.1, kind: 'truck', rotY: -0.18, variant: 'olive' },
  { id: 'chk-tower-sw', x: -13.5, z: 42.0, w: 3.8, d: 3.8, h: 8.5, kind: 'watchtower' },
  { id: 'chk-bunk-s1', x: -9.8, z: 34.0, w: 5.5, d: 1.6, h: 2.2, kind: 'bunker' },
  { id: 'chk-bunk-s2', x: 11.2, z: 48.0, w: 5.2, d: 1.6, h: 2.2, kind: 'bunker' },
  { id: 'chk-cnt-s1', x: -16.5, z: 58.0, w: 2.6, d: 6.2, h: 2.7, kind: 'container', variant: 'olive' },
  { id: 'chk-cnt-s2', x: 14.5, z: 62.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'desert' },
  { id: 'chk-sb-s', x: -2.4, z: 52.0, w: 5.2, d: 1.35, h: 1.18, kind: 'sandbag' },

  // === NORTH HIGHWAY OUTPOST & INDUSTRIAL WAREHOUSE YARD ===
  { id: 'wh-n1', x: -26.0, z: -112.0, w: 22.0, d: 15.0, h: 9.2, kind: 'warehouse' },
  { id: 'wh-n2', x: 30.0, z: -118.0, w: 20.0, d: 14.0, h: 8.8, kind: 'warehouse' },
  { id: 'cnt-n1', x: -12.0, z: -86.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'rust' },
  { id: 'cnt-n2', x: 11.5, z: -82.0, w: 2.6, d: 6.2, h: 2.7, kind: 'container', variant: 'slate' },
  { id: 'cnt-n3', x: -4.0, z: -102.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'olive' },
  { id: 'cnt-n4', x: 16.0, z: -98.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'rust' },
  { id: 'cnt-n5', x: 42.0, z: -95.0, w: 2.6, d: 6.2, h: 2.7, kind: 'container', variant: 'slate' },
  { id: 'cnt-n6', x: -42.0, z: -96.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'desert' },
  { id: 'trk-n1', x: 6.2, z: -126.0, w: 2.8, d: 7.2, h: 3.1, kind: 'truck', rotY: 0.45, variant: 'desert' },
  { id: 'twr-n1', x: 0.0, z: -146.0, w: 4.0, d: 4.0, h: 9.0, kind: 'watchtower' },
  { id: 'bnk-n1', x: -9.5, z: -138.0, w: 6.0, d: 1.6, h: 2.2, kind: 'bunker' },
  { id: 'bnk-n2', x: 9.5, z: -138.0, w: 6.0, d: 1.6, h: 2.2, kind: 'bunker' },
  { id: 'car-n2', x: -5.2, z: -64.0, w: 2.3, d: 4.7, h: 1.45, kind: 'car', rotY: 0.72 },
  { id: 'bar-n1', x: 6.2, z: -68.0, w: 4.5, d: 1.2, h: 1.25, kind: 'barrier' },

  // === WEST FORWARD OPERATING BASE (FOB) ===
  { id: 'fob-bnk-w1', x: -88.0, z: -16.0, w: 12.0, d: 1.8, h: 2.4, kind: 'bunker' },
  { id: 'fob-bnk-w2', x: -116.0, z: -16.0, w: 12.0, d: 1.8, h: 2.4, kind: 'bunker' },
  { id: 'fob-bnk-w3', x: -122.0, z: 6.0, w: 1.8, d: 16.0, h: 2.4, kind: 'bunker' },
  { id: 'fob-bnk-w4', x: -82.0, z: 6.0, w: 1.8, d: 14.0, h: 2.4, kind: 'bunker' },
  { id: 'fob-twr-1', x: -86.0, z: -22.0, w: 3.8, d: 3.8, h: 8.8, kind: 'watchtower' },
  { id: 'fob-twr-2', x: -118.0, z: 22.0, w: 3.8, d: 3.8, h: 8.8, kind: 'watchtower' },
  { id: 'fob-cnt-1', x: -96.0, z: 2.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'olive' },
  { id: 'fob-cnt-2', x: -108.0, z: 4.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'desert' },
  { id: 'fob-cnt-3', x: -102.0, z: 16.0, w: 2.6, d: 6.2, h: 2.7, kind: 'container', variant: 'olive' },
  { id: 'fob-trk-1', x: -94.0, z: 18.0, w: 2.8, d: 7.2, h: 3.1, kind: 'truck', rotY: 1.35, variant: 'olive' },
  { id: 'fob-sb-1', x: -72.0, z: -4.0, w: 1.4, d: 5.5, h: 1.18, kind: 'sandbag' },
  { id: 'fob-cr-1', x: -102.0, z: -4.0, w: 2.4, d: 2.4, h: 1.3, kind: 'crate' },

  // === EAST HILLTOP OUTPOST & RADAR OVERLOOK ===
  { id: 'east-bnk-1', x: 96.0, z: -30.0, w: 10.0, d: 1.8, h: 2.4, kind: 'bunker' },
  { id: 'east-bnk-2', x: 118.0, z: -30.0, w: 10.0, d: 1.8, h: 2.4, kind: 'bunker' },
  { id: 'east-twr-1', x: 108.0, z: -18.0, w: 4.2, d: 4.2, h: 9.8, kind: 'watchtower' },
  { id: 'east-cnt-1', x: 94.0, z: -14.0, w: 2.6, d: 6.2, h: 2.7, kind: 'container', variant: 'slate' },
  { id: 'east-cnt-2', x: 119.0, z: -12.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'rust' },
  { id: 'east-trk-1', x: 104.0, z: -4.0, w: 2.8, d: 7.2, h: 3.1, kind: 'truck', rotY: -1.1, variant: 'desert' },
  { id: 'east-sb-1', x: 84.0, z: -20.0, w: 1.4, d: 5.2, h: 1.18, kind: 'sandbag' },
  { id: 'east-cr-1', x: 112.0, z: -26.0, w: 2.4, d: 2.4, h: 1.3, kind: 'crate' },

  // === OUTER ROAD CHECKPOINTS & RECON POSTS ===
  { id: 'out-se-cnt', x: 76.0, z: 78.0, w: 6.2, d: 2.6, h: 2.7, kind: 'container', variant: 'desert' },
  { id: 'out-se-sb', x: 70.0, z: 74.0, w: 5.0, d: 1.35, h: 1.18, kind: 'sandbag' },
  { id: 'out-nw-bldg', x: -112.0, z: -118.0, w: 11.0, d: 14.0, h: 9.5, kind: 'building' },
  { id: 'out-ne-bldg', x: 122.0, z: -116.0, w: 12.0, d: 13.0, h: 10.0, kind: 'building' },
  { id: 'out-sw-bldg', x: -94.0, z: 104.0, w: 11.0, d: 13.0, h: 9.0, kind: 'building' },
  { id: 'out-s-bar', x: 0.0, z: 102.0, w: 4.6, d: 1.25, h: 1.25, kind: 'barrier' },
  { id: 'out-s-car', x: -6.5, z: 116.0, w: 2.3, d: 4.7, h: 1.45, kind: 'car', rotY: 0.28 },
];

// Active burning fire spots (courtyard wrecks & exterior compound perimeter — never inside rooms)
export const FIRE_SPOTS: Array<{ x: number; y: number; z: number; scale: number; light: boolean }> = [
  { x: -9.8, y: 0.9, z: 19.2, scale: 1.35, light: true }, // burning courtyard car outside HQ gate
  { x: 31.2, y: 1.2, z: 12.5, scale: 1.15, light: true }, // East Hangar courtyard brazier
  { x: -32.8, y: 1.4, z: -14.5, scale: 1.45, light: true }, // West Depot exterior alley blaze
  { x: 32.8, y: 1.2, z: -22.5, scale: 1.25, light: true }, // East Hangar exterior alley blaze
  { x: -5.2, y: 0.9, z: -64.0, scale: 1.3, light: true }, // north highway wreck
  { x: -21.0, y: 1.2, z: -104.0, scale: 1.6, light: false }, // industrial warehouse fire
  { x: 102.0, y: 1.0, z: -16.0, scale: 1.25, light: false }, // hilltop outpost smoke beacon
  { x: -94.0, y: 1.0, z: 12.0, scale: 1.2, light: false }, // FOB smoke barrel
];

// Single source of truth for street water puddles (visual Fresnel shaders + wet 3D footsteps)
export const PUDDLE_ZONES: Array<{ x: number; z: number; sx: number; sz: number; rot: number }> = [
  { x: 2.2, z: 15.8, sx: 4.2, sz: 3.0, rot: 0.4 },
  { x: -3.2, z: 22.6, sx: 4.8, sz: 3.3, rot: -0.5 },
  { x: 33.4, z: -4.0, sx: 4.2, sz: 2.8, rot: 0.3 },
  { x: -33.8, z: -16.8, sx: 4.6, sz: 3.2, rot: 0.6 },
  { x: 1.6, z: -48.0, sx: 5.2, sz: 3.4, rot: -0.35 },
  { x: -2.4, z: 36.0, sx: 4.6, sz: 3.1, rot: 0.25 },
];

// BLU breach squad (3 allied NPCs + 1 player = 4 total squad members!)
export const BLU_SPAWNS: Array<{ x: number; z: number }> = [
  { x: -3.6, z: 15.2 },
  { x: 3.6, z: 14.8 },
  { x: 0.2, z: 11.4 },
];

// RED defenders garrisoned INSIDE EVERY sector building (A–F), small roadside outposts & connecting roads!
export const RED_SPAWNS: Array<{ x: number; z: number; y?: number }> = [
  // Sector C — Central Operations Complex (1F + 2F + West Depot + East Hangar)
  { x: -2.8, z: -1.8 },
  { x: 2.6, z: -6.2 },
  { x: -3.8, z: 7.9, y: 4.98 },
  { x: 3.8, z: 7.9, y: 4.98 },
  { x: -7.5, z: -15.5, y: 4.98 },
  { x: -10.8, z: 2.2 },
  { x: 10.6, z: 1.8 },
  { x: -21.2, z: 0.5 },
  { x: 21.4, z: 0.5 },
  // Sector C — Flanking Bazaar Buildings
  { x: -36.0, z: 33.2 },
  { x: 36.0, z: -45.2 },
  // Sector A — Alpha Command Center (inside op-hq-alpha)
  { x: -21.0, z: 146.0 },
  { x: -29.0, z: 146.0 },
  // Sector B — Bravo Open-Bay Hangar (inside op-hangar-bravo)
  { x: -27.2, z: -74.0 },
  { x: -17.8, z: -74.0 },
  // Sector D — Delta Refinery Control (inside op-refinery-delta)
  { x: -113.2, z: -86.0 },
  { x: -120.5, z: -86.0 },
  // Sector E — Echo Radar Bunker (inside op-bunker-echo)
  { x: 109.5, z: -48.0 },
  { x: 116.0, z: -48.0 },
  // Sector F — Foxtrot Checkpoint Garrison (inside op-checkpoint-foxtrot)
  { x: -99.4, z: 29.0 },
  { x: -106.2, z: 29.0 },
  // Roadside Small Outpost — South Highway (inside op-road-post-south)
  { x: 16.0, z: 80.0 },
  { x: 16.0, z: 84.8 },
  // Roadside Small Outpost — North Highway (inside op-road-post-north)
  { x: -17.0, z: -58.8 },
  { x: -17.0, z: -54.0 },
  // Roadside Small Outpost — West Corridor (inside op-road-post-west)
  { x: -62.0, z: -18.0 },
  { x: -66.8, z: -18.0 },
  // Roadside Small Outpost — East Corridor (inside op-road-post-east)
  { x: 66.0, z: -24.0 },
  { x: 70.8, z: -24.0 },
  // Main Roads & Cross-Corridor Defenders
  { x: 0.5, z: 68.0 },
  { x: -4.2, z: 118.0 },
  { x: 2.4, z: -62.0 },
  { x: -48.0, z: -15.5 },
  { x: 52.0, z: -22.0 },
];

export const PLAYER_SPAWN = {
  x: 0.4,
  z: 20.5,
  yaw: 0.0, // Looking straight into the illuminated main entrance of the Operations Complex!
};
