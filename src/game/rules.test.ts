import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LOADOUTS,
  computeEffectiveWeaponSpec,
  computeLoadoutStatBars,
  sanitizeAllLoadouts,
  stripWeaponAttachments,
} from './loadout';
import {
  AI_CONSTANTS,
  applyArmorDamage,
  applyGamepadDeadzone,
  assignSwatRoles,
  calcAccuracy,
  clampDt,
  completeReload,
  computeAirAbsorptionCutoff,
  computeBurstAccuracy,
  computeClosestPointOnSegment,
  computeConcealedCrouch,
  computeFireLaneAvoidance,
  computeHeadWorldY,
  computeLeadTarget,
  computeSeparationVector,
  computeSpatialGain,
  computeSwatPieArcPoint,
  computeWallNormalAndLean,
  computeWeaponSpread,
  countOwnedSectors,
  detectFootstepSurface,
  distanceFalloff,
  findAmbushCorner,
  findBestCoverSpot,
  getCoverBounds,
  getHapticProfile,
  getTerrainHeight,
  getTerrainNormal,
  getWaveConfig,
  getWalkableFloorHeight,
  hasCapturedAllSectors,
  hasLineOfSight,
  isInsideObjectiveB,
  isOnRoad,
  pickHumanCombatState,
  pickNextUncapturedSector,
  pickSmartTacticalState,
  resolveCircleCollisions,
  resolvePlayerSprintState,
  scoreTacticalTarget,
  SPRINT_FIRE_LOCK_SEC,
  stepCaptureProgress,
  stepSectorCapture,
  yawToHeadingDeg,
} from './rules';
import {
  ASSET_MANIFEST,
  ENTERABLE_BUILDINGS,
  WARFARE_SECTORS,
  buildEnterableGeometryData,
  getOperationRoomWaypoints,
} from './deltaForceMap';
import {
  GLOBAL_ROOM_ID,
  PRIVATE_ROOM_PREFIX,
  deriveNpcAnimState,
  generatePrivateRoomCode,
  lerpAngleRad,
  roomCodeToPeerId,
} from './multiplayer';
import { ARENA_COLLIDERS, BLU_SPAWNS, OBJECTIVE_B, RED_SPAWNS, WEAPONS } from './types';

test('clampDt bounds frame delta safely', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(0.5), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(Number.NaN), 0);
});

test('resolveCircleCollisions pushes player out of sandbag cover', () => {
  const sb = ARENA_COLLIDERS.find((c) => c.id === 'sb-fl')!;
  const res = resolveCircleCollisions(sb.x, sb.z, 0.55, ARENA_COLLIDERS);
  const dx = Math.abs(res.x - sb.x);
  const dz = Math.abs(res.z - sb.z);
  assert.ok(dx >= sb.w * 0.5 + 0.5 || dz >= sb.d * 0.5 + 0.5);
});

test('resolveCircleCollisions keeps actor inside 500m x 500m world bounds', () => {
  const res = resolveCircleCollisions(999, -999, 0.55, ARENA_COLLIDERS);
  assert.ok(res.x <= 248 && res.x > 240);
  assert.ok(res.z >= -248 && res.z < -240);
});

test('hasLineOfSight detects building wall occlusion and open street sightlines', () => {
  // Open central avenue sightline
  assert.equal(hasLineOfSight(0, 20, 0, -20, ARENA_COLLIDERS, 1.3), true);
  // Blocked by outer West bunker / building
  assert.equal(hasLineOfSight(-35, 3.6, -28, 3.6, ARENA_COLLIDERS, 1.3), false);
});

test('computeWeaponSpread shrinks when ADS or crouching and grows with bloom', () => {
  const m4 = WEAPONS.m4a1x;
  const hipMove = computeWeaponSpread(m4, { ads: false, moving: true, crouching: false, bloom: 0 });
  const adsCrouch = computeWeaponSpread(m4, { ads: true, moving: false, crouching: true, bloom: 0 });
  const adsBloom = computeWeaponSpread(m4, { ads: true, moving: false, crouching: true, bloom: 0.02 });
  assert.ok(adsCrouch < hipMove);
  assert.ok(adsBloom > adsCrouch);
});

test('applyArmorDamage absorbs 60% into AP and reports armor break', () => {
  const res1 = applyArmorDamage(100, 50, 40);
  assert.equal(res1.ap, 26); // 50 - 24
  assert.equal(res1.hp, 84); // 100 - 16
  assert.equal(res1.armorBroken, false);

  const res2 = applyArmorDamage(84, 10, 50);
  assert.equal(res2.ap, 0);
  assert.equal(res2.hp, 44); // 84 - 40
  assert.equal(res2.armorBroken, true);
});

