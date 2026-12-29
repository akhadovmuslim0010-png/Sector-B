import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { TacticalAudio } from './audio';
import { HapticEngine } from './haptics';
import {
  DEFAULT_LANGUAGE,
  getEnemyFallbackName,
  getHqRoomLabel,
  getHqSecondFloorLabel,
  getHqTerraceLabel,
  getSectorCodeLabel,
  getTranslations,
  isLocalKillerLabel,
  type LanguageCode,
} from './i18n';
import {
  PERF_STORAGE_KEY,
  PERF_TIER_CONFIGS,
  PerfGovernor,
  computeWeaponLocalLight,
  parseSavedPerfProfile,
  type LocalLampSourceLike,
  type PerfMode,
  type PerfTier,
  type PuddleReflectionMode,
  type WeaponLocalLightOut,
} from './perfGovernor';
import {
  PeerMultiplayer,
  deriveNpcAnimState,
  formatDistanceMeters,
  getRemoteNameplateYOffset,
  lerpAngleRad,
  loadSavedNickname,
  offlineMpSnapshot,
  projectNameplateToScreen,
  validateNickname,
  type LobbySize,
  type MpSnapshot,
  type NpcAnimState,
  type NpcNetState,
  type PlayerNetState,
} from './multiplayer';
import {
  createDroppedWeaponMesh,
  createRealGrenadeMesh,
  createRealSoldierRig,
  createRealViewmodelRig,
  loadAllGameAssets,
  setAssetAnisotropyCap,
  type LoadedGameAssets,
  type RealSoldierRig,
  type RealViewmodelRig,
} from './assets';
import {
  clampAnisotropy,
  detectDeviceProfile,
  type DeviceProfile,
} from './deviceProfile';
import {
  FxPoolManager,
  type GrenadeEntity,
} from './fxPools';
import {
  cloneLoadouts,
  computeEffectiveWeaponSpec,
  loadSavedLoadouts,
  saveLoadouts,
  type AllLoadouts,
  type EffectiveWeaponSpec,
} from './loadout';
import {
  createCrateStack,
  createJerseyBarrier,
  createRuinedBuilding,
  createSandbagWall,
  createSkyDome,
  createWreckedCar,
} from './models';
import { batchStaticGroupMeshes, freezeStaticTree } from './meshBatching';
import {
  AI_CONSTANTS,
  applyArmorDamage,
  assignSwatRoles,
  calcAccuracy,
  clampDt,
  completeReload,
  computeBurstAccuracy,
  computeClosestPointOnSegment,
  computeConcealedCrouch,
  computeFireLaneAvoidance,
  computeLeadTarget,
  computeSeparationVector,
  computeSwatPieArcPoint,
  computeWallNormalAndLean,
  computeWeaponSpread,
  detectFootstepSurface,
  distanceFalloff,
  findAmbushCorner,
  findBestCoverSpot,
  getTerrainHeight,
  getWalkableFloorHeight,
  getWaveConfig,
  hasLineOfSight,
  isInsideObjectiveB,
  pickHumanCombatState,
  resolveCircleCollisions,
  scoreTacticalTarget,
  SPRINT_FIRE_LOCK_SEC,
  resolvePlayerSprintState,
  countOwnedSectors,
  ENEMY_CORPSE_DESPAWN_SEC,
  hasCapturedAllSectors,
  pickNextUncapturedSector,
  shouldDespawnDeadEnemy,
  stepCaptureProgress,
  stepHealthRegen,
  stepSectorCapture,
  WEAPON_DROP_DESPAWN_SEC,
  type AiBehaviorState,
  type CoverSpot,
  type SwatRole,
  type TacticalState,
  type Vec2,
  yawToHeadingDeg,
} from './rules';
import {
  ENTERABLE_BUILDINGS,
  buildEnterableBuildingShells,
  buildEnterableGeometryData,
  createDesertDustParticles,
  createSectorBeacons,
  getOperationRoomWaypoints,
  loadAndPopulateDeltaForceAssets,
  setMapAnisotropyCap,
  type OperationRoomWaypoint,
  type RoomInteriorController,
  type SectorBeaconVisual,
  WARFARE_SECTORS,
} from './deltaForceMap';
import {
  buildRoomCullingGraph,
  computeActiveCullingSet,
  findContainingRoom,
  getNpcLodLevel,
  pickSameFloorPatrolWaypoint,
  shouldNpcBeDormant,
  type RoomCullingGraph,
} from './roomCulling';
import {
  ClearDepthPass,
  buildAtmosphericEnvTarget,
  buildWorldBackdrop,
  disposeWorldBackdrop,
} from './worldAtmosphere';
import { disposeWeaponAssembly } from './weaponCustomization';
import {
  createArmoredTruck,
  createBunkerWall,
  createCommsMastLandmark,
  createEnvironmentInstances,
  createHighwayNetwork,
  createShippingContainer,
  createTerrainMesh,
  createWarehouse,
  createWatchtower,
} from './terrain';
import { createGameTextures, type GameTextureSet } from './textures';
import {
  ARENA_COLLIDERS,
  BLU_SPAWNS,
  FIRE_SPOTS,
  OBJECTIVE_B,
  PLAYER_SPAWN,
  RED_SPAWNS,
  type EnemyArchetype,
  type GameOutcome,
  type GameState,
  type HapticEventKind,
  type HudSnapshot,
  type KillFeedItem,
  type MinimapActor,
  type RectCollider,
  type RunStats,
  type SectorHudState,
  type SectorId,
  type SurfaceType,
  type Team,
  type WalkableSurface,
  type WeaponId,
  WEAPONS,
} from './types';

interface ActorEntity {
  id: string;
  name: string;
  team: Team;
  archetype: EnemyArchetype;
  rig: RealSoldierRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  koTimer: number;
  koFallDir: number;
  hitFlashTimer: number;
  walkPhase: number;
  fireCooldown: number;
  telegraphTimer: number;
  hasToken: boolean;
  muzzleTimer: number;
  targetX: number;
  targetZ: number;
  rethinkTimer: number;
  crouching: boolean;
  damage: number;
  speed: number;
  respawnTimer: number;
  // Tactical AI state
  tactic: TacticalState;
  tacticTimer: number;
  coverSpot: CoverSpot | null;
  burstRemaining: number;
  aimLockTimer: number;
  underFireTimer: number;
  blockedSightTimer: number;
  strafeDir: 1 | -1;
  lastShotByPlayerTimer: number;
  // Advanced Human-Like Combat, Low-Cover Hide, SWAT Formation & Staggered Perception
  aiState: AiBehaviorState;
  swatRole: SwatRole;
  crouchFactor: number;
  lean: -1 | 0 | 1;
  magAmmo: number;
  magSize: number;
  isReloading: boolean;
  reloadTimer: number;
  reactionTimer: number;
  searchTimer: number;
  lastKnownX: number;
  lastKnownZ: number;
  patrolX: number;
  patrolZ: number;
  pieProgress: number;
  pieSide: 1 | -1;
  snapTurnTimer: number;
  snapTurnYaw: number;
  perceptionTimer: number;
  cachedCanSee: boolean;
  cachedTargetX: number;
  cachedTargetZ: number;
  cachedTargetVx: number;
  cachedTargetVz: number;
  cachedTargetCrouching: boolean;
  cachedTargetActorId: string | null;
  cachedBestDist: number;
  // Network sync interpolation fields (Client mode)
  netX?: number;
  netY?: number;
  netZ?: number;
  netYaw?: number;
  netState?: NpcAnimState;
  netAiState?: AiBehaviorState;
  netCrouchFactor?: number;
  netLean?: -1 | 0 | 1;
  netIsReloading?: boolean;
  netSwatRole?: SwatRole;
  netPrevAttack?: boolean;
  inView?: boolean;
}

interface RemotePlayerEntity {
  id: string;
  name: string;
  rig: RealSoldierRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  hp: number;
  maxHp: number;
  crouching: boolean;
  sprinting: boolean;
  firing: boolean;
  alive: boolean;
  hitFlashTimer: number;
  koTimer: number;
  muzzleTimer: number;
  // Pooled DOM overhead nameplate elements (zero React re-renders)
  nameplateEl: HTMLDivElement;
  distEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
  lastDistText: string;
  lastNameText: string;
  lastHpPct: number;
  lastAlive: boolean;
  lastVisible: boolean;
  inView?: boolean;
}

interface WeaponState {
  ammo: number;
  reserve: number;
}

interface DroppedWeaponEntity {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rx: number;
  rz: number;
  groundY: number;
  restRoll: number;
  grounded: boolean;
  life: number;
}

const BEST_SCORE_KEY = 'sektor_b_best_score_v1';
const SUN_DIR = new THREE.Vector3(-0.22, 0.27, -0.94).normalize();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _endPt = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();