test('completeReload transfers only needed rounds up to reserve', () => {
  assert.deepEqual(completeReload(12, 120, 30), { ammo: 30, reserve: 102 });
  assert.deepEqual(completeReload(10, 8, 30), { ammo: 18, reserve: 0 });
  assert.deepEqual(completeReload(30, 50, 30), { ammo: 30, reserve: 50 });
});

test('yawToHeadingDeg wraps smoothly into [0, 360)', () => {
  assert.equal(yawToHeadingDeg(0), 0);
  assert.equal(Math.round(yawToHeadingDeg(-Math.PI / 2)), 90);
  assert.equal(Math.round(yawToHeadingDeg(Math.PI / 2)), 270);
  assert.equal(Math.round(yawToHeadingDeg(Math.PI)), 180);
});

test('objective zone and capture progress work correctly', () => {
  assert.equal(isInsideObjectiveB(OBJECTIVE_B.x, OBJECTIVE_B.z), true);
  assert.equal(isInsideObjectiveB(OBJECTIVE_B.x, OBJECTIVE_B.z + 20), false);
  const next = stepCaptureProgress(0, 2, 0, 1);
  assert.ok(next > 0 && next <= 1);
  assert.equal(stepCaptureProgress(0.5, 1, 1, 1), 0.5);
  assert.equal(stepCaptureProgress(-0.95, 0, 3, 2), -1);
});

test('wave scaling, accuracy, and distance falloff stay bounded', () => {
  const w1 = getWaveConfig(1);
  const w4 = getWaveConfig(4);
  assert.ok(w4.enemyCount > w1.enemyCount);
  assert.ok(w4.heavyRatio > 0);
  assert.equal(w1.heavyRatio, 0);
  assert.equal(calcAccuracy(0, 0), 0);
  assert.equal(calcAccuracy(20, 9), 45);
  assert.equal(distanceFalloff(10, 100), 1);
  assert.equal(distanceFalloff(120, 100), 0.35);
});

test('findBestCoverSpot selects real cover blocking line of sight from threat', () => {
  const spot = findBestCoverSpot({
    actorX: 5.5,
    actorZ: -12,
    threatX: 0,
    threatZ: 18,
    archetype: 'rifleman',
    colliders: ARENA_COLLIDERS,
    occupied: [],
  });
  assert.ok(spot !== null);
  assert.equal(hasLineOfSight(0, 18, spot!.x, spot!.z, ARENA_COLLIDERS, 1.0), false);
});

test('computeSeparationVector pushes clumped squadmates apart', () => {
  const sep = computeSeparationVector(0, 0, [{ x: 0.8, z: 0 }], 2.2);
  assert.ok(sep.x < -0.5);
  assert.equal(Math.abs(sep.z) < 0.01, true);
  const far = computeSeparationVector(0, 0, [{ x: 6, z: 0 }], 2.2);
  assert.equal(far.x, 0);
});

test('computeLeadTarget predicts moving targets within cap', () => {
  const lead = computeLeadTarget(0, 0, 0, 20, 5, 0, 40, 0.25);
  assert.ok(lead.x > 1.0 && lead.x <= 1.26);
  assert.equal(lead.z, 20);
});

test('computeBurstAccuracy rewards focus and penalizes suppression, range, and crouching', () => {
  const crisp = computeBurstAccuracy({
    distance: 10,
    targetSpeed: 0,
    targetCrouching: false,
    aimLockSec: 1.0,
    suppressed: false,
    archetype: 'rifleman',
    team: 'red',
  });
  const suppressed = computeBurstAccuracy({
    distance: 10,
    targetSpeed: 0,
    targetCrouching: false,
    aimLockSec: 1.0,
    suppressed: true,
    archetype: 'rifleman',
    team: 'red',
  });
  const crouchedFar = computeBurstAccuracy({
    distance: 36,
    targetSpeed: 6,
    targetCrouching: true,
    aimLockSec: 0,
    suppressed: false,
    archetype: 'rifleman',
    team: 'red',
  });
  assert.ok(crisp > suppressed);
  assert.ok(suppressed > crouchedFar);
});

test('scoreTacticalTarget and pickSmartTacticalState drive smart combat decisions', () => {
  const visLow = scoreTacticalTarget({ distance: 12, hasLos: true, targetHpRatio: 0.3, isPlayer: true, recentlyDamagedBy: true });
  const hidFull = scoreTacticalTarget({ distance: 12, hasLos: false, targetHpRatio: 1.0, isPlayer: false, recentlyDamagedBy: false });
  assert.ok(visLow > hidFull);

  assert.equal(
    pickSmartTacticalState({
      hpRatio: 0.3,
      underFire: true,
      hasCoverSpot: true,
      atCover: false,
      canSeeTarget: true,
      blockedSightSec: 0,
      archetype: 'rifleman',
      distanceToThreat: 14,
    }),
    'retreat_cover'
  );
  assert.equal(
    pickSmartTacticalState({
      hpRatio: 0.85,
      underFire: false,
      hasCoverSpot: true,
      atCover: true,
      canSeeTarget: true,
      blockedSightSec: 0,
      archetype: 'rifleman',
      distanceToThreat: 14,
    }),
    'peek_fire'
  );
  assert.equal(
    pickSmartTacticalState({
      hpRatio: 0.9,
      underFire: false,
      hasCoverSpot: true,
      atCover: false,
      canSeeTarget: false,
      blockedSightSec: 3.0,
      archetype: 'rusher',
      distanceToThreat: 16,
    }),
    'flank'
  );
});

test('detectFootstepSurface identifies water puddles, concrete sidewalks, and asphalt', () => {
  assert.equal(detectFootstepSurface(2.2, 15.8), 'water');
  assert.equal(detectFootstepSurface(-11.0, 4.0), 'concrete');
  assert.equal(detectFootstepSurface(10.5, -6.0), 'concrete');
  assert.equal(detectFootstepSurface(0.0, 12.0), 'asphalt');
});

test('computeAirAbsorptionCutoff and computeSpatialGain attenuate cleanly with distance', () => {
  const closeHz = computeAirAbsorptionCutoff(0);
  const midHz = computeAirAbsorptionCutoff(18);
  const farHz = computeAirAbsorptionCutoff(65);
  assert.ok(closeHz > midHz && midHz > farHz);
  assert.ok(farHz >= 950 && farHz <= 1400);

  assert.equal(computeSpatialGain(0), 1);
  assert.equal(computeSpatialGain(2), 1);
  assert.ok(computeSpatialGain(20) < 0.45 && computeSpatialGain(20) > 0.1);
  assert.equal(computeSpatialGain(120), 0);
});

test('computeClosestPointOnSegment finds accurate bullet flyby point', () => {
  const pass = computeClosestPointOnSegment(1, 1.5, 0, 0, 1.5, -10, 0, 1.5, 10);
  assert.ok(Math.abs(pass.t - 0.5) < 0.01);
  assert.ok(Math.abs(pass.distance - 1.0) < 0.01);
  assert.ok(Math.abs(pass.z) < 0.01);

  const clamped = computeClosestPointOnSegment(0, 0, 20, 0, 0, -5, 0, 0, 5);
  assert.equal(clamped.t, 1);
  assert.equal(clamped.distance, 15);
});

test('applyGamepadDeadzone removes drift and rescales full range smoothly', () => {
  assert.equal(applyGamepadDeadzone(0.05, 0.14), 0);
  assert.equal(applyGamepadDeadzone(-0.14, 0.14), 0);
  assert.equal(applyGamepadDeadzone(1.0, 0.14), 1);
  assert.ok(applyGamepadDeadzone(-0.57, 0.14) < -0.45 && applyGamepadDeadzone(-0.57, 0.14) > -0.55);
});

test('getHapticProfile scales weapon recoil and explosion pulses safely within [0, 1]', () => {
  const m870 = getHapticProfile('fire_m870', 1);
  const g18 = getHapticProfile('fire_g18', 1);
  const farBoom = getHapticProfile('explosion', 0.35);
  assert.ok(m870.strong > g18.strong);
  assert.ok(m870.rightTrigger >= 0.99);
  assert.ok(m870.durationMs > g18.durationMs);
  assert.ok(farBoom.strong < 0.4 && farBoom.strong > 0.25);
  assert.ok(farBoom.screenImpulse <= 1 && farBoom.screenImpulse >= 0);
  assert.equal(WEAPONS.g18.name, 'G18');
  assert.equal(WEAPONS.g18.fireMode, 'auto');
});

test('getTerrainHeight produces flat town avenue, elevated flank overlooks, and surrounding mountain rim', () => {
  const townY = getTerrainHeight(0, 0);
  const spawnY = getTerrainHeight(0.8, 21.8);
  const eastHillY = getTerrainHeight(106, -18);
  const fobY = getTerrainHeight(-102, 4);
  const rimY = getTerrainHeight(340, 0);

  assert.ok(Number.isFinite(townY) && Math.abs(townY) < 0.5);
  assert.ok(Number.isFinite(spawnY) && Math.abs(spawnY) < 0.5);
  assert.ok(eastHillY > 8.0, `Expected elevated east hilltop, got ${eastHillY}`);
  assert.ok(fobY > 4.0, `Expected elevated west FOB plateau, got ${fobY}`);
  assert.ok(rimY > 28.0, `Expected high outer mountain rim, got ${rimY}`);
});

test('getTerrainNormal returns valid upward unit normal and isOnRoad matches main highway', () => {
  const n = getTerrainNormal(45, -12);
  const len = Math.hypot(n.nx, n.ny, n.nz);
  assert.ok(Math.abs(len - 1) < 0.001);
  assert.ok(n.ny > 0.4);
  assert.equal(isOnRoad(0, 0), true);
  assert.equal(isOnRoad(0, 120), true);
  assert.equal(isOnRoad(-100, -18), true);
  assert.equal(isOnRoad(180, 160), false);
});