const BLU_NAMES = ['Turan-1', 'Kənan', 'Orxan'];
const RED_NAMES = ['Viper', 'Kobra', 'Bozqurd', 'Sniper', 'Şahin', 'Tufan', 'Gürzə', 'Alov'];

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class FpsGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onRunEnd: (stats: RunStats) => void;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private puddleMat: THREE.ShaderMaterial | null = null;
  private beamMat: THREE.ShaderMaterial | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private viewmodelScene!: THREE.Scene;
  private vmCamera!: THREE.PerspectiveCamera;
  private vmPass: RenderPass | null = null;
  private vmSunLight!: THREE.DirectionalLight;
  private vmRimLight!: THREE.DirectionalLight;
  private vmBounceLight!: THREE.DirectionalLight;
  private vmHemiLight!: THREE.HemisphereLight;
  private vmLocalBounceLight!: THREE.DirectionalLight;
  private vmMuzzleLight!: THREE.PointLight;
  private worldMuzzleLight: THREE.PointLight | null = null;
  private dustPoints: THREE.Points | null = null;
  private beamGroup: THREE.Group | null = null;
  private backdropGroup: THREE.Group | null = null;
  private textures!: GameTextureSet;
  private audio = new TacticalAudio();
  private haptics = new HapticEngine();
  private language: LanguageCode = DEFAULT_LANGUAGE;
  private currentSurface: SurfaceType = 'asphalt';
  private lastStepAudioTime = 0;
  private gamepadFiring = false;
  private gamepadAds = false;
  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadSprint = false;

  private loadedAssets: LoadedGameAssets | null = null;
  private viewmodels: Partial<Record<WeaponId, RealViewmodelRig>> = {};
  private activeViewmodel: RealViewmodelRig | null = null;
  private sunLight!: THREE.DirectionalLight;
  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private bounceLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private shadowsEnabled = true;
  private deviceProfile!: DeviceProfile;
  private perfGov!: PerfGovernor;
  private frameMs = 16.7;
  private postProcessEnabled = true;
  private activeFireLightCap = 99;
  private activeInteriorLightCap = 99;
  private activeShellCap = 18;
  private activeDustCap = 48;
  private activeEmbersEnabled = true;
  private activeSmokeStep: 1 | 2 = 1;
  private activeFlameStep: 1 | 2 = 1;
  private activeFirePoolsEnabled = true;
  private puddleReflectMode: PuddleReflectionMode = 'realtime';
  private lastShadowMapSize = 1024;
  private hqInteriorLights: THREE.PointLight[] = [];
  private hqInteriorLightMeta: LocalLampSourceLike[] = [];
  private hqExteriorLights: THREE.PointLight[] = [];
  private fireLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  private currentBuildingId: string | null = null;
  private localLightEvalTimer = 0;
  private _weaponLocalLight: WeaponLocalLightOut = {
    sunFactor: 1,
    bounceIntensity: 0,
    bounceR: 1,
    bounceG: 0.6,
    bounceB: 0.25,
    bounceDirX: 0,
    bounceDirY: 1,
    bounceDirZ: 0,
  };
  private raycaster = new THREE.Raycaster();
  private ndcCenter = new THREE.Vector2(0, 0);
  private _rayTargets: THREE.Object3D[] = [];
  private _squadNeighbors: Vec2[] = [];
  private _allyPositions: Vec2[] = [];
  private _occupiedCover: Vec2[] = [];
  private _squadNeighborPool: Vec2[] = [];
  private _allyPosPool: Vec2[] = [];
  private _occupiedCoverPool: Vec2[] = [];
  private _minimapActors: MinimapActor[] = [];
  private _minimapActorPool: MinimapActor[] = [];
  private _lowLightingMats: THREE.MeshStandardMaterial[] = [];
  private _lowLightingCacheDirty = true;
  private _beaconLastHex: number[] = [];
  private _frustum = new THREE.Frustum();
  private _projScreenMat = new THREE.Matrix4();
  private _actorSphere = new THREE.Sphere();
  private shadowUpdateTimer = 1;
  private lastShadowSnapX = Infinity;
  private lastShadowSnapZ = Infinity;
  private lastFireLightCheckX = Infinity;
  private lastFireLightCheckZ = Infinity;
  private lastDrawCalls = 0;
  private _redIds: string[] = [];
  private _redDists: Record<string, number> = {};
  private _bluIds: string[] = [];
  private _bluDists: Record<string, number> = {};
  private roleAssignTimer = 0;
  private cachedRedRoles: Record<string, SwatRole> = {};
  private cachedBluRoles: Record<string, SwatRole> = {};
  private cachedRedSearching = false;
  private cachedBluSearching = false;

  private actors: ActorEntity[] = [];
  private allHitboxes: THREE.Mesh[] = [];
  private droppedWeapons: DroppedWeaponEntity[] = [];
  private remotePlayers = new Map<string, RemotePlayerEntity>();
  private remoteHitboxes: THREE.Mesh[] = [];
  private nameplateLayer: HTMLDivElement | null = null;
  private mp!: PeerMultiplayer;
  private mpSnapshot: MpSnapshot = offlineMpSnapshot();
  private pendingRemoteNpcs: NpcNetState[] | null = null;
  private pendingRemotePlayers: PlayerNetState[] | null = null;
  private actorLastMoveSpeed = new Map<string, number>();
  private localFiringVisualTimer = 0;
  private playerCallsign = loadSavedNickname() || `Əsgər-${Math.floor(100 + Math.random() * 899)}`;
  private envMeshes: THREE.Object3D[] = [];
  private fxPools!: FxPoolManager;

  // Core state
  private gameState: GameState = 'title';
  private outcome: GameOutcome = null;
  private elapsed = 0;
  private worldTime = 0;
  private frameId = 0;
  private lastPerfTime = 0;
  private disposed = false;
  private hudEmitTimer = 0;
  private hitstopTimer = 0;
  private fps = 60;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private defeatDelayTimer = 0;
  private roundBannerTimer = 0;

  // Player state
  private playerX = PLAYER_SPAWN.x;
  private playerZ = PLAYER_SPAWN.z;
  private playerVx = 0;
  private playerVz = 0;
  private playerY = 0;
  private playerVy = 0;
  private playerGrounded = true;
  private playerYaw = PLAYER_SPAWN.yaw;
  private playerPitch = 0.01;
  private eyeHeight = 1.66;
  private hp = 100;
  private maxHp = 100;
  private ap = 50;
  private maxAp = 50;
  private timeSinceDamage = 0;
  private crouching = false;
  private sprinting = false;
  private ads = false;
  private adsBlend = 0;
  private walkDistance = 0;
  private pointerLocked = false;
  private pointerLockPending = false;
  private lastPointerLockExitAt = 0;

  // Weapon state
  private loadouts: AllLoadouts = loadSavedLoadouts();
  private weaponId: WeaponId = 'm4a1x';
  private weaponStates: Record<WeaponId, WeaponState> = {
    m4a1x: {
      ammo: computeEffectiveWeaponSpec(WEAPONS.m4a1x, loadSavedLoadouts().m4a1x).magSize,
      reserve: computeEffectiveWeaponSpec(WEAPONS.m4a1x, loadSavedLoadouts().m4a1x).reserveStart,
    },
    m870: {
      ammo: computeEffectiveWeaponSpec(WEAPONS.m870, loadSavedLoadouts().m870).magSize,
      reserve: computeEffectiveWeaponSpec(WEAPONS.m870, loadSavedLoadouts().m870).reserveStart,
    },
    g18: {
      ammo: computeEffectiveWeaponSpec(WEAPONS.g18, loadSavedLoadouts().g18).magSize,
      reserve: computeEffectiveWeaponSpec(WEAPONS.g18, loadSavedLoadouts().g18).reserveStart,
    },
  };
  private meleeTimer = 0;
  private meleeAnim = 0;
  private fireTimer = 0;
  private sprintLockTimer = 0;
  private reloading = false;
  private reloadTimer = 0;
  private reloadMagSoundDone = false;
  private reloadBoltSoundDone = false;
  private muzzleTimer = 0;
  private muzzleLightTimer = 0;
  private muzzleLightDuration = 0;
  private vmMuzzlePeak = 0;
  private worldMuzzlePeak = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private recoilRollOffset = 0;
  private recoilKickZ = 0;
  private barrelHeat = 0;
  private boltKick = 0;
  private pumpAnim = 0;
  private swayX = 0;
  private swayY = 0;
  private bloom = 0;
  private grenadesCount = 2;
  private trauma = 0;
  private switchAnim = 0;
  private semiLocked = false;

  // Match & HUD feedback state (victory requires capturing all 6 sectors A–F)
  private bluScore = 2;
  private redScore = 2;
  private targetScore = WARFARE_SECTORS.length;
  private objectiveTimer = 45;
  private captureProgress = 0.25;
  private allColliders: RectCollider[] = ARENA_COLLIDERS;
  private activeColliders: RectCollider[] = ARENA_COLLIDERS;
  private interiorGroups = new Map<string, THREE.Group>();
  private interiorController: RoomInteriorController | null = null;
  private cullingGraph: RoomCullingGraph = buildRoomCullingGraph(ENTERABLE_BUILDINGS, getTerrainHeight);
  private activeBuildingInteriors = new Set<string>();
  private activeRoomIds = new Set<string>();
  private cullingTimer = 0.25;
  private walkableSurfaces: WalkableSurface[] = [];
  private roomWaypoints: OperationRoomWaypoint[] = getOperationRoomWaypoints();
  private readonly hqComplex = ENTERABLE_BUILDINGS.find((b) => b.id === 'op-central-complex') ?? null;
  private sectorStates: SectorHudState[] = WARFARE_SECTORS.map((s) => ({
    id: s.id,
    name: s.name,
    x: s.x,
    z: s.z,
    radius: s.radius,
    owner: s.initialOwner,
    progress: s.initialOwner === 'blu' ? 1 : s.initialOwner === 'red' ? -1 : 0,
    contested: false,
  }));
  private activeSectorId: SectorId | null = 'C';
  private sectorBeacons: SectorBeaconVisual[] = [];
  private dustUpdater: ((dt: number) => void) | null = null;
  private wave = 1;
  private kills = 0;
  private headshots = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private score = 0;
  private bestScore = 0;
  private hitMarker: 'none' | 'hit' | 'kill' | 'headshot' = 'none';
  private hitMarkerAlpha = 0;
  private damageFlash = 0;
  private damageDirAngle: number | null = null;
  private damageDirAlpha = 0;
  private killFeed: KillFeedItem[] = [];
  private nextFeedId = 1;
  private actorSerial = 1;

  // Input hub
  private keys = new Set<string>();
  private mouseDown = false;
  private dragLookActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFiring = false;
  private baseFov = 66;
  private isPortrait = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onRunEnd: (stats: RunStats) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onRunEnd = onRunEnd;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.deviceProfile = detectDeviceProfile(this.isSoftwareGl);
    setAssetAnisotropyCap(this.deviceProfile.anisotropyCap);
    setMapAnisotropyCap(this.deviceProfile.anisotropyCap);
    let savedPerfRaw: string | null = null;
    try {
      savedPerfRaw = localStorage.getItem(PERF_STORAGE_KEY);
    } catch {
      savedPerfRaw = null;
    }
    const initialProfile = savedPerfRaw
      ? parseSavedPerfProfile(savedPerfRaw)
      : {
          mode: 'auto' as const,
          tier: this.deviceProfile.initialPerfTier,
          lastAvgFps: 0,
          lastAvgFrameMs: 0,
          benchmarkedAt: 0,
        };
    this.perfGov = new PerfGovernor(initialProfile);
    try {
      const saved = localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = parseInt(saved, 10) || 0;
    } catch {
      this.bestScore = 0;
    }

    this.mp = new PeerMultiplayer({
      onStatusChange: (snap) => {
        this.mpSnapshot = snap;
        this.emitHud(true);
      },
      getLocalPlayerState: (peerId) => ({
        id: peerId || 'local',
        name: this.playerCallsign,
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        yaw: this.playerYaw,
        pitch: this.playerPitch,
        hp: Math.round(this.hp),
        maxHp: this.maxHp,
        crouching: this.crouching,
        sprinting: this.sprinting,
        weaponId: this.weaponId,
        firing: this.localFiringVisualTimer > 0,
        alive: this.hp > 0,
      }),
      getHostWorldState: () => ({
        npcs: this.actors.map((a) => ({
          id: a.id,
          x: Math.round(a.x * 100) / 100,
          y: Math.round(a.y * 100) / 100,
          z: Math.round(a.z * 100) / 100,
          rotY: Math.round(a.yaw * 1000) / 1000,
          hp: Math.max(0, Math.round(a.hp)),
          maxHp: a.maxHp,
          team: a.team,
          archetype: a.archetype,
          state: deriveNpcAnimState(a.alive, this.actorLastMoveSpeed.get(a.id) ?? Math.hypot(a.vx, a.vz), a.muzzleTimer > 0),
          name: a.name,
          aiState: a.aiState,
          crouchFactor: Math.round(a.crouchFactor * 100) / 100,
          lean: a.lean,
          isReloading: a.isReloading,
          swatRole: a.swatRole,
        })),
        wave: this.wave,
        bluScore: this.bluScore,
        redScore: this.redScore,
        captureProgress: this.captureProgress,
        objectiveTimer: this.objectiveTimer,
      }),
      onWelcome: (msg) => {
        this.wave = msg.wave;
        this.bluScore = msg.bluScore;
        this.redScore = msg.redScore;
        this.captureProgress = msg.captureProgress;
        this.objectiveTimer = msg.objectiveTimer;
        this.reconcileRemoteNpcs(msg.npcs);
        this.reconcileRemotePlayers(msg.players);
      },
      onNpcsSync: (msg) => {
        this.wave = msg.wave;
        this.bluScore = msg.bluScore;
        this.redScore = msg.redScore;
        this.captureProgress = msg.captureProgress;
        this.objectiveTimer = msg.objectiveTimer;
        this.reconcileRemoteNpcs(msg.npcs);
      },
      onPlayersSync: (players) => {
        this.reconcileRemotePlayers(players);
      },
      onHitRequest: (msg, fromPeerId) => {
        if (!this.mp.isHost()) return;
        const shooter = this.remotePlayers.get(fromPeerId);
        const shooterName = shooter?.name || getTranslations(this.language).pause.player;
        const npc = this.actors.find((a) => a.id === msg.targetId && a.alive);
        if (npc) {
          const safeDmg = Math.max(1, Math.min(200, Number(msg.damage) || 0));
          const killed = this.damageActor(
            npc,
            safeDmg,
            !!msg.headshot,
            msg.weaponName || 'M4A1-X',
            shooterName,
            shooter?.x,
            shooter?.z,
            true
          );
          this.mp.broadcast({
            type: 'hit_confirmed',
            targetId: npc.id,
            hp: Math.max(0, Math.round(npc.hp)),
            dead: killed || !npc.alive,
            headshot: !!msg.headshot,
            killerName: shooterName,
            weaponName: msg.weaponName || 'M4A1-X',
            shooterId: fromPeerId,
          });
          return;
        }
        if (msg.targetId === this.mp.getPeerId()) {
          const safeDmg = Math.max(1, Math.min(120, Number(msg.damage) || 0));
          this.applyPlayerDamage(safeDmg, shooter?.x ?? this.playerX, shooter?.z ?? this.playerZ);
          return;
        }
        if (this.remotePlayers.has(msg.targetId)) {
          const safeDmg = Math.max(1, Math.min(120, Number(msg.damage) || 0));
          this.mp.sendToPeer(msg.targetId, {
            type: 'player_damage',
            targetId: msg.targetId,
            damage: safeDmg,
            fromName: shooterName,
            attackerX: shooter?.x ?? this.playerX,
            attackerZ: shooter?.z ?? this.playerZ,
          });
        }
      },
      onHitConfirmed: (msg) => {
        const npc = this.actors.find((a) => a.id === msg.targetId);
        if (!npc) return;
        npc.hp = msg.hp;
        npc.hitFlashTimer = 0.065;
        npc.rig.hitFlashMeshes.forEach((m) => {
          (m.material as THREE.MeshStandardMaterial).color.setHex(0xffe0b8);
        });
        if (msg.dead && npc.alive) {
          npc.alive = false;
          npc.koTimer = 0.001;
          npc.netState = 'dead';
          npc.rig.muzzleSprite.material.opacity = 0;
          if (npc.team === 'red') {
            this.spawnDroppedWeapon(npc);
          } else {
            npc.rig.weaponPivot.visible = false;
          }
          if (npc.team === 'red') {
            if (msg.shooterId === this.mp.getPeerId()) {
              this.kills += 1;
              if (msg.headshot) this.headshots += 1;
              this.score += (npc.archetype === 'heavy' ? 180 : 100) + (msg.headshot ? 75 : 0);
            }
            const tHud = getTranslations(this.language).hud;
            this.pushKillFeed(msg.killerName || tHud.you, npc.name, msg.weaponName, msg.headshot, 'blu');
          } else {
            const tHud = getTranslations(this.language).hud;
            this.pushKillFeed(msg.killerName || npc.name, tHud.ally, msg.weaponName, false, 'red');
          }
          this.emitHud(true);
        }
      },
      onPlayerDamage: (msg) => {
        this.applyPlayerDamage(msg.damage, msg.attackerX, msg.attackerZ);
      },
      onPeerLeft: (peerId) => {
        this.removeRemotePlayer(peerId);
      },
      onMatchReset: () => {
        if (this.mp.isClient()) {
          this.startGame(true);
        }
      },
      onRoleChange: (role) => {
        if (role === 'host' && this.loadedAssets) {
          if (this.actors.length === 0) {
            this.spawnInitialSquads();
          } else {
            this.allHitboxes = [];
            for (const a of this.actors) {
              if (a.team === 'red') {
                this.allHitboxes.push(...a.rig.hitboxes);
              }
            }
          }
        }
      },
      onMatchStart: () => {
        if (this.gameState !== 'playing') {
          this.startGame(true);
        }
      },
    });

    this.initScene();
    this.initNameplateLayer();
    this.buildWorld();
    this.buildParticles();
    this.bindEvents();
    this.emitHud(true);

    // Load real rigged GLB soldiers, weapons, attachments & grenades from local /assets/models/
    loadAllGameAssets()
      .then((assets) => {
        if (this.disposed) return;
        this.loadedAssets = assets;
        this.buildViewmodels();
        this.upgradeGrenadeMeshes();
        if (this.mp.isClient()) {
          if (this.pendingRemoteNpcs) {
            this.reconcileRemoteNpcs(this.pendingRemoteNpcs);
            this.pendingRemoteNpcs = null;
          }
        } else {
          this.spawnInitialSquads();
        }
        if (this.pendingRemotePlayers) {
          const pending = this.pendingRemotePlayers;
          this.pendingRemotePlayers = null;
          this.reconcileRemotePlayers(pending);
        }
        this._lowLightingCacheDirty = true;
        if (this.perfGov.tier === 'low') {
          this.syncLowLightingMaterials(true);
        }
        if (!this.isSoftwareGl) {
          this.renderer.compile(this.scene, this.camera);
          this.renderer.compile(this.viewmodelScene, this.vmCamera);
        }
        this.emitHud(true);
      })
      .catch((err) => {
        console.error('Failed to load 3D GLB assets:', err);
      });

    // Pre-compile shaders on GPU only (skip on software WebGL for fast boot)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
      this.renderer.compile(this.viewmodelScene, this.vmCamera);
    }

    this.applyPerfTier(this.perfGov.tier);
    this.lastPerfTime = performance.now();
    this.scheduleNextFrame(true);
  }

  private initScene(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(this.deviceProfile.pixelRatio);
    this.renderer.setSize(w, h);
    this.shadowsEnabled = !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = this.shadowsEnabled;
    this.renderer.info.autoReset = false;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x6b5946, 0.0028);

    this.camera = new THREE.PerspectiveCamera(66, w / h, 0.08, 1020);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Isolated first-person viewmodel scene & camera so LOW world fill NEVER flattens or washes out weapon contrast
    this.viewmodelScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(66, w / h, 0.04, 4.0);
    this.viewmodelScene.add(this.vmCamera);
    const vmAmbient = new THREE.AmbientLight(0xf6f3ee, 0.04);
    this.viewmodelScene.add(vmAmbient);
    this.vmHemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x26211c, 0.42);
    this.viewmodelScene.add(this.vmHemiLight);
    this.vmSunLight = new THREE.DirectionalLight(0xffbd70, 3.1);
    this.vmSunLight.position.copy(SUN_DIR).multiplyScalar(10);
    this.viewmodelScene.add(this.vmSunLight);
    this.vmBounceLight = new THREE.DirectionalLight(0xd98442, 0.22);
    this.vmBounceLight.position.set(-14, -4, 12);
    this.viewmodelScene.add(this.vmBounceLight);
    this.vmRimLight = new THREE.DirectionalLight(0x6a95c9, 0.72);
    this.vmRimLight.position.set(16, 12, 24);
    this.viewmodelScene.add(this.vmRimLight);
    // Pre-allocated local fire/ceiling bounce & muzzle flash light inside isolated viewmodelScene (zero shader stalls)
    this.vmLocalBounceLight = new THREE.DirectionalLight(0xff9040, 0);
    this.vmLocalBounceLight.position.set(0, 8, 4);
    this.viewmodelScene.add(this.vmLocalBounceLight);
    this.vmMuzzleLight = new THREE.PointLight(0xffb85c, 0, 2.4, 1.8);
    this.vmMuzzleLight.position.set(0.12, -0.04, -0.68);
    this.viewmodelScene.add(this.vmMuzzleLight);

    // Custom ray-tracing-style HDR PMREM reflection probe matching the sunset sky, slate zenith & orange fires
    this.envRT = buildAtmosphericEnvTarget(this.renderer, SUN_DIR);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.92;
    this.viewmodelScene.environment = this.envRT.texture;
    this.viewmodelScene.environmentIntensity = 0.94;

    // Generate real-world scanned PBR texture set + derived bump/roughness maps (mobile-scaled)
    const maxAniso = clampAnisotropy(
      this.renderer.capabilities.getMaxAnisotropy(),
      this.deviceProfile.anisotropyCap
    );
    this.textures = createGameTextures(maxAniso, this.deviceProfile.textureScale);

    // Sky dome matching warm sunlit smoky horizon (760m radius enclosing full 920m mountain ring)
    const sky = createSkyDome();
    this.skyMat = sky.material as THREE.ShaderMaterial;
    this.scene.add(sky);

    // High-contrast cinematic multi-bounce GI lighting rig (1 dynamic player-following shadow caster!)
    const ambient = new THREE.AmbientLight(0xf6f3ee, 0.0);
    this.ambientLight = ambient;
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x7ca2cc, 0x3b2f21, 0.62);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffbd70, 3.25);
    sun.position.copy(SUN_DIR).multiplyScalar(85);
    sun.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 210;
      sun.shadow.camera.left = -46;
      sun.shadow.camera.right = 46;
      sun.shadow.camera.top = 48;
      sun.shadow.camera.bottom = -48;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
    }
    this.sunLight = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Subtle warm indirect street-bounce light simulating ray-traced multi-bounce global illumination
    const bounce = new THREE.DirectionalLight(0xd98442, 0.26);
    bounce.position.set(-14, -4, 12);
    this.bounceLight = bounce;
    this.scene.add(bounce);

    // Cool twilight sky rim from behind-right carving metallic silhouettes & soldier armor edges
    const rim = new THREE.DirectionalLight(0x6a95c9, 0.72);
    rim.position.set(16, 12, 24);
    this.rimLight = rim;
    this.scene.add(rim);

    // Nearby active fires act as real flickering local warm-orange light sources!
    for (const spot of FIRE_SPOTS) {
      if (!spot.light) continue;
      const baseInt = (spot.y > 3 ? 11.5 : 15.5) * spot.scale;
      const pl = new THREE.PointLight(0xff6b18, baseInt, 24, 1.72);
      pl.position.set(spot.x, getTerrainHeight(spot.x, spot.z) + spot.y + 0.95, spot.z);
      this.scene.add(pl);
      this.fireLights.push({ light: pl, baseIntensity: baseInt, phase: Math.random() * 12 });
    }

    // Pre-allocated world muzzle bounce light (toggled per tier at applyPerfTier, zero per-shot shader recompilation)
    if (!this.isSoftwareGl) {
      this.worldMuzzleLight = new THREE.PointLight(0xffb04a, 0, 10, 1.85);
      this.worldMuzzleLight.position.set(0, -100, 0);
      this.scene.add(this.worldMuzzleLight);
    }

    // Subtle cinematic GPU optical bloom for sun disc, fires, embers, tracers & holo sight
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new ClearDepthPass());
      this.vmPass = new RenderPass(this.viewmodelScene, this.vmCamera);
      this.vmPass.clear = false;
      this.vmPass.clearDepth = false;
      this.composer.addPass(this.vmPass);
      const bloomW = Math.max(1, Math.round(w * this.deviceProfile.bloomScale));
      const bloomH = Math.max(1, Math.round(h * this.deviceProfile.bloomScale));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(bloomW, bloomH), 0.24, 0.42, 0.9);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }
  }

  private buildWorld(): void {
    // 500m x 500m real-relief heightfield terrain + continuous 920m outer mountain perimeter ring
    const terrain = createTerrainMesh(this.textures, this.isSoftwareGl);
    freezeStaticTree(terrain);
    this.scene.add(terrain);
    this.envMeshes.push(terrain);

    // Contoured asphalt highway network, cross-roads, warehouse concrete pad, lane markings & town sidewalks
    const roadNet = createHighwayNetwork(this.textures, this.isSoftwareGl);
    freezeStaticTree(roadNet);
    this.scene.add(roadNet);
    this.envMeshes.push(roadNet);

    // Instanced real-world scatter (roadside utility poles)
    const scatter = createEnvironmentInstances(this.textures, this.isSoftwareGl);
    freezeStaticTree(scatter);
    this.scene.add(scatter);

    // Tall 36m steel lattice comms/radar landmark crowning the East Hilltop ridge for 500m orientation!
    const mast = createCommsMastLandmark(114, -24, this.isSoftwareGl);
    freezeStaticTree(mast);
    this.scene.add(mast);

    // Operations-style hollow enterable buildings (exterior shells separated from culled interior groups!)
    const enterableData = buildEnterableGeometryData();
    this.allColliders = [...ARENA_COLLIDERS, ...enterableData.colliders];
    this.activeColliders = this.allColliders;
    this.walkableSurfaces = enterableData.surfaces;
    const enterableShells = buildEnterableBuildingShells(this.textures, this.isSoftwareGl);
    this.interiorGroups = enterableShells.interiorGroups;
    freezeStaticTree(enterableShells.group);
    this.scene.add(enterableShells.group);

    // Bounded interior tactical overhead lights inside Floor 1 & Floor 2 of Central Operations HQ (culled when far outside!)
    const hqLights: Array<[number, number, number, number, number, boolean, number?, number?]> = [
      // Wide, soft Floor 1 & Floor 2 corridor fill lights (active first on LOW/MEDIUM to eliminate dark interior corners!)
      [0, 4.2, -3.5, 0xffe8cc, 6.2, true, 42, 0.95],
      [0, 8.6, -6.0, 0xffe8cc, 6.2, true, 42, 0.95],
      [0, 4.1, -24.0, 0xd8ebff, 5.4, true],
      [0, 8.6, -25.0, 0xd8ebff, 5.6, true],
      // Wing & flanking room lights
      [-10.5, 4.1, -2.0, 0xd8ebff, 4.8, true],
      [10.5, 4.1, -2.0, 0xffe4c4, 4.8, true],
      [-21.5, 4.1, 0.0, 0xffd7b0, 5.2, true],
      [21.5, 4.1, 0.0, 0xffe4b8, 5.6, true],
      [-21.5, 4.1, -22.0, 0xd8ebff, 4.8, true],
      [21.5, 4.1, -22.0, 0xd8ebff, 4.8, true],
      [-8.0, 8.6, -9.5, 0xd8ebff, 5.0, true],
      [8.0, 8.6, -9.5, 0xffe4ba, 5.0, true],
      // Exterior South facade bounce
      [-6.5, 7.6, 13.8, 0xffd7a8, 4.6, false],
      [6.5, 7.6, 13.8, 0xffd7a8, 4.6, false],
    ];
    for (const [lx, ly, lz, col, intensity, isInterior, dist, decay] of hqLights) {
      if (isInterior) {
        this.hqInteriorLightMeta.push({
          x: lx,
          y: ly,
          z: lz,
          colorHex: col,
          intensity,
          distance: dist ?? 22,
        });
      }
      if (this.isSoftwareGl) continue;
      const pl = new THREE.PointLight(col, intensity, dist ?? 22, decay ?? 1.8);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
      if (isInterior) {
        this.hqInteriorLights.push(pl);
      } else {
        this.hqExteriorLights.push(pl);
      }
    }

    // Apply initial room culling state before async assets arrive
    this.updateRoomCulling(true);

    // Warfare 6-sector animated capture zone rings & translucent sky beacons (A–F)
    const sectorVis = createSectorBeacons();
    this.sectorBeacons = sectorVis.beacons;
    this.scene.add(sectorVis.group);

    // Floating warm desert-valley dust & distant battlefield smoke drift
    const dust = createDesertDustParticles(this.textures);
    this.dustPoints = dust.points;
    this.dustUpdater = dust.update;
    this.scene.add(dust.points);

    // Asynchronously load verified public CC0 `.glb` ASSET_MANIFEST models with room-keyed Object Pool for interiors
    void loadAndPopulateDeltaForceAssets(this.scene, this.isSoftwareGl, undefined, this.interiorGroups).then(
      ({ interiorController }) => {
        if (this.disposed) {
          interiorController.dispose();
          return;
        }
        this.interiorController = interiorController;
        this.cullingGraph = interiorController.graph;
        this.updateRoomCulling(true);
        this._lowLightingCacheDirty = true;
        if (this.perfGov.tier === 'low') {
          this.syncLowLightingMaterials(true);
        }
      }
    );

    // Batched street atmosphere backdrop (curb AO, Obj B ring, Fresnel puddles, sun shafts, corona, cables, poles, ridge radar bases)
    const backdrop = buildWorldBackdrop(this.textures, SUN_DIR);
    this.backdropGroup = backdrop.group;
    this.puddleMat = backdrop.puddleMat;
    this.beamMat = backdrop.beamMat;
    this.beamGroup = backdrop.beamGroup;
    freezeStaticTree(backdrop.group);
    this.scene.add(backdrop.group);

    // Build all single-source ARENA_COLLIDERS into one cross-prop batched static group
    const staticArenaGroup = new THREE.Group();
    staticArenaGroup.name = 'StaticArenaColliders';
    let bldgIdx = 0;
    for (const col of ARENA_COLLIDERS) {
      let group: THREE.Group;
      if (col.kind === 'building') {
        const facing: 1 | -1 = col.x < 0 ? 1 : -1;
        group = createRuinedBuilding(col, this.textures, facing, ++bldgIdx, this.isSoftwareGl);
      } else if (col.kind === 'car') {
        group = createWreckedCar(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'sandbag') {
        group = createSandbagWall(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'crate') {
        group = createCrateStack(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'container') {
        group = createShippingContainer(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'watchtower') {
        group = createWatchtower(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'truck') {
        group = createArmoredTruck(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'bunker') {
        group = createBunkerWall(col, this.textures, this.isSoftwareGl);
      } else if (col.kind === 'warehouse') {
        group = createWarehouse(col, this.textures, this.isSoftwareGl);
      } else {
        group = createJerseyBarrier(col, this.textures, this.isSoftwareGl);
      }
      staticArenaGroup.add(group);
    }
    batchStaticGroupMeshes(staticArenaGroup);
    freezeStaticTree(staticArenaGroup);
    this.scene.add(staticArenaGroup);
    this.envMeshes.push(staticArenaGroup);
  }

  private buildParticles(): void {
    this.fxPools = new FxPoolManager(this.scene, this.textures, this.deviceProfile);
  }

  private upgradeGrenadeMeshes(): void {
    if (!this.loadedAssets || !this.fxPools) return;
    for (const g of this.fxPools.grenades) {
      const wasVisible = g.mesh.visible;
      this.scene.remove(g.mesh);
      const realFrag = createRealGrenadeMesh(this.loadedAssets);
      realFrag.visible = wasVisible;
      this.scene.add(realFrag);
      g.mesh = realFrag;
    }
  }

  public getEffectiveSpec(id: WeaponId): EffectiveWeaponSpec {
    return computeEffectiveWeaponSpec(WEAPONS[id], this.loadouts[id]);
  }

  public getLoadouts(): AllLoadouts {
    return cloneLoadouts(this.loadouts);
  }

  public setLanguage(lang: LanguageCode): void {
    this.language = lang;
    this.emitHud(true);
  }

  public setLoadouts(next: AllLoadouts): void {
    this.loadouts = cloneLoadouts(next);
    saveLoadouts(this.loadouts);
    // Sync magazine capacities cleanly for each weapon
    for (const id of ['m4a1x', 'm870', 'g18'] as WeaponId[]) {
      const eff = this.getEffectiveSpec(id);
      if (this.gameState === 'title' || this.gameState === 'gameover') {
        this.weaponStates[id] = { ammo: eff.magSize, reserve: eff.reserveStart };
      } else {
        this.weaponStates[id].ammo = Math.min(this.weaponStates[id].ammo, eff.magSize);
      }
    }
    this.buildViewmodels();
    this.emitHud(true);
  }

  private buildViewmodels(): void {
    if (!this.loadedAssets) return;
    const ids: WeaponId[] = ['m4a1x', 'm870', 'g18'];
    for (const id of ids) {
      const prev = this.viewmodels[id];
      if (prev) {
        disposeWeaponAssembly(prev.root);
        this.vmCamera.remove(prev.root);
        delete this.viewmodels[id];
      }
      const vm = createRealViewmodelRig(this.loadedAssets, id, this.textures, this.loadouts[id]);
      vm.root.visible = id === this.weaponId && this.gameState !== 'title';
      vm.root.position.copy(vm.hipOffset);
      this.vmCamera.add(vm.root);
      this.viewmodels[id] = vm;
    }
    this.activeViewmodel = this.viewmodels[this.weaponId] ?? null;
  }

  public toggleShadows(): void {
    this.shadowsEnabled = !this.shadowsEnabled;
    if (this.sunLight) {
      this.sunLight.castShadow = this.shadowsEnabled;
    }
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.autoUpdate = false;
    this.lastShadowSnapX = Infinity;
    this.shadowUpdateTimer = 1;
    this.renderer.shadowMap.needsUpdate = this.shadowsEnabled;
    this.emitHud(true);
  }

  public setPerfMode(mode: PerfMode): void {
    this.perfGov.setMode(mode);
    this.applyPerfTier(this.perfGov.tier);
    this.savePerfProfile();
    this.emitHud(true);
  }

  public rerunPerfBenchmark(): void {
    this.perfGov.startBenchmark();
    this.savePerfProfile();
    this.emitHud(true);
  }

  private savePerfProfile(): void {
    try {
      localStorage.setItem(PERF_STORAGE_KEY, JSON.stringify(this.perfGov.toSavedProfile()));
    } catch {
      // Ignore quota / privacy mode storage errors
    }
  }

  private applyPerfTier(tier: PerfTier): void {
    const cfg = PERF_TIER_CONFIGS[tier];

    // 1. Directional sun shadow budget (never touches pixelRatio or viewport resolution!)
    const useShadows = !this.isSoftwareGl && cfg.shadowsEnabled;
    this.shadowsEnabled = useShadows;
    this.renderer.shadowMap.enabled = useShadows;
    if (this.sunLight) {
      this.sunLight.castShadow = useShadows;
      this.sunLight.shadow.radius = cfg.shadowRadius;
      if (useShadows && cfg.shadowMapSize > 0) {
        const half = cfg.shadowFrustumHalf;
        const sc = this.sunLight.shadow.camera;
        if (sc.left !== -half) {
          sc.left = -half;
          sc.right = half;
          sc.top = half + 2;
          sc.bottom = -(half + 2);
          sc.updateProjectionMatrix();
        }
        if (this.lastShadowMapSize !== cfg.shadowMapSize) {
          this.lastShadowMapSize = cfg.shadowMapSize;
          this.sunLight.shadow.mapSize.width = cfg.shadowMapSize;
          this.sunLight.shadow.mapSize.height = cfg.shadowMapSize;
          this.sunLight.shadow.map?.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.lastShadowSnapX = Infinity;
      this.shadowUpdateTimer = 1;
      this.renderer.shadowMap.needsUpdate = useShadows;
    }

    // 2. Secondary light caps (nearest fire lights + HQ interior/exterior point lights + muzzle bounce light)
    this.activeFireLightCap = cfg.maxFireLights;
    this.updateNearestFireLights(this.playerX, this.playerZ);
    this.activeInteriorLightCap = cfg.maxInteriorLights;
    const hqActive = this.activeBuildingInteriors.has('op-central-complex');
    for (let i = 0; i < this.hqInteriorLights.length; i++) {
      this.hqInteriorLights[i].visible = hqActive && i < this.activeInteriorLightCap;
    }
    for (let i = 0; i < this.hqExteriorLights.length; i++) {
      this.hqExteriorLights[i].visible = cfg.tier !== 'low';
    }
    if (this.worldMuzzleLight) {
      const allowWorldMuzzle = !this.isSoftwareGl && cfg.muzzleFlashMode !== 'sprite_only';
      this.worldMuzzleLight.visible = allowWorldMuzzle;
      this.worldMuzzleLight.distance = cfg.worldMuzzleLightDistance;
      if (!allowWorldMuzzle) this.worldMuzzleLight.intensity = 0;
    }
    if (!cfg.vmLocalLightsEnabled) {
      this.muzzleLightTimer = 0;
      if (this.vmMuzzleLight) this.vmMuzzleLight.intensity = 0;
      if (this.vmLocalBounceLight) this.vmLocalBounceLight.intensity = 0;
      if (this.vmSunLight) this.vmSunLight.intensity = 3.1;
    }
    this.localLightEvalTimer = 0;

    // 3. Reflection & envMap level (HIGH: realtime puddle + dynamic weapon env/bounce, MEDIUM: static cached, LOW: lite static weapon env)
    this.puddleReflectMode = cfg.puddleReflectionMode;
    if (this.puddleMat?.uniforms.uReflectMode) {
      this.puddleMat.uniforms.uReflectMode.value =
        cfg.puddleReflectionMode === 'realtime' ? 2.0 : cfg.puddleReflectionMode === 'static' ? 1.0 : 0.0;
    }
    if (this.viewmodelScene && this.envRT) {
      this.viewmodelScene.environment = this.envRT.texture;
      this.viewmodelScene.environmentIntensity = cfg.vmEnvIntensity;
    }

    // Keep global toneMappingExposure & sky/ground contrast authentic on all tiers (never whitewash!)
    // On LOW, viewmodelScene stays completely isolated with static envMap specular & dark gunmetal contrast while
    // world receives soft cool/warm fill (hemi sky #9aa6b2, ground #4a453f, ~0.56) + wide ceiling fill lights.
    this.renderer.toneMappingExposure = 0.94;
    if (this.dustPoints) {
      this.dustPoints.visible = cfg.tier !== 'low';
    }
    if (this.beamGroup) {
      this.beamGroup.visible = cfg.tier !== 'low';
    }
    if (cfg.envMapEnabled && this.envRT) {
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = cfg.envMapIntensity;
      if (cfg.tier === 'medium') {
        if (this.ambientLight) this.ambientLight.intensity = 0.06;
        if (this.hemiLight) {
          this.hemiLight.color.setHex(0x88add6);
          this.hemiLight.groundColor.setHex(0x433728);
          this.hemiLight.intensity = 0.68;
        }
        if (this.bounceLight) this.bounceLight.intensity = 0.28;
        if (this.rimLight) {
          this.rimLight.color.setHex(0x6a95c9);
          this.rimLight.intensity = 0.72;
        }
      } else {
        if (this.ambientLight) this.ambientLight.intensity = 0.0;
        if (this.hemiLight) {
          this.hemiLight.color.setHex(0x7ca2cc);
          this.hemiLight.groundColor.setHex(0x3b2f21);
          this.hemiLight.intensity = 0.62;
        }
        if (this.bounceLight) this.bounceLight.intensity = 0.26;
        if (this.rimLight) {
          this.rimLight.color.setHex(0x6a95c9);
          this.rimLight.intensity = 0.72;
        }
      }
      this.syncLowLightingMaterials(false);
    } else {
      this.scene.environment = null;
      this.scene.environmentIntensity = 0;
      if (this.ambientLight) this.ambientLight.intensity = 0.30;
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x9aa6b2);
        this.hemiLight.groundColor.setHex(0x4a453f);
        this.hemiLight.intensity = 0.60;
      }
      if (this.bounceLight) this.bounceLight.intensity = 0.38;
      if (this.rimLight) {
        this.rimLight.color.setHex(0x9cb4cf);
        this.rimLight.intensity = 1.15;
      }
      this.syncLowLightingMaterials(true);
    }

    // 4. Post-processing extra pass (bypass full composer on LOW, bloom only on HIGH)
    this.postProcessEnabled = cfg.postProcessEnabled;
    if (this.bloomPass) {
      this.bloomPass.enabled = cfg.bloomEnabled;
    }

    // 5. Particle & shell casing caps
    this.activeShellCap = cfg.maxShells;
    this.activeDustCap = cfg.maxDustParticles;
    this.activeEmbersEnabled = cfg.embersEnabled;
    this.activeSmokeStep = cfg.smokeStep;
    this.activeFlameStep = cfg.flameStep;
    this.activeFirePoolsEnabled = cfg.firePoolsEnabled;
    this.fxPools?.applyTierCaps({
      maxShells: this.activeShellCap,
      maxDust: this.activeDustCap,
      embersEnabled: this.activeEmbersEnabled,
      smokeStep: this.activeSmokeStep,
      flameStep: this.activeFlameStep,
      firePoolsEnabled: this.activeFirePoolsEnabled,
    });
  }

  /**
   * Targeted LOW-tier contrast & interior balance (uses cached material list to avoid scene.traverse stalls).
   */
  private syncLowLightingMaterials(enableLowLift: boolean): void {
    if (this._lowLightingCacheDirty) {
      this._lowLightingCacheDirty = false;
      this._lowLightingMats.length = 0;
      const visited = new Set<THREE.Material>();
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (let i = 0; i < mats.length; i++) {
          const raw = mats[i];
          if (!raw || visited.has(raw)) continue;
          visited.add(raw);
          if (!(raw instanceof THREE.MeshStandardMaterial)) continue;
          if (raw.userData.__isViewmodelMat) continue;
          if (raw.transparent || !raw.depthWrite) continue;
          if (!raw.userData.__lowMatBackup) {
            raw.userData.__lowMatBackup = {
              metalness: raw.metalness,
              roughness: raw.roughness,
              emissiveHex: raw.emissive.getHex(),
              emissiveIntensity: raw.emissiveIntensity,
            };
          }
          this._lowLightingMats.push(raw);
        }
      });
    }

    type LowMatBackup = {
      metalness: number;
      roughness: number;
      emissiveHex: number;
      emissiveIntensity: number;
    };
    for (let i = 0; i < this._lowLightingMats.length; i++) {
      const raw = this._lowLightingMats[i];
      const backup = raw.userData.__lowMatBackup as LowMatBackup;
      if (!backup) continue;
      if (enableLowLift) {
        if (backup.metalness > 0.55) {
          raw.metalness = Math.min(0.42, backup.metalness * 0.65);
          raw.roughness = Math.max(backup.roughness, 0.44);
        }
        // Subtle warm fill ONLY on enclosed interior building surfaces and soldier uniforms so corner NPCs stay readable
        if (raw.userData.__isInteriorShell && !raw.emissiveMap && backup.emissiveIntensity < 0.05) {
          raw.emissive.setHex(0x332d25);
          raw.emissiveIntensity = 0.22;
        } else if (raw.userData.__isSoldierMat && !raw.emissiveMap && backup.emissiveIntensity < 0.05) {
          raw.metalness = Math.min(0.1, backup.metalness);
          raw.roughness = Math.max(backup.roughness, 0.55);
          raw.emissive.setHex(0x26201a);
          raw.emissiveIntensity = 0.26;
        }
      } else {
        raw.metalness = backup.metalness;
        raw.roughness = backup.roughness;
        raw.emissive.setHex(backup.emissiveHex);
        raw.emissiveIntensity = backup.emissiveIntensity;
      }
    }
  }

  private updateNearestFireLights(px: number, pz: number): void {
    const cap = this.activeFireLightCap;
    const n = this.fireLights.length;
    if (cap <= 0) {
      for (let i = 0; i < n; i++) this.fireLights[i].light.visible = false;
      return;
    }
    if (cap >= n) {
      for (let i = 0; i < n; i++) this.fireLights[i].light.visible = true;
      return;
    }
    // Zero-alloc selection of nearest `cap` (typically 2 on MEDIUM) fire PointLights
    for (let i = 0; i < n; i++) this.fireLights[i].light.visible = false;
    for (let pick = 0; pick < cap; pick++) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < n; i++) {
        const fl = this.fireLights[i];
        if (fl.light.visible) continue;
        const dx = fl.light.position.x - px;
        const dz = fl.light.position.z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) this.fireLights[bestIdx].light.visible = true;
    }
  }

  private updateRoomCulling(force = false): void {
    const px = this.gameState === 'title' ? this.camera.position.x : this.playerX;
    const py = this.gameState === 'title' ? this.camera.position.y : this.playerY;
    const pz = this.gameState === 'title' ? this.camera.position.z : this.playerZ;
    const prevCount = this.activeRoomIds.size + this.activeBuildingInteriors.size * 100;
    const res = computeActiveCullingSet(
      px,
      py,
      pz,
      this.cullingGraph,
      this.activeBuildingInteriors,
      this.activeRoomIds
    );
    this.currentBuildingId = res.currentBuildingId;
    const nextCount = res.activeRoomIds.size + res.activeBuildingInteriors.size * 100;

    // 1. Toggle building interior partition walls, ceiling lamps, consoles & interior stairs
    this.interiorGroups.forEach((grp, buildingId) => {
      grp.visible = res.activeBuildingInteriors.has(buildingId);
    });

    // 2. Toggle HQ interior PointLights off when outside/far from op-central-complex (respecting tier cap)
    const hqActive = res.activeBuildingInteriors.has('op-central-complex');
    for (let i = 0; i < this.hqInteriorLights.length; i++) {
      this.hqInteriorLights[i].visible = hqActive && i < this.activeInteriorLightCap;
    }
    if (this.activeFireLightCap > 0 && this.activeFireLightCap < this.fireLights.length) {
      this.updateNearestFireLights(px, pz);
    }

    // 3. Activate/return pooled room GLB props (preserving damaged/destroyed state in RAM!)
    this.interiorController?.applyCulling(res.activeBuildingInteriors, res.activeRoomIds);

    // 4. Filter active collision/raycast array: always keep exterior shells, cull inactive building interiors!
    if (force || prevCount !== nextCount) {
      const nextCols: RectCollider[] = [];
      for (let i = 0; i < this.allColliders.length; i++) {
        const c = this.allColliders[i];
        if (c.buildingId && !res.activeBuildingInteriors.has(c.buildingId)) continue;
        if (c.roomId && !res.activeRoomIds.has(c.roomId)) continue;
        nextCols.push(c);
      }
      this.activeColliders = nextCols;
    }
  }

  private rebuildRedHitboxes(): void {
    this.allHitboxes = [];
    for (let i = 0; i < this.actors.length; i++) {
      if (this.actors[i].team === 'red') {
        this.allHitboxes.push(...this.actors[i].rig.hitboxes);
      }
    }
  }

  private clearDroppedWeapons(): void {
    for (let i = 0; i < this.droppedWeapons.length; i++) {
      this.scene.remove(this.droppedWeapons[i].mesh);
    }
    this.droppedWeapons.length = 0;
  }

  private spawnDroppedWeapon(actor: ActorEntity): void {
    if (!this.loadedAssets || actor.team !== 'red' || !actor.rig.weaponPivot.visible) return;
    actor.rig.weaponPivot.visible = false;

    while (this.droppedWeapons.length >= 24) {
      const oldest = this.droppedWeapons.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }

    actor.rig.root.updateMatrixWorld(true);
    actor.rig.weaponPivot.getWorldPosition(_v3);
    const startX = Number.isFinite(_v3.x) ? _v3.x : actor.x;
    const startZ = Number.isFinite(_v3.z) ? _v3.z : actor.z;
    const startY = Number.isFinite(_v3.y) ? Math.max(actor.y + 0.72, _v3.y) : actor.y + 1.05;

    const resolved = resolveCircleCollisions(startX, startZ, 0.28, this.activeColliders, actor.y);
    const terrainY = getTerrainHeight(resolved.x, resolved.z);
    const groundY = getWalkableFloorHeight(resolved.x, resolved.z, startY + 0.25, terrainY, this.walkableSurfaces) + 0.045;

    const tossYaw = actor.yaw + (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.85);
    const horizSpeed = 1.15 + Math.random() * 1.15;
    const side = Math.random() > 0.5 ? 1 : -1;

    const mesh = createDroppedWeaponMesh(this.loadedAssets, this.textures);
    const rotY = actor.yaw + (Math.random() - 0.5) * 1.1;
    mesh.position.set(resolved.x, Math.max(groundY, startY), resolved.z);
    mesh.rotation.set(0.15, rotY, side * 0.35);
    this.scene.add(mesh);

    this.droppedWeapons.push({
      mesh,
      x: resolved.x,
      y: Math.max(groundY, startY),
      z: resolved.z,
      vx: Math.sin(tossYaw) * horizSpeed,
      vy: 1.35 + Math.random() * 0.75,
      vz: Math.cos(tossYaw) * horizSpeed,
      rotX: 0.15,
      rotY,
      rotZ: side * 0.35,
      rx: (Math.random() - 0.5) * 5.2,
      rz: side * (3.6 + Math.random() * 2.8),
      groundY,
      restRoll: side * Math.PI * 0.48,
      grounded: false,
      life: WEAPON_DROP_DESPAWN_SEC,
    });
  }

  private clearActors(): void {
    for (const a of this.actors) {
      this.scene.remove(a.rig.root);
      a.rig.dispose();
    }
    this.actors = [];
    this.allHitboxes = [];
    this.actorLastMoveSpeed.clear();
    this.clearDroppedWeapons();
  }

  private spawnActor(
    team: Team,
    archetype: EnemyArchetype,
    x: number,
    z: number,
    name: string,
    explicitY?: number
  ): ActorEntity | null {
    if (!this.loadedAssets) return null;
    const id = `${team}-${this.actorSerial++}`;
    const rig = createRealSoldierRig(this.loadedAssets, id, team, archetype, this.textures, this.isSoftwareGl);
    const spawnTerrainY = getTerrainHeight(x, z);
    const probeY = (explicitY !== undefined ? Math.max(spawnTerrainY, explicitY) : spawnTerrainY) + 0.5;
    const spawnY = getWalkableFloorHeight(x, z, probeY, spawnTerrainY, this.walkableSurfaces);
    rig.root.position.set(x, spawnY, z);
    this.scene.add(rig.root);

    const waveCfg = getWaveConfig(this.wave);
    const baseHp = team === 'blu' ? 120 : archetype === 'heavy' ? 165 : archetype === 'rusher' ? 68 : 88;
    const maxHp = Math.round(baseHp * (team === 'red' ? waveCfg.hpScale : 1));
    const speed = archetype === 'rusher' ? 5.2 : archetype === 'heavy' ? 2.4 : 3.4;
    const damage = (archetype === 'heavy' ? 11 : archetype === 'rusher' ? 8 : 9) * (team === 'red' ? waveCfg.damageScale : 1);

    const actor: ActorEntity = {
      id,
      name,
      team,
      archetype,
      rig,
      x,
      y: spawnY,
      z,
      vx: 0,
      vz: 0,
      yaw: team === 'blu' ? Math.PI : 0,
      hp: maxHp,
      maxHp,
      alive: true,
      koTimer: 0,
      koFallDir: Math.random() > 0.5 ? 1 : -1,
      hitFlashTimer: 0,
      walkPhase: Math.random() * Math.PI * 2,
      fireCooldown: 0,
      telegraphTimer: 0,
      hasToken: false,
      muzzleTimer: 0,
      targetX: x + (Math.random() - 0.5) * 4,
      targetZ: team === 'blu' ? z - 6 : z + 10,
      rethinkTimer: 0.4 + Math.random() * 1.2,
      crouching: false,
      damage,
      speed,
      respawnTimer: 0,
      tactic: team === 'blu' ? 'advance' : archetype === 'rusher' ? 'flank' : 'retreat_cover',
      tacticTimer: 0.4 + Math.random() * 0.8,
      coverSpot: null,
      burstRemaining: archetype === 'heavy' ? 24 : archetype === 'rusher' ? 16 : 18,
      aimLockTimer: 0,
      underFireTimer: 0,
      blockedSightTimer: 0,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      lastShotByPlayerTimer: 0,
      aiState: team === 'blu' ? 'COMBAT_STRAFE' : 'PATROL',
      swatRole: 'rear',
      crouchFactor: 0,
      lean: 0,
      magAmmo: archetype === 'heavy' ? 24 : archetype === 'rusher' ? 16 : 18,
      magSize: archetype === 'heavy' ? 24 : archetype === 'rusher' ? 16 : 18,
      isReloading: false,
      reloadTimer: 0,
      reactionTimer: 0,
      searchTimer: AI_CONSTANTS.SEARCH_DURATION_SEC + 1,
      lastKnownX: x,
      lastKnownZ: z,
      patrolX: x + (Math.random() - 0.5) * (explicitY && explicitY > 3 ? 5 : 14),
      patrolZ:
        explicitY && explicitY > 3
          ? z + (Math.random() - 0.5) * 4
          : team === 'blu'
            ? Math.max(-24, z - 8)
            : Math.min(18, z + 10),
      pieProgress: 0,
      pieSide: Math.random() > 0.5 ? 1 : -1,
      snapTurnTimer: 0,
      snapTurnYaw: team === 'blu' ? Math.PI : 0,
      // Stagger initial perception tightly across 0-80ms so NPCs detect on sight without frame spikes
      perceptionTimer: Math.random() * 0.08,
      cachedCanSee: false,
      cachedTargetX: OBJECTIVE_B.x,
      cachedTargetZ: OBJECTIVE_B.z,
      cachedTargetVx: 0,
      cachedTargetVz: 0,
      cachedTargetCrouching: false,
      cachedTargetActorId: null,
      cachedBestDist: 30,
    };

    this.actors.push(actor);
    if (team === 'red') {
      this.allHitboxes.push(...rig.hitboxes);
    }
    return actor;
  }

  private spawnInitialSquads(): void {
    this.clearActors();

    // Exact 3 allied BLU NPCs + 1 player = 4 total team members fighting side-by-side!
    const bluRoles: EnemyArchetype[] = ['rifleman', 'rusher', 'heavy'];
    for (let i = 0; i < BLU_SPAWNS.length; i++) {
      const sp = resolveCircleCollisions(BLU_SPAWNS[i].x, BLU_SPAWNS[i].z, 0.6, this.activeColliders);
      this.spawnActor('blu', bluRoles[i % bluRoles.length], sp.x, sp.z, BLU_NAMES[i]);
    }
    // Spawn full initial RED garrison across ALL 6 sector buildings (A–F), 4 roadside outposts & connecting roads
    this.spawnInitialRedGarrison();
  }

  private spawnInitialRedGarrison(): void {
    for (let i = 0; i < RED_SPAWNS.length; i++) {
      const sp = RED_SPAWNS[i];
      const jitterX = (Math.random() - 0.5) * 0.7;
      const jitterZ = (Math.random() - 0.5) * 0.7;
      const safe = resolveCircleCollisions(sp.x + jitterX, sp.z + jitterZ, 0.6, this.allColliders, sp.y);
      const archetype: EnemyArchetype =
        i % 5 === 0 ? 'heavy' : i % 3 === 0 ? 'rusher' : 'rifleman';
      this.spawnActor(
        'red',
        archetype,
        safe.x,
        safe.z,
        RED_NAMES[i % RED_NAMES.length],
        sp.y
      );
    }
    this._lowLightingCacheDirty = true;
    if (this.perfGov.tier === 'low') {
      this.syncLowLightingMaterials(true);
    }
  }

  private spawnRedWave(): void {
    // Only reinforce sectors not yet captured by BLU so captured progress is respected
    const uncaptured = this.sectorStates.filter((s) => s.owner !== 'blu');
    if (uncaptured.length === 0) return;
    const cfg = getWaveConfig(this.wave);
    const count = Math.min(8, cfg.enemyCount);
    for (let i = 0; i < count; i++) {
      const sec = uncaptured[i % uncaptured.length];
      // Pick the RED spawn closest to this uncaptured sector when available
      let bestSp = RED_SPAWNS[i % RED_SPAWNS.length];
      let bestD2 = Infinity;
      for (let j = 0; j < RED_SPAWNS.length; j++) {
        const cand = RED_SPAWNS[j];
        const dx = cand.x - sec.x;
        const dz = cand.z - sec.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestSp = cand;
        }
      }
      const jitterX = (Math.random() - 0.5) * 0.9;
      const jitterZ = (Math.random() - 0.5) * 0.9;
      const safe = resolveCircleCollisions(bestSp.x + jitterX, bestSp.z + jitterZ, 0.6, this.allColliders, bestSp.y);
      const roll = Math.random();
      const archetype: EnemyArchetype =
        roll < cfg.heavyRatio ? 'heavy' : roll < cfg.heavyRatio + cfg.rusherRatio ? 'rusher' : 'rifleman';
      this.spawnActor(
        'red',
        archetype,
        safe.x,
        safe.z,
        RED_NAMES[(i + this.wave) % RED_NAMES.length],
        bestSp.y
      );
    }
    this._lowLightingCacheDirty = true;
    if (this.perfGov.tier === 'low') {
      this.syncLowLightingMaterials(true);
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.isPortrait = this.camera.aspect < 0.85;
    this.baseFov = this.isPortrait ? 82 : 66;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = this.camera.aspect;
    this.vmCamera.fov = this.camera.fov;
    this.vmCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.round(w * this.deviceProfile.bloomScale)),
        Math.max(1, Math.round(h * this.deviceProfile.bloomScale))
      );
    }
  }

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.gameState === 'playing') e.preventDefault();
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.dragLookActive = false;
    this.ads = false;
    this.gamepadFiring = false;
    this.gamepadAds = false;
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.gamepadSprint = false;
    this.haptics.stopRumble();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.mouseDown = false;
      this.dragLookActive = false;
    }
  };

  private handlePointerLockChange = (): void => {
    const lockedNow = document.pointerLockElement === this.renderer.domElement;
    if (this.pointerLocked && !lockedNow) {
      this.lastPointerLockExitAt = performance.now();
    }
    this.pointerLocked = lockedNow;
    this.pointerLockPending = false;
    this.emitHud(true);
  };

  private handlePointerLockError = (): void => {
    this.pointerLockPending = false;
    this.lastPointerLockExitAt = performance.now();
  };

  private safeRequestPointerLock(): void {
    if (
      this.disposed ||
      this.pointerLocked ||
      this.pointerLockPending ||
      this.isSoftwareGl ||
      document.hidden ||
      window.matchMedia?.('(pointer: coarse)').matches
    ) {
      return;
    }
    const el = this.renderer?.domElement;
    if (!el || typeof el.requestPointerLock !== 'function') return;
    // Chromium forbids re-acquiring pointer lock immediately after user exit (~1.25s cooldown)
    if (this.lastPointerLockExitAt > 0 && performance.now() - this.lastPointerLockExitAt < 1400) {
      return;
    }
    try {
      this.pointerLockPending = true;
      const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            this.pointerLockPending = false;
          })
          .catch(() => {
            this.pointerLockPending = false;
            this.lastPointerLockExitAt = performance.now();
          });
      } else {
        this.pointerLockPending = false;
      }
    } catch {
      this.pointerLockPending = false;
      this.lastPointerLockExitAt = performance.now();
    }
  }

  private safeExitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore exit errors
      }
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    if (this.gameState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.gameState === 'playing') {
        this.pauseGame();
      } else if (this.gameState === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyH') {
      this.toggleHaptics();
      return;
    }

    if (code === 'KeyK') {
      this.toggleShadows();
      return;
    }

    if (this.gameState !== 'playing') return;

    this.audio.unlock();
    this.audio.setFireSources(FIRE_SPOTS);
    this.keys.add(code);

    if (code === 'KeyC') {
      this.toggleCrouch();
    } else if (code === 'KeyR') {
      this.startReload();
    } else if (code === 'KeyG') {
      this.throwGrenade();
    } else if (code === 'KeyF') {
      this.performMelee();
    } else if (code === 'Digit1') {
      this.switchWeapon('m4a1x');
    } else if (code === 'Digit2') {
      this.switchWeapon('m870');
    } else if (code === 'Digit3') {
      this.switchWeapon('g18');
    } else if (code === 'Space' && this.playerGrounded) {
      this.jump();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.gameState !== 'playing') return;
    const sens = this.ads ? 0.0014 : 0.0024;
    if (this.pointerLocked) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = Math.max(-1.15, Math.min(1.15, this.playerPitch - e.movementY * sens));
      this.swayX = THREE.MathUtils.clamp(this.swayX - e.movementX * 0.00055, -0.04, 0.04);
      this.swayY = THREE.MathUtils.clamp(this.swayY + e.movementY * 0.00045, -0.032, 0.032);
    } else if (this.dragLookActive) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.playerYaw -= dx * sens * 1.4;
      this.playerPitch = Math.max(-1.15, Math.min(1.15, this.playerPitch - dy * sens * 1.4));
      this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.0005, -0.04, 0.04);
      this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.0004, -0.032, 0.032);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.gameState !== 'playing') return;
    // Ignore clicks on HUD buttons or mobile touch controls overlay
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('button') || target.closest('[data-mobile-control="true"]'))) return;
    // On coarse touch devices, let MobileControls handle aiming/firing cleanly
    if (window.matchMedia?.('(pointer: coarse)').matches) return;

    this.audio.unlock();
    this.audio.setFireSources(FIRE_SPOTS);

    if (e.button === 2) {
      if (!this.ads) {
        this.ads = true;
        this.audio.playAds(true);
        this.haptics.trigger('ads_in');
      }
      this.emitHud(true);
      return;
    }

    if (e.button === 0) {
      this.mouseDown = true;
      this.semiLocked = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.safeRequestPointerLock();
      this.dragLookActive = !this.pointerLocked;
      // Fire immediate responsive shot on click!
      this.tryFirePlayerWeapon();
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
      this.dragLookActive = false;
      this.semiLocked = false;
    } else if (e.button === 2) {
      if (this.ads) {
        this.ads = false;
        this.audio.playAds(false);
        this.haptics.trigger('ads_out');
      }
      this.emitHud(true);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.gameState !== 'playing') return;
    const order: WeaponId[] = ['m4a1x', 'm870', 'g18'];
    const idx = order.indexOf(this.weaponId);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this.switchWeapon(order[nextIdx]);
  };

  // --- Public Mobile Touch Controls API ---
  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  public addTouchLook(dx: number, dy: number): void {
    if (this.gameState !== 'playing') return;
    const sens = this.ads ? 0.0028 : 0.0046;
    this.playerYaw -= dx * sens;
    this.playerPitch = Math.max(-1.15, Math.min(1.15, this.playerPitch - dy * sens));
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.0005, -0.035, 0.035);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.0004, -0.028, 0.028);
  }

  public setTouchFire(active: boolean): void {
    if (this.gameState !== 'playing') {
      this.touchFiring = false;
      return;
    }
    this.audio.unlock();
    this.touchFiring = active;
    if (active) {
      this.semiLocked = false;
      this.tryFirePlayerWeapon();
    } else {
      this.semiLocked = false;
    }
  }

  public toggleTouchAds(): void {
    if (this.gameState !== 'playing') return;
    this.ads = !this.ads;
    this.audio.playAds(this.ads);
    this.haptics.trigger(this.ads ? 'ads_in' : 'ads_out');
    this.emitHud(true);
  }

  public toggleCrouch(): void {
    if (this.gameState !== 'playing') return;
    this.crouching = !this.crouching;
    this.audio.playCrouch(this.crouching);
    this.haptics.trigger('weapon_switch', 0.48);
    this.emitHud(true);
  }

  public jump(): void {
    if (this.gameState !== 'playing' || !this.playerGrounded) return;
    this.playerVy = 5.4;
    this.playerGrounded = false;
    this.crouching = false;
    this.audio.playJump();
    this.haptics.trigger('jump');
  }

  // --- Public Multiplayer Entry Points ---
  public setPlayerCallsign(rawName: string): void {
    const check = validateNickname(rawName);
    if (!check.ok) return;
    this.playerCallsign = check.value;
    this.mp?.pushLocalPlayerState();
  }

  public async startPublicMatch(targetPlayers: LobbySize = 2): Promise<void> {
    this.audio.unlock();
    const role = await this.mp.joinPublicMatch(targetPlayers);
    if (
      (role === 'host' || role === 'client') &&
      !this.mp.getSnapshot().inLobby &&
      this.gameState !== 'playing'
    ) {
      this.startGame(true);
    }
  }

  public setPublicLobbySize(size: LobbySize): void {
    this.mp.setPublicLobbySize(size);
  }

  public async hostPrivateMatch(): Promise<string> {
    this.audio.unlock();
    const res = await this.mp.hostPrivateRoom();
    if (res.role === 'host') {
      this.startGame(true);
    }
    return res.roomCode;
  }

  public async joinPrivateMatch(code: string): Promise<boolean> {
    this.audio.unlock();
    const role = await this.mp.joinPrivateRoom(code);
    if (role === 'host' || role === 'client') {
      this.startGame(true);
      return true;
    }
    return false;
  }

  public leaveMultiplayer(): void {
    this.mp.disconnect();
    this.clearRemotePlayers();
    this.returnToTitle();
  }

  // --- Public Game State Transitions ---
  public startGame(isMultiplayerSession = false): void {
    if (!isMultiplayerSession && this.mpSnapshot.active) {
      this.mp.disconnect();
      this.clearRemotePlayers();
    }
    this.audio.unlock();
    this.audio.setFireSources(FIRE_SPOTS);
    this.audio.setPaused(false);
    this.haptics.trigger('weapon_switch', 0.9);
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.ads = false;
    this.crouching = false;
    this.handleResize();

    this.gameState = 'playing';
    this.outcome = null;
    this.elapsed = 0;
    this.defeatDelayTimer = 0;
    this.hitstopTimer = 0;

    this.playerX = PLAYER_SPAWN.x + (this.mp.isClient() ? (Math.random() - 0.5) * 4 : 0);
    this.playerZ = PLAYER_SPAWN.z + (this.mp.isClient() ? (Math.random() - 0.5) * 2.5 : 0);
    this.playerY = getTerrainHeight(this.playerX, this.playerZ);
    this.playerVy = 0;
    this.playerGrounded = true;
    this.playerYaw = PLAYER_SPAWN.yaw;
    this.playerPitch = 0.015;
    this.eyeHeight = 1.66;

    this.sectorStates = WARFARE_SECTORS.map((s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      z: s.z,
      radius: s.radius,
      owner: s.initialOwner,
      progress: s.initialOwner === 'blu' ? 1 : s.initialOwner === 'red' ? -1 : 0,
      contested: false,
    }));
    this.hp = 100;
    this.ap = 50;
    this.timeSinceDamage = 0;
    this.targetScore = this.sectorStates.length;
    this.bluScore = countOwnedSectors(this.sectorStates, 'blu');
    this.redScore = countOwnedSectors(this.sectorStates, 'red');
    this.objectiveTimer = 45;
    this.captureProgress = 0.25;
    this.wave = 1;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.score = 0;
    this.grenadesCount = 2;
    this.killFeed = [];

    this.weaponStates = {
      m4a1x: {
        ammo: this.getEffectiveSpec('m4a1x').magSize,
        reserve: this.getEffectiveSpec('m4a1x').reserveStart,
      },
      m870: {
        ammo: this.getEffectiveSpec('m870').magSize,
        reserve: this.getEffectiveSpec('m870').reserveStart,
      },
      g18: {
        ammo: this.getEffectiveSpec('g18').magSize,
        reserve: this.getEffectiveSpec('g18').reserveStart,
      },
    };
    this.switchWeapon('m4a1x', true);
    this.reloading = false;
    this.fireTimer = 0;
    this.sprintLockTimer = 0;
    this.sprinting = false;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.recoilKickZ = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.damageDirAlpha = 0;
    this.hitMarkerAlpha = 0;

    this.updateRoomCulling(true);

    if (!this.mp.isClient()) {
      this.spawnInitialSquads();
      if (isMultiplayerSession && this.mp.isHost()) {
        this.mp.broadcast({ type: 'match_reset' });
      }
    } else if (this.pendingRemoteNpcs) {
      this.reconcileRemoteNpcs(this.pendingRemoteNpcs);
      this.pendingRemoteNpcs = null;
    }
    if (this.pendingRemotePlayers) {
      const pending = this.pendingRemotePlayers;
      this.pendingRemotePlayers = null;
      this.reconcileRemotePlayers(pending);
    }

    if (this.perfGov.mode === 'auto') {
      this.perfGov.startBenchmark();
    } else {
      this.applyPerfTier(this.perfGov.tier);
    }

    document.body.dataset.state = 'playing';
    if (this.activeViewmodel) this.activeViewmodel.root.visible = true;
    if (isMultiplayerSession && this.mp.isActive()) {
      this.mp.pushLocalPlayerState();
    }
    this.emitHud(true);

    this.safeRequestPointerLock();
  }

  public pauseGame(): void {
    if (this.gameState !== 'playing') return;
    this.gameState = 'paused';
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.ads = false;
    this.gamepadFiring = false;
    this.gamepadAds = false;
    this.sprintLockTimer = 0;
    this.sprinting = false;
    this.haptics.stopRumble();
    this.audio.setPaused(true);
    this.safeExitPointerLock();
    document.body.dataset.state = 'paused';
    this.emitHud(true);
  }

  public resumeGame(): void {
    if (this.gameState !== 'paused') return;
    this.gameState = 'playing';
    this.audio.setPaused(false);
    document.body.dataset.state = 'playing';
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.gameState = 'title';
    this.outcome = null;
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.ads = false;
    this.sprintLockTimer = 0;
    this.sprinting = false;
    this.audio.setPaused(true);
    this.safeExitPointerLock();
    document.body.dataset.state = 'title';
    if (this.activeViewmodel) this.activeViewmodel.root.visible = false;
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setFireSources(FIRE_SPOTS);
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud(true);
  }

  public toggleHaptics(): void {
    const next = !this.haptics.isEnabled();
    this.haptics.setEnabled(next);
    if (next) {
      this.haptics.trigger('weapon_switch', 0.9);
    }
    this.emitHud(true);
  }

  public switchWeapon(id: WeaponId, silent = false): void {
    if (this.weaponId === id && !silent) return;
    this.weaponId = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.switchAnim = 1.0;
    this.ads = false;
    this.pumpAnim = 0;
    (Object.keys(this.viewmodels) as WeaponId[]).forEach((k) => {
      const vm = this.viewmodels[k];
      if (vm) vm.root.visible = k === id && this.gameState !== 'title';
    });
    this.activeViewmodel = this.viewmodels[id] ?? null;
    if (!silent) {
      this.audio.playWeaponSwitch(id);
      this.haptics.trigger('weapon_switch');
    }
    this.emitHud(true);
  }

  public startReload(): void {
    if (this.reloading || this.gameState !== 'playing') return;
    const spec = this.getEffectiveSpec(this.weaponId);
    const ws = this.weaponStates[this.weaponId];
    if (ws.ammo >= spec.magSize || ws.reserve <= 0) return;

    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.reloadMagSoundDone = false;
    this.reloadBoltSoundDone = false;
    this.ads = false;
    this.muzzleTimer = 0;
    if (this.activeViewmodel) {
      this.activeViewmodel.muzzleSprite.material.opacity = 0;
    }
    this.audio.playReloadStart(this.weaponId);
    this.haptics.trigger('reload_start');
    this.emitHud(true);
  }

  public throwGrenade(): void {
    if (this.grenadesCount <= 0 || this.gameState !== 'playing') return;
    const slot = this.fxPools.grenades.find((g) => !g.active);
    if (!slot) return;

    this.grenadesCount -= 1;
    this.audio.playGrenadeThrow();
    this.haptics.trigger('grenade_throw');

    this.camera.getWorldDirection(_dir);
    slot.active = true;
    slot.x = this.camera.position.x + _dir.x * 0.6;
    slot.y = this.camera.position.y - 0.1 + _dir.y * 0.4;
    slot.z = this.camera.position.z + _dir.z * 0.6;
    slot.vx = _dir.x * 16.5;
    slot.vy = _dir.y * 16.5 + 4.8;
    slot.vz = _dir.z * 16.5;
    slot.fuse = 1.75;
    slot.bounces = 0;
    slot.mesh.position.set(slot.x, slot.y, slot.z);
    slot.mesh.visible = true;
    this.emitHud(true);
  }

  public performMelee(): void {
    if (this.gameState !== 'playing' || this.meleeTimer > 0) return;
    const spec = this.getEffectiveSpec(this.weaponId);
    const hasBayonet = spec.muzzleId === 'bayonet';
    this.meleeTimer = hasBayonet ? 0.52 : 0.62;
    this.meleeAnim = 1.0;
    this.reloading = false;
    this.ads = false;

    this.ndcCenter.set(0, 0);
    this.raycaster.setFromCamera(this.ndcCenter, this.camera);
    this.raycaster.far = spec.meleeReach;
    const rayTargets =
      this.remoteHitboxes.length > 0 ? this.allHitboxes.concat(this.remoteHitboxes) : this.allHitboxes;
    const hits = this.raycaster.intersectObjects(rayTargets, false);

    let hitSomething = false;
    if (hits.length > 0) {
      const hit = hits[0];
      const remoteId = hit.object.userData.remotePlayerId as string | undefined;
      if (remoteId) {
        const rp = this.remotePlayers.get(remoteId);
        if (rp && rp.alive) {
          hitSomething = true;
          const meleeLabel = hasBayonet ? getTranslations(this.language).hud.bayonetWeapon : getTranslations(this.language).hud.meleeWeapon;
          if (this.mp.isClient()) {
            this.mp.sendToHost({
              type: 'hit',
              targetId: remoteId,
              damage: spec.bayonetDamage,
              headshot: false,
              weaponName: meleeLabel,
              shooterId: this.mp.getPeerId(),
            });
          } else if (this.mp.isHost()) {
            this.mp.sendToPeer(remoteId, {
              type: 'player_damage',
              targetId: remoteId,
              damage: spec.bayonetDamage,
              fromName: this.playerCallsign,
              attackerX: this.playerX,
              attackerZ: this.playerZ,
            });
          }
          rp.hitFlashTimer = 0.065;
          this.hitMarker = 'hit';
          this.hitMarkerAlpha = 1.0;
          this.spawnImpactBurst(hit.point.x, hit.point.y, hit.point.z, 0xd8a88a, 4);
        }
      } else {
        const actorId = hit.object.userData.actorId as string | undefined;
        const actor = actorId ? this.actors.find((a) => a.id === actorId && a.alive) : undefined;
        if (actor) {
          hitSomething = true;
          const tHud = getTranslations(this.language).hud;
          const meleeLabel = hasBayonet ? tHud.bayonetWeapon : tHud.meleeWeapon;
          if (this.mp.isClient()) {
            actor.hitFlashTimer = 0.065;
            this.mp.sendToHost({
              type: 'hit',
              targetId: actor.id,
              damage: spec.bayonetDamage,
              headshot: false,
              weaponName: meleeLabel,
              shooterId: this.mp.getPeerId(),
            });
            this.hitMarker = 'hit';
          } else {
            const killed = this.damageActor(
              actor,
              spec.bayonetDamage,
              false,
              meleeLabel,
              tHud.you,
              this.playerX,
              this.playerZ
            );
            this.hitMarker = killed ? 'kill' : 'hit';
          }
          this.hitMarkerAlpha = 1.0;
          this.spawnImpactBurst(hit.point.x, hit.point.y, hit.point.z, 0xd8a88a, 4);
        }
      }
    }
    this.audio.playMeleeSlash(hasBayonet, hitSomething);
    this.trauma = Math.min(1, this.trauma + (hitSomething ? 0.34 : 0.14));
  }

  private isPlayerFireHeld(): boolean {
    return this.mouseDown || this.touchFiring || this.gamepadFiring;
  }

  private tryFirePlayerWeapon(): void {
    if (this.gameState !== 'playing' || this.reloading || this.fireTimer > 0) return;
    const spec = this.getEffectiveSpec(this.weaponId);
    if (spec.fireMode !== 'auto' && this.semiLocked) return;

    const ws = this.weaponStates[this.weaponId];
    if (ws.ammo <= 0) {
      this.audio.playDryFire();
      this.haptics.trigger('dry_fire');
      this.semiLocked = true;
      this.startReload();
      return;
    }

    // Firing immediately cancels sprint and locks sprint until shooting stops + brief recovery.
    const wasSprinting = this.sprinting;
    this.sprinting = false;
    this.sprintLockTimer = SPRINT_FIRE_LOCK_SEC;

    ws.ammo -= 1;
    this.shotsFired += 1;
    this.fireTimer = 60 / spec.rpm;
    if (spec.fireMode !== 'auto') this.semiLocked = true;
    if (this.weaponId === 'm870') this.pumpAnim = 1.0;
    if (wasSprinting) this.emitHud(true);

    // Tactile multi-channel 3D audio + gamepad/keyboard haptic recoil feedback
    this.audio.playGunshot(this.weaponId, 0, true, undefined, {
      suppressed: spec.suppressed,
      soundScale: spec.soundScale,
    });
    const fireHaptic: HapticEventKind =
      this.weaponId === 'm870' ? 'fire_m870' : this.weaponId === 'g18' ? 'fire_g18' : 'fire_m4a1x';
    this.haptics.trigger(fireHaptic, (this.ads ? 0.85 : 1.0) * (spec.suppressed ? 0.65 : 1.0));
    this.muzzleTimer = spec.suppressed ? 0.032 : 0.055;
    this.localFiringVisualTimer = 0.14;
    if (this.activeViewmodel) {
      this.activeViewmodel.muzzleSprite.material.opacity = Math.min(0.96, 0.96 * spec.flashScale);
      this.activeViewmodel.muzzleSprite.material.rotation = Math.random() * Math.PI * 2;
      this.activeViewmodel.muzzleSprite.scale.setScalar(
        ((spec.id === 'm870' ? 0.65 : 0.44) + Math.random() * 0.14) * Math.max(0.28, spec.flashScale)
      );
    }

    // Physical recoil kick, micro roll & camera climb
    const yawKick = (Math.random() - 0.5) * 2 * spec.recoilYaw;
    const rollKick = (Math.random() > 0.5 ? 1 : -1) * (spec.id === 'm870' ? 0.038 : 0.014);
    this.recoilPitchOffset += spec.recoilPitch * (this.ads ? 0.72 : 1.0);
    this.recoilYawOffset += yawKick;
    this.recoilRollOffset += rollKick;
    this.recoilKickZ = Math.min(0.155, this.recoilKickZ + spec.recoilKickZ * 1.15);
    this.barrelHeat = Math.min(1, this.barrelHeat + (spec.id === 'm870' ? 0.25 : 0.08));
    this.boltKick = 1.0;
    this.bloom = Math.min(0.065, this.bloom + (spec.id === 'm4a1x' ? 0.0085 : 0.018));
    this.trauma = Math.min(1, this.trauma + (spec.id === 'm870' ? 0.52 : 0.22));

    // Eject spinning brass shell casing from right side of receiver
    this.spawnShellCasing();

    // Gunfire muzzle smoke puff drifting up into the sunlit air (compute muzzle world pos once per shot)
    if (this.activeViewmodel) {
      this.camera.updateMatrixWorld();
      this.activeViewmodel.muzzlePoint.getWorldPosition(_v1);
      _v1.applyMatrix4(this.camera.matrixWorld);
    } else {
      this.camera.getWorldPosition(_v1);
    }
    this.spawnImpactBurst(_v1.x, _v1.y + 0.02, _v1.z, 0xd8d0c4, spec.id === 'm870' ? 3 : 1);

    // Tiered muzzle flash illumination on weapon & nearby surfaces (HIGH: soft, MEDIUM: short, LOW: sprite-only)
    const perfCfg = this.perfGov.getConfig();
    if (perfCfg.muzzleFlashMode !== 'sprite_only' && perfCfg.muzzleFlashDuration > 0) {
      const flashScale = Math.max(0.35, spec.flashScale);
      this.muzzleLightDuration = spec.suppressed ? perfCfg.muzzleFlashDuration * 0.6 : perfCfg.muzzleFlashDuration;
      this.muzzleLightTimer = this.muzzleLightDuration;
      this.vmMuzzlePeak = perfCfg.vmMuzzleLightIntensity * flashScale;
      this.worldMuzzlePeak = perfCfg.worldMuzzleLightIntensity * flashScale;
      if (this.vmMuzzleLight) this.vmMuzzleLight.intensity = this.vmMuzzlePeak;
      if (this.worldMuzzleLight && this.worldMuzzleLight.visible) {
        this.worldMuzzleLight.position.set(_v1.x, _v1.y + 0.08, _v1.z);
        this.worldMuzzleLight.intensity = this.worldMuzzlePeak;
      }
    } else {
      this.muzzleLightTimer = 0;
      if (this.vmMuzzleLight) this.vmMuzzleLight.intensity = 0;
      if (this.worldMuzzleLight) this.worldMuzzleLight.intensity = 0;
    }

    // Ballistic raycast per pellet
    const moving = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD');
    const spread = computeWeaponSpread(spec, {
      ads: this.ads,
      moving,
      crouching: this.crouching,
      bloom: this.bloom,
    });

    // Build active hitbox target list once per shot (skipping dead/hidden actors)
    this._rayTargets.length = 0;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (!a.alive || !a.rig.root.visible) continue;
      for (let h = 0; h < a.rig.hitboxes.length; h++) this._rayTargets.push(a.rig.hitboxes[h]);
    }
    for (let i = 0; i < this.remoteHitboxes.length; i++) this._rayTargets.push(this.remoteHitboxes[i]);

    let anyHit = false;
    let bestMarker: 'none' | 'hit' | 'kill' | 'headshot' = 'none';

    for (let p = 0; p < spec.pellets; p++) {
      this.ndcCenter.set(
        (Math.random() - 0.5) * 2 * spread * 1.65,
        (Math.random() - 0.5) * 2 * spread * 1.65
      );
      this.raycaster.setFromCamera(this.ndcCenter, this.camera);
      this.raycaster.far = spec.range;

      const hits = this.raycaster.intersectObjects(this._rayTargets, false);
      let hasEndPoint = false;

      if (hits.length > 0) {
        const hit = hits[0];
        const remoteId = hit.object.userData.remotePlayerId as string | undefined;
        if (remoteId) {
          const rp = this.remotePlayers.get(remoteId);
          if (
            rp &&
            rp.alive &&
            hasLineOfSight(
              this.camera.position.x,
              this.camera.position.z,
              hit.point.x,
              hit.point.z,
              this.activeColliders,
              1.35,
              this.camera.position.y,
              hit.point.y
            )
          ) {
            anyHit = true;
            _endPt.copy(hit.point);
            hasEndPoint = true;
            const isHead = hit.object.userData.hitPart === 'head';
            const falloff = distanceFalloff(hit.distance, spec.range);
            const dmg = spec.damage * falloff * (isHead ? spec.headshotMultiplier : 1.0);
            if (this.mp.isClient()) {
              this.mp.sendToHost({
                type: 'hit',
                targetId: remoteId,
                damage: Math.round(dmg),
                headshot: isHead,
                weaponName: spec.name,
                shooterId: this.mp.getPeerId(),
              });
            } else if (this.mp.isHost()) {
              this.mp.sendToPeer(remoteId, {
                type: 'player_damage',
                targetId: remoteId,
                damage: Math.round(dmg),
                fromName: this.playerCallsign,
                attackerX: this.playerX,
                attackerZ: this.playerZ,
              });
            }
            rp.hitFlashTimer = 0.065;
            if (bestMarker === 'none' || bestMarker === 'hit') {
              bestMarker = isHead ? 'headshot' : 'hit';
            }
            this.spawnImpactBurst(hit.point.x, hit.point.y, hit.point.z, 0xd8a88a, 2);
            if (p === 0) {
              this.audio.playImpact('flesh', hit.point.x, hit.point.y, hit.point.z);
            }
          }
        } else {
          const actorId = hit.object.userData.actorId as string;
          const actor = this.actors.find((a) => a.id === actorId && a.alive);
          if (
            actor &&
            hasLineOfSight(
              this.camera.position.x,
              this.camera.position.z,
              hit.point.x,
              hit.point.z,
              this.activeColliders,
              1.35,
              this.camera.position.y,
              hit.point.y
            )
          ) {
            anyHit = true;
            _endPt.copy(hit.point);
            hasEndPoint = true;
            const isHead = hit.object.userData.hitPart === 'head';
            const falloff = distanceFalloff(hit.distance, spec.range);
            const dmg = spec.damage * falloff * (isHead ? spec.headshotMultiplier : 1.0);

            if (this.mp.isClient()) {
              // Client never deducts NPC HP authoritatively — send hit request to Host!
              actor.hitFlashTimer = 0.065;
              actor.rig.hitFlashMeshes.forEach((m) => {
                (m.material as THREE.MeshStandardMaterial).color.setHex(0xffe0b8);
              });
              this.mp.sendToHost({
                type: 'hit',
                targetId: actor.id,
                damage: Math.round(dmg),
                headshot: isHead,
                weaponName: spec.name,
                shooterId: this.mp.getPeerId(),
              });
              if (bestMarker === 'none' || bestMarker === 'hit') {
                bestMarker = isHead ? 'headshot' : 'hit';
              }
            } else {
              const killed = this.damageActor(actor, dmg, isHead, spec.name, getTranslations(this.language).hud.you, this.playerX, this.playerZ);
              if (killed) {
                bestMarker = isHead ? 'headshot' : 'kill';
              } else if (bestMarker === 'none' || bestMarker === 'hit') {
                bestMarker = isHead ? 'headshot' : 'hit';
              }
            }
            this.spawnImpactBurst(hit.point.x, hit.point.y, hit.point.z, 0xd8a88a, 2);
            if (p === 0) {
              this.audio.playImpact('flesh', hit.point.x, hit.point.y, hit.point.z);
            }
          }
        }
      }

      if (!hasEndPoint) {
        // Environment impact trace (zero allocation!)
        this.raycaster.ray.at(Math.min(48, spec.range), _endPt);
        const envHits = this.raycaster.intersectObjects(this.envMeshes, true);
        if (envHits.length > 0 && envHits[0].distance < 55) {
          _endPt.copy(envHits[0].point);
          this.spawnImpactBurst(envHits[0].point.x, envHits[0].point.y, envHits[0].point.z, 0xc8b9a0, 3);
          if (p === 0) {
            // Check nearest active collider kind to play authentic metal / wood / concrete 3D impact
            const hitCol = this.activeColliders.find(
              (c) =>
                Math.abs(envHits[0].point.x - c.x) <= c.w * 0.55 + 0.35 &&
                Math.abs(envHits[0].point.z - c.z) <= c.d * 0.55 + 0.35
            );
            const surf: 'concrete' | 'metal' | 'wood' =
              hitCol?.kind === 'car' ? 'metal' : hitCol?.kind === 'crate' || hitCol?.kind === 'sandbag' ? 'wood' : 'concrete';
            this.audio.playImpact(surf, envHits[0].point.x, envHits[0].point.y, envHits[0].point.z);
          }
        }
      }

      if (p === 0 || p % 3 === 0) {
        this.spawnTracer(_v1, _endPt, this.fxPools.tracerMatPlayer, 0.065);
      }

      // Near-miss suppression: shots flying close to RED soldiers make them flinch & dive for cover!
      if (p === 0) {
        const rayOrigin = this.raycaster.ray.origin;
        const rayDir = this.raycaster.ray.direction;
        const maxDist = _endPt.distanceTo(rayOrigin);
        for (const a of this.actors) {
          if (a.team !== 'red' || !a.alive) continue;
          const toAx = a.x - rayOrigin.x;
          const toAy = 1.25 - rayOrigin.y;
          const toAz = a.z - rayOrigin.z;
          const proj = toAx * rayDir.x + toAy * rayDir.y + toAz * rayDir.z;
          if (proj < 1.5 || proj > maxDist + 1.5) continue;
          const perpX = rayOrigin.x + rayDir.x * proj - a.x;
          const perpY = rayOrigin.y + rayDir.y * proj - 1.25;
          const perpZ = rayOrigin.z + rayDir.z * proj - a.z;
          const perpDistSq = perpX * perpX + perpY * perpY + perpZ * perpZ;
          if (perpDistSq < 5.2) {
            a.underFireTimer = Math.max(a.underFireTimer, 2.2);
            if (a.tactic === 'peek_fire' && Math.random() < 0.55) {
              a.tactic = 'cover_hold';
              a.tacticTimer = 0.8 + Math.random() * 0.9;
              a.burstRemaining = 0;
            }
          }
        }
      }
    }

    if (anyHit) {
      this.shotsHit += 1;
      this.hitMarker = bestMarker;
      this.hitMarkerAlpha = 1.0;
      const mKind = bestMarker === 'none' ? 'hit' : bestMarker;
      this.audio.playHitMarker(mKind);
      this.haptics.trigger(mKind);
    }

    if (ws.ammo === 0 && ws.reserve > 0) {
      this.startReload();
    }
    this.emitHud(true);
  }

  private damageActor(
    actor: ActorEntity,
    dmg: number,
    headshot: boolean,
    weaponName: string,
    killerLabel?: string,
    attackerX?: number,
    attackerZ?: number,
    suppressNetBroadcast = false
  ): boolean {
    const tHud = getTranslations(this.language).hud;
    const resolvedKiller = killerLabel ?? tHud.you;
    if (!actor.alive) return false;
    actor.hp -= dmg;
    actor.hitFlashTimer = 0.065;
    actor.underFireTimer = 2.8;
    if (weaponName !== 'RPK') {
      actor.lastShotByPlayerTimer = 4.5;
    }
    if (actor.hp > 0) {
      // Instant hit-from-behind reaction: snap immediately toward incoming fire direction!
      const srcX = attackerX ?? (weaponName !== 'RPK' ? this.playerX : actor.cachedTargetX);
      const srcZ = attackerZ ?? (weaponName !== 'RPK' ? this.playerZ : actor.cachedTargetZ);
      actor.snapTurnYaw = Math.atan2(srcX - actor.x, srcZ - actor.z);
      actor.snapTurnTimer = 0.7;
      actor.lastKnownX = srcX;
      actor.lastKnownZ = srcZ;
      actor.searchTimer = 0;
      actor.reactionTimer = AI_CONSTANTS.REACTION_TIME_SEC; // Immediate combat response when hit
      actor.perceptionTimer = 0;

      // Mandatory low-HP concealment (<40% HP): run to nearest cover & enter COVER_HIDE!
      if (actor.hp / actor.maxHp < AI_CONSTANTS.LOW_HP_HIDE_RATIO) {
        actor.aiState = 'COVER_HIDE';
        actor.tactic = actor.coverSpot ? 'cover_hold' : 'retreat_cover';
        actor.tacticTimer = 1.4 + Math.random() * 0.6;
        actor.burstRemaining = 0;
        actor.rethinkTimer = 0;
      } else if (actor.magAmmo > 0 && !actor.isReloading) {
        // Above critical HP: return sustained fire immediately instead of hiding/pausing!
        actor.fireCooldown = Math.min(actor.fireCooldown, 0.04);
        actor.burstRemaining = actor.magAmmo;
        actor.tacticTimer = 0;
      }
    }
    actor.rig.hitFlashMeshes.forEach((m) => {
      (m.material as THREE.MeshStandardMaterial).color.setHex(0xffe0b8);
    });

    if (actor.hp <= 0) {
      actor.alive = false;
      actor.hp = 0;
      actor.koTimer = 0.001;
      actor.hasToken = false;
      actor.rig.muzzleSprite.material.opacity = 0;

      if (actor.team === 'red') {
        this.spawnDroppedWeapon(actor);
        const isLocalKill = isLocalKillerLabel(resolvedKiller);
        if (isLocalKill) {
          this.kills += 1;
          if (headshot) this.headshots += 1;
          const pts = (actor.archetype === 'heavy' ? 180 : 100) + (headshot ? 75 : 0);
          this.score += pts;
          this.hitstopTimer = headshot ? 0.048 : 0.028;
        }
        this.pushKillFeed(resolvedKiller, actor.name, weaponName, headshot, 'blu');
        this.checkWaveClear();
      } else {
        actor.rig.weaponPivot.visible = false;
        this.pushKillFeed(actor.name, tHud.ally, 'RPK', false, 'red');
      }
      if (this.mp.isHost() && !suppressNetBroadcast) {
        const isLocalKill = isLocalKillerLabel(resolvedKiller);
        this.mp.broadcast({
          type: 'hit_confirmed',
          targetId: actor.id,
          hp: 0,
          dead: true,
          headshot,
          killerName: isLocalKill ? this.playerCallsign : resolvedKiller,
          weaponName,
          shooterId: isLocalKill ? this.mp.getPeerId() : '',
        });
      }
      return true;
    }
    return false;
  }

  private pushKillFeed(killer: string, victim: string, weapon: string, headshot: boolean, team: Team): void {
    this.killFeed.unshift({
      id: this.nextFeedId++,
      killer,
      victim,
      weapon,
      headshot,
      team,
      time: this.elapsed,
    });
    if (this.killFeed.length > 5) this.killFeed.pop();
  }

  private checkWaveClear(): void {
    let aliveRed = 0;
    for (let i = 0; i < this.actors.length; i++) {
      if (this.actors[i].team === 'red' && this.actors[i].alive) aliveRed++;
    }
    if (aliveRed === 0) {
      this.wave += 1;
      // Replenish ammo & partial armor between waves!
      this.ap = Math.min(this.maxAp, this.ap + 25);
      this.hp = Math.min(this.maxHp, this.hp + 20);
      this.grenadesCount = Math.min(3, this.grenadesCount + 1);
      for (const k of Object.keys(this.weaponStates) as WeaponId[]) {
        const eff = this.getEffectiveSpec(k);
        this.weaponStates[k].reserve = Math.min(
          eff.reserveStart * 2,
          this.weaponStates[k].reserve + Math.round(eff.magSize * 1.5)
        );
      }

      // Match NEVER ends until ALL 6 sectors (A–F) are captured by BLU!
      if (hasCapturedAllSectors(this.sectorStates, 'blu')) {
        this.finishRun('victory');
      } else {
        this.objectiveTimer = 45;
        this.captureProgress = 0.25;
        this.spawnRedWave();
      }
    }
  }

  private finishRun(outcome: GameOutcome): void {
    if (this.gameState === 'gameover') return;
    this.outcome = outcome;
    this.gameState = 'gameover';
    this.keys.clear();
    this.mouseDown = false;
    this.ads = false;
    this.gamepadFiring = false;
    this.gamepadAds = false;
    this.haptics.stopRumble();
    document.exitPointerLock?.();
    document.body.dataset.state = 'gameover';

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore storage errors
      }
    }

    this.onRunEnd({
      outcome,
      score: this.score,
      bestScore: this.bestScore,
      kills: this.kills,
      headshots: this.headshots,
      accuracy: calcAccuracy(this.shotsFired, this.shotsHit),
      bluScore: this.bluScore,
      redScore: this.redScore,
      elapsed: this.elapsed,
      wave: this.wave,
    });
    this.emitHud(true);
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, mat: THREE.MeshBasicMaterial, maxLife: number): void {
    this.fxPools.spawnTracer(from, to, mat, maxLife);
  }

  private spawnShellCasing(): void {
    const shells = this.fxPools.shells;
    let activeCount = 0;
    let slot = null;
    for (let i = 0; i < shells.length; i++) {
      const s = shells[i];
      if (s.active) activeCount++;
      else if (!slot) slot = s;
    }
    if (!slot || activeCount >= this.activeShellCap) return;
    slot.active = true;
    slot.life = 1.6;
    slot.bounces = 0;
    slot.isShotgun = this.weaponId === 'm870';
    this.camera.getWorldDirection(_dir);
    // Right vector perpendicular to look
    _v1.set(-_dir.z, 0, _dir.x).normalize();
    slot.mesh.position
      .copy(this.camera.position)
      .addScaledVector(_dir, 0.42)
      .addScaledVector(_v1, 0.22);
    slot.mesh.position.y -= 0.12;
    slot.vx = _v1.x * (2.6 + Math.random() * 1.4) + _dir.x * 0.3;
    slot.vy = 2.0 + Math.random() * 1.2;
    slot.vz = _v1.z * (2.6 + Math.random() * 1.4) + _dir.z * 0.3;
    slot.rx = (Math.random() - 0.5) * 26;
    slot.ry = (Math.random() - 0.5) * 26;
    slot.rz = (Math.random() - 0.5) * 26;
    slot.mesh.visible = true;
  }

  private spawnImpactBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    this.fxPools.spawnImpactBurst(x, y, z, colorHex, count, this.activeDustCap);
  }

  private detonateGrenade(g: GrenadeEntity): void {
    g.active = false;
    g.mesh.visible = false;

    const distToPlayer = Math.hypot(g.x - this.playerX, g.z - this.playerZ);
    this.audio.playExplosion(distToPlayer, { x: g.x, y: g.y, z: g.z });
    const blastHaptic = Math.max(0.28, Math.min(1.0, 1.0 - distToPlayer / 32));
    this.haptics.trigger('explosion', blastHaptic);
    this.trauma = Math.min(1, this.trauma + Math.max(0.2, 0.95 - distToPlayer * 0.03));

    // Massive dust + flame burst
    this.spawnImpactBurst(g.x, g.y + 0.5, g.z, 0x3b352d, 10);
    this.spawnImpactBurst(g.x, g.y + 0.8, g.z, 0xffaa44, 6);

    // Splash damage to RED enemies inside blast radius
    const blastRadius = 7.8;
    const grenadeLabel = getTranslations(this.language).hud.grenadeWeapon;
    for (const actor of this.actors) {
      if (!actor.alive || actor.team !== 'red') continue;
      const d = Math.hypot(actor.x - g.x, actor.z - g.z);
      if (d <= blastRadius) {
        const dmg = 160 * (1 - d / blastRadius) + 25;
        if (this.mp.isClient()) {
          this.mp.sendToHost({
            type: 'hit',
            targetId: actor.id,
            damage: Math.round(dmg),
            headshot: false,
            weaponName: grenadeLabel,
            shooterId: this.mp.getPeerId(),
          });
        } else {
          this.damageActor(actor, dmg, false, grenadeLabel);
        }
      }
    }

    // Small self-damage if standing right on it
    if (distToPlayer < 4.5) {
      const selfDmg = 34 * (1 - distToPlayer / 4.5);
      this.applyPlayerDamage(selfDmg, g.x, g.z);
    }
    this.emitHud(true);
  }

  private applyPlayerDamage(dmg: number, sourceX: number, sourceZ: number): void {
    if (this.gameState !== 'playing' || this.hp <= 0) return;
    const res = applyArmorDamage(this.hp, this.ap, dmg);
    if (res.hp < this.hp || res.ap < this.ap) {
      this.timeSinceDamage = 0;
    }
    this.hp = res.hp;
    this.ap = res.ap;
    this.damageFlash = Math.min(1, this.damageFlash + 0.65);
    this.trauma = Math.min(1, this.trauma + (res.armorBroken ? 0.52 : 0.34));
    this.audio.playPlayerHurt(res.armorBroken);
    this.haptics.trigger(res.armorBroken ? 'armor_break' : 'player_hurt', Math.max(0.55, Math.min(1.0, dmg / 18)));

    // Relative directional hit indicator angle
    const worldAngle = Math.atan2(sourceX - this.playerX, sourceZ - this.playerZ);
    this.damageDirAngle = worldAngle - this.playerYaw;
    this.damageDirAlpha = 1.0;

    if (this.hp <= 0) {
      this.defeatDelayTimer = 0.55;
    }
    this.emitHud(true);
  }

  // --- Simulation Tick ---
  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastPerfTime) * 0.001;
    this.lastPerfTime = now;
    const dt = clampDt(rawDt);
    this.worldTime += dt;

    // Poll gamepad input & decay tactile impulse every frame
    this.pollGamepad(dt);
    this.haptics.update(dt);

    if (this.gameState === 'title') {
      this.updateTitleCamera(dt);
      this.updateEnvironmentFX(dt);
      if (!this.mp.isClient()) {
        this.updateAmbientSkirmish(dt);
      }
    } else if (this.gameState === 'playing') {
      this.localFiringVisualTimer = Math.max(0, this.localFiringVisualTimer - dt);
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.elapsed += dt;
        this.updatePlayer(dt);
        this.updateWeapon(dt);
        if (this.mp.isClient()) {
          this.updateRemoteNpcs(dt);
        } else {
          this.updateActors(dt);
          this.updateObjective(dt);
        }
        this.updateRemotePlayers(dt);
        this.updateGrenades(dt);
        if (this.hp > 0) {
          const prevHpInt = Math.round(this.hp);
          const regen = stepHealthRegen(this.hp, this.maxHp, this.timeSinceDamage, dt);
          this.hp = regen.hp;
          this.timeSinceDamage = regen.timeSinceDamage;
          if (regen.healed && Math.round(this.hp) !== prevHpInt) {
            this.emitHud(true);
          }
        }
      }
      this.updateEnvironmentFX(dt);
      this.updateTransients(dt);
      this.syncPlayerCamera(dt);
      this.audio.updateVitalAudio(dt, this.hp / this.maxHp, this.sprinting);
    } else {
      // Paused / gameover keeps smoke softly idling? No, freeze gameplay completely while paused
      if (this.gameState === 'gameover') {
        this.updateEnvironmentFX(dt);
      }
    }

    // Keep Web Audio 3D HRTF listener synchronized with live camera position & orientation
    this.camera.getWorldDirection(_dir);
    _up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    this.audio.updateListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      _dir.x,
      _dir.y,
      _dir.z,
      _up.x,
      _up.y,
      _up.z
    );

    // Pace sun shadow updates on title camera (~16 Hz) when shadows are active
    if (this.gameState === 'title' && !this.isSoftwareGl && this.shadowsEnabled) {
      this.shadowUpdateTimer += dt;
      if (this.shadowUpdateTimer >= 0.06) {
        this.shadowUpdateTimer = 0;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // Lossless frustum culling for off-screen soldiers (toggles modelPivot only, keeps hitboxes active)
    this.updateActorFrustumVisibility();

    this.renderer.info.reset();
    if (this.composer && this.postProcessEnabled) {
      this.composer.render();
    } else {
      this.renderer.autoClear = true;
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.vmCamera);
      this.renderer.autoClear = true;
    }
    this.lastDrawCalls = this.renderer.info.render.calls;

    // Update projected overhead nickname + distance tags directly via DOM (zero React churn)
    this.updateRemoteNameplates();

    // Feed raw frame time (ms) into the 45+ FPS benchmark & dynamic fallback governor
    const perfResult = this.perfGov.recordFrame(rawDt * 1000, this.gameState === 'playing');
    if (perfResult.changedTier || perfResult.finishedBenchmark) {
      this.applyPerfTier(this.perfGov.tier);
      this.savePerfProfile();
      this.emitHud(true);
    }

    // Rolling FPS & frame time measurement updated every ~500ms (zero 60Hz React state churn)
    this.fpsFrames++;
    this.fpsAccum += Math.max(0.001, rawDt > 0 && rawDt < 0.25 ? rawDt : dt);
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.frameMs = Math.round(((this.fpsAccum * 1000) / this.fpsFrames) * 10) / 10;
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    // Room / Building interior culling check throttled per device profile
    this.cullingTimer += dt;
    if (this.cullingTimer >= this.deviceProfile.roomCullIntervalMs * 0.001) {
      this.cullingTimer = 0;
      this.updateRoomCulling(false);
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= this.deviceProfile.hudEmitIntervalMs * 0.001) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }

    this.scheduleNextFrame(false);
  };

  private scheduleNextFrame(initial: boolean): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      if (initial) {
        this.frameId = window.setTimeout(this.tick, 16);
      } else {
        this.afterDraw(this.tick);
      }
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateTitleCamera(_dt: number): void {
    // Cinematic slow parallax sway matching the exact reference hero composition!
    const t = this.worldTime * 0.24;
    const cx = 0.6 + Math.sin(t) * 1.45;
    const cy = 2.1 + Math.sin(t * 1.3) * 0.16;
    const cz = 22.8 + Math.cos(t * 0.7) * 0.9;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(-0.4 + Math.sin(t * 0.5) * 1.2, 2.55, -18);
  }

  private updateAmbientSkirmish(dt: number): void {
    for (const a of this.actors) {
      if (!a.alive) continue;
      // Play live Mixamo tactical Idle animation with shouldered M4A1-X & 2-bone IK grip!
      a.rig.root.rotation.y = a.team === 'blu' ? Math.PI + Math.sin(this.worldTime * 0.65 + a.walkPhase) * 0.14 : Math.sin(this.worldTime * 0.65 + a.walkPhase) * 0.14;
      if (a.inView !== false) {
        a.rig.updateAnimation(dt, 0, true, false, 0, true);
      }
      a.fireCooldown -= dt;
      if (a.fireCooldown <= 0) {
        a.fireCooldown = 1.6 + Math.random() * 2.4;
        a.muzzleTimer = 0.08;
        a.rig.recoilKick = 1.0;
        a.rig.muzzleSprite.material.opacity = 0.95;
        a.rig.muzzleSprite.material.rotation = Math.random() * 6;
      }
      if (a.muzzleTimer > 0) {
        a.muzzleTimer -= dt;
        if (a.muzzleTimer <= 0) a.rig.muzzleSprite.material.opacity = 0;
      }
    }
  }

  private updatePlayer(dt: number): void {
    // Keyboard look fallback (ArrowLeft / ArrowRight / Q / E) so keyboard-only testing & play feels crisp!
    const arrowLookSpeed = 1.95;
    if (this.keys.has('ArrowLeft')) this.playerYaw += arrowLookSpeed * dt;
    if (this.keys.has('ArrowRight')) this.playerYaw -= arrowLookSpeed * dt;
    if (this.keys.has('ArrowUp')) this.playerPitch = Math.min(1.0, this.playerPitch + 1.2 * dt);
    if (this.keys.has('ArrowDown')) this.playerPitch = Math.max(-1.0, this.playerPitch - 1.2 * dt);

    const kbFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const kbStr = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const fwd =
      Math.abs(this.touchMoveY) > 0.08
        ? this.touchMoveY
        : Math.abs(this.gamepadMoveY) > 0.08
          ? this.gamepadMoveY
          : kbFwd;
    const str =
      Math.abs(this.touchMoveX) > 0.08
        ? this.touchMoveX
        : Math.abs(this.gamepadMoveX) > 0.08
          ? this.gamepadMoveX
          : kbStr;
    const mag = Math.hypot(fwd, str);
    const moving = mag > 0.08;

    if (this.sprintLockTimer > 0) this.sprintLockTimer = Math.max(0, this.sprintLockTimer - dt);
    const touchSprint = this.touchMoveY > 0.85;
    this.sprinting = resolvePlayerSprintState({
      moving,
      forwardInput: fwd,
      sprintHeld: this.keys.has('ShiftLeft') || touchSprint || this.gamepadSprint,
      ads: this.ads,
      crouching: this.crouching,
      firingHeld: this.isPlayerFireHeld(),
      sprintLockTimer: this.sprintLockTimer,
    });
    const speed = this.sprinting ? 8.2 : this.crouching ? 3.2 : this.ads ? 3.4 : 5.4;

    if (moving) {
      const clampedMag = Math.min(1, mag);
      const nf = fwd / mag;
      const ns = str / mag;
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const moveX = (-sinY * nf + cosY * ns) * speed * clampedMag;
      const moveZ = (-cosY * nf - sinY * ns) * speed * clampedMag;
      const next = resolveCircleCollisions(
        this.playerX + moveX * dt,
        this.playerZ + moveZ * dt,
        0.56,
        this.activeColliders,
        this.playerY
      );
      const actualDist = Math.hypot(next.x - this.playerX, next.z - this.playerZ);
      this.playerVx = dt > 1e-4 ? (next.x - this.playerX) / dt : 0;
      this.playerVz = dt > 1e-4 ? (next.z - this.playerZ) / dt : 0;
      this.playerX = next.x;
      this.playerZ = next.z;
      this.walkDistance += actualDist;
      this.currentSurface = detectFootstepSurface(this.playerX, this.playerZ);
      if (this.playerGrounded && actualDist > 0.01) {
        this.audio.playFootstep(this.sprinting, this.crouching, this.currentSurface);
        const minGap = this.sprinting ? 270 : 410;
        const nowMs = performance.now();
        if (!this.crouching && nowMs - this.lastStepAudioTime >= minGap) {
          this.lastStepAudioTime = nowMs;
          this.haptics.trigger(this.sprinting ? 'footstep_sprint' : 'footstep_walk');
        }
      }
    } else {
      this.playerVx = 0;
      this.playerVz = 0;
    }

    // Real-relief terrain + enterable building floor slabs, inclined stair ramps & rooftop decks
    const terrainY = getTerrainHeight(this.playerX, this.playerZ);
    const groundY = getWalkableFloorHeight(this.playerX, this.playerZ, this.playerY, terrainY, this.walkableSurfaces);
    if (!this.playerGrounded) {
      this.playerVy -= 14.5 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= groundY) {
        const impactVel = Math.abs(this.playerVy);
        this.playerY = groundY;
        this.playerVy = 0;
        this.playerGrounded = true;
        this.currentSurface = detectFootstepSurface(this.playerX, this.playerZ);
        this.audio.playLand(impactVel, this.currentSurface);
        this.haptics.trigger('land', Math.max(0.35, Math.min(1.0, impactVel / 7.5)));
        this.trauma = Math.min(1, this.trauma + Math.min(0.26, impactVel * 0.025));
      }
    } else {
      this.playerY = THREE.MathUtils.damp(this.playerY, groundY, 22, dt);
    }

    // Handle delayed defeat transition after hitstop/shake beat
    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= dt;
      if (this.defeatDelayTimer <= 0) {
        this.finishRun('defeat');
      }
    }

    // Smooth crouch eye height damping
    const targetEye = this.crouching ? 1.12 : 1.66;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEye, 11, dt);
  }

  private pollGamepad(dt: number): void {
    const gp = this.haptics.pollInput();
    if (!gp.connected) {
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadSprint = false;
      this.gamepadFiring = false;
      if (this.gamepadAds) {
        this.gamepadAds = false;
        this.ads = false;
      }
      return;
    }

    if (gp.pauseJustPressed) {
      if (this.gameState === 'title') {
        this.startGame();
      } else if (this.gameState === 'playing') {
        this.pauseGame();
      } else if (this.gameState === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.gameState !== 'playing') return;

    this.audio.unlock();
    this.audio.setFireSources(FIRE_SPOTS);

    this.gamepadMoveX = gp.moveX;
    this.gamepadMoveY = gp.moveY;
    this.gamepadSprint = gp.sprintHeld;

    const sens = this.ads ? 1.75 : 2.95;
    if (Math.abs(gp.lookX) > 0 || Math.abs(gp.lookY) > 0) {
      this.playerYaw -= gp.lookX * sens * dt;
      this.playerPitch = Math.max(-1.15, Math.min(1.15, this.playerPitch - gp.lookY * sens * 0.78 * dt));
      this.swayX = THREE.MathUtils.clamp(this.swayX - gp.lookX * 0.008, -0.04, 0.04);
      this.swayY = THREE.MathUtils.clamp(this.swayY + gp.lookY * 0.006, -0.032, 0.032);
    }

    if (gp.adsHeld !== this.gamepadAds) {
      this.gamepadAds = gp.adsHeld;
      this.ads = gp.adsHeld;
      this.audio.playAds(this.ads);
      this.haptics.trigger(this.ads ? 'ads_in' : 'ads_out');
    }

    this.gamepadFiring = gp.fireHeld;
    if (gp.fireJustPressed) {
      this.semiLocked = false;
      this.tryFirePlayerWeapon();
    } else if (!gp.fireHeld) {
      this.semiLocked = false;
    }

    if (gp.reloadJustPressed) this.startReload();
    if (gp.grenadeJustPressed) this.throwGrenade();
    if (gp.jumpJustPressed) this.jump();
    if (gp.crouchJustPressed) this.toggleCrouch();
    if (gp.switchJustPressed) {
      const order: WeaponId[] = ['m4a1x', 'm870', 'g18'];
      const next = order[(order.indexOf(this.weaponId) + 1) % order.length];
      this.switchWeapon(next);
    }
  }

  private updateWeapon(dt: number): void {
    const spec = this.getEffectiveSpec(this.weaponId);
    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.meleeTimer > 0) this.meleeTimer -= dt;
    if (this.meleeAnim > 0) this.meleeAnim = Math.max(0, this.meleeAnim - dt * 3.1);
    if (this.isPlayerFireHeld() && spec.fireMode === 'auto') {
      this.tryFirePlayerWeapon();
    }

    // Reload timeline with multi-stage foley sound + tactile haptic cues!
    if (this.reloading) {
      this.reloadTimer -= dt;
      const frac = 1 - Math.max(0, this.reloadTimer) / spec.reloadTime;
      if (!this.reloadMagSoundDone && frac >= 0.48) {
        this.reloadMagSoundDone = true;
        this.audio.playReloadMagIn(this.weaponId);
        this.haptics.trigger('reload_mag');
      }
      if (!this.reloadBoltSoundDone && frac >= 0.8) {
        this.reloadBoltSoundDone = true;
        this.audio.playReloadBolt(this.weaponId);
        this.haptics.trigger('reload_bolt');
      }
      if (this.reloadTimer <= 0) {
        const ws = this.weaponStates[this.weaponId];
        const done = completeReload(ws.ammo, ws.reserve, spec.magSize);
        ws.ammo = done.ammo;
        ws.reserve = done.reserve;
        this.reloading = false;
        this.emitHud(true);
      }
    }

    // Recover recoil & spread smoothly
    this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, spec.recoilRecover, dt);
    this.recoilYawOffset = THREE.MathUtils.damp(this.recoilYawOffset, 0, spec.recoilRecover, dt);
    this.recoilRollOffset = THREE.MathUtils.damp(this.recoilRollOffset, 0, spec.recoilRecover * 0.9, dt);
    this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 14, dt);
    this.barrelHeat = Math.max(0, this.barrelHeat - dt * 0.35);
    this.boltKick = THREE.MathUtils.damp(this.boltKick, 0, 22, dt);
    this.pumpAnim = THREE.MathUtils.damp(this.pumpAnim, 0, 6.5, dt);
    this.bloom = THREE.MathUtils.damp(this.bloom, 0, 5.2, dt);
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 9.5, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 9.5, dt);
    this.switchAnim = THREE.MathUtils.damp(this.switchAnim, 0, 8.5, dt);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        if (this.activeViewmodel) this.activeViewmodel.muzzleSprite.material.opacity = 0;
      }
    }

    if (this.muzzleLightTimer > 0 && this.muzzleLightDuration > 0) {
      this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
      const norm = this.muzzleLightTimer / this.muzzleLightDuration;
      const falloff = norm * norm;
      if (this.vmMuzzleLight) this.vmMuzzleLight.intensity = this.vmMuzzlePeak * falloff;
      if (this.worldMuzzleLight && this.worldMuzzleLight.visible) {
        this.worldMuzzleLight.intensity = this.worldMuzzlePeak * falloff;
      }
    } else {
      if (this.vmMuzzleLight && this.vmMuzzleLight.intensity !== 0) this.vmMuzzleLight.intensity = 0;
      if (this.worldMuzzleLight && this.worldMuzzleLight.intensity !== 0) this.worldMuzzleLight.intensity = 0;
    }

    // Animate active first-person viewmodel (ADS alignment, walk bob, multi-stage reload, bolt/slide/pump & 2-bone IK arms!)
    const vm = this.activeViewmodel;
    if (!vm) return;

    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.ads && !this.reloading ? 1 : 0, 14, dt);

    const bobAmp = this.adsBlend > 0.5 ? 0.0022 : this.sprinting ? 0.015 : 0.0075;
    const bobX = Math.sin(this.walkDistance * 2.2) * bobAmp;
    const bobY = Math.abs(Math.cos(this.walkDistance * 2.2)) * bobAmp * 1.1;

    // Weapon-tailored multi-phase viewmodel tilt, slide blowback, lock-back & mag swap!
    const reloadFrac = this.reloading ? Math.min(1, Math.max(0, 1 - this.reloadTimer / spec.reloadTime)) : 0;
    const reloadDip = this.reloading ? Math.sin(reloadFrac * Math.PI) * (this.weaponId === 'g18' ? 0.068 : 0.095) : 0;
    const reloadTilt = this.reloading ? Math.sin(reloadFrac * Math.PI) * (this.weaponId === 'g18' ? 0.36 : 0.44) : 0;
    const ws = this.weaponStates[this.weaponId];

    const meleeThrust = this.meleeAnim > 0 ? Math.sin(this.meleeAnim * Math.PI) : 0;
    vm.root.position.lerpVectors(vm.hipOffset, vm.adsOffset, this.adsBlend);
    vm.root.position.x += bobX + this.swayX * (1 - this.adsBlend * 0.72) - (this.reloading ? Math.sin(reloadFrac * Math.PI) * 0.032 : 0) - meleeThrust * 0.06;
    vm.root.position.y += -bobY + this.swayY * (1 - this.adsBlend * 0.72) - reloadDip - this.switchAnim * 0.16 + meleeThrust * 0.04;
    vm.root.position.z += this.recoilKickZ * (this.ads ? 0.65 : 1.0) - meleeThrust * 0.24;

    vm.gunGroup.rotation.set(
      this.recoilPitchOffset * 2.3 + (this.sprinting ? -0.18 : 0) + reloadTilt * 0.22 - meleeThrust * 0.18,
      this.recoilYawOffset * 1.6 + (this.sprinting ? 0.28 : 0) - reloadTilt * 0.32 + meleeThrust * 0.14,
      reloadTilt * 0.76 - this.swayX * 1.5 - meleeThrust * 0.28
    );

    // Real Glock 18 slide blowback (+Z toward shooter in -Z baked G18 frame!) & empty slide lock-back!
    const reloadRackPull =
      this.reloading && reloadFrac > 0.68 && reloadFrac < 0.86
        ? Math.sin(((reloadFrac - 0.68) / 0.18) * Math.PI)
        : 0;
    if (this.weaponId === 'g18') {
      const emptyLock = !this.reloading && ws.ammo === 0 ? 0.038 : 0;
      const slideBack = Math.max(emptyLock, this.boltKick * 0.044, reloadRackPull * 0.042);
      vm.boltMesh.position.z = vm.slideRestZ + slideBack;
    } else {
      vm.boltMesh.position.z = vm.slideRestZ + Math.max(this.boltKick * 0.05, reloadRackPull * 0.068);
    }

    // Multi-stage magazine eject & slap-in (tilted along 19° grip angle for G18, straight for M4A1, twin shell feed for M870)
    if (this.reloading) {
      let magDrop = 0;
      if (reloadFrac > 0.16 && reloadFrac < 0.66) {
        magDrop = Math.sin(((reloadFrac - 0.16) / 0.5) * Math.PI);
      }
      if (this.weaponId === 'g18') {
        vm.magGroup.position.y = -magDrop * 0.165;
        vm.magGroup.position.z = magDrop * 0.056;
      } else if (this.weaponId === 'm870') {
        const shellFeed = reloadFrac > 0.18 && reloadFrac < 0.7 ? Math.abs(Math.sin(((reloadFrac - 0.18) / 0.52) * Math.PI * 2)) : 0;
        vm.magGroup.position.y = -shellFeed * 0.048;
        vm.magGroup.position.z = 0;
      } else {
        vm.magGroup.position.y = -magDrop * 0.21;
        vm.magGroup.position.z = 0;
      }
    } else {
      vm.magGroup.position.set(0, 0, 0);
    }

    // Real Remington 870 wooden pump rack stroke on shot AND end of reload!
    if (vm.pumpGroup) {
      const stroke = Math.max(Math.sin(this.pumpAnim * Math.PI), reloadRackPull) * 0.095;
      vm.pumpGroup.position.z = vm.pumpRestZ - stroke;
    }

    // Update live 2-bone IK operator gloved arms & finger grip curl!
    vm.updateArmsIK(reloadFrac, this.reloading, this.pumpAnim, this.boltKick, this.weaponId);

    // Slight portrait framing offset so the M4A1-X stays fully visible above touch buttons
    if (this.isPortrait && this.adsBlend < 0.5) {
      const k = 1 - this.adsBlend * 2;
      vm.root.position.x -= 0.11 * k;
      vm.root.position.z -= 0.06 * k;
      vm.root.position.y += 0.045 * k;
    }

    // Smooth camera FOV zoom on ADS / sprint (adapts cleanly to portrait mobile!)
    const targetFov = this.adsBlend > 0.01
      ? THREE.MathUtils.lerp(this.baseFov, spec.adsFov + (this.isPortrait ? 8 : 0), this.adsBlend)
      : this.sprinting
        ? this.baseFov + 5
        : this.baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
      this.vmCamera.fov = this.camera.fov;
      this.vmCamera.updateProjectionMatrix();
    }
  }

  private syncPlayerCamera(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.85);
    const shake = this.trauma * this.trauma;
    const shakeX = (Math.random() - 0.5) * 0.045 * shake;
    const shakeY = (Math.random() - 0.5) * 0.045 * shake;
    const shakeZ = (Math.random() - 0.5) * 0.028 * shake;

    const bobHead = Math.sin(this.walkDistance * 2.2 * 2) * (this.sprinting ? 0.035 : 0.016);
    this.camera.position.set(this.playerX, this.playerY + this.eyeHeight + bobHead, this.playerZ);
    this.camera.rotation.set(
      THREE.MathUtils.clamp(this.playerPitch + this.recoilPitchOffset + shakeX, -1.25, 1.25),
      this.playerYaw + this.recoilYawOffset + shakeY,
      this.recoilRollOffset + shakeZ
    );

    // Keep viewmodel scene directional & sky-ground lights matched to player view orientation
    const cfg = this.perfGov.getConfig();
    if (cfg.vmLocalLightsEnabled) {
      this.localLightEvalTimer -= dt;
      if (cfg.tier === 'high' || this.localLightEvalTimer <= 0) {
        this.localLightEvalTimer = cfg.tier === 'high' ? 0 : 0.14;
        computeWeaponLocalLight(
          this.playerX,
          this.playerY,
          this.playerZ,
          this.currentBuildingId !== null,
          cfg.tier,
          this.worldTime,
          FIRE_SPOTS,
          this.hqInteriorLightMeta,
          this._weaponLocalLight
        );
      }
    } else {
      this._weaponLocalLight.sunFactor = 1.0;
      this._weaponLocalLight.bounceIntensity = 0;
    }

    _quat.copy(this.camera.quaternion).invert();
    if (this.vmSunLight) {
      _v1.copy(SUN_DIR).applyQuaternion(_quat).multiplyScalar(10);
      this.vmSunLight.position.copy(_v1);
      this.vmSunLight.intensity = 3.1 * this._weaponLocalLight.sunFactor;
    }
    if (this.vmLocalBounceLight) {
      this.vmLocalBounceLight.intensity = this._weaponLocalLight.bounceIntensity;
      if (this._weaponLocalLight.bounceIntensity > 0.005) {
        this.vmLocalBounceLight.color.setRGB(
          this._weaponLocalLight.bounceR,
          this._weaponLocalLight.bounceG,
          this._weaponLocalLight.bounceB
        );
        _v1
          .set(
            this._weaponLocalLight.bounceDirX,
            this._weaponLocalLight.bounceDirY,
            this._weaponLocalLight.bounceDirZ
          )
          .applyQuaternion(_quat)
          .multiplyScalar(10);
        this.vmLocalBounceLight.position.copy(_v1);
      }
    }
    if (this.vmRimLight) {
      _v1.set(16, 12, 24).normalize().applyQuaternion(_quat).multiplyScalar(10);
      this.vmRimLight.position.copy(_v1);
    }
    if (this.vmBounceLight) {
      _v1.set(-14, -4, 12).normalize().applyQuaternion(_quat).multiplyScalar(10);
      this.vmBounceLight.position.copy(_v1);
    }
    if (this.vmHemiLight) {
      _v1.set(0, 1, 0).applyQuaternion(_quat);
      this.vmHemiLight.position.copy(_v1);
    }

    // Keep directional sun shadow frustum centered around player (texel-snapped) and paced at ~30 Hz
    if (!this.isSoftwareGl && this.sunLight && this.shadowsEnabled) {
      const snap = 1.0;
      const sx = Math.round(this.playerX / snap) * snap;
      const sz = Math.round(this.playerZ / snap) * snap;
      const moved = sx !== this.lastShadowSnapX || sz !== this.lastShadowSnapZ;
      this.shadowUpdateTimer += dt;
      if (moved) {
        this.lastShadowSnapX = sx;
        this.lastShadowSnapZ = sz;
        this.sunLight.target.position.set(sx, this.playerY, sz);
        this.sunLight.position.set(
          sx + SUN_DIR.x * 85,
          this.playerY + SUN_DIR.y * 85,
          sz + SUN_DIR.z * 85
        );
        this.sunLight.target.updateMatrixWorld();
      }
      if (moved || this.shadowUpdateTimer >= 0.033) {
        this.shadowUpdateTimer = 0;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  private updateActorFrustumVisibility(): void {
    this.camera.updateMatrixWorld();
    this._projScreenMat.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this._frustum.setFromProjectionMatrix(this._projScreenMat);
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const useShadowMargin = this.shadowsEnabled;

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      const dx = a.x - camX;
      const dz = a.z - camZ;
      const radius = useShadowMargin && dx * dx + dz * dz < 48 * 48 ? 4.6 : 2.4;
      this._actorSphere.center.set(a.x, a.y + 1.0, a.z);
      this._actorSphere.radius = radius;
      const visible = this._frustum.intersectsSphere(this._actorSphere);
      a.inView = visible;
      if (a.rig.modelPivot.visible !== visible) {
        a.rig.modelPivot.visible = visible;
      }
    }
    this.remotePlayers.forEach((rp) => {
      const dx = rp.x - camX;
      const dz = rp.z - camZ;
      const radius = useShadowMargin && dx * dx + dz * dz < 48 * 48 ? 4.6 : 2.4;
      this._actorSphere.center.set(rp.x, rp.y + 1.0, rp.z);
      this._actorSphere.radius = radius;
      const visible = this._frustum.intersectsSphere(this._actorSphere);
      rp.inView = visible;
      if (rp.rig.modelPivot.visible !== visible) {
        rp.rig.modelPivot.visible = visible;
      }
    });
  }

  private updateActors(dt: number): void {
    // Allow all NPCs with clear line of sight and ammo to fire immediately without waiting for tokens
    let activeTokens = 0;
    const maxTokens = Infinity;
    const playerSpeed = Math.hypot(this.playerVx, this.playerVz);

    // Coordinate SWAT formation roles ('point' | 'flank' | 'rear') on a 250ms throttle reusing scratch arrays
    this.roleAssignTimer -= dt;
    if (this.roleAssignTimer <= 0) {
      this.roleAssignTimer = 0.25;
      this._redIds.length = 0;
      this._bluIds.length = 0;
      let rSearch = false;
      let bSearch = false;
      for (let i = 0; i < this.actors.length; i++) {
        const ac = this.actors[i];
        if (!ac.alive) continue;
        if (ac.team === 'red') {
          this._redIds.push(ac.id);
          this._redDists[ac.id] = Math.hypot(ac.x - this.playerX, ac.z - this.playerZ);
          if (ac.aiState === 'SEARCH' || ac.aiState === 'ANGLE_CLEAR') rSearch = true;
        } else {
          this._bluIds.push(ac.id);
          this._bluDists[ac.id] = ac.cachedBestDist;
          if (ac.aiState === 'SEARCH' || ac.aiState === 'ANGLE_CLEAR') bSearch = true;
        }
      }
      this.cachedRedRoles = assignSwatRoles(this._redIds, this._redDists);
      this.cachedBluRoles = assignSwatRoles(this._bluIds, this._bluDists);
      this.cachedRedSearching = rSearch;
      this.cachedBluSearching = bSearch;
    }
    const redRoles = this.cachedRedRoles;
    const bluRoles = this.cachedBluRoles;
    const redSearching = this.cachedRedSearching;
    const bluSearching = this.cachedBluSearching;

    let corpseRemoved = false;
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (a.muzzleTimer > 0) {
        a.muzzleTimer -= dt;
        if (a.muzzleTimer <= 0) a.rig.muzzleSprite.material.opacity = 0;
      }

      if (a.hitFlashTimer > 0) {
        a.hitFlashTimer -= dt;
        if (a.hitFlashTimer <= 0) {
          a.rig.hitFlashMeshes.forEach((m, idx) => {
            (m.material as THREE.MeshStandardMaterial).color.setHex(a.rig.originalColors[idx]);
          });
        }
      }

      if (!a.alive) {
        // Dramatic KO fall/topple animation instead of popping out instantly!
        a.koTimer += dt;
        if (shouldDespawnDeadEnemy(a.team, a.alive, a.koTimer, ENEMY_CORPSE_DESPAWN_SEC)) {
          this.scene.remove(a.rig.root);
          a.rig.dispose();
          this.actorLastMoveSpeed.delete(a.id);
          this.actors.splice(i, 1);
          corpseRemoved = true;
          continue;
        }
        a.isReloading = false;
        a.crouchFactor = 0;
        a.lean = 0;
        const fallT = Math.min(1, a.koTimer / 0.42);
        const eased = 1 - (1 - fallT) * (1 - fallT);
        a.rig.bodyPivot.rotation.x = -eased * 1.48;
        a.rig.bodyPivot.rotation.z = eased * a.koFallDir * 0.25;
        a.rig.bodyPivot.position.y = -eased * 0.12;
        if (a.koTimer > 7.5 && a.team === 'blu') {
          // Respawn fallen BLU squadmate right beside the player so the 4-person squad stays together across sectors
          a.alive = true;
          a.hp = a.maxHp;
          a.magAmmo = a.magSize;
          a.burstRemaining = a.magSize;
          a.fireCooldown = 0;
          a.isReloading = false;
          a.koTimer = 0;
          a.aiState = 'COMBAT_STRAFE';
          a.tactic = 'advance';
          a.coverSpot = null;
          a.rig.weaponPivot.visible = true;
          a.rig.bodyPivot.rotation.set(0, 0, 0);
          a.rig.bodyPivot.position.set(0, 0, 0);
          a.rig.bodyPivot.scale.y = 1;
          const offAng = Math.random() * Math.PI * 2;
          const sp = resolveCircleCollisions(
            this.playerX + Math.sin(offAng) * 4.5,
            this.playerZ + Math.cos(offAng) * 4.5,
            0.62,
            this.activeColliders,
            this.playerY
          );
          a.x = sp.x;
          a.z = sp.z;
          a.y = this.playerY;
          a.rig.root.position.set(a.x, a.y, a.z);
        }
        continue;
      }

      a.swatRole = a.team === 'red' ? (redRoles[a.id] ?? 'rear') : (bluRoles[a.id] ?? 'rear');
      const squadmateSearching = a.team === 'red' ? redSearching : bluSearching;

      a.underFireTimer = Math.max(0, a.underFireTimer - dt);
      a.lastShotByPlayerTimer = Math.max(0, a.lastShotByPlayerTimer - dt);
      a.snapTurnTimer = Math.max(0, a.snapTurnTimer - dt);
      a.rethinkTimer -= dt;
      a.tacticTimer -= dt;
      a.perceptionTimer -= dt;

      // Active reload countdown: stay strictly concealed behind cover until mag is topped up!
      if (a.isReloading) {
        a.reloadTimer -= dt;
        a.aiState = 'COVER_HIDE';
        a.tactic = 'cover_hold';
        if (a.reloadTimer <= 0) {
          a.isReloading = false;
          a.magAmmo = a.magSize;
          a.burstRemaining = a.magSize;
          a.fireCooldown = 0;
          a.tacticTimer = 0;
        }
      }

      // Distant / culled-room NPC dormancy (never freeze friendly BLU squadmates so all 3 allies actively fight!)
      const npcLoc = findContainingRoom(a.x, a.y, a.z, this.cullingGraph);
      const isDormant =
        a.team !== 'blu' &&
        shouldNpcBeDormant(
          a.x,
          a.y,
          a.z,
          this.playerX,
          this.playerY,
          this.playerZ,
          npcLoc.buildingId,
          npcLoc.roomId,
          this.activeBuildingInteriors,
          this.activeRoomIds,
          true
        );
      if (isDormant) {
        a.rig.root.visible = !npcLoc.buildingId || this.activeBuildingInteriors.has(npcLoc.buildingId);
        continue;
      }
      a.rig.root.visible = true;

      // Reuse pooled { x, z } slot objects for separation, cover sharing & fire-lane avoidance (zero GC!)
      this._squadNeighbors.length = 0;
      this._allyPositions.length = 0;
      this._occupiedCover.length = 0;
      const squadNeighbors = this._squadNeighbors;
      const allyPositions = this._allyPositions;
      const occupiedCover = this._occupiedCover;
      let nIdx = 0;
      let aIdx = 0;
      for (let oi = 0; oi < this.actors.length; oi++) {
        const other = this.actors[oi];
        if (other === a || !other.alive) continue;
        let ns = this._squadNeighborPool[nIdx];
        if (!ns) {
          ns = { x: 0, z: 0 };
          this._squadNeighborPool.push(ns);
        }
        ns.x = other.x;
        ns.z = other.z;
        squadNeighbors.push(ns);
        nIdx++;
        if (other.team === a.team) {
          let ap = this._allyPosPool[aIdx];
          if (!ap) {
            ap = { x: 0, z: 0 };
            this._allyPosPool.push(ap);
          }
          ap.x = other.x;
          ap.z = other.z;
          allyPositions.push(ap);

          let oc = this._occupiedCoverPool[aIdx];
          if (!oc) {
            oc = { x: 0, z: 0 };
            this._occupiedCoverPool.push(oc);
          }
          oc.x = other.coverSpot ? other.coverSpot.x : other.x;
          oc.z = other.coverSpot ? other.coverSpot.z : other.z;
          occupiedCover.push(oc);
          aIdx++;
        }
      }

      // --- 1. STAGGERED PERCEPTION TICK (150-250ms interval, zero per-frame raycast spikes!) ---
      if (a.perceptionTimer <= 0) {
        a.perceptionTimer =
          AI_CONSTANTS.PERCEPTION_INTERVAL_MIN +
          Math.random() * (AI_CONSTANTS.PERCEPTION_INTERVAL_MAX - AI_CONSTANTS.PERCEPTION_INTERVAL_MIN);

        let targetX = this.playerX;
        let targetY = this.playerY + 1.35;
        let targetZ = this.playerZ;
        let targetVx = this.playerVx;
        let targetVz = this.playerVz;
        let targetCrouching = this.crouching;
        let targetActorId: string | null = null;
        let bestDist = Infinity;
        let bestScore = -Infinity;

        if (a.team === 'blu') {
          for (const other of this.actors) {
            if (other.team !== 'red' || !other.alive) continue;
            const d = Math.hypot(other.x - a.x, other.z - a.z);
            const los = hasLineOfSight(a.x, a.z, other.x, other.z, this.activeColliders, 1.35, a.y + 1.35, other.y + 1.35);
            const score = scoreTacticalTarget({
              distance: d,
              hasLos: los,
              targetHpRatio: other.hp / other.maxHp,
              isPlayer: false,
              recentlyDamagedBy: false,
            });
            if (score > bestScore) {
              bestScore = score;
              bestDist = d;
              targetActorId = other.id;
              targetX = other.x;
              targetY = other.y + 1.35;
              targetZ = other.z;
              targetVx = other.vx;
              targetVz = other.vz;
              targetCrouching = other.crouching;
            }
          }
        } else {
          const playerDist = Math.hypot(this.playerX - a.x, this.playerZ - a.z);
          const playerLos = hasLineOfSight(a.x, a.z, this.playerX, this.playerZ, this.activeColliders, 1.35, a.y + 1.35, this.playerY + 1.35);
          bestScore = scoreTacticalTarget({
            distance: playerDist,
            hasLos: playerLos,
            targetHpRatio: this.hp / this.maxHp,
            isPlayer: true,
            recentlyDamagedBy: a.lastShotByPlayerTimer > 0,
          });
          bestDist = playerDist;

          for (const other of this.actors) {
            if (other.team !== 'blu' || !other.alive) continue;
            const d = Math.hypot(other.x - a.x, other.z - a.z);
            const los = hasLineOfSight(a.x, a.z, other.x, other.z, this.activeColliders, 1.35, a.y + 1.35, other.y + 1.35);
            const score = scoreTacticalTarget({
              distance: d,
              hasLos: los,
              targetHpRatio: other.hp / other.maxHp,
              isPlayer: false,
              recentlyDamagedBy: false,
            });
            if (score > bestScore) {
              bestScore = score;
              bestDist = d;
              targetActorId = other.id;
              targetX = other.x;
              targetY = other.y + 1.35;
              targetZ = other.z;
              targetVx = other.vx;
              targetVz = other.vz;
              targetCrouching = other.crouching;
            }
          }
        }

        const prevCanSee = a.cachedCanSee;
        const canSee = bestDist < 52 && hasLineOfSight(a.x, a.z, targetX, targetZ, this.activeColliders, 1.35, a.y + 1.35, targetY);
        a.cachedCanSee = canSee;
        a.cachedTargetX = targetX;
        a.cachedTargetZ = targetZ;
        a.cachedTargetVx = targetVx;
        a.cachedTargetVz = targetVz;
        a.cachedTargetCrouching = targetCrouching;
        a.cachedTargetActorId = targetActorId;
        a.cachedBestDist = bestDist;

        if (canSee) {
          a.lastKnownX = targetX;
          a.lastKnownZ = targetZ;
          if (!prevCanSee) {
            a.fireCooldown = 0;
            a.tacticTimer = 0;
          }
        }

        // Re-validate active cover or locate nearest low cover / ambush corner on actor's current floor
        if (a.coverSpot && a.rethinkTimer <= 0) {
          const stillSafe = !hasLineOfSight(targetX, targetZ, a.coverSpot.x, a.coverSpot.z, this.activeColliders, 1.0, targetY, a.y + 0.92);
          if (!stillSafe || Math.hypot(a.coverSpot.x - targetX, a.coverSpot.z - targetZ) < 3.8) {
            a.coverSpot = null;
          }
        }

        if (!a.coverSpot || a.rethinkTimer <= 0) {
          a.rethinkTimer = 1.0 + Math.random() * 0.65;
          if (!a.coverSpot || a.aiState === 'COVER_HIDE') {
            const wantAmbush = !canSee && a.searchTimer >= AI_CONSTANTS.SEARCH_DURATION_SEC && a.swatRole !== 'point';
            const foundAmbush = wantAmbush
              ? findAmbushCorner({
                  actorX: a.x,
                  actorZ: a.z,
                  actorY: a.y,
                  threatX: a.lastKnownX,
                  threatZ: a.lastKnownZ,
                  threatY: targetY,
                  colliders: this.activeColliders,
                  occupied: occupiedCover,
                })
              : null;
            a.coverSpot =
              foundAmbush ??
              findBestCoverSpot({
                actorX: a.x,
                actorZ: a.z,
                actorY: a.y,
                threatX: canSee ? targetX : a.lastKnownX,
                threatZ: canSee ? targetZ : a.lastKnownZ,
                threatY: targetY,
                archetype: a.archetype,
                colliders: this.activeColliders,
                occupied: occupiedCover,
                preferFlankSide: a.strafeDir,
              });
          }
        }

        // Update human-like state machine on staggered perception tick
        const distToCover = a.coverSpot ? Math.hypot(a.coverSpot.x - a.x, a.coverSpot.z - a.z) : Infinity;
        const atCover =
          a.coverSpot !== null &&
          (distToCover < 1.2 || Math.hypot(a.coverSpot.peekX - a.x, a.coverSpot.peekZ - a.z) < 1.35);

        if (a.tacticTimer <= 0 || a.isReloading || a.hp / a.maxHp < AI_CONSTANTS.LOW_HP_HIDE_RATIO) {
          const nextAi = pickHumanCombatState({
            currentState: a.aiState,
            hpRatio: a.hp / a.maxHp,
            ammo: a.magAmmo,
            isReloading: a.isReloading,
            canSeeTarget: canSee,
            reactionElapsed: a.reactionTimer,
            searchElapsed: a.searchTimer,
            hasCover: a.coverSpot !== null,
            atCover,
            underFire: a.underFireTimer > 0.15,
            swatRole: a.swatRole,
            squadmateSearching,
            ambushReady: a.coverSpot?.isAmbush === true,
            cornerClearReady: a.coverSpot?.isCorner === true && a.pieProgress < 1,
            burstRemaining: a.burstRemaining,
          });

          if (nextAi !== a.aiState) {
            a.aiState = nextAi;
            if (nextAi === 'COVER_HIDE') {
              a.tactic = atCover ? 'cover_hold' : 'retreat_cover';
              a.tacticTimer = 1.05 + Math.random() * 0.85;
            } else if (nextAi === 'COVER_PEEK') {
              a.tactic = 'peek_fire';
              a.tacticTimer = 1.1 + Math.random() * 0.5;
              a.burstRemaining = a.magAmmo;
              a.aimLockTimer = 0;
            } else if (nextAi === 'COMBAT_STRAFE') {
              a.tactic = 'flank';
              a.strafeDir = Math.random() > 0.5 ? 1 : -1;
              a.tacticTimer = 1.0 + Math.random() * 0.7;
              a.burstRemaining = a.magAmmo;
            } else if (nextAi === 'ANGLE_CLEAR') {
              a.pieProgress = 0;
              a.tacticTimer = 2.0;
            } else if (nextAi === 'SEARCH') {
              a.tactic = 'advance';
              a.tacticTimer = 1.4;
            } else if (nextAi === 'AMBUSH_HOLD') {
              a.tactic = 'cover_hold';
              a.tacticTimer = 2.5;
            } else {
              a.tactic = 'advance';
              a.tacticTimer = 2.2;
              a.patrolX = a.x + (Math.random() - 0.5) * 16;
              a.patrolZ = a.z + (Math.random() - 0.5) * 16;
            }
          } else if (a.aiState === 'COVER_HIDE' && !a.isReloading && a.magAmmo > 0 && a.hp / a.maxHp >= AI_CONSTANTS.LOW_HP_HIDE_RATIO && canSee) {
            a.aiState = atCover && a.coverSpot ? 'COVER_PEEK' : 'COMBAT_STRAFE';
            a.tactic = atCover && a.coverSpot ? 'peek_fire' : 'flank';
            a.burstRemaining = a.magAmmo;
            a.fireCooldown = 0;
            a.tacticTimer = 1.1 + Math.random() * 0.5;
            a.aimLockTimer = 0;
          } else if (a.aiState === 'COMBAT_STRAFE' && a.tacticTimer <= 0) {
            a.strafeDir = a.strafeDir === 1 ? -1 : 1;
            a.tacticTimer = 0.9 + Math.random() * 0.9;
          } else if (a.aiState === 'PATROL' && Math.hypot(a.patrolX - a.x, a.patrolZ - a.z) < 2.6) {
            if (a.team === 'blu') {
              // Push aggressively toward nearest uncaptured sector or rally with the player!
              const nextSec = pickNextUncapturedSector(a.x, a.z, this.sectorStates, 'blu');
              const distPlayer = Math.hypot(this.playerX - a.x, this.playerZ - a.z);
              const goalX =
                distPlayer > 24
                  ? this.playerX + (Math.random() - 0.5) * 6
                  : nextSec
                    ? nextSec.x + (Math.random() - 0.5) * 8
                    : this.playerX + (Math.random() - 0.5) * 6;
              const goalZ =
                distPlayer > 24
                  ? this.playerZ + (Math.random() - 0.5) * 6
                  : nextSec
                    ? nextSec.z + (Math.random() - 0.5) * 8
                    : this.playerZ + (Math.random() - 0.5) * 6;
              const rawP = resolveCircleCollisions(goalX, goalZ, 0.7, this.activeColliders, a.y);
              a.patrolX = rawP.x;
              a.patrolZ = rawP.z;
            } else {
              // Stay on same floor when patrolling Operations rooms (Floor 2 stays on Floor 2, Floor 1 on Floor 1)
              const wp = pickSameFloorPatrolWaypoint(this.roomWaypoints, a.y);
              const rawP = resolveCircleCollisions(
                wp ? wp.x + (Math.random() - 0.5) * 2.2 : a.patrolX + (Math.random() - 0.5) * 8,
                wp ? wp.z + (Math.random() - 0.5) * 2.2 : a.patrolZ + (Math.random() - 0.5) * 8,
                0.7,
                this.activeColliders,
                a.y
              );
              a.patrolX = rawP.x;
              a.patrolZ = rawP.z;
            }
          }
        }
      }

      const canSee = a.cachedCanSee;
      const targetX = a.cachedTargetX;
      const targetZ = a.cachedTargetZ;
      const targetVx = a.cachedTargetVx;
      const targetVz = a.cachedTargetVz;
      const targetCrouching = a.cachedTargetCrouching;
      const bestDist = a.cachedBestDist;
      const targetActor = a.cachedTargetActorId
        ? this.actors.find((o) => o.id === a.cachedTargetActorId && o.alive) ?? null
        : null;

      if (canSee) {
        a.reactionTimer += dt;
        a.searchTimer = 0;
        a.blockedSightTimer = 0;
      } else {
        a.reactionTimer = Math.max(0, a.reactionTimer - dt * 0.5);
        a.searchTimer += dt;
        a.blockedSightTimer += dt;
      }

      // --- 2. MOVEMENT DESTINATION BY ACTIVE STATE ---
      if (a.aiState === 'COVER_HIDE' && a.coverSpot) {
        a.targetX = a.coverSpot.x;
        a.targetZ = a.coverSpot.z;
      } else if (a.aiState === 'COVER_PEEK' && a.coverSpot) {
        a.targetX = a.coverSpot.peekX;
        a.targetZ = a.coverSpot.peekZ;
      } else if (a.aiState === 'AMBUSH_HOLD' && a.coverSpot) {
        a.targetX = a.coverSpot.x;
        a.targetZ = a.coverSpot.z;
      } else if (a.aiState === 'ANGLE_CLEAR' && a.coverSpot) {
        a.pieProgress = Math.min(1, a.pieProgress + dt * 0.55);
        const arc = computeSwatPieArcPoint({
          cornerX: a.coverSpot.bounds.centerX,
          cornerZ: a.coverSpot.bounds.centerZ,
          threatX: a.lastKnownX,
          threatZ: a.lastKnownZ,
          progress: a.pieProgress,
          radius: Math.max(1.6, Math.hypot(a.coverSpot.bounds.maxX - a.coverSpot.bounds.minX, a.coverSpot.bounds.maxZ - a.coverSpot.bounds.minZ) * 0.5 + 1.0),
          side: a.pieSide,
        });
        a.targetX = arc.x;
        a.targetZ = arc.z;
      } else if (a.aiState === 'SEARCH') {
        a.targetX = a.lastKnownX;
        a.targetZ = a.lastKnownZ;
      } else if (a.aiState === 'OVERWATCH') {
        a.targetX = a.coverSpot ? a.coverSpot.x : a.x;
        a.targetZ = a.coverSpot ? a.coverSpot.z : a.z;
      } else if (a.aiState === 'COMBAT_STRAFE') {
        const toTx = targetX - a.x;
        const toTz = targetZ - a.z;
        const lenT = Math.max(0.1, Math.hypot(toTx, toTz));
        const sideX = (-toTz / lenT) * a.strafeDir;
        const sideZ = (toTx / lenT) * a.strafeDir;
        const idealDist = a.archetype === 'rusher' ? 8.5 : a.archetype === 'heavy' ? 15 : 18;
        const radial = Math.max(-1, Math.min(1, (lenT - idealDist) / 6));
        a.targetX = a.x + sideX * 4.2 + (toTx / lenT) * radial * 3.0;
        a.targetZ = a.z + sideZ * 4.2 + (toTz / lenT) * radial * 3.0;
      } else {
        // BLU squadmates actively push toward visible threat, uncaptured sector, or player instead of idling!
        if (a.team === 'blu') {
          const distPlayer = Math.hypot(this.playerX - a.x, this.playerZ - a.z);
          if (targetActor) {
            a.targetX = targetActor.x;
            a.targetZ = targetActor.z;
          } else if (distPlayer > 20) {
            a.targetX = this.playerX;
            a.targetZ = this.playerZ;
          } else {
            const nextSec = pickNextUncapturedSector(a.x, a.z, this.sectorStates, 'blu');
            a.targetX = nextSec ? nextSec.x : a.patrolX;
            a.targetZ = nextSec ? nextSec.z : a.patrolZ;
          }
        } else {
          // RED defenders hold their assigned sector building / roadside post cleanly
          a.targetX = a.patrolX;
          a.targetZ = a.patrolZ;
        }
      }

      // --- 3. SMOOTH MOVEMENT WITH SEPARATION, FIRE-LANE AVOIDANCE & WALL SLIDE ---
      const dx = a.targetX - a.x;
      const dz = a.targetZ - a.z;
      const distGoal = Math.hypot(dx, dz);
      const sprinting = a.aiState === 'COVER_HIDE';
      const moveMaxSpeed = sprinting
        ? a.speed * 1.28
        : a.aiState === 'ANGLE_CLEAR' || a.aiState === 'COVER_PEEK'
          ? a.speed * 0.65
          : a.aiState === 'PATROL'
            ? a.speed * 0.56
            : a.speed;
      let moveSpeed = 0;

      if (distGoal > 0.35 && a.aiState !== 'OVERWATCH') {
        let dirX = dx / distGoal;
        let dirZ = dz / distGoal;

        // Keep squadmates fanned out AND never crossing each other's line of fire
        const sep = computeSeparationVector(a.x, a.z, squadNeighbors, 2.3);
        const lane = computeFireLaneAvoidance({
          actorX: a.x,
          actorZ: a.z,
          allyPositions,
          targetX: canSee ? targetX : a.lastKnownX,
          targetZ: canSee ? targetZ : a.lastKnownZ,
        });
        dirX += sep.x * 0.65 + lane.x * 0.85;
        dirZ += sep.z * 0.65 + lane.z * 0.85;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= dLen;
        dirZ /= dLen;

        const wantX = a.x + dirX * moveMaxSpeed * dt;
        const wantZ = a.z + dirZ * moveMaxSpeed * dt;
        let resolved = resolveCircleCollisions(wantX, wantZ, 0.58, this.activeColliders, a.y);

        // Obstacle corner tangent slide when blocked dead-on!
        const directMoved = Math.hypot(resolved.x - a.x, resolved.z - a.z);
        if (directMoved < moveMaxSpeed * dt * 0.35 && distGoal > 1.2) {
          const tangX = -dirZ * a.strafeDir;
          const tangZ = dirX * a.strafeDir;
          const slide = resolveCircleCollisions(
            a.x + tangX * moveMaxSpeed * dt,
            a.z + tangZ * moveMaxSpeed * dt,
            0.58,
            this.activeColliders,
            a.y
          );
          if (Math.hypot(slide.x - a.x, slide.z - a.z) > directMoved) {
            resolved = slide;
          } else {
            a.strafeDir = a.strafeDir === 1 ? -1 : 1;
            if (a.aiState === 'PATROL') {
              a.patrolX = a.x + tangX * 8;
              a.patrolZ = a.z + tangZ * 8;
            }
          }
        }

        const prevX = a.x;
        const prevZ = a.z;
        a.x = resolved.x;
        a.z = resolved.z;
        const moved = Math.hypot(a.x - prevX, a.z - prevZ);
        if (dt > 1e-4) {
          a.vx = (a.x - prevX) / dt;
          a.vz = (a.z - prevZ) / dt;
        }
        moveSpeed = moved > 0.008 ? Math.min(moveMaxSpeed, moved / Math.max(1e-4, dt)) : 0;
        a.walkPhase += moved * 2.8;
      } else {
        a.vx = 0;
        a.vz = 0;
      }

      // --- 4. FACING, INSTANT HIT-TURN, LOW-COVER CONCEALMENT (headWorldY <= topY - 0.12) & LEAN ---
      const lead = computeLeadTarget(a.x, a.z, targetX, targetZ, targetVx, targetVz, 46, 0.26);
      let desiredYaw: number;
      if (a.snapTurnTimer > 0) {
        desiredYaw = a.snapTurnYaw;
      } else if (canSee) {
        desiredYaw = Math.atan2(lead.x - a.x, lead.z - a.z);
      } else if (a.aiState === 'SEARCH' || a.aiState === 'PATROL') {
        const baseYaw = distGoal > 0.8 ? Math.atan2(dx, dz) : Math.atan2(a.lastKnownX - a.x, a.lastKnownZ - a.z);
        desiredYaw = baseYaw + Math.sin(this.worldTime * 1.9 + a.walkPhase) * 0.48;
      } else {
        desiredYaw = Math.atan2(a.lastKnownX - a.x, a.lastKnownZ - a.z);
      }
      const turnRate = a.snapTurnTimer > 0 ? 18.0 : canSee ? 10.0 : 5.8;
      a.yaw = lerpAngleRad(a.yaw, desiredYaw, Math.min(1, dt * turnRate));
      const terrainFloor = getTerrainHeight(a.x, a.z);
      const groundY = getWalkableFloorHeight(a.x, a.z, a.y + 0.65, terrainFloor, this.walkableSurfaces);
      a.y = groundY;
      a.rig.root.position.set(a.x, groundY, a.z);
      a.rig.root.rotation.y = a.yaw;

      // Only crouch when physically behind LOW cover (never crouch in open combat, tall corners, or while running to cover!)
      const hasLowCover = !!a.coverSpot && a.coverSpot.bounds.isLowCover;
      const distToCoverSpot = a.coverSpot ? Math.hypot(a.coverSpot.x - a.x, a.coverSpot.z - a.z) : 999;
      const atLowCover = hasLowCover && distToCoverSpot <= 1.85;
      const mustHideBehindLowCover = atLowCover && (a.aiState === 'COVER_HIDE' || a.isReloading);
      let targetCrouchFactor = 0;
      if (mustHideBehindLowCover) {
        const concealed = computeConcealedCrouch({
          groundY,
          coverTopY: a.coverSpot!.bounds.topY,
          forceHide: true,
        });
        targetCrouchFactor = concealed.crouchFactor;
      } else if (atLowCover && a.aiState === 'COVER_PEEK') {
        targetCrouchFactor = 0.44; // Slight knee bend to shoot cleanly over the sandbag
      }

      // Wall-normal protected lateral corner lean (-1 | 0 | 1)
      let targetLean: -1 | 0 | 1 = 0;
      if ((a.aiState === 'COVER_PEEK' || a.aiState === 'AMBUSH_HOLD') && a.coverSpot && !a.coverSpot.bounds.isLowCover) {
        const wn = computeWallNormalAndLean({
          actorX: a.x,
          actorZ: a.z,
          peekX: a.coverSpot.peekX,
          peekZ: a.coverSpot.peekZ,
          actorYaw: a.yaw,
          cover: a.coverSpot.bounds,
        });
        targetLean = wn.lean;
      }

      a.crouchFactor = THREE.MathUtils.damp(a.crouchFactor, targetCrouchFactor, 12, dt);
      a.lean = targetLean;
      a.crouching = a.crouchFactor > 0.35;

      const aimingAtTarget =
        canSee &&
        bestDist < 48 &&
        !a.isReloading &&
        a.aiState !== 'COVER_HIDE' &&
        a.reactionTimer >= AI_CONSTANTS.REACTION_TIME_SEC;
      if (aimingAtTarget) {
        a.aimLockTimer += dt;
      } else {
        a.aimLockTimer = Math.max(0, a.aimLockTimer - dt * 1.8);
      }

      this.actorLastMoveSpeed.set(a.id, moveSpeed);
      const npcDistToPlayer = Math.hypot(a.x - this.playerX, a.z - this.playerZ);
      if (a.inView !== false || npcDistToPlayer <= 18) {
        a.rig.updateAnimation(
          dt,
          moveSpeed,
          aimingAtTarget,
          a.crouching,
          0,
          true,
          a.crouchFactor,
          a.lean,
          a.isReloading,
          getNpcLodLevel(npcDistToPlayer)
        );
      }

      // --- 5. INSTANT CONTINUOUS MAG-DUMP FIRE ON SIGHT & RELOAD-IN-COVER ---
      const canPeekShoot =
        !a.isReloading &&
        a.magAmmo > 0 &&
        canSee &&
        bestDist < 48 &&
        a.aiState !== 'COVER_HIDE';

      if (a.team === 'red' && !a.hasToken && canPeekShoot && activeTokens < maxTokens) {
        a.hasToken = true;
        activeTokens++;
      }
      if (a.team === 'red' && (!canPeekShoot || bestDist > 52)) {
        if (a.hasToken) {
          a.hasToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
        }
      }

      const mayShoot = a.team === 'blu' ? canPeekShoot && targetActor !== null : a.hasToken && canPeekShoot;
      if (mayShoot) {
        a.fireCooldown -= dt;
        if (a.fireCooldown <= 0) {
          a.magAmmo = Math.max(0, a.magAmmo - 1);
          a.burstRemaining = a.magAmmo;
          a.fireCooldown =
            a.archetype === 'heavy'
              ? 0.11 + Math.random() * 0.035
              : a.archetype === 'rusher'
                ? 0.11 + Math.random() * 0.035
                : 0.13 + Math.random() * 0.04;

          a.muzzleTimer = 0.065;
          a.rig.recoilKick = 1.0;
          a.rig.muzzleSprite.material.opacity = 0.95;
          a.rig.muzzleSprite.material.rotation = Math.random() * 6;
          a.rig.muzzlePoint.getWorldPosition(_v1);
          this.audio.playGunshot(
            'm4a1x',
            Math.hypot(a.x - this.playerX, a.z - this.playerZ),
            false,
            { x: _v1.x, y: _v1.y, z: _v1.z }
          );

          const tgtSpeed = targetActor ? Math.hypot(targetActor.vx, targetActor.vz) : playerSpeed;
          const hitChance = computeBurstAccuracy({
            distance: bestDist,
            targetSpeed: tgtSpeed,
            targetCrouching,
            aimLockSec: a.aimLockTimer,
            suppressed: a.underFireTimer > 0.1,
            archetype: a.archetype,
            team: a.team,
          });

          if (targetActor) {
            const jitter = Math.max(0.28, bestDist * 0.03);
            _v2.set(
              lead.x + (Math.random() - 0.5) * jitter,
              targetActor.y + (targetCrouching ? 0.82 : 1.25),
              lead.z + (Math.random() - 0.5) * jitter
            );
            this.spawnTracer(
              _v1,
              _v2,
              a.team === 'blu' ? this.fxPools.tracerMatBlu : this.fxPools.tracerMatEnemy,
              0.08
            );
            if (Math.random() < hitChance) {
              this.damageActor(targetActor, a.team === 'blu' ? 14 : 6, false, 'RPK', a.name, a.x, a.z);
            }
          } else if (a.team === 'red') {
            const jitter = a.underFireTimer > 0.1 ? 1.55 : Math.max(0.5, bestDist * 0.036);
            _v2.set(
              lead.x + (Math.random() - 0.5) * jitter,
              this.playerY + this.eyeHeight - (this.crouching ? 0.15 : 0.25),
              lead.z + (Math.random() - 0.5) * jitter
            );
            this.spawnTracer(_v1, _v2, this.fxPools.tracerMatEnemy, 0.08);
            if (Math.random() < hitChance) {
              this.applyPlayerDamage(a.damage, a.x, a.z);
            } else {
              const cp = computeClosestPointOnSegment(
                this.camera.position.x,
                this.camera.position.y,
                this.camera.position.z,
                _v1.x,
                _v1.y,
                _v1.z,
                _v2.x,
                _v2.y,
                _v2.z
              );
              if (cp.distance < 3.4) {
                this.audio.playBulletWhiz(cp.x, cp.y, cp.z, cp.distance);
                this.haptics.trigger('bullet_whiz', Math.max(0.35, 1 - cp.distance / 3.4));
              }
            }
          }

          // Empty mag -> immediately duck strictly into COVER_HIDE to reload!
          if (a.magAmmo <= 0) {
            a.isReloading = true;
            a.reloadTimer = 1.9;
            a.aiState = 'COVER_HIDE';
            a.tactic = a.coverSpot ? 'cover_hold' : 'retreat_cover';
            a.burstRemaining = 0;
            a.rethinkTimer = 0;
          }
        }
      }
    }
    if (corpseRemoved) {
      this.rebuildRedHitboxes();
    }
  }

  private updateGrenades(dt: number): void {
    for (const g of this.fxPools.grenades) {
      if (!g.active) continue;
      g.fuse -= dt;
      g.vy -= 14.5 * dt;
      const nx = g.x + g.vx * dt;
      const nz = g.z + g.vz * dt;
      const resolved = resolveCircleCollisions(nx, nz, 0.14, this.activeColliders, g.y);
      if (Math.abs(resolved.x - nx) > 0.01) g.vx *= -0.45;
      if (Math.abs(resolved.z - nz) > 0.01) g.vz *= -0.45;
      g.x = resolved.x;
      g.z = resolved.z;
      g.y += g.vy * dt;
      const gTerrainY = getTerrainHeight(g.x, g.z);
      const gGroundY = getWalkableFloorHeight(g.x, g.z, g.y + 0.12, gTerrainY, this.walkableSurfaces) + 0.09;
      if (g.y < gGroundY) {
        g.y = gGroundY;
        g.vy = -g.vy * 0.42;
        g.vx *= 0.68;
        g.vz *= 0.68;
        if (Math.abs(g.vy) > 0.8 && g.bounces < 3) {
          g.bounces++;
          this.audio.playGrenadeBounce({ x: g.x, y: g.y, z: g.z });
          const distG = Math.hypot(g.x - this.playerX, g.z - this.playerZ);
          if (distG < 12) {
            this.haptics.trigger('grenade_bounce', 1 - distG / 12);
          }
        }
      }
      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += g.vx * dt * 2;
      g.mesh.rotation.z += g.vz * dt * 2;

      if (g.fuse <= 0) {
        this.detonateGrenade(g);
      }
    }
  }

  private updateObjective(dt: number): void {
    const playerIn = isInsideObjectiveB(this.playerX, this.playerZ);
    let bluIn = playerIn ? 1 : 0;
    let redIn = 0;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (isInsideObjectiveB(a.x, a.z)) {
        if (a.team === 'blu') bluIn++;
        else redIn++;
      }
    }
    this.captureProgress = stepCaptureProgress(this.captureProgress, bluIn, redIn, dt);
    this.objectiveTimer = Math.max(0, this.objectiveTimer - dt);

    // Keep the battle going until ALL 6 sectors (A–F) are captured (never end early on timer or single-point cap!)
    if (this.objectiveTimer <= 0) {
      this.objectiveTimer = 45;
      this.captureProgress = 0;
    }

    // Update all 6 Warfare Sectors (A–F) live ownership & capture progress
    let insideId: SectorId | null = null;
    for (const s of this.sectorStates) {
      let bluCnt = 0;
      let redCnt = 0;
      const r2 = s.radius * s.radius;
      const pDx = this.playerX - s.x;
      const pDz = this.playerZ - s.z;
      if (pDx * pDx + pDz * pDz <= r2) {
        bluCnt++;
        insideId = s.id;
      }
      for (const a of this.actors) {
        if (!a.alive) continue;
        const dx = a.x - s.x;
        const dz = a.z - s.z;
        if (dx * dx + dz * dz <= r2) {
          if (a.team === 'blu') bluCnt++;
          else redCnt++;
        }
      }
      const next = stepSectorCapture({
        owner: s.owner,
        progress: s.progress,
        bluCount: bluCnt,
        redCount: redCnt,
        dt,
      });
      s.owner = next.owner;
      s.progress = next.progress;
      s.contested = next.contested;
    }
    this.activeSectorId = insideId;

    // Scoreboard reflects exact live sector control out of 6!
    this.targetScore = this.sectorStates.length;
    this.bluScore = countOwnedSectors(this.sectorStates, 'blu');
    this.redScore = countOwnedSectors(this.sectorStates, 'red');

    // Victory triggers STRICTLY when all 6 sectors (A–F) belong to BLU!
    if (hasCapturedAllSectors(this.sectorStates, 'blu')) {
      this.score += 600;
      this.finishRun('victory');
    }
  }

  private updateEnvironmentFX(dt: number): void {
    // Animate sky cloud drift, Fresnel water ripples (HIGH only), volumetric shafts & desert dust drift
    if (this.skyMat) this.skyMat.uniforms.uTime.value = this.worldTime;
    if (this.puddleMat && this.puddleReflectMode === 'realtime') {
      this.puddleMat.uniforms.uTime.value = this.worldTime;
    }
    if (this.beamMat && this.beamGroup?.visible !== false) this.beamMat.uniforms.uTime.value = this.worldTime;
    if (this.dustUpdater && this.dustPoints?.visible !== false) this.dustUpdater(dt);

    // Animate 6 Warfare sector capture zone rings & translucent sky beacon colors (only call setHex on change)
    const pulse = 0.5 + 0.5 * Math.sin(this.worldTime * 2.6);
    for (let i = 0; i < this.sectorBeacons.length; i++) {
      const b = this.sectorBeacons[i];
      const st = this.sectorStates[i];
      if (!st) continue;
      const hex = st.owner === 'blu' ? 0x38bdf8 : st.owner === 'red' ? 0xef4444 : 0xe2e8f0;
      if (this._beaconLastHex[i] !== hex) {
        this._beaconLastHex[i] = hex;
        b.ringMat.color.setHex(hex);
        b.beamMat.color.setHex(hex);
      }
      b.ringMat.opacity = st.contested ? 0.34 + pulse * 0.32 : 0.28 + pulse * 0.12;
      b.beamMat.opacity = st.contested ? 0.045 + pulse * 0.05 : 0.032 + pulse * 0.018;
      b.ring.rotation.y = this.worldTime * 0.12;
    }

    // Re-evaluate nearest fire lights when player moves > 2.5m
    const flDx = this.playerX - this.lastFireLightCheckX;
    const flDz = this.playerZ - this.lastFireLightCheckZ;
    if (flDx * flDx + flDz * flDz > 6.25) {
      this.lastFireLightCheckX = this.playerX;
      this.lastFireLightCheckZ = this.playerZ;
      this.updateNearestFireLights(this.playerX, this.playerZ);
    }

    // Flickering warm fire lights (only for currently active/visible lights)
    for (let i = 0; i < this.fireLights.length; i++) {
      const fl = this.fireLights[i];
      if (!fl.light.visible) continue;
      fl.phase += dt * 10.5;
      fl.light.intensity = fl.baseIntensity * (0.76 + Math.sin(fl.phase) * 0.16 + Math.sin(fl.phase * 2.4) * 0.12);
    }

    this.fxPools.updateEnvironmentParticles(
      dt,
      this.worldTime,
      this.activeSmokeStep,
      this.activeFlameStep,
      this.activeEmbersEnabled,
      this.activeFirePoolsEnabled
    );
  }

  private updateTransients(dt: number): void {
    this.fxPools.updateTracers(dt);

    // Spinning brass shell casings with floor bounce
    const shells = this.fxPools.shells;
    for (let i = 0; i < shells.length; i++) {
      const s = shells[i];
      if (!s.active) continue;
      s.life -= dt;
      s.vy -= 14 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      const sGroundY = getTerrainHeight(s.mesh.position.x, s.mesh.position.z) + 0.045;
      if (s.mesh.position.y < sGroundY) {
        s.mesh.position.y = sGroundY;
        if (Math.abs(s.vy) > 0.65 && s.bounces < 2) {
          s.bounces++;
          this.audio.playShellBounce(s.mesh.position.x, s.mesh.position.y, s.mesh.position.z, s.isShotgun);
        }
        s.vy = -s.vy * 0.35;
        s.vx *= 0.65;
        s.vz *= 0.65;
      }
      s.mesh.rotation.x += s.rx * dt;
      s.mesh.rotation.y += s.ry * dt;
      s.mesh.rotation.z += s.rz * dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
      }
    }

    // Dropped enemy rifles fall to the ground and despawn after 10 seconds
    for (let i = this.droppedWeapons.length - 1; i >= 0; i--) {
      const w = this.droppedWeapons[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.scene.remove(w.mesh);
        this.droppedWeapons.splice(i, 1);
        continue;
      }
      if (!w.grounded) {
        w.vy -= 18 * dt;
        const nextX = w.x + w.vx * dt;
        const nextZ = w.z + w.vz * dt;
        const resolved = resolveCircleCollisions(nextX, nextZ, 0.24, this.activeColliders, w.y);
        if (Math.abs(resolved.x - nextX) > 0.01) w.vx *= -0.35;
        if (Math.abs(resolved.z - nextZ) > 0.01) w.vz *= -0.35;
        w.x = resolved.x;
        w.z = resolved.z;
        w.y += w.vy * dt;
        const groundY =
          getWalkableFloorHeight(w.x, w.z, w.y + 0.3, getTerrainHeight(w.x, w.z), this.walkableSurfaces) + 0.045;
        w.groundY = groundY;
        w.rotX += w.rx * dt;
        w.rotZ += w.rz * dt;
        if (w.y <= groundY) {
          w.y = groundY;
          if (w.vy < -1.8) {
            w.vy = -w.vy * 0.22;
            w.vx *= 0.45;
            w.vz *= 0.45;
          } else {
            w.grounded = true;
            w.vx = 0;
            w.vy = 0;
            w.vz = 0;
            w.rotX = 0;
            w.rotZ = w.restRoll;
          }
        }
        w.mesh.position.set(w.x, w.y, w.z);
        w.mesh.rotation.set(w.rotX, w.rotY, w.rotZ);
      }
    }

    this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - dt * 3.8);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.damageDirAlpha = Math.max(0, this.damageDirAlpha - dt * 1.15);
    this.roundBannerTimer = Math.max(0, this.roundBannerTimer - dt);
    while (this.killFeed.length > 0 && this.elapsed - this.killFeed[this.killFeed.length - 1].time >= 5.5) {
      this.killFeed.pop();
    }
  }

  private getObjectiveLabel(): string {
    const hq = this.hqComplex;
    if (hq && Math.abs(this.playerX - hq.x) <= hq.w * 0.5 && Math.abs(this.playerZ - hq.z) <= hq.d * 0.5) {
      const isSecondFloor = this.playerY >= getTerrainHeight(hq.x, hq.z) + hq.floorHeight - 0.6;
      if (isSecondFloor && hq.secondFloor) {
        if (Math.abs(this.playerX - hq.x) > hq.secondFloor.w * 0.5) {
          return getHqTerraceLabel(this.language, this.playerX < hq.x ? 'west' : 'east');
        }
        const f2Rooms = hq.secondFloor.rooms;
        for (let i = 0; i < f2Rooms.length; i++) {
          const r = f2Rooms[i];
          if (Math.abs(this.playerX - (hq.x + r.ox)) <= r.w * 0.5 && Math.abs(this.playerZ - (hq.z + r.oz)) <= r.d * 0.5) {
            return getHqRoomLabel(this.language, r.id, r.name, true);
          }
        }
        return getHqSecondFloorLabel(this.language);
      }
      if (hq.rooms) {
        for (let i = 0; i < hq.rooms.length; i++) {
          const r = hq.rooms[i];
          if (Math.abs(this.playerX - (hq.x + r.ox)) <= r.w * 0.5 && Math.abs(this.playerZ - (hq.z + r.oz)) <= r.d * 0.5) {
            return getHqRoomLabel(this.language, r.id, r.name, false);
          }
        }
      }
    }
    return this.activeSectorId
      ? getSectorCodeLabel(this.language, this.activeSectorId)
      : getTranslations(this.language).brand.hq;
  }

  private emitHud(_force: boolean): void {
    const spec = this.getEffectiveSpec(this.weaponId);
    const ws = this.weaponStates[this.weaponId];
    const moving = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD');
    const spreadRad = computeWeaponSpread(spec, {
      ads: this.ads,
      moving,
      crouching: this.crouching,
      bloom: this.bloom,
    });

    this._minimapActors.length = 0;
    let mIdx = 0;
    let enemyWaveRemaining = 0;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (!a.alive) continue;
      if (a.team === 'red') enemyWaveRemaining++;
      let slot = this._minimapActorPool[mIdx];
      if (!slot) {
        slot = { x: 0, z: 0, team: 'blu', alive: true, archetype: 'rifleman', firing: false };
        this._minimapActorPool.push(slot);
      }
      slot.x = a.x;
      slot.z = a.z;
      slot.team = a.team;
      slot.alive = true;
      slot.archetype = a.archetype;
      slot.firing = a.muzzleTimer > 0;
      slot.isRemotePlayer = false;
      this._minimapActors.push(slot);
      mIdx++;
    }
    this.remotePlayers.forEach((rp) => {
      if (!rp.alive) return;
      let slot = this._minimapActorPool[mIdx];
      if (!slot) {
        slot = { x: 0, z: 0, team: 'blu', alive: true, archetype: 'rifleman', firing: false };
        this._minimapActorPool.push(slot);
      }
      slot.x = rp.x;
      slot.z = rp.z;
      slot.team = 'blu';
      slot.alive = true;
      slot.archetype = 'rifleman';
      slot.firing = rp.muzzleTimer > 0;
      slot.isRemotePlayer = true;
      this._minimapActors.push(slot);
      mIdx++;
    });
    const minimapActors = this._minimapActors.slice();

    this.onHudUpdate({
      state: this.gameState,
      outcome: this.outcome,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      ap: Math.round(this.ap),
      maxAp: this.maxAp,
      crouching: this.crouching,
      sprinting: this.sprinting,
      ads: this.ads,
      weaponId: this.weaponId,
      weaponName: spec.name,
      ammo: ws.ammo,
      magSize: spec.magSize,
      reserve: ws.reserve,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer) / spec.reloadTime : 0,
      suppressed: spec.suppressed,
      hasBayonet: spec.muzzleId === 'bayonet',
      grenades: this.grenadesCount,
      bluScore: this.bluScore,
      redScore: this.redScore,
      targetScore: this.targetScore,
      objectiveTimer: Math.ceil(this.objectiveTimer),
      captureProgress: this.captureProgress,
      playerInZone: isInsideObjectiveB(this.playerX, this.playerZ),
      wave: this.wave,
      kills: this.kills,
      headshots: this.headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      elapsed: this.elapsed,
      headingDeg: yawToHeadingDeg(this.playerYaw),
      crosshairSpread: Math.max(4, Math.min(34, spreadRad * 480)),
      hitMarker: this.hitMarker,
      hitMarkerAlpha: this.hitMarkerAlpha,
      damageFlash: this.damageFlash,
      lowHpVignette: this.hp < 40 ? (40 - this.hp) / 40 : 0,
      pointerLocked: this.pointerLocked,
      muted: this.audio.isMuted(),
      hapticsEnabled: this.haptics.isEnabled(),
      gamepadConnected: this.haptics.isGamepadConnected(),
      hapticPulse: this.haptics.screenPulse,
      hapticKind: this.haptics.screenKind,
      surfaceType: this.currentSurface,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.playerYaw,
      minimapActors,
      killFeed: this.killFeed.slice(),
      damageDirAngle: this.damageDirAngle,
      damageDirAlpha: this.damageDirAlpha,
      objectiveLabel: this.getObjectiveLabel(),
      enemyWaveRemaining,
      interactHint: this.reloading
        ? getTranslations(this.language).hud.reloading
        : ws.ammo === 0 && ws.reserve > 0
          ? getTranslations(this.language).hud.reloadPrompt
          : null,
      sectors: this.sectorStates.map((s) => ({ ...s })),
      activeSectorId: this.activeSectorId,
      mp: this.mpSnapshot,
      fps: this.fps,
      frameMs: this.frameMs,
      shadowsEnabled: this.shadowsEnabled,
      perfMode: this.perfGov.mode,
      perfTier: this.perfGov.tier,
      perfBenchmarking: this.perfGov.benchmarking,
      perfLastAvgFps: this.perfGov.lastAvgFps,
      perfLastAvgFrameMs: this.perfGov.lastAvgFrameMs,
      activeRooms: this.activeRoomIds.size,
      totalRooms: this.cullingGraph.rooms.size,
    });
    document.body.dataset.perfTier = this.perfGov.tier;
    document.body.dataset.activeRooms = String(this.activeRoomIds.size);
    document.body.dataset.drawCalls = String(this.lastDrawCalls);
    document.body.dataset.playerZ = this.playerZ.toFixed(1);
  }

  // --- PeerJS Multiplayer Remote Reconciliation & Smooth Lerp ---
  private reconcileRemoteNpcs(npcs: NpcNetState[]): void {
    if (!this.loadedAssets) {
      this.pendingRemoteNpcs = npcs;
      return;
    }
    const seen = new Set<string>();
    let hitboxDirty = false;

    for (const n of npcs) {
      let actor = this.actors.find((a) => a.id === n.id);
      if (!actor && n.state === 'dead') {
        continue;
      }
      seen.add(n.id);
      if (!actor) {
        const rig = createRealSoldierRig(this.loadedAssets, n.id, n.team, n.archetype, this.textures, this.isSoftwareGl);
        rig.root.position.set(n.x, n.y, n.z);
        rig.root.rotation.y = n.rotY;
        this.scene.add(rig.root);
        actor = {
          id: n.id,
          name: n.name || (n.team === 'red' ? getEnemyFallbackName(this.language) : getTranslations(this.language).hud.ally),
          team: n.team,
          archetype: n.archetype,
          rig,
          x: n.x,
          y: n.y,
          z: n.z,
          vx: 0,
          vz: 0,
          yaw: n.rotY,
          hp: n.hp,
          maxHp: n.maxHp,
          alive: n.state !== 'dead' && n.hp > 0,
          koTimer: n.state === 'dead' ? 0.5 : 0,
          koFallDir: Math.random() > 0.5 ? 1 : -1,
          hitFlashTimer: 0,
          walkPhase: 0,
          fireCooldown: 0,
          telegraphTimer: 0,
          hasToken: false,
          muzzleTimer: 0,
          targetX: n.x,
          targetZ: n.z,
          rethinkTimer: 0,
          crouching: false,
          damage: n.archetype === 'heavy' ? 12 : n.archetype === 'rusher' ? 9 : 8,
          speed: n.archetype === 'heavy' ? 2.8 : n.archetype === 'rusher' ? 4.3 : 3.4,
          respawnTimer: 0,
          tactic: 'advance',
          tacticTimer: 0,
          coverSpot: null,
          burstRemaining: 0,
          aimLockTimer: 0,
          underFireTimer: 0,
          blockedSightTimer: 0,
          strafeDir: 1,
          lastShotByPlayerTimer: 0,
          aiState: n.aiState ?? 'PATROL',
          swatRole: n.swatRole ?? 'rear',
          crouchFactor: n.crouchFactor ?? 0,
          lean: n.lean ?? 0,
          magAmmo: 12,
          magSize: 12,
          isReloading: !!n.isReloading,
          reloadTimer: 0,
          reactionTimer: 0,
          searchTimer: 0,
          lastKnownX: n.x,
          lastKnownZ: n.z,
          patrolX: n.x,
          patrolZ: n.z,
          pieProgress: 0,
          pieSide: 1,
          snapTurnTimer: 0,
          snapTurnYaw: n.rotY,
          perceptionTimer: 0,
          cachedCanSee: false,
          cachedTargetX: n.x,
          cachedTargetZ: n.z,
          cachedTargetVx: 0,
          cachedTargetVz: 0,
          cachedTargetCrouching: false,
          cachedTargetActorId: null,
          cachedBestDist: 20,
          netX: n.x,
          netY: n.y,
          netZ: n.z,
          netYaw: n.rotY,
          netState: n.state,
          netAiState: n.aiState,
          netCrouchFactor: n.crouchFactor ?? 0,
          netLean: n.lean ?? 0,
          netIsReloading: !!n.isReloading,
          netSwatRole: n.swatRole,
          netPrevAttack: false,
        };
        this.actors.push(actor);
        if (n.team === 'red') hitboxDirty = true;
      } else {
        const wasAlive = actor.alive;
        actor.hp = n.hp;
        actor.maxHp = n.maxHp;
        actor.alive = n.state !== 'dead' && n.hp > 0;
        actor.netX = n.x;
        actor.netY = n.y;
        actor.netZ = n.z;
        actor.netYaw = n.rotY;
        actor.netState = n.state;
        actor.netAiState = n.aiState;
        actor.netCrouchFactor = n.crouchFactor ?? 0;
        actor.netLean = n.lean ?? 0;
        actor.netIsReloading = !!n.isReloading;
        actor.netSwatRole = n.swatRole;
        if (n.aiState) actor.aiState = n.aiState;
        if (n.swatRole) actor.swatRole = n.swatRole;
        actor.isReloading = !!n.isReloading;
        if (wasAlive && !actor.alive) {
          actor.koTimer = 0.001;
          actor.rig.muzzleSprite.material.opacity = 0;
          if (actor.team === 'red') {
            this.spawnDroppedWeapon(actor);
          } else {
            actor.rig.weaponPivot.visible = false;
          }
        } else if (!wasAlive && actor.alive) {
          actor.koTimer = 0;
          actor.rig.weaponPivot.visible = true;
          actor.rig.bodyPivot.rotation.set(0, 0, 0);
          actor.rig.bodyPivot.position.y = 0;
        }
      }
    }

    // Remove NPCs no longer tracked by Host
    let removed = false;
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (!seen.has(a.id)) {
        this.scene.remove(a.rig.root);
        a.rig.dispose();
        this.actorLastMoveSpeed.delete(a.id);
        this.actors.splice(i, 1);
        removed = true;
      }
    }
    if (removed || hitboxDirty) {
      this.rebuildRedHitboxes();
    }
  }

  private updateRemoteNpcs(dt: number): void {
    const posAlpha = 1 - Math.exp(-13 * dt);
    const yawAlpha = 1 - Math.exp(-15 * dt);

    for (const a of this.actors) {
      if (a.muzzleTimer > 0) {
        a.muzzleTimer -= dt;
        if (a.muzzleTimer <= 0) a.rig.muzzleSprite.material.opacity = 0;
      }
      if (a.hitFlashTimer > 0) {
        a.hitFlashTimer -= dt;
        if (a.hitFlashTimer <= 0) {
          a.rig.hitFlashMeshes.forEach((m, idx) => {
            (m.material as THREE.MeshStandardMaterial).color.setHex(a.rig.originalColors[idx]);
          });
        }
      }

      const tx = a.netX ?? a.x;
      const tz = a.netZ ?? a.z;
      const ty = a.netY ?? getTerrainHeight(tx, tz);
      const tyaw = a.netYaw ?? a.yaw;
      const dx = tx - a.x;
      const dz = tz - a.z;
      a.x += dx * posAlpha;
      a.z += dz * posAlpha;
      a.yaw = lerpAngleRad(a.yaw, tyaw, yawAlpha);

      const groundY = a.rig.root.position.y + (ty - a.rig.root.position.y) * posAlpha;
      a.rig.root.position.set(a.x, groundY, a.z);
      a.rig.root.rotation.y = a.yaw;

      const state = a.netState ?? (a.alive ? 'idle' : 'dead');
      if (state === 'dead' || !a.alive) {
        a.koTimer += dt;
        const fallT = Math.min(1, a.koTimer / 0.42);
        const eased = 1 - (1 - fallT) * (1 - fallT);
        a.rig.bodyPivot.rotation.x = -eased * 1.48;
        a.rig.bodyPivot.rotation.z = eased * a.koFallDir * 0.25;
        a.rig.bodyPivot.position.y = -eased * 0.12;
        continue;
      }

      const speed = state === 'run' ? Math.max(1.8, Math.hypot(dx, dz) * 12) : 0;
      const attacking = state === 'attack';
      if (attacking && !a.netPrevAttack) {
        a.muzzleTimer = 0.08;
        a.rig.recoilKick = 0.95;
        a.rig.muzzleSprite.material.opacity = 0.92;
        a.rig.muzzleSprite.material.rotation = Math.random() * 6;
        a.rig.muzzlePoint.getWorldPosition(_v1);
        this.audio.playGunshot(
          'm4a1x',
          Math.hypot(a.x - this.playerX, a.z - this.playerZ),
          false,
          { x: _v1.x, y: _v1.y, z: _v1.z }
        );
      }
      a.netPrevAttack = attacking;
      const targetCrouch = a.netCrouchFactor ?? 0;
      const targetLean = a.netLean ?? 0;
      a.crouchFactor = THREE.MathUtils.damp(a.crouchFactor, targetCrouch, 14, dt);
      a.lean = targetLean;
      a.crouching = a.crouchFactor > 0.35;
      const netNpcDist = Math.hypot(a.x - this.playerX, a.z - this.playerZ);
      if (a.inView !== false || netNpcDist <= 18) {
        a.rig.updateAnimation(
          dt,
          speed,
          attacking,
          a.crouching,
          0,
          true,
          a.crouchFactor,
          a.lean,
          a.isReloading,
          getNpcLodLevel(netNpcDist)
        );
      }
    }
  }

  private initNameplateLayer(): void {
    if (this.nameplateLayer) return;
    if (getComputedStyle(this.container).position === 'static') {
      this.container.style.position = 'relative';
    }
    const layer = document.createElement('div');
    layer.setAttribute('data-testid', 'remote-nameplate-layer');
    layer.style.position = 'absolute';
    layer.style.inset = '0';
    layer.style.overflow = 'hidden';
    layer.style.pointerEvents = 'none';
    layer.style.zIndex = '12';
    this.container.appendChild(layer);
    this.nameplateLayer = layer;
  }

  private createRemoteNameplateDom(name: string, alive: boolean): {
    nameplateEl: HTMLDivElement;
    distEl: HTMLDivElement;
    nameEl: HTMLDivElement;
    hpFillEl: HTMLDivElement;
  } {
    this.initNameplateLayer();
    const wrap = document.createElement('div');
    wrap.setAttribute('data-testid', 'remote-player-nameplate');
    wrap.style.position = 'absolute';
    wrap.style.left = '0';
    wrap.style.top = '0';
    wrap.style.display = 'none';
    wrap.style.flexDirection = 'column';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '1px';
    wrap.style.willChange = 'transform, opacity';
    wrap.style.pointerEvents = 'none';
    wrap.style.userSelect = 'none';
    wrap.style.transformOrigin = 'bottom center';

    const distEl = document.createElement('div');
    distEl.className = 'font-mono-hud';
    distEl.style.fontSize = '9px';
    distEl.style.fontWeight = '600';
    distEl.style.lineHeight = '1';
    distEl.style.letterSpacing = '0.06em';
    distEl.style.color = 'rgba(203, 226, 255, 0.9)';
    distEl.style.textShadow = '0 1px 2px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.8)';
    distEl.textContent = '0 m';

    const nameEl = document.createElement('div');
    nameEl.style.fontFamily = "'Plus Jakarta Sans', system-ui, sans-serif";
    nameEl.style.fontSize = '11px';
    nameEl.style.fontWeight = '700';
    nameEl.style.lineHeight = '1.15';
    nameEl.style.letterSpacing = '0.03em';
    nameEl.style.whiteSpace = 'nowrap';
    nameEl.style.color = alive ? '#f2f7ff' : 'rgba(210, 214, 220, 0.6)';
    nameEl.style.backgroundColor = 'rgba(10, 14, 20, 0.56)';
    nameEl.style.padding = '1px 6px';
    nameEl.style.borderRadius = '2px';
    nameEl.style.textShadow = '0 1px 2px rgba(0,0,0,0.9)';
    nameEl.textContent = name;

    const hpTrack = document.createElement('div');
    hpTrack.style.width = '36px';
    hpTrack.style.height = '2px';
    hpTrack.style.backgroundColor = 'rgba(8, 11, 16, 0.78)';
    hpTrack.style.overflow = 'hidden';

    const hpFillEl = document.createElement('div');
    hpFillEl.style.width = alive ? '100%' : '0%';
    hpFillEl.style.height = '100%';
    hpFillEl.style.backgroundColor = '#38bdf8';
    hpTrack.appendChild(hpFillEl);

    wrap.appendChild(distEl);
    wrap.appendChild(nameEl);
    wrap.appendChild(hpTrack);
    this.nameplateLayer?.appendChild(wrap);

    return { nameplateEl: wrap, distEl, nameEl, hpFillEl };
  }

  private reconcileRemotePlayers(players: PlayerNetState[]): void {
    if (!this.loadedAssets) {
      this.pendingRemotePlayers = players;
      return;
    }
    const myId = this.mp.getPeerId();
    const seen = new Set<string>();
    let hitboxDirty = false;

    for (const p of players) {
      if (!p.id || p.id === myId) continue;
      seen.add(p.id);
      let rp = this.remotePlayers.get(p.id);
      const displayName = (p.name || '').trim() || getTranslations(this.language).pause.player;
      if (!rp) {
        const rig = createRealSoldierRig(this.loadedAssets, `player-${p.id}`, 'blu', 'rifleman', this.textures, this.isSoftwareGl);
        for (const hb of rig.hitboxes) {
          hb.userData.remotePlayerId = p.id;
        }
        rig.root.position.set(p.x, p.y, p.z);
        rig.root.rotation.y = p.yaw + Math.PI;
        this.scene.add(rig.root);
        const dom = this.createRemoteNameplateDom(displayName, p.alive);
        const hpPct = p.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((p.hp / p.maxHp) * 100))) : 0;
        rp = {
          id: p.id,
          name: displayName,
          rig,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          targetX: p.x,
          targetY: p.y,
          targetZ: p.z,
          targetYaw: p.yaw,
          hp: p.hp,
          maxHp: p.maxHp,
          crouching: p.crouching,
          sprinting: p.sprinting,
          firing: p.firing,
          alive: p.alive,
          hitFlashTimer: 0,
          koTimer: p.alive ? 0 : 0.5,
          muzzleTimer: 0,
          nameplateEl: dom.nameplateEl,
          distEl: dom.distEl,
          nameEl: dom.nameEl,
          hpFillEl: dom.hpFillEl,
          lastDistText: '0 m',
          lastNameText: displayName,
          lastHpPct: hpPct,
          lastAlive: p.alive,
          lastVisible: false,
        };
        this.remotePlayers.set(p.id, rp);
        hitboxDirty = true;
      } else {
        const wasAlive = rp.alive;
        rp.name = displayName;
        rp.targetX = p.x;
        rp.targetY = p.y;
        rp.targetZ = p.z;
        rp.targetYaw = p.yaw;
        rp.hp = p.hp;
        rp.maxHp = p.maxHp;
        rp.crouching = p.crouching;
        rp.sprinting = p.sprinting;
        if (p.firing && !rp.firing) {
          rp.muzzleTimer = 0.08;
          rp.rig.recoilKick = 0.9;
          rp.rig.muzzleSprite.material.opacity = 0.92;
          rp.rig.muzzleSprite.material.rotation = Math.random() * 6;
          rp.rig.muzzlePoint.getWorldPosition(_v1);
          this.audio.playGunshot(p.weaponId || 'm4a1x', Math.hypot(p.x - this.playerX, p.z - this.playerZ), false, {
            x: _v1.x,
            y: _v1.y,
            z: _v1.z,
          });
        }
        rp.firing = p.firing;
        rp.alive = p.alive;
        if (wasAlive && !rp.alive) {
          rp.koTimer = 0.001;
          rp.rig.muzzleSprite.material.opacity = 0;
        } else if (!wasAlive && rp.alive) {
          rp.koTimer = 0;
          rp.rig.bodyPivot.rotation.set(0, 0, 0);
          rp.rig.bodyPivot.position.y = 0;
        }
      }
    }

    const toRemove: string[] = [];
    this.remotePlayers.forEach((_, id) => {
      if (!seen.has(id)) {
        toRemove.push(id);
      }
    });
    for (const id of toRemove) {
      const rp = this.remotePlayers.get(id);
      if (!rp) continue;
      this.scene.remove(rp.rig.root);
      rp.rig.dispose();
      rp.nameplateEl.remove();
      this.remotePlayers.delete(id);
      hitboxDirty = true;
    }
    if (hitboxDirty) {
      this.rebuildRemoteHitboxes();
    }
  }

  private removeRemotePlayer(peerId: string): void {
    const rp = this.remotePlayers.get(peerId);
    if (!rp) return;
    this.scene.remove(rp.rig.root);
    rp.rig.dispose();
    rp.nameplateEl.remove();
    this.remotePlayers.delete(peerId);
    this.rebuildRemoteHitboxes();
  }

  private clearRemotePlayers(): void {
    this.remotePlayers.forEach((rp) => {
      this.scene.remove(rp.rig.root);
      rp.rig.dispose();
      rp.nameplateEl.remove();
    });
    this.remotePlayers.clear();
    this.remoteHitboxes = [];
    this.pendingRemoteNpcs = null;
    this.pendingRemotePlayers = null;
  }

  private rebuildRemoteHitboxes(): void {
    this.remoteHitboxes = [];
    this.remotePlayers.forEach((rp) => {
      this.remoteHitboxes.push(...rp.rig.hitboxes);
    });
  }

  private updateRemotePlayers(dt: number): void {
    const posAlpha = 1 - Math.exp(-15 * dt);
    const yawAlpha = 1 - Math.exp(-18 * dt);

    this.remotePlayers.forEach((rp) => {
      if (rp.muzzleTimer > 0) {
        rp.muzzleTimer -= dt;
        if (rp.muzzleTimer <= 0) rp.rig.muzzleSprite.material.opacity = 0;
      }
      if (rp.hitFlashTimer > 0) {
        rp.hitFlashTimer -= dt;
        if (rp.hitFlashTimer <= 0) {
          rp.rig.hitFlashMeshes.forEach((m, idx) => {
            (m.material as THREE.MeshStandardMaterial).color.setHex(rp.rig.originalColors[idx]);
          });
        } else {
          rp.rig.hitFlashMeshes.forEach((m) => {
            (m.material as THREE.MeshStandardMaterial).color.setHex(0xffe0b8);
          });
        }
      }

      const dx = rp.targetX - rp.x;
      const dy = rp.targetY - rp.y;
      const dz = rp.targetZ - rp.z;
      // Snap instantly on large teleports/respawns instead of gliding across the map
      if (Math.hypot(dx, dz) > 18 || Math.abs(dy) > 10) {
        rp.x = rp.targetX;
        rp.y = rp.targetY;
        rp.z = rp.targetZ;
        rp.yaw = rp.targetYaw;
      } else {
        rp.x += dx * posAlpha;
        rp.y += dy * posAlpha;
        rp.z += dz * posAlpha;
        rp.yaw = lerpAngleRad(rp.yaw, rp.targetYaw, yawAlpha);
      }

      rp.rig.root.position.set(rp.x, rp.y, rp.z);
      rp.rig.root.rotation.y = rp.yaw + Math.PI;

      if (!rp.alive) {
        rp.koTimer += dt;
        const fallT = Math.min(1, rp.koTimer / 0.42);
        const eased = 1 - (1 - fallT) * (1 - fallT);
        rp.rig.bodyPivot.rotation.x = -eased * 1.48;
        rp.rig.bodyPivot.position.y = -eased * 0.12;
        return;
      }
      const speed = Math.min(8, Math.hypot(dx, dz) * 14);
      const rpDist = Math.hypot(rp.x - this.playerX, rp.z - this.playerZ);
      if (rp.inView !== false || rpDist <= 18) {
        rp.rig.updateAnimation(dt, speed, rp.firing, rp.crouching, 0, true, undefined, 0, false, getNpcLodLevel(rpDist));
      }
    });
  }

  private updateRemoteNameplates(): void {
    if (this.remotePlayers.size === 0) return;
    const isPlaying = this.gameState === 'playing';
    const vw = this.container.clientWidth || window.innerWidth;
    const vh = this.container.clientHeight || window.innerHeight;
    const distUnit = getTranslations(this.language).stats.meterUnit;

    this.remotePlayers.forEach((rp) => {
      if (!isPlaying) {
        if (rp.lastVisible) {
          rp.nameplateEl.style.display = 'none';
          rp.lastVisible = false;
        }
        return;
      }

      // Compute anchor directly above the remote player's head
      const yOffset = getRemoteNameplateYOffset(rp.crouching, rp.alive);
      _v2.set(rp.x, rp.y + yOffset, rp.z);
      const worldDist = Math.hypot(rp.x - this.playerX, rp.y - this.playerY, rp.z - this.playerZ);
      _v2.project(this.camera);

      const proj = projectNameplateToScreen(_v2.x, _v2.y, _v2.z, vw, vh);
      if (!proj.visible) {
        if (rp.lastVisible) {
          rp.nameplateEl.style.display = 'none';
          rp.lastVisible = false;
        }
        return;
      }

      if (!rp.lastVisible) {
        rp.nameplateEl.style.display = 'flex';
        rp.lastVisible = true;
      }

      const distText = formatDistanceMeters(worldDist, distUnit);
      if (distText !== rp.lastDistText) {
        rp.lastDistText = distText;
        rp.distEl.textContent = distText;
      }
      if (rp.name !== rp.lastNameText) {
        rp.lastNameText = rp.name;
        rp.nameEl.textContent = rp.name;
      }

      const hpPct = rp.alive && rp.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((rp.hp / rp.maxHp) * 100))) : 0;
      if (hpPct !== rp.lastHpPct || rp.alive !== rp.lastAlive) {
        rp.lastHpPct = hpPct;
        rp.lastAlive = rp.alive;
        rp.hpFillEl.style.width = `${hpPct}%`;
        rp.hpFillEl.style.backgroundColor = !rp.alive
          ? '#64748b'
          : hpPct < 35
            ? '#f87171'
            : '#38bdf8';
        rp.nameEl.style.color = rp.alive ? '#f2f7ff' : 'rgba(210, 214, 220, 0.58)';
      }

      const fade = !rp.alive ? 0.5 : worldDist > 160 ? 0.72 : 1.0;
      const scale = worldDist > 90 ? 0.88 : worldDist > 45 ? 0.94 : 1.0;
      rp.nameplateEl.style.opacity = String(fade);
      rp.nameplateEl.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale})`;
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.mp?.disconnect(false);
    this.clearRemotePlayers();
    this.nameplateLayer?.remove();
    this.nameplateLayer = null;
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    this.safeExitPointerLock();

    this.clearActors();
    this.fxPools?.dispose();
    this.interiorController?.dispose();
    Object.values(this.viewmodels).forEach((vm) => {
      if (vm) {
        this.vmCamera?.remove(vm.root);
        disposeWeaponAssembly(vm.root);
      }
    });
    if (this.backdropGroup) {
      disposeWorldBackdrop(this.backdropGroup);
      this.backdropGroup = null;
    }
    this.beamGroup = null;
    this.vmPass?.dispose();
    this.haptics.dispose();
    this.envRT?.dispose();
    this.composer?.dispose();
    this.textures?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