test('generatePrivateRoomCode builds short unambiguous uppercase codes', () => {
  const code = generatePrivateRoomCode(6, () => 0.5);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(generatePrivateRoomCode(2).length, 4);
  assert.equal(generatePrivateRoomCode(12).length, 8);
});

test('roomCodeToPeerId maps public lobby and normalizes private room codes', () => {
  assert.equal(roomCodeToPeerId(''), GLOBAL_ROOM_ID);
  assert.equal(roomCodeToPeerId(GLOBAL_ROOM_ID), GLOBAL_ROOM_ID);
  assert.equal(roomCodeToPeerId(' a7k-9m2 '), `${PRIVATE_ROOM_PREFIX}A7K9M2`);
  assert.equal(roomCodeToPeerId(`${PRIVATE_ROOM_PREFIX}XYZ9`), `${PRIVATE_ROOM_PREFIX}XYZ9`);
});

test('deriveNpcAnimState prioritizes dead, attack, run, then idle', () => {
  assert.equal(deriveNpcAnimState(false, 4.2, true), 'dead');
  assert.equal(deriveNpcAnimState(true, 3.5, true), 'attack');
  assert.equal(deriveNpcAnimState(true, 1.8, false), 'run');
  assert.equal(deriveNpcAnimState(true, 0.1, false), 'idle');
});

test('lerpAngleRad interpolates along the shortest arc across +/-PI', () => {
  const mid = lerpAngleRad(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(mid) - Math.PI) < 0.05, `Expected near +/-PI, got ${mid}`);
  assert.equal(lerpAngleRad(0, 1, 0), 0);
  assert.equal(lerpAngleRad(0, 1, 1), 1);
});

test('getCoverBounds exposes exact minX, maxX, minZ, maxZ, and topY', () => {
  const sb = ARENA_COLLIDERS.find((c) => c.id === 'sb-fl')!;
  const bounds = getCoverBounds(sb, 0);
  assert.equal(bounds.minX, sb.x - sb.w * 0.5);
  assert.equal(bounds.maxX, sb.x + sb.w * 0.5);
  assert.equal(bounds.minZ, sb.z - sb.d * 0.5);
  assert.equal(bounds.maxZ, sb.z + sb.d * 0.5);
  assert.equal(bounds.topY, sb.h);
  assert.equal(bounds.isLowCover, true);
});

test('computeConcealedCrouch keeps NPC head strictly at or below cover.topY - 0.12 without vertical scaling', () => {
  const sandbagTopY = 1.15;
  const res = computeConcealedCrouch({ groundY: 0, coverTopY: sandbagTopY, forceHide: true });
  assert.equal(res.scaleY, 1);
  assert.ok(res.crouchFactor >= 0.92 && res.crouchFactor <= 1);
  assert.ok(
    res.headWorldY <= sandbagTopY - AI_CONSTANTS.HEAD_HIDE_MARGIN + 0.001,
    `Expected headWorldY (${res.headWorldY}) <= ${sandbagTopY - AI_CONSTANTS.HEAD_HIDE_MARGIN}`
  );
  const standing = computeHeadWorldY(0, 0);
  assert.ok(standing > sandbagTopY);
});

test('computeWallNormalAndLean avoids clipping into tall walls and skips lean on low sandbags', () => {
  const bldg = getCoverBounds(ARENA_COLLIDERS.find((c) => c.id === 'bldg-l5')!, 0);
  const tall = computeWallNormalAndLean({
    actorX: bldg.maxX + 0.8,
    actorZ: bldg.maxZ + 0.4,
    peekX: bldg.maxX + 1.8,
    peekZ: bldg.maxZ + 0.4,
    actorYaw: 0,
    cover: bldg,
  });
  assert.ok(tall.wallNormalX > 0.7);
  assert.equal(tall.lean, -1);

  const sb = getCoverBounds(ARENA_COLLIDERS.find((c) => c.id === 'sb-fl')!, 0);
  const low = computeWallNormalAndLean({
    actorX: sb.centerX,
    actorZ: sb.maxZ + 0.8,
    peekX: sb.centerX + 1.5,
    peekZ: sb.maxZ + 0.8,
    actorYaw: 0,
    cover: sb,
  });
  assert.equal(low.lean, 0);
});

test('assignSwatRoles, computeSwatPieArcPoint, and computeFireLaneAvoidance coordinate squad movement', () => {
  const roles = assignSwatRoles(['a', 'b', 'c'], { a: 22, b: 9, c: 15 });
  assert.equal(roles.b, 'point');
  assert.equal(roles.c, 'flank');
  assert.equal(roles.a, 'rear');

  const p0 = computeSwatPieArcPoint({ cornerX: 0, cornerZ: 0, threatX: 0, threatZ: -10, progress: 0, side: 1 });
  const p1 = computeSwatPieArcPoint({ cornerX: 0, cornerZ: 0, threatX: 0, threatZ: -10, progress: 1, side: 1 });
  assert.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1.0);

  const avoid = computeFireLaneAvoidance({
    actorX: 0.1,
    actorZ: 5,
    allyPositions: [{ x: 0, z: 0 }],
    targetX: 0,
    targetZ: 12,
  });
  assert.ok(Math.hypot(avoid.x, avoid.z) > 0.5);
});

test('resolvePlayerSprintState cancels sprint while firing and enforces post-shot lock', () => {
  const base = {
    moving: true,
    forwardInput: 1,
    sprintHeld: true,
    ads: false,
    crouching: false,
    firingHeld: false,
    sprintLockTimer: 0,
  };
  assert.equal(resolvePlayerSprintState(base), true);
  assert.equal(resolvePlayerSprintState({ ...base, firingHeld: true }), false);
  assert.equal(resolvePlayerSprintState({ ...base, sprintLockTimer: SPRINT_FIRE_LOCK_SEC }), false);
  assert.equal(resolvePlayerSprintState({ ...base, sprintLockTimer: 0.01 }), false);
  assert.equal(resolvePlayerSprintState({ ...base, firingHeld: true, sprintLockTimer: 0 }), false);
  assert.equal(resolvePlayerSprintState({ ...base, ads: true }), false);
  assert.equal(resolvePlayerSprintState({ ...base, crouching: true }), false);
  assert.equal(resolvePlayerSprintState({ ...base, forwardInput: 0 }), false);
  assert.equal(resolvePlayerSprintState({ ...base, moving: false }), false);
});

test('pickHumanCombatState enforces COVER_HIDE on reload/<40% HP, instant engagement on sight, sustained COVER_PEEK with ammo, and 4s SEARCH', () => {
  assert.equal(AI_CONSTANTS.REACTION_TIME_SEC, 0);
  assert.equal(
    pickHumanCombatState({
      currentState: 'COMBAT_STRAFE',
      hpRatio: 0.35,
      ammo: 10,
      isReloading: false,
      canSeeTarget: true,
      reactionElapsed: 1.0,
      searchElapsed: 0,
      hasCover: true,
      atCover: false,
      underFire: false,
      swatRole: 'point',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 3,
    }),
    'COVER_HIDE'
  );
  assert.equal(
    pickHumanCombatState({
      currentState: 'COVER_PEEK',
      hpRatio: 0.9,
      ammo: 0,
      isReloading: true,
      canSeeTarget: true,
      reactionElapsed: 1.0,
      searchElapsed: 0,
      hasCover: true,
      atCover: true,
      underFire: false,
      swatRole: 'flank',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 0,
    }),
    'COVER_HIDE'
  );
  // Instant engagement on sight with zero reaction delay
  assert.equal(
    pickHumanCombatState({
      currentState: 'PATROL',
      hpRatio: 1.0,
      ammo: 12,
      isReloading: false,
      canSeeTarget: true,
      reactionElapsed: 0,
      searchElapsed: 5,
      hasCover: false,
      atCover: false,
      underFire: false,
      swatRole: 'point',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 12,
    }),
    'COMBAT_STRAFE'
  );
  // Keeps peeking & firing at cover while ammo remains, even if burstRemaining=0 or under fire
  assert.equal(
    pickHumanCombatState({
      currentState: 'COVER_PEEK',
      hpRatio: 0.85,
      ammo: 9,
      isReloading: false,
      canSeeTarget: true,
      reactionElapsed: 0,
      searchElapsed: 0,
      hasCover: true,
      atCover: true,
      underFire: true,
      swatRole: 'flank',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 0,
    }),
    'COVER_PEEK'
  );
  // Does not run away to hide while healthy with clear sightline and ammo left
  assert.equal(
    pickHumanCombatState({
      currentState: 'COMBAT_STRAFE',
      hpRatio: 0.8,
      ammo: 8,
      isReloading: false,
      canSeeTarget: true,
      reactionElapsed: 0,
      searchElapsed: 0,
      hasCover: true,
      atCover: false,
      underFire: true,
      swatRole: 'point',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 0,
    }),
    'COMBAT_STRAFE'
  );
  assert.equal(
    pickHumanCombatState({
      currentState: 'COMBAT_STRAFE',
      hpRatio: 1.0,
      ammo: 12,
      isReloading: false,
      canSeeTarget: false,
      reactionElapsed: 0,
      searchElapsed: 2.0,
      hasCover: true,
      atCover: false,
      underFire: false,
      swatRole: 'rear',
      squadmateSearching: true,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 0,
    }),
    'OVERWATCH'
  );
  assert.equal(
    pickHumanCombatState({
      currentState: 'SEARCH',
      hpRatio: 1.0,
      ammo: 12,
      isReloading: false,
      canSeeTarget: false,
      reactionElapsed: 0,
      searchElapsed: 4.5,
      hasCover: false,
      atCover: false,
      underFire: false,
      swatRole: 'point',
      squadmateSearching: false,
      ambushReady: false,
      cornerClearReady: false,
      burstRemaining: 0,
    }),
    'PATROL'
  );
});

test('findAmbushCorner locates tall building corners offset from wall edges', () => {
  const allColliders = [...ARENA_COLLIDERS, ...buildEnterableGeometryData().colliders];
  const spot = findAmbushCorner({
    actorX: -12,
    actorZ: -11,
    threatX: 2,
    threatZ: 14,
    colliders: allColliders,
    occupied: [],
  });
  assert.ok(spot !== null);
  assert.equal(spot!.isAmbush, true);
  assert.ok(spot!.bounds.height >= 2.0);
});

test('ASSET_MANIFEST and WARFARE_SECTORS cover 6 sectors with verified HTTPS GLB URLs', () => {
  const keys = Object.keys(ASSET_MANIFEST) as Array<keyof typeof ASSET_MANIFEST>;
  assert.ok(keys.length >= 30, `expected >= 30 assets, got ${keys.length}`);
  for (const key of keys) {
    const url = ASSET_MANIFEST[key];
    assert.ok(url.startsWith('https://'), `asset ${key} must use HTTPS`);
    assert.ok(url.endsWith('.glb'), `asset ${key} must be a .glb`);
  }
  assert.equal(WARFARE_SECTORS.length, 6);
  const ids = WARFARE_SECTORS.map((s) => s.id).join('');
  assert.equal(ids, 'ABCDEF');
});

test('ENTERABLE_BUILDINGS have open doorways, multi-room Operations HQ, and walkable rooftop stair ramps', () => {
  assert.equal(ENTERABLE_BUILDINGS.length, 12);
  const data = buildEnterableGeometryData();
  assert.ok(data.colliders.length >= 48, 'expected hollow perimeter and interior wall segments');
  assert.ok(data.surfaces.length >= 12, 'expected walkable roof/ramp slabs');

  // Every sector A–F must have at least one enterable tactical building
  for (const s of WARFARE_SECTORS) {
    assert.ok(
      ENTERABLE_BUILDINGS.some((b) => b.sector === s.id),
      `sector ${s.id} must have at least one enterable building`
    );
  }

  // Every enterable building (all 6 sectors + 4 roadside outposts) must have RED enemies stationed inside
  for (const b of ENTERABLE_BUILDINGS) {
    const inside = RED_SPAWNS.filter(
      (sp) =>
        Math.abs(sp.x - b.x) < b.w * 0.5 - 0.6 &&
        Math.abs(sp.z - b.z) < b.d * 0.5 - 0.6
    );
    assert.ok(inside.length >= 1, `building ${b.id} must have at least 1 RED enemy spawned inside`);
  }

  // Our team total must be 4 (1 player + 3 friendly BLU NPCs)
  assert.equal(BLU_SPAWNS.length, 3, 'BLU squad must spawn exactly 3 allied NPCs (+1 player = 4 total)');

  const centralHq = ENTERABLE_BUILDINGS.find((b) => b.id === 'op-central-complex')!;
  assert.ok(centralHq, 'op-central-complex must exist');
  assert.ok(centralHq.w >= 54, 'op-central-complex must span unified West Depot and East Hangar wings');
  assert.ok((centralHq.rooms?.length ?? 0) >= 12, 'op-central-complex must contain central, depot, and hangar rooms');
  assert.ok((centralHq.interiorWalls?.length ?? 0) >= 15, 'op-central-complex must define interior room and wing partitions');
  // Verify clear south portal sightlines directly into integrated Depot (-21.5) & Hangar (+21.5) bays!
  assert.equal(hasLineOfSight(-21.5, 16, -21.5, 2, data.colliders, 1.3), true);
  assert.equal(hasLineOfSight(21.5, 16, 21.5, 2, data.colliders, 1.3), true);

  const wps = getOperationRoomWaypoints();
  assert.ok(wps.length >= 16, 'expected interior room waypoints for Operations combat');

  const hq = ENTERABLE_BUILDINGS.find((b) => b.id === 'op-hq-alpha')!;
  const openDoors = [hq.openings.northDoor, hq.openings.southDoor, hq.openings.eastDoor, hq.openings.westDoor].filter(Boolean).length;
  assert.ok(openDoors >= 3, 'HQ must have multiple flanking doorways');
  assert.ok(hq.interiorProps.length >= 7, 'HQ must have interior furniture/props');

  const ramp = data.surfaces.find((s) => s.rampAxis !== 'none');
  assert.ok(ramp, 'expected at least one climbable stair ramp');
  const midX = (ramp!.minX + ramp!.maxX) / 2;
  const midZ = (ramp!.minZ + ramp!.maxZ) / 2;
  const baseFloor = getTerrainHeight(midX, midZ);
  const rampY = getWalkableFloorHeight(midX, midZ, baseFloor + 2.0, baseFloor, data.surfaces);
  assert.ok(rampY >= baseFloor, 'ramp floor height should be at or above terrain');
});

test('stepSectorCapture flips sector ownership cleanly across A-F', () => {
  const neutral = stepSectorCapture({
    owner: 'neutral',
    progress: 0,
    bluCount: 2,
    redCount: 0,
    dt: 2.0,
    captureRate: 0.14,
  });
  assert.ok(neutral.progress > 0.5);
  assert.equal(neutral.owner, 'neutral');

  const captured = stepSectorCapture({
    owner: neutral.owner,
    progress: neutral.progress,
    bluCount: 2,
    redCount: 0,
    dt: 2.5,
    captureRate: 0.14,
  });
  assert.equal(captured.owner, 'blu');
  assert.equal(captured.progress, 1);

  const contested = stepSectorCapture({
    owner: 'blu',
    progress: 1,
    bluCount: 1,
    redCount: 1,
    dt: 4.0,
    captureRate: 0.14,
  });
  assert.equal(contested.owner, 'blu');
  assert.equal(contested.contested, true);
  assert.equal(contested.progress, 1);

  const partial = [
    { x: 0, z: 145, owner: 'blu' as const },
    { x: 0, z: -96, owner: 'red' as const },
    { x: 0, z: -8, owner: 'neutral' as const },
    { x: -116, z: -86, owner: 'red' as const },
    { x: 112, z: -24, owner: 'blu' as const },
    { x: -102, z: 20, owner: 'blu' as const },
  ];
  assert.equal(countOwnedSectors(partial, 'blu'), 3);
  assert.equal(countOwnedSectors(partial, 'red'), 2);
  assert.equal(hasCapturedAllSectors(partial, 'blu'), false);
  const next = pickNextUncapturedSector(0, 10, partial, 'blu');
  assert.ok(next !== null && next.z === -8, 'should direct BLU squad toward nearest uncaptured sector');

  const allBlu = partial.map((s) => ({ ...s, owner: 'blu' as const }));
  assert.equal(hasCapturedAllSectors(allBlu, 'blu'), true);
  assert.equal(pickNextUncapturedSector(0, 10, allBlu, 'blu'), null);
});

test('op-central-complex has full 2nd floor rooms, open windows, vertical collision isolation, and 2F spawns', () => {
  const hq = ENTERABLE_BUILDINGS.find((b) => b.id === 'op-central-complex')!;
  assert.ok(hq.secondFloor, 'op-central-complex must define secondFloor');
  assert.ok(hq.secondFloor!.rooms.length >= 4, 'secondFloor must have multiple named rooms');
  assert.ok(hq.secondFloor!.interiorWalls.length >= 4, 'secondFloor must have interior partitions');

  const data = buildEnterableGeometryData();
  const baseY = getTerrainHeight(hq.x, hq.z);
  const f1Y = baseY + 0.14;
  const f2Y = baseY + hq.floorHeight + 0.18;

  // Floor 1 partition at (x=-6, z=3.5) blocks Floor 1 movement, but Floor 2 movement at f2Y walks cleanly above it!
  const blockedOnF1 = resolveCircleCollisions(-6.0, 6.0, 0.56, data.colliders, f1Y);
  assert.ok(Math.abs(blockedOnF1.x - -6.0) > 0.35, 'Floor 1 actor must collide with Floor 1 partition wall');
  const clearOnF2 = resolveCircleCollisions(-6.0, 6.0, 0.56, data.colliders, f2Y);
  assert.equal(clearOnF2.x, -6.0, 'Floor 2 actor must NOT be blocked by Floor 1 interior partition below');

  // Floor 2 exterior window sill prevents falling off south edge at f2Y while permitting chest-height fire!
  const edgePush = resolveCircleCollisions(-3.75, 9.75, 0.56, data.colliders, f2Y);
  assert.ok(edgePush.z < 9.5, `Floor 2 window sill must keep actors safely inside the 2nd floor, got z=${edgePush.z}`);
  assert.equal(
    hasLineOfSight(-3.75, 8.6, -3.75, 22.0, data.colliders, 1.35, f2Y + 1.45, 1.65),
    true,
    'Floor 2 window opening must allow firing down into the courtyard'
  );

  // Solid concrete slab between Floor 1 & Floor 2 blocks cross-floor X-ray vision away from the stairwell!
  assert.equal(
    hasLineOfSight(-4.0, 2.0, -4.0, 6.0, data.colliders, 1.25, f1Y + 1.4, f2Y + 1.4),
    false,
    'Floor 2 slab must block vertical X-ray sight between Floor 1 and Floor 2'
  );

  // Floor 2 waypoints and RED_SPAWNS exist cleanly at elevated Floor 2 height
  const wps2F = getOperationRoomWaypoints().filter((w) => w.y >= baseY + hq.floorHeight);
  assert.ok(wps2F.length >= 6, 'expected elevated waypoints for Floor 2 rooms and terraces');
  const red2F = RED_SPAWNS.filter((s) => (s.y ?? 0) >= 4.5);
  assert.ok(red2F.length >= 3, 'expected RED defenders stationed on Floor 2');
});

test('gunsmith attachments measurably alter weapon stats, audio stealth, bayonet melee, optics, and mags', () => {
  const stock = stripWeaponAttachments('m4a1x', 'standard');
  const stockSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, stock);

  // Removing optic leaves iron sights (wider FOV, no zoom) vs ACOG 4x (tighter FOV, lower ADS spread, higher range)
  const acogSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, { ...stock, optic: 'acog' });
  assert.ok(acogSpec.adsFov < stockSpec.adsFov, 'ACOG must zoom tighter than iron sights');
  assert.ok(acogSpec.adsSpread < stockSpec.adsSpread, 'ACOG must tighten ADS spread');
  assert.ok(acogSpec.range > stockSpec.range, 'ACOG must improve effective sight range');

  // Suppressor reduces soundScale & flashScale and marks weapon suppressed
  const supSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, { ...stock, muzzle: 'suppressor' });
  assert.equal(supSpec.suppressed, true);
  assert.ok(supSpec.soundScale < 0.5, 'suppressor must strongly lower gunshot volume');
  assert.ok(supSpec.flashScale < 0.25, 'suppressor must strongly suppress muzzle flash');

  // Muzzle brake & vertical grip cut vertical recoil
  const stableSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, {
    ...stock,
    muzzle: 'brake',
    underbarrel: 'vertical_grip',
    stock: 'heavy',
  });
  assert.ok(stableSpec.recoilPitch < stockSpec.recoilPitch * 0.6, 'brake+grip+heavy stock must cut recoil substantially');

  // Bayonet grants major melee damage and reach
  const bayoSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, { ...stock, muzzle: 'bayonet' });
  assert.ok(bayoSpec.bayonetDamage >= 90, 'M9 bayonet must deal high melee damage');
  assert.ok(bayoSpec.meleeReach > stockSpec.meleeReach, 'M9 bayonet must extend melee reach');

  // Extended mag adds rounds & slightly slows reload; fastmag speeds reload up
  const extSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, { ...stock, mag: 'extended' });
  const fastSpec = computeEffectiveWeaponSpec(WEAPONS.m4a1x, { ...stock, mag: 'fastmag' });
  assert.equal(extSpec.magSize, 45);
  assert.ok(extSpec.reloadTime > stockSpec.reloadTime);
  assert.equal(fastSpec.magSize, 25);
  assert.ok(fastSpec.reloadTime < stockSpec.reloadTime);

  // G18 extended mag & suppressor work seamlessly
  const g18Custom = computeEffectiveWeaponSpec(WEAPONS.g18, {
    ...DEFAULT_LOADOUTS.g18,
    muzzle: 'suppressor',
    mag: 'extended',
    optic: 'reddot',
    camo: 'amber_tac',
  });
  assert.equal(g18Custom.suppressed, true);
  assert.equal(g18Custom.magSize, 33);
  assert.equal(g18Custom.camoId, 'amber_tac');

  // Stat bars expose non-zero deltas for modified builds
  const bars = computeLoadoutStatBars(WEAPONS.m4a1x, {
    ...stock,
    muzzle: 'suppressor',
    barrel: 'long',
    optic: 'acog',
  });
  const stealthBar = bars.find((b) => b.key === 'stealth')!;
  const rangeBar = bars.find((b) => b.key === 'range')!;
  assert.ok(stealthBar.delta > 0, 'stealth bar must show positive delta with suppressor');
  assert.ok(rangeBar.delta > 0, 'range bar must show positive delta with long barrel + ACOG');

  // Malformed saved loadout safely falls back to defaults without throwing
  const sanitized = sanitizeAllLoadouts({
    m4a1x: { optic: 'nonexistent', camo: 'invalid_camo', muzzle: 'bayonet' },
  });
  assert.equal(sanitized.m4a1x.muzzle, 'bayonet');
  assert.equal(sanitized.m4a1x.optic, DEFAULT_LOADOUTS.m4a1x.optic);
  assert.equal(sanitized.m4a1x.camo, DEFAULT_LOADOUTS.m4a1x.camo);
  assert.equal(sanitized.g18.mag, 'standard');
});
