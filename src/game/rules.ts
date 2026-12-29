import {
  OBJECTIVE_B,
  PUDDLE_ZONES,
  type HapticEventKind,
  type RectCollider,
  type SurfaceType,
  type Team,
  type WeaponSpec,
  WORLD_BOUNDS,
} from './types';

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Clamp simulation delta time so frame spikes never tunnel actors through cover.
 */
export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, 0.05);
}

/**
 * Resolve horizontal circle vs AABB colliders with smooth wall sliding.
 * Returns updated position (x, z) clamped inside WORLD_BOUNDS.
 */
export function resolveCircleCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: readonly RectCollider[],
  actorY?: number
): Vec2 {
  let outX = Math.max(WORLD_BOUNDS.minX + radius, Math.min(WORLD_BOUNDS.maxX - radius, x));
  let outZ = Math.max(WORLD_BOUNDS.minZ + radius, Math.min(WORLD_BOUNDS.maxZ - radius, z));

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const hw = c.w * 0.5;
      const hd = c.d * 0.5;
      const closestX = Math.max(c.x - hw, Math.min(outX, c.x + hw));
      const closestZ = Math.max(c.z - hd, Math.min(outZ, c.z + hd));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (actorY !== undefined) {
          const cBase = c.baseY ?? getTerrainHeight(c.x, c.z);
          if (actorY + 0.38 >= cBase + c.h || actorY + 1.72 <= cBase) continue;
        } else if (c.baseY !== undefined && c.baseY > getTerrainHeight(c.x, c.z) + 2.2) {
          continue;
        }

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          outX += (dx / dist) * push;
          outZ += (dz / dist) * push;
        } else {
          // Inside box center fallback: push out along shortest axis
          const penX = hw + radius - Math.abs(outX - c.x);
          const penZ = hd + radius - Math.abs(outZ - c.z);
          if (penX < penZ) {
            outX += outX >= c.x ? penX : -penX;
          } else {
            outZ += outZ >= c.z ? penZ : -penZ;
          }
        }
      }
    }
  }

  outX = Math.max(WORLD_BOUNDS.minX + radius, Math.min(WORLD_BOUNDS.maxX - radius, outX));
  outZ = Math.max(WORLD_BOUNDS.minZ + radius, Math.min(WORLD_BOUNDS.maxZ - radius, outZ));
  return { x: outX, z: outZ };
}

/**
 * 2D/3D segment vs AABB intersection using slab method.
 * Checks if a sight/fire ray between (ax, rayAY, az) and (bx, rayBY, bz) is blocked by cover/walls.
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  colliders: readonly RectCollider[],
  minHeight = 1.25,
  rayAY?: number,
  rayBY?: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const has3DY = rayAY !== undefined && rayBY !== undefined;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!has3DY) {
      if (c.h < minHeight) continue;
      if (c.baseY !== undefined && c.baseY > getTerrainHeight(c.x, c.z) + 2.2) continue;
    }

    const minX = c.x - c.w * 0.5;
    const maxX = c.x + c.w * 0.5;
    const minZ = c.z - c.d * 0.5;
    const maxZ = c.z + c.d * 0.5;

    let tMin = 0;
    let tMax = 1;

    if (Math.abs(dx) < 1e-8) {
      if (ax < minX || ax > maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - ax) * inv;
      let t2 = (maxX - ax) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (az < minZ || az > maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - az) * inv;
      let t2 = (maxZ - az) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (has3DY) {
      const cBase = c.baseY ?? getTerrainHeight(c.x, c.z);
      const yEnter = rayAY! + (rayBY! - rayAY!) * tMin;
      const yLeave = rayAY! + (rayBY! - rayAY!) * tMax;
      const rayMinY = Math.min(yEnter, yLeave);
      const rayMaxY = Math.max(yEnter, yLeave);
      if (rayMaxY < cBase || rayMinY > cBase + c.h) continue;
    }

    return false;
  }

  return true;
}

/**
 * Compute dynamic weapon spread angle (radians) based on stance, ADS, movement, and sustained bloom.
 */
export function computeWeaponSpread(
  weapon: WeaponSpec,
  opts: { ads: boolean; moving: boolean; crouching: boolean; bloom: number }
): number {
  let spread = opts.ads ? weapon.adsSpread : weapon.hipSpread;
  if (opts.moving) {
    spread += opts.ads ? weapon.moveSpread * 0.35 : weapon.moveSpread;
  }
  if (opts.crouching) {
    spread *= 0.68;
  }
  spread += opts.bloom * (opts.ads ? 0.45 : 1.0);
  return Math.max(0.001, spread);
}

/**
 * Apply incoming damage to HP and AP armor (armor absorbs 60% of incoming damage while > 0).
 */
export function applyArmorDamage(
  hp: number,
  ap: number,
  incomingDamage: number
): { hp: number; ap: number; armorBroken: boolean } {
  const dmg = Math.max(0, incomingDamage);
  if (dmg === 0) return { hp, ap, armorBroken: false };

  let nextAp = ap;
  let nextHp = hp;
  let armorBroken = false;

  if (nextAp > 0) {
    const absorbed = Math.min(nextAp, dmg * 0.6);
    nextAp -= absorbed;
    const remainder = dmg - absorbed;
    nextHp -= remainder;
    if (ap > 0 && nextAp <= 0.01) {
      nextAp = 0;
      armorBroken = true;
    }
  } else {
    nextHp -= dmg;
  }

  return {
    hp: Math.max(0, nextHp),
    ap: Math.max(0, nextAp),
    armorBroken,
  };
}

export const HEALTH_REGEN_DELAY_SEC = 10;
export const HEALTH_REGEN_PER_SEC = 2;
export const ENEMY_CORPSE_DESPAWN_SEC = 10;
export const WEAPON_DROP_DESPAWN_SEC = 10;

/**
 * Dead enemy bodies are removed from the battlefield after `despawnSec` seconds.
 */
export function shouldDespawnDeadEnemy(
  team: Team,
  alive: boolean,
  koTimer: number,
  despawnSec = ENEMY_CORPSE_DESPAWN_SEC
): boolean {
  return team === 'red' && !alive && koTimer >= despawnSec;
}

/**
 * Regenerate player health smoothly after remaining undamaged for `delaySec` seconds.
 */
export function stepHealthRegen(
  hp: number,
  maxHp: number,
  timeSinceDamage: number,
  dt: number,
  delaySec = HEALTH_REGEN_DELAY_SEC,
  regenPerSec = HEALTH_REGEN_PER_SEC
): { hp: number; timeSinceDamage: number; healed: boolean } {
  const safeDt = Math.max(0, dt);
  const nextTimer = Math.max(0, timeSinceDamage) + safeDt;
  if (hp <= 0 || hp >= maxHp || nextTimer < delaySec || safeDt === 0) {
    return { hp, timeSinceDamage: nextTimer, healed: false };
  }
  const nextHp = Math.min(maxHp, hp + Math.max(0, regenPerSec) * safeDt);
  return { hp: nextHp, timeSinceDamage: nextTimer, healed: nextHp > hp };
}

/**
 * Perform reload transfer from reserve into magazine.
 */
export function completeReload(
  currentAmmo: number,
  reserveAmmo: number,
  magSize: number
): { ammo: number; reserve: number } {
  const needed = Math.max(0, magSize - currentAmmo);
  const transfer = Math.min(needed, Math.max(0, reserveAmmo));
  return {
    ammo: currentAmmo + transfer,
    reserve: reserveAmmo - transfer,
  };
}

/**
 * Calculate compass bearing in degrees [0, 360) from Three.js Y-axis yaw (0 = North / -Z).
 */
export function yawToHeadingDeg(yawRad: number): number {
  const raw = (-yawRad * 180) / Math.PI;
  return ((raw % 360) + 360) % 360;
}

/**
 * Check if a point (x, z) is inside Objective Point B capture zone.
 */
export function isInsideObjectiveB(x: number, z: number): boolean {
  const dx = x - OBJECTIVE_B.x;
  const dz = z - OBJECTIVE_B.z;
  return dx * dx + dz * dz <= OBJECTIVE_B.radius * OBJECTIVE_B.radius;
}

/**
 * Advance capture progress (-1 RED to +1 BLU) based on team counts inside Point B.
 */
export function stepCaptureProgress(
  current: number,
  bluCount: number,
  redCount: number,
  dt: number
): number {
  const diff = bluCount - redCount;
  if (diff === 0) return current;
  const rate = Math.min(Math.abs(diff), 3) * 0.14;
  const next = current + Math.sign(diff) * rate * dt;
  return Math.max(-1, Math.min(1, next));
}

/**
 * Compute wave scaling knobs for fair escalating challenge.
 */
export function getWaveConfig(wave: number): {
  enemyCount: number;
  hpScale: number;
  damageScale: number;
  rusherRatio: number;
  heavyRatio: number;
} {
  const w = Math.max(1, Math.floor(wave));
  return {
    enemyCount: Math.min(9, 4 + w),
    hpScale: 1 + (w - 1) * 0.12,
    damageScale: 1 + (w - 1) * 0.08,
    rusherRatio: Math.min(0.45, 0.15 + (w - 1) * 0.08),
    heavyRatio: w >= 2 ? Math.min(0.3, 0.12 + (w - 2) * 0.06) : 0,
  };
}

/**
 * Calculate accuracy percentage safely (0-100 integer).
 */
export function calcAccuracy(shotsFired: number, shotsHit: number): number {
  if (shotsFired <= 0) return 0;
  return Math.min(100, Math.round((shotsHit / shotsFired) * 100));
}

/**
 * Calculate hit distance falloff multiplier so shotguns reward close range and rifles reach far.
 */
export function distanceFalloff(distance: number, maxRange: number): number {
  if (distance <= maxRange * 0.45) return 1.0;
  if (distance >= maxRange) return 0.35;
  const t = (distance - maxRange * 0.45) / (maxRange * 0.55);
  return 1.0 - t * 0.65;
}

// --- Tactical AI pure math helpers ---

export type TacticalState = 'advance' | 'retreat_cover' | 'cover_hold' | 'peek_fire' | 'flank';

export type AiBehaviorState =
  | 'PATROL'
  | 'COMBAT_STRAFE'
  | 'COVER_HIDE'
  | 'COVER_PEEK'
  | 'AMBUSH_HOLD'
  | 'ANGLE_CLEAR'
  | 'SEARCH'
  | 'OVERWATCH';

export type SwatRole = 'point' | 'flank' | 'rear';

export const SPRINT_FIRE_LOCK_SEC = 0.28;

export interface PlayerSprintInputs {
  moving: boolean;
  forwardInput: number;
  sprintHeld: boolean;
  ads: boolean;
  crouching: boolean;
  firingHeld: boolean;
  sprintLockTimer: number;
}

/**
 * Determine whether the player may sprint this tick.
 * Firing immediately cancels sprint and prevents re-entering sprint until firing stops
 * and the brief post-shot lock timer expires.
 */
export function resolvePlayerSprintState(opts: PlayerSprintInputs): boolean {
  if (!opts.moving || opts.forwardInput <= 0.5) return false;
  if (!opts.sprintHeld) return false;
  if (opts.ads || opts.crouching) return false;
  if (opts.firingHeld || opts.sprintLockTimer > 0) return false;
  return true;
}

export const AI_CONSTANTS = {
  REACTION_TIME_SEC: 0.0,
  SEARCH_DURATION_SEC: 4.0,
  LOW_HP_HIDE_RATIO: 0.4,
  HEAD_HIDE_MARGIN: 0.12,
  STANDING_HEAD_HEIGHT: 1.83,
  MIN_CROUCH_HEAD_HEIGHT: 0.92,
  PERCEPTION_INTERVAL_MIN: 0.06,
  PERCEPTION_INTERVAL_MAX: 0.11,
  AMBUSH_MIN_DIST: 0.6,
  AMBUSH_MAX_DIST: 1.2,
} as const;

export interface CoverBounds {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  centerX: number;
  centerZ: number;
  height: number;
  kind: RectCollider['kind'];
  isLowCover: boolean;
}

export interface CoverSpot {
  x: number;
  z: number;
  peekX: number;
  peekZ: number;
  colliderId: string;
  coverHeight: number;
  score: number;
  bounds: CoverBounds;
  wallNormalX: number;
  wallNormalZ: number;
  isCorner: boolean;
  leanDir: -1 | 0 | 1;
  isAmbush: boolean;
}

/**
 * Compute world-space AABB cover bounds including exact topY elevation above local terrain.
 */
export function getCoverBounds(c: RectCollider, groundY?: number): CoverBounds {
  const base = groundY ?? c.baseY ?? getTerrainHeight(c.x, c.z);
  const hw = c.w * 0.5;
  const hd = c.d * 0.5;
  return {
    id: c.id,
    minX: c.x - hw,
    maxX: c.x + hw,
    minZ: c.z - hd,
    maxZ: c.z + hd,
    topY: base + c.h,
    centerX: c.x,
    centerZ: c.z,
    height: c.h,
    kind: c.kind,
    isLowCover: c.h <= 1.65,
  };
}

/**
 * Compute world-space height of top of soldier's head given terrain Y and continuous crouchFactor [0..1].
 * Matches RealSoldierRig true skeletal joint crouch (zero vertical scaling — scaleY is ALWAYS 1):
 * hip drop (0..0.56 * scaleMul) + torso/neck forward bend drop (0..0.32 * scaleMul) = 0.88 * scaleMul total.
 */
export function computeHeadWorldY(
  groundY: number,
  crouchFactor: number,
  scaleMul = 1.0,
  standingHeadHeight = AI_CONSTANTS.STANDING_HEAD_HEIGHT
): number {
  const cf = Math.max(0, Math.min(1, crouchFactor));
  const jointDrop = cf * 0.88 * scaleMul;
  return groundY + standingHeadHeight * scaleMul - jointDrop;
}

/**
 * Compute exact crouchFactor [0..1] needed so the NPC head strictly stays at or below
 * `coverTopY - 0.12` during COVER_HIDE and reload using pure joint bending (scaleY = 1).
 */
export function computeConcealedCrouch(opts: {
  groundY: number;
  coverTopY: number | null;
  forceHide: boolean;
  scaleMul?: number;
  hideMargin?: number;
}): { crouchFactor: number; targetHeadWorldY: number; headWorldY: number; scaleY: number; sinkY: number } {
  const scaleMul = opts.scaleMul ?? 1.0;
  const margin = opts.hideMargin ?? AI_CONSTANTS.HEAD_HIDE_MARGIN;
  const standingH = AI_CONSTANTS.STANDING_HEAD_HEIGHT * scaleMul;
  const maxJointDrop = 0.88 * scaleMul;

  if (!opts.forceHide) {
    return {
      crouchFactor: 0,
      targetHeadWorldY: opts.groundY + standingH,
      headWorldY: opts.groundY + standingH,
      scaleY: 1,
      sinkY: 0,
    };
  }

  // If no explicit cover bounds known, drop into full joint crouch (crouchFactor = 1)
  if (opts.coverTopY === null) {
    const cf = 1;
    return {
      crouchFactor: cf,
      targetHeadWorldY: computeHeadWorldY(opts.groundY, cf, scaleMul),
      headWorldY: computeHeadWorldY(opts.groundY, cf, scaleMul),
      scaleY: 1,
      sinkY: cf * 0.56 * scaleMul,
    };
  }

  const maxAllowedHeadY = opts.coverTopY - margin;
  const neededDrop = opts.groundY + standingH - maxAllowedHeadY;
  const crouchFactor = neededDrop <= 0 ? 0.55 : Math.max(0.55, Math.min(1.0, neededDrop / Math.max(0.01, maxJointDrop)));
  const finalCf = Math.min(1.0, Math.max(crouchFactor, 0.92)); // Guarantee full deep tuck behind low cover
  const headWorldY = computeHeadWorldY(opts.groundY, finalCf, scaleMul);

  return {
    crouchFactor: finalCf,
    targetHeadWorldY: maxAllowedHeadY,
    headWorldY,
    scaleY: 1,
    sinkY: finalCf * 0.56 * scaleMul,
  };
}

/**
 * Compute outward wall normal from cover AABB to actor (preventing wall clipping)
 * and local lean direction (-1 left, 0 center, 1 right) for peeking around corners.
 */
export function computeWallNormalAndLean(opts: {
  actorX: number;
  actorZ: number;
  peekX: number;
  peekZ: number;
  actorYaw: number;
  cover: CoverBounds;
}): { wallNormalX: number; wallNormalZ: number; lean: -1 | 0 | 1 } {
  const { actorX, actorZ, peekX, peekZ, actorYaw, cover } = opts;
  const cx = Math.max(cover.minX, Math.min(actorX, cover.maxX));
  const cz = Math.max(cover.minZ, Math.min(actorZ, cover.maxZ));
  let nx = actorX - cx;
  let nz = actorZ - cz;
  const len = Math.hypot(nx, nz);
  if (len > 1e-4) {
    nx /= len;
    nz /= len;
  } else {
    // Fallback: face closest AABB edge outward
    const dxMin = Math.abs(actorX - cover.minX);
    const dxMax = Math.abs(cover.maxX - actorX);
    const dzMin = Math.abs(actorZ - cover.minZ);
    const dzMax = Math.abs(cover.maxZ - actorZ);
    const m = Math.min(dxMin, dxMax, dzMin, dzMax);
    if (m === dxMin) {
      nx = -1;
      nz = 0;
    } else if (m === dxMax) {
      nx = 1;
      nz = 0;
    } else if (m === dzMin) {
      nx = 0;
      nz = -1;
    } else {
      nx = 0;
      nz = 1;
    }
  }

  // Only lean laterally around tall cover/corners (low sandbags rise straight up instead)
  if (cover.isLowCover) {
    return { wallNormalX: nx, wallNormalZ: nz, lean: 0 };
  }
  const pdx = peekX - actorX;
  const pdz = peekZ - actorZ;
  if (Math.hypot(pdx, pdz) < 0.18) {
    return { wallNormalX: nx, wallNormalZ: nz, lean: 0 };
  }
  // Project peek delta onto actor's local right vector (forward = (sin(yaw), cos(yaw)) => right = (-cos(yaw), sin(yaw)))
  const rightX = -Math.cos(actorYaw);
  const rightZ = Math.sin(actorYaw);
  const lateral = pdx * rightX + pdz * rightZ;
  if (Math.abs(lateral) < 0.12) {
    return { wallNormalX: nx, wallNormalZ: nz, lean: 0 };
  }
  return {
    wallNormalX: nx,
    wallNormalZ: nz,
    lean: lateral > 0 ? 1 : -1,
  };
}

/**
 * Find the safest, closest tactical cover position behind a real collider relative to the threat.
 * Computes both the ducked cover coordinate (x, z) and the natural step-out peek coordinate (peekX, peekZ).
 */
export function findBestCoverSpot(opts: {
  actorX: number;
  actorZ: number;
  actorY?: number;
  threatX: number;
  threatZ: number;
  threatY?: number;
  archetype: 'rifleman' | 'rusher' | 'heavy';
  colliders: readonly RectCollider[];
  occupied: readonly Vec2[];
  preferredMinDist?: number;
  preferredMaxDist?: number;
  radius?: number;
  preferFlankSide?: 1 | -1;
}): CoverSpot | null {
  const {
    actorX,
    actorZ,
    actorY,
    threatX,
    threatZ,
    threatY,
    archetype,
    colliders,
    occupied,
    radius = 0.62,
    preferFlankSide = actorX >= threatX ? 1 : -1,
  } = opts;

  const prefMin = opts.preferredMinDist ?? (archetype === 'rusher' ? 5.5 : archetype === 'heavy' ? 8 : 11);
  const prefMax = opts.preferredMaxDist ?? (archetype === 'rusher' ? 14 : archetype === 'heavy' ? 20 : 28);

  let best: CoverSpot | null = null;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.h < 0.95) continue;
    const cBase = c.baseY ?? getTerrainHeight(c.x, c.z);
    if (actorY !== undefined) {
      if (actorY < cBase - 0.8 || actorY > cBase + Math.max(1.2, c.h - 0.1)) continue;
    } else if (c.baseY !== undefined && c.baseY > getTerrainHeight(c.x, c.z) + 2.2) {
      continue;
    }

    // Direction away from threat through the collider center
    const toActorX = c.x - threatX;
    const toActorZ = c.z - threatZ;
    const len = Math.hypot(toActorX, toActorZ);
    if (len < 0.5) continue;
    const dirX = toActorX / len;
    const dirZ = toActorZ / len;

    // Sample candidate cover points on the shadowed back/corner edges of the obstacle
    const pad = radius + 0.32;
    const candidates: Array<{ cx: number; cz: number; px: number; pz: number }> = [];

    if (c.kind === 'building') {
      // Street-facing building corners (natural urban lean-out peek spots!)
      const edgeX = c.x < 0 ? c.x + c.w * 0.5 + pad : c.x - c.w * 0.5 - pad;
      const frontZ = c.z + c.d * 0.5 + pad * 0.5;
      const backZ = c.z - c.d * 0.5 - pad * 0.5;
      const stepX = c.x < 0 ? 1.05 : -1.05;
      candidates.push(
        { cx: edgeX - (c.x < 0 ? 0.55 : -0.55), cz: frontZ, px: edgeX + stepX * 0.6, pz: frontZ },
        { cx: edgeX - (c.x < 0 ? 0.55 : -0.55), cz: backZ, px: edgeX + stepX * 0.6, pz: backZ }
      );
    } else {
      // Low/mid tactical street cover: sandbags, concrete barriers, wrecked cars, crates
      const standOffZ = c.d * 0.5 + pad;
      const standOffX = c.w * 0.5 + pad;
      const sideSign = dirZ >= 0 ? 1 : -1;
      const backZ = c.z + sideSign * standOffZ;
      const sideX = c.x + (dirX >= 0 ? 1 : -1) * standOffX;

      if (c.w >= c.d) {
        // Wide cover (sandbag/barrier): hide behind center or step out left/right corners to peek
        const peekSign = c.x < 0 ? 1 : -1;
        candidates.push(
          { cx: c.x, cz: backZ, px: c.x, pz: backZ },
          { cx: c.x + peekSign * Math.min(0.8, c.w * 0.35), cz: backZ, px: c.x + peekSign * (c.w * 0.5 + 0.72), pz: backZ },
          { cx: c.x - peekSign * Math.min(0.8, c.w * 0.35), cz: backZ, px: c.x - peekSign * (c.w * 0.5 + 0.72), pz: backZ }
        );
      } else {
        // Long cover (wrecked car): tuck behind long side or front/rear bumper
        candidates.push(
          { cx: sideX, cz: c.z, px: sideX, pz: c.z + sideSign * (c.d * 0.5 + 0.7) },
          { cx: c.x, cz: backZ, px: c.x + (c.x < 0 ? 1 : -1) * (c.w * 0.5 + 0.72), pz: backZ }
        );
      }
    }

    for (const cand of candidates) {
      const safe = resolveCircleCollisions(cand.cx, cand.cz, radius * 0.92, colliders, actorY);
      const distFromActor = Math.hypot(safe.x - actorX, safe.z - actorZ);
      if (distFromActor > 26) continue;

      const distFromThreat = Math.hypot(safe.x - threatX, safe.z - threatZ);
      if (distFromThreat < 4.2 || distFromThreat > 36) continue;

      // Verify obstacle actually blocks line-of-sight from threat at crouch height (1.0m above actor floor)
      const rayThreatY = threatY !== undefined ? threatY : actorY !== undefined ? actorY + 1.35 : undefined;
      const rayCrouchY = actorY !== undefined && rayThreatY !== undefined ? actorY + 0.92 : undefined;
      const blocksCrouch = !hasLineOfSight(threatX, threatZ, safe.x, safe.z, colliders, 1.0, rayThreatY, rayCrouchY);
      if (!blocksCrouch) continue;

      let score = 40;
      score -= distFromActor * 1.15;

      // Prefer ideal engagement range per archetype
      if (distFromThreat >= prefMin && distFromThreat <= prefMax) {
        score += 18;
      } else if (distFromThreat < prefMin) {
        score -= (prefMin - distFromThreat) * 2.2;
      } else {
        score -= (distFromThreat - prefMax) * 1.3;
      }

      // Bonus for high solid protection (cars/barriers/buildings)
      if (c.h >= 1.25) score += 8;

      // Bonus for advancing toward Objective B
      const objDist = Math.hypot(safe.x - OBJECTIVE_B.x, safe.z - OBJECTIVE_B.z);
      if (objDist < 16) score += (16 - objDist) * 0.5;

      // Flanking angle bonus for rushers
      if (archetype === 'rusher') {
        const flankAlign = (safe.x - threatX) * preferFlankSide;
        if (flankAlign > 2.5) score += 10;
      }

      // Strongly penalize spots already occupied by squadmates so enemies spread across cover
      let tooClose = false;
      for (let j = 0; j < occupied.length; j++) {
        const od = Math.hypot(safe.x - occupied[j].x, safe.z - occupied[j].z);
        if (od < 1.9) {
          score -= 32;
          if (od < 1.1) tooClose = true;
        }
      }
      if (tooClose) continue;

      const safePeek = resolveCircleCollisions(cand.px, cand.pz, radius * 0.9, colliders, actorY);
      const rayPeekY = actorY !== undefined && rayThreatY !== undefined ? actorY + 1.35 : undefined;
      const peekHasLos = hasLineOfSight(threatX, threatZ, safePeek.x, safePeek.z, colliders, 1.35, rayThreatY, rayPeekY);
      if (peekHasLos) {
        score += 14;
      }

      if (!best || score > best.score) {
        const bounds = getCoverBounds(c, cBase);
        const wn = computeWallNormalAndLean({
          actorX: safe.x,
          actorZ: safe.z,
          peekX: safePeek.x,
          peekZ: safePeek.z,
          actorYaw: Math.atan2(threatX - safe.x, threatZ - safe.z),
          cover: bounds,
        });
        best = {
          x: safe.x,
          z: safe.z,
          peekX: safePeek.x,
          peekZ: safePeek.z,
          colliderId: c.id,
          coverHeight: c.h,
          score,
          bounds,
          wallNormalX: wn.wallNormalX,
          wallNormalZ: wn.wallNormalZ,
          isCorner: !bounds.isLowCover,
          leanDir: wn.lean,
          isAmbush: false,
        };
      }
    }
  }

  return best;
}

/**
 * Compute smooth lateral separation force so soldiers never stack or clip into squadmates.
 */
export function computeSeparationVector(
  actorX: number,
  actorZ: number,
  neighbors: readonly Vec2[],
  minSpacing = 2.2
): Vec2 {
  let fx = 0;
  let fz = 0;
  for (let i = 0; i < neighbors.length; i++) {
    const dx = actorX - neighbors[i].x;
    const dz = actorZ - neighbors[i].z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < minSpacing) {
      const push = (minSpacing - d) / minSpacing;
      fx += (dx / d) * push;
      fz += (dz / d) * push;
    }
  }
  const len = Math.hypot(fx, fz);
  if (len > 1) {
    fx /= len;
    fz /= len;
  }
  return { x: fx, z: fz };
}

/**
 * Predictive lead aiming target for moving opponents (fairly capped so dodging still works!).
 */
export function computeLeadTarget(
  actorX: number,
  actorZ: number,
  targetX: number,
  targetZ: number,
  targetVx: number,
  targetVz: number,
  projectileSpeed = 48,
  maxLeadSec = 0.28
): Vec2 {
  const dist = Math.hypot(targetX - actorX, targetZ - actorZ);
  const leadTime = Math.min(maxLeadSec, Math.max(0, dist / Math.max(10, projectileSpeed)));
  return {
    x: targetX + targetVx * leadTime,
    z: targetZ + targetVz * leadTime,
  };
}

/**
 * Calculate realistic enemy/ally burst hit probability factoring range, movement, crouch cover,
 * focus aim lock duration, and suppression from incoming fire.
 */
export function computeBurstAccuracy(opts: {
  distance: number;
  targetSpeed: number;
  targetCrouching: boolean;
  aimLockSec: number;
  suppressed: boolean;
  archetype: 'rifleman' | 'rusher' | 'heavy';
  team: 'blu' | 'red';
}): number {
  const base =
    opts.team === 'blu'
      ? 0.34
      : opts.archetype === 'heavy'
        ? 0.29
        : opts.archetype === 'rusher'
          ? 0.32
          : 0.35;

  // Distance falloff (sharp beyond 30m)
  const distFactor = Math.max(0.32, Math.min(1.18, 1.18 - opts.distance * 0.022));
  // Aim focus improves over the first ~0.9s after peeking
  const focusFactor = Math.min(1.22, 0.72 + Math.max(0, opts.aimLockSec) * 0.52);
  // Target mobility makes tracking harder
  const moveFactor = Math.max(0.58, 1.0 - Math.min(8, Math.max(0, opts.targetSpeed)) * 0.05);
  // Crouching shrinks silhouette
  const crouchFactor = opts.targetCrouching ? 0.68 : 1.0;
  // Incoming fire disrupts aim!
  const suppFactor = opts.suppressed ? 0.52 : 1.0;

  return Math.max(0.06, Math.min(0.68, base * distFactor * focusFactor * moveFactor * crouchFactor * suppFactor));
}

/**
 * Score candidate combat targets so soldiers intelligently prioritize visible, close, injured, or threatening foes.
 */
export function scoreTacticalTarget(opts: {
  distance: number;
  hasLos: boolean;
  targetHpRatio: number;
  isPlayer: boolean;
  recentlyDamagedBy: boolean;
}): number {
  let s = 50 - opts.distance * 1.15;
  if (opts.hasLos) s += 38;
  s += (1 - Math.max(0, Math.min(1, opts.targetHpRatio))) * 14;
  if (opts.isPlayer) s += 8;
  if (opts.recentlyDamagedBy) s += 20;
  return s;
}

/**
 * Choose next smart tactical AI state based on HP, incoming fire suppression, cover availability, and sightline.
 */
export function pickSmartTacticalState(opts: {
  hpRatio: number;
  underFire: boolean;
  hasCoverSpot: boolean;
  atCover: boolean;
  canSeeTarget: boolean;
  blockedSightSec: number;
  archetype: 'rifleman' | 'rusher' | 'heavy';
  distanceToThreat: number;
}): TacticalState {
  // Wounded or suppressed soldiers urgently dive for cover
  if (opts.hpRatio < 0.46 || (opts.underFire && opts.archetype !== 'heavy')) {
    if (opts.atCover) return 'cover_hold';
    if (opts.hasCoverSpot) return 'retreat_cover';
  }

  // Aggressive rushers flank wide when LOS is blocked or push into CQB
  if (opts.archetype === 'rusher') {
    if (!opts.canSeeTarget || opts.distanceToThreat > 13) return 'flank';
    return opts.underFire ? 'flank' : 'advance';
  }

  // Behind cover -> alternate between ducked cover_hold and peek_fire
  if (opts.atCover) {
    return opts.underFire ? 'cover_hold' : 'peek_fire';
  }

  // Long blocked sightline -> flank around to get a clean angle
  if (!opts.canSeeTarget && opts.blockedSightSec > 2.2) {
    return 'flank';
  }

  if (opts.hasCoverSpot && opts.archetype === 'rifleman') {
    return 'retreat_cover';
  }

  return 'advance';
}

/**
 * Assign coordinated SWAT formation roles to living squadmates:
 * - point: closest to threat (opens corners / ANGLE_CLEAR)
 * - flank: second closest (holds lateral lane)
 * - rear: remaining (rear guard & OVERWATCH while teammates SEARCH)
 */
export function assignSwatRoles(
  ids: readonly string[],
  distancesToThreat: Readonly<Record<string, number>>
): Record<string, SwatRole> {
  const sorted = [...ids].sort((a, b) => (distancesToThreat[a] ?? 999) - (distancesToThreat[b] ?? 999));
  const out: Record<string, SwatRole> = {};
  for (let i = 0; i < sorted.length; i++) {
    out[sorted[i]] = i === 0 ? 'point' : i === 1 ? 'flank' : 'rear';
  }
  return out;
}

/**
 * SWAT "pie/slice the corner" arc waypoint so NPCs clear doorways and corners incrementally
 * instead of sprinting straight through the middle.
 */
export function computeSwatPieArcPoint(opts: {
  cornerX: number;
  cornerZ: number;
  threatX: number;
  threatZ: number;
  progress: number; // 0..1 along arc
  radius?: number;
  side: 1 | -1;
}): Vec2 {
  const radius = Math.max(1.2, Math.min(2.8, opts.radius ?? 1.85));
  const t = Math.max(0, Math.min(1, opts.progress));
  const baseAngle = Math.atan2(opts.threatX - opts.cornerX, opts.threatZ - opts.cornerZ);
  // Swing from tucked behind the wall (~115 deg off threat) smoothly to ~25 deg sightline angle
  const startOff = opts.side * 2.02;
  const endOff = opts.side * 0.42;
  const ang = baseAngle + startOff + (endOff - startOff) * t;
  return {
    x: opts.cornerX + Math.sin(ang) * radius,
    z: opts.cornerZ + Math.cos(ang) * radius,
  };
}

/**
 * Keep squadmates from stepping directly inside an ally's active line of fire toward the target.
 */
export function computeFireLaneAvoidance(opts: {
  actorX: number;
  actorZ: number;
  allyPositions: readonly Vec2[];
  targetX: number;
  targetZ: number;
}): Vec2 {
  let pushX = 0;
  let pushZ = 0;
  for (let i = 0; i < opts.allyPositions.length; i++) {
    const ally = opts.allyPositions[i];
    const seg = computeClosestPointOnSegment(
      opts.actorX,
      0,
      opts.actorZ,
      ally.x,
      0,
      ally.z,
      opts.targetX,
      0,
      opts.targetZ
    );
    // Ignore endpoints (normal separation handles stacking next to each other)
    if (seg.t > 0.08 && seg.t < 0.92 && seg.distance < 1.35) {
      let lx = opts.actorX - seg.x;
      let lz = opts.actorZ - seg.z;
      const len = Math.hypot(lx, lz);
      if (len < 1e-4) {
        const dx = opts.targetX - ally.x;
        const dz = opts.targetZ - ally.z;
        const dl = Math.hypot(dx, dz) || 1;
        lx = -dz / dl;
        lz = dx / dl;
      } else {
        lx /= len;
        lz /= len;
      }
      const strength = (1.35 - seg.distance) / 1.35;
      pushX += lx * strength;
      pushZ += lz * strength;
    }
  }
  const total = Math.hypot(pushX, pushZ);
  if (total > 1) {
    pushX /= total;
    pushZ /= total;
  }
  return { x: pushX, z: pushZ };
}

/**
 * Find a tall wall / building corner ambush position offset 0.6m-1.2m from the corner edge
 * facing down the expected threat corridor.
 */
export function findAmbushCorner(opts: {
  actorX: number;
  actorZ: number;
  actorY?: number;
  threatX: number;
  threatZ: number;
  threatY?: number;
  colliders: readonly RectCollider[];
  occupied: readonly Vec2[];
}): CoverSpot | null {
  let best: CoverSpot | null = null;
  for (let i = 0; i < opts.colliders.length; i++) {
    const c = opts.colliders[i];
    if (c.h < 2.0) continue; // Only tall walls, buildings, bunkers, containers
    const cBase = c.baseY ?? getTerrainHeight(c.x, c.z);
    if (opts.actorY !== undefined) {
      if (opts.actorY < cBase - 0.8 || opts.actorY > cBase + c.h - 0.1) continue;
    } else if (c.baseY !== undefined && c.baseY > getTerrainHeight(c.x, c.z) + 2.2) {
      continue;
    }
    const bounds = getCoverBounds(c, cBase);
    const offset = 0.9; // Right in the middle of requested 0.6-1.2m corner offset
    const corners: Array<{ cx: number; cz: number; px: number; pz: number }> = [
      { cx: bounds.minX - offset, cz: bounds.minZ - offset * 0.6, px: bounds.minX - offset * 0.35, pz: bounds.minZ - offset * 1.1 },
      { cx: bounds.maxX + offset, cz: bounds.minZ - offset * 0.6, px: bounds.maxX + offset * 0.35, pz: bounds.minZ - offset * 1.1 },
      { cx: bounds.minX - offset, cz: bounds.maxZ + offset * 0.6, px: bounds.minX - offset * 0.35, pz: bounds.maxZ + offset * 1.1 },
      { cx: bounds.maxX + offset, cz: bounds.maxZ + offset * 0.6, px: bounds.maxX + offset * 0.35, pz: bounds.maxZ + offset * 1.1 },
    ];
    for (const cand of corners) {
      const safe = resolveCircleCollisions(cand.cx, cand.cz, 0.58, opts.colliders, opts.actorY);
      const dActor = Math.hypot(safe.x - opts.actorX, safe.z - opts.actorZ);
      const dThreat = Math.hypot(safe.x - opts.threatX, safe.z - opts.threatZ);
      if (dActor > 24 || dThreat < 5.5 || dThreat > 38) continue;
      if (opts.occupied.some((o) => Math.hypot(o.x - safe.x, o.z - safe.z) < 2.2)) continue;
      const safePeek = resolveCircleCollisions(cand.px, cand.pz, 0.55, opts.colliders, opts.actorY);
      const rayThreatY = opts.threatY !== undefined ? opts.threatY : opts.actorY !== undefined ? opts.actorY + 1.35 : undefined;
      const rayHideY = opts.actorY !== undefined && rayThreatY !== undefined ? opts.actorY + 1.25 : undefined;
      const rayPeekY = opts.actorY !== undefined && rayThreatY !== undefined ? opts.actorY + 1.35 : undefined;
      const hidden = !hasLineOfSight(opts.threatX, opts.threatZ, safe.x, safe.z, opts.colliders, 1.25, rayThreatY, rayHideY);
      const peekSees = hasLineOfSight(opts.threatX, opts.threatZ, safePeek.x, safePeek.z, opts.colliders, 1.35, rayThreatY, rayPeekY);
      if (!hidden) continue;
      const score = 50 - dActor * 1.2 + (peekSees ? 24 : 0) - Math.abs(dThreat - 16) * 0.8;
      if (!best || score > best.score) {
        const wn = computeWallNormalAndLean({
          actorX: safe.x,
          actorZ: safe.z,
          peekX: safePeek.x,
          peekZ: safePeek.z,
          actorYaw: Math.atan2(opts.threatX - safe.x, opts.threatZ - safe.z),
          cover: bounds,
        });
        best = {
          x: safe.x,
          z: safe.z,
          peekX: safePeek.x,
          peekZ: safePeek.z,
          colliderId: c.id,
          coverHeight: c.h,
          score,
          bounds,
          wallNormalX: wn.wallNormalX,
          wallNormalZ: wn.wallNormalZ,
          isCorner: true,
          leanDir: wn.lean,
          isAmbush: true,
        };
      }
    }
  }
  return best;
}

/**
 * Pure human-like combat finite state machine implementing all tactical behaviors:
 * - HP < 40% or reloading/empty -> strictly COVER_HIDE behind nearest cover until finished
 * - Instant engagement on visual contact -> keep peeking/strafing and emptying the mag while target is visible
 * - Lost contact -> SEARCH last known point for 4.0s (with rear teammate holding OVERWATCH)
 * - No recent contact -> AMBUSH_HOLD at wall corner or PATROL
 */
export function pickHumanCombatState(opts: {
  currentState: AiBehaviorState;
  hpRatio: number;
  ammo: number;
  isReloading: boolean;
  canSeeTarget: boolean;
  reactionElapsed: number;
  searchElapsed: number;
  hasCover: boolean;
  atCover: boolean;
  underFire: boolean;
  swatRole: SwatRole;
  squadmateSearching: boolean;
  ambushReady: boolean;
  cornerClearReady: boolean;
  burstRemaining: number;
}): AiBehaviorState {
  // 1. Mandatory concealment during reload, empty mag, or critical HP (<40%)
  if (opts.isReloading || opts.ammo <= 0 || opts.hpRatio < AI_CONSTANTS.LOW_HP_HIDE_RATIO) {
    if (opts.hasCover) return 'COVER_HIDE';
  }

  // 2. Active visual contact with target: engage immediately & dump mag while sightline holds
  if (opts.canSeeTarget) {
    if (
      AI_CONSTANTS.REACTION_TIME_SEC > 0 &&
      (opts.currentState === 'PATROL' || opts.currentState === 'AMBUSH_HOLD' || opts.currentState === 'SEARCH') &&
      opts.reactionElapsed < AI_CONSTANTS.REACTION_TIME_SEC
    ) {
      return opts.currentState;
    }

    if (opts.atCover) {
      return opts.ammo > 0 ? 'COVER_PEEK' : 'COVER_HIDE';
    }

    if (opts.currentState === 'AMBUSH_HOLD') {
      return 'COVER_PEEK';
    }

    return 'COMBAT_STRAFE';
  }

  // 3. Target lost -> SWAT search / pie-slice / overwatch for 4.0s
  if (opts.searchElapsed < AI_CONSTANTS.SEARCH_DURATION_SEC) {
    if (opts.squadmateSearching && opts.swatRole === 'rear') {
      return 'OVERWATCH';
    }
    if (opts.cornerClearReady && opts.swatRole === 'point') {
      return 'ANGLE_CLEAR';
    }
    return 'SEARCH';
  }

  // 4. Calm / no recent contact -> corner ambush or patrol
  if (opts.ambushReady && opts.swatRole !== 'point') {
    return 'AMBUSH_HOLD';
  }
  return 'PATROL';
}

// --- 3D Spatial Audio & Haptic Feedback pure math helpers ---

/**
 * Determine ground surface under player for realistic 3D footstep & landing foley.
 * Checks rotated puddle ellipses first, then raised concrete sidewalks, then asphalt.
 */
export function detectFootstepSurface(x: number, z: number): SurfaceType {
  for (let i = 0; i < PUDDLE_ZONES.length; i++) {
    const p = PUDDLE_ZONES[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const c = Math.cos(-p.rot);
    const s = Math.sin(-p.rot);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    // Slight inset (~0.41 radius of plane width) matching puddle shader smoothstep edge
    const rx = p.sx * 0.41;
    const rz = p.sz * 0.41;
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
      return 'water';
    }
  }
  if (Math.abs(x) >= 9.45) {
    return 'concrete';
  }
  return 'asphalt';
}

/**
 * Realistic atmospheric air-absorption low-pass cutoff (Hz) by 3D distance.
 * Close gunshots stay razor crisp; distant urban shots roll off to a booming thump.
 */
export function computeAirAbsorptionCutoff(distance: number): number {
  const d = Math.max(0, Number.isFinite(distance) ? distance : 0);
  // Smooth exponential rolloff from 18000 Hz at 0m down to ~950 Hz at 60m+
  return Math.round(950 + 17050 * Math.exp(-d * 0.068));
}

/**
 * Smooth bounded inverse-distance spatial gain for 3D emitters and distant explosions.
 */
export function computeSpatialGain(distance: number, refDist = 3.5, maxDist = 85): number {
  const d = Math.max(0, Number.isFinite(distance) ? distance : 0);
  if (d >= maxDist) return 0;
  if (d <= refDist) return 1;
  const att = refDist / (refDist + (d - refDist) * 0.85);
  const fadeOut = 1 - Math.pow(d / maxDist, 2);
  return Math.max(0, Math.min(1, att * fadeOut));
}

/**
 * Compute closest point on 3D segment A->B to listener point P (used for supersonic bullet whiz & flyby pan).
 */
export function computeClosestPointOnSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { x: number; y: number; z: number; t: number; distance: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dist = Math.hypot(px - cx, py - cy, pz - cz);
  return { x: cx, y: cy, z: cz, t, distance: dist };
}

/**
 * Apply circular radial deadzone & smooth quadratic curve to analog gamepad sticks.
 */
export function applyGamepadDeadzone(value: number, deadzone = 0.14): number {
  if (!Number.isFinite(value)) return 0;
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const norm = Math.min(1, (abs - deadzone) / (1 - deadzone));
  return Math.sign(value) * norm;
}

export interface HapticProfile {
  strong: number; // 0..1 low-frequency heavy motor (gamepad left grip)
  weak: number; // 0..1 high-frequency crisp motor (gamepad right grip)
  leftTrigger: number; // 0..1 impulse trigger left (ADS brace / heavy slam)
  rightTrigger: number; // 0..1 impulse trigger right (trigger kick)
  durationMs: number;
  vibratePattern: number[]; // mobile navigator.vibrate pattern
  screenImpulse: number; // 0..1 visual-tactile impulse for keyboard/desktop
  screenKind: 'none' | 'fire' | 'heavy' | 'hit' | 'hurt' | 'step' | 'whiz';
}

const RAW_HAPTIC_PROFILES: Record<HapticEventKind, HapticProfile> = {
  fire_m4a1x: {
    strong: 0.52,
    weak: 0.82,
    leftTrigger: 0.12,
    rightTrigger: 0.68,
    durationMs: 68,
    vibratePattern: [28],
    screenImpulse: 0.42,
    screenKind: 'fire',
  },
  fire_m870: {
    strong: 1.0,
    weak: 0.96,
    leftTrigger: 0.48,
    rightTrigger: 1.0,
    durationMs: 185,
    vibratePattern: [65, 18, 35],
    screenImpulse: 0.95,
    screenKind: 'heavy',
  },
  fire_g18: {
    strong: 0.36,
    weak: 0.74,
    leftTrigger: 0.08,
    rightTrigger: 0.56,
    durationMs: 46,
    vibratePattern: [18],
    screenImpulse: 0.28,
    screenKind: 'fire',
  },
  dry_fire: {
    strong: 0.08,
    weak: 0.38,
    leftTrigger: 0,
    rightTrigger: 0.25,
    durationMs: 28,
    vibratePattern: [12],
    screenImpulse: 0.12,
    screenKind: 'fire',
  },
  reload_start: {
    strong: 0.18,
    weak: 0.32,
    leftTrigger: 0.15,
    rightTrigger: 0.05,
    durationMs: 42,
    vibratePattern: [15],
    screenImpulse: 0.14,
    screenKind: 'step',
  },
  reload_mag: {
    strong: 0.36,
    weak: 0.48,
    leftTrigger: 0.28,
    rightTrigger: 0.12,
    durationMs: 58,
    vibratePattern: [24],
    screenImpulse: 0.24,
    screenKind: 'step',
  },
  reload_bolt: {
    strong: 0.44,
    weak: 0.74,
    leftTrigger: 0.18,
    rightTrigger: 0.42,
    durationMs: 74,
    vibratePattern: [18, 22, 28],
    screenImpulse: 0.32,
    screenKind: 'fire',
  },
  weapon_switch: {
    strong: 0.16,
    weak: 0.28,
    leftTrigger: 0.1,
    rightTrigger: 0.1,
    durationMs: 36,
    vibratePattern: [14],
    screenImpulse: 0.12,
    screenKind: 'step',
  },
  ads_in: {
    strong: 0.12,
    weak: 0.22,
    leftTrigger: 0.26,
    rightTrigger: 0,
    durationMs: 32,
    vibratePattern: [10],
    screenImpulse: 0.08,
    screenKind: 'step',
  },
  ads_out: {
    strong: 0.06,
    weak: 0.12,
    leftTrigger: 0,
    rightTrigger: 0,
    durationMs: 24,
    vibratePattern: [8],
    screenImpulse: 0.04,
    screenKind: 'none',
  },
  hit: {
    strong: 0.24,
    weak: 0.62,
    leftTrigger: 0,
    rightTrigger: 0.22,
    durationMs: 42,
    vibratePattern: [18],
    screenImpulse: 0.28,
    screenKind: 'hit',
  },
  kill: {
    strong: 0.56,
    weak: 0.85,
    leftTrigger: 0.15,
    rightTrigger: 0.35,
    durationMs: 95,
    vibratePattern: [32, 20, 42],
    screenImpulse: 0.56,
    screenKind: 'hit',
  },
  headshot: {
    strong: 0.72,
    weak: 1.0,
    leftTrigger: 0.25,
    rightTrigger: 0.55,
    durationMs: 120,
    vibratePattern: [24, 16, 48],
    screenImpulse: 0.72,
    screenKind: 'hit',
  },
  grenade_throw: {
    strong: 0.38,
    weak: 0.44,
    leftTrigger: 0.15,
    rightTrigger: 0.28,
    durationMs: 80,
    vibratePattern: [22, 18, 22],
    screenImpulse: 0.28,
    screenKind: 'step',
  },
  grenade_bounce: {
    strong: 0.12,
    weak: 0.22,
    leftTrigger: 0,
    rightTrigger: 0,
    durationMs: 28,
    vibratePattern: [10],
    screenImpulse: 0.08,
    screenKind: 'step',
  },
  explosion: {
    strong: 1.0,
    weak: 0.92,
    leftTrigger: 0.8,
    rightTrigger: 0.8,
    durationMs: 420,
    vibratePattern: [95, 28, 70, 24, 40],
    screenImpulse: 1.0,
    screenKind: 'heavy',
  },
  player_hurt: {
    strong: 0.84,
    weak: 0.65,
    leftTrigger: 0.42,
    rightTrigger: 0.22,
    durationMs: 155,
    vibratePattern: [55, 18, 42],
    screenImpulse: 0.82,
    screenKind: 'hurt',
  },
  armor_break: {
    strong: 1.0,
    weak: 1.0,
    leftTrigger: 0.72,
    rightTrigger: 0.72,
    durationMs: 260,
    vibratePattern: [75, 22, 65, 20, 45],
    screenImpulse: 1.0,
    screenKind: 'hurt',
  },
  footstep_walk: {
    strong: 0.11,
    weak: 0.08,
    leftTrigger: 0,
    rightTrigger: 0,
    durationMs: 24,
    vibratePattern: [],
    screenImpulse: 0.08,
    screenKind: 'step',
  },
  footstep_sprint: {
    strong: 0.24,
    weak: 0.18,
    leftTrigger: 0,
    rightTrigger: 0,
    durationMs: 36,
    vibratePattern: [10],
    screenImpulse: 0.18,
    screenKind: 'step',
  },
  jump: {
    strong: 0.26,
    weak: 0.22,
    leftTrigger: 0.1,
    rightTrigger: 0.1,
    durationMs: 48,
    vibratePattern: [14],
    screenImpulse: 0.2,
    screenKind: 'step',
  },
  land: {
    strong: 0.68,
    weak: 0.45,
    leftTrigger: 0.28,
    rightTrigger: 0.28,
    durationMs: 92,
    vibratePattern: [32],
    screenImpulse: 0.52,
    screenKind: 'step',
  },
  bullet_whiz: {
    strong: 0.16,
    weak: 0.58,
    leftTrigger: 0,
    rightTrigger: 0,
    durationMs: 42,
    vibratePattern: [12],
    screenImpulse: 0.34,
    screenKind: 'whiz',
  },
};

/**
 * Return calibrated, intensity-scaled haptic feedback profile for gamepad, mobile vibration, and keyboard visual impulse.
 */
export function getHapticProfile(event: HapticEventKind, intensity = 1.0): HapticProfile {
  const base = RAW_HAPTIC_PROFILES[event];
  const scale = Math.max(0, Math.min(1.25, Number.isFinite(intensity) ? intensity : 1.0));
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v * scale));
  return {
    strong: clamp01(base.strong),
    weak: clamp01(base.weak),
    leftTrigger: clamp01(base.leftTrigger),
    rightTrigger: clamp01(base.rightTrigger),
    durationMs: Math.max(16, Math.round(base.durationMs * Math.max(0.55, Math.min(1.2, scale)))),
    vibratePattern: base.vibratePattern.map((ms) => Math.max(8, Math.round(ms * Math.max(0.5, scale)))),
    screenImpulse: clamp01(base.screenImpulse),
    screenKind: base.screenKind,
  };
}

// --- 500m x 500m Real-Relief Topographic Heightfield (Single Source of Truth) ---

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbmTerrain(x: number, z: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

/**
 * Check if world coordinate (x, z) lies on the paved N-S main highway or E-W cross-roads.
 */
export function isOnRoad(x: number, z: number): boolean {
  // Main N-S paved operational highway through Sector B town
  if (Math.abs(x) <= 8.2 && Math.abs(z) <= 238) return true;
  // West cross-road spur connecting main road to West FOB
  if (x <= 0 && x >= -126 && Math.abs(z - (-18)) <= 5.4) return true;
  // East cross-road spur climbing gently toward East Hilltop Radar Outpost
  if (x >= 0 && x <= 122 && Math.abs(z - (-22)) <= 5.4) return true;
  // North industrial yard apron access
  if (z <= -80 && z >= -134 && Math.abs(x) <= 44) return true;
  return false;
}

/**
 * Deterministic topographic heightfield (meters) for the 500m x 500m operational zone
 * plus outer mountain perimeter ring (out to ±460m so zero cliff edge is ever visible).
 */
export function getTerrainHeight(x: number, z: number): number {
  // Multi-octave rolling hills & ridges across the 500m basin
  const baseHills =
    fbmTerrain(x * 0.0085 + 3.1, z * 0.0085 - 1.7) * 14.5 +
    fbmTerrain(x * 0.022 - 4.3, z * 0.022 + 2.8) * 3.8 +
    Math.sin(x * 0.014 + z * 0.009) * 3.2;

  // Dramatic tactical ridge features:
  // East hilltop radar overlook plateau (x≈106, z≈-18 -> ~12.5m elevation)
  const eastDx = (x - 106) / 56;
  const eastDz = (z + 18) / 52;
  const eastHill = Math.exp(-(eastDx * eastDx + eastDz * eastDz)) * 12.8;

  // West FOB raised plateau (x≈-102, z≈4 -> ~6.2m elevation)
  const westDx = (x + 102) / 58;
  const westDz = (z - 4) / 56;
  const westPlateau = Math.exp(-(westDx * westDx + westDz * westDz)) * 6.5;

  // Gentle North-West ridge overlook
  const nwDx = (x + 128) / 72;
  const nwDz = (z + 135) / 68;
  const nwRidge = Math.exp(-(nwDx * nwDx + nwDz * nwDz)) * 18.0;

  // Gentle dry gully / wadi near z≈65, x≈55
  const gullyDx = (x - 58) / 48;
  const gullyDz = (z - 62) / 36;
  const gully = -Math.exp(-(gullyDx * gullyDx + gullyDz * gullyDz)) * 3.6;

  let h = baseHills + eastHill + westPlateau + nwRidge + gully + 2.4;

  // Smoothly flatten the central Sector B town avenue & Objective B plaza (y ≈ 0)
  const townMaskX = smoothstep(14, 52, Math.abs(x));
  const townMaskZ = smoothstep(32, 74, Math.abs(z));
  const townFlat = Math.max(townMaskX, townMaskZ);
  h *= townFlat;

  // Flatten North Industrial Warehouse pad so big buildings sit evenly (y ≈ 1.4m)
  const whDist = Math.max(Math.abs(x) / 54, Math.abs(z + 112) / 34);
  const whBlend = 1 - smoothstep(0.75, 1.35, whDist);
  h = h * (1 - whBlend) + 1.4 * whBlend;

  // Gently grade the main N-S highway corridor so vehicles & puddles read cleanly
  const roadBlend = 1 - smoothstep(7.2, 20.0, Math.abs(x));
  const highwayProfile = smoothstep(45, 210, Math.abs(z)) * (z < 0 ? 4.8 : 2.2) + Math.sin(z * 0.018) * 1.1;
  const roadTarget = Math.abs(z) < 42 ? 0 : Math.max(0, highwayProfile);
  h = h * (1 - roadBlend * 0.88) + roadTarget * (roadBlend * 0.88);

  // Smoothly flatten FOB interior plateau pad (~6.2m) for clean bunker/container alignment
  const fobDist = Math.hypot((x + 102) / 26, (z - 4) / 24);
  const fobPad = 1 - smoothstep(0.8, 1.5, fobDist);
  h = h * (1 - fobPad) + 6.2 * fobPad;

  // Smoothly flatten East Radar hilltop pad (~11.8m) for clean outpost compound alignment
  const eastDist = Math.hypot((x - 106) / 24, (z + 18) / 22);
  const eastPad = 1 - smoothstep(0.8, 1.55, eastDist);
  h = h * (1 - eastPad) + 11.8 * eastPad;

  // Surrounding mountain perimeter wall ring (starts climbing softly at ~208m -> dramatic 55-95m peaks)
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  const rimT = smoothstep(205, 420, edgeDist);
  if (rimT > 0) {
    const ridgeNoise = 0.65 + 0.55 * (fbmTerrain(x * 0.011 + 8.4, z * 0.011 - 5.2) * 0.5 + 0.5);
    const crags = Math.abs(fbmTerrain(x * 0.028, z * 0.028)) * 18.0;
    // Lower northern pass gap directly down the highway so the blazing golden sun shines into the valley!
    const northGap = z < -180 ? 1 - 0.58 * Math.exp(-(x * x) / (75 * 75)) : 1.0;
    h += (rimT * rimT * 78.0 + rimT * crags) * ridgeNoise * northGap;
  }

  return Math.max(-2.5, h);
}

/**
 * Compute normalized upward surface normal at (x, z) via central finite difference.
 */
export function getTerrainNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 1.25;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  return { nx: nx * invLen, ny: ny * invLen, nz: nz * invLen };
}

/**
 * Resolve true walkable surface height at (x, z) given player's current height and terrain Y.
 * Supports ground-floor slabs inside enterable buildings, inclined stair ramps leading to rooftops,
 * and elevated rooftop sniper decks without blocking ground-floor passage beneath them.
 */
export function getWalkableFloorHeight(
  x: number,
  z: number,
  currentY: number,
  terrainY: number,
  surfaces: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    y0: number;
    y1: number;
    rampAxis: 'none' | 'x' | 'z';
  }>
): number {
  let best = terrainY;
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    let h = s.y0;
    if (s.rampAxis === 'z') {
      const span = Math.max(0.01, s.maxZ - s.minZ);
      const t = Math.max(0, Math.min(1, (z - s.minZ) / span));
      h = s.y0 + (s.y1 - s.y0) * t;
    } else if (s.rampAxis === 'x') {
      const span = Math.max(0.01, s.maxX - s.minX);
      const t = Math.max(0, Math.min(1, (x - s.minX) / span));
      h = s.y0 + (s.y1 - s.y0) * t;
    }
    // Step smoothly onto ramps/slabs only if within step-up reach (never teleport through a ceiling!)
    if (h <= currentY + 1.25 && h > best) {
      best = h;
    }
  }
  return best;
}

/**
 * Advance Warfare sector capture progress (-1 Red .. +1 Blu) and ownership cleanly.
 */
export function stepSectorCapture(opts: {
  owner: 'blu' | 'neutral' | 'red';
  progress: number;
  bluCount: number;
  redCount: number;
  dt: number;
  captureRate?: number;
}): { owner: 'blu' | 'neutral' | 'red'; progress: number; contested: boolean } {
  const rate = opts.captureRate ?? 0.14;
  const contested = opts.bluCount > 0 && opts.redCount > 0;
  let progress = opts.progress;
  let owner = opts.owner;

  if (!contested && opts.bluCount !== opts.redCount) {
    const net = Math.max(-3, Math.min(3, opts.bluCount - opts.redCount));
    progress = Math.max(-1, Math.min(1, progress + net * rate * opts.dt));
    if (progress >= 0.99) owner = 'blu';
    else if (progress <= -0.99) owner = 'red';
    else if (Math.abs(progress) < 0.08 && opts.bluCount > 0 && owner === 'red') owner = 'neutral';
    else if (Math.abs(progress) < 0.08 && opts.redCount > 0 && owner === 'blu') owner = 'neutral';
  }
  return { owner, progress, contested };
}

/**
 * Count how many warfare sectors are currently owned by the given team.
 */
export function countOwnedSectors(
  sectors: ReadonlyArray<{ owner: 'blu' | 'red' | 'neutral' }>,
  team: 'blu' | 'red'
): number {
  let count = 0;
  for (let i = 0; i < sectors.length; i++) {
    if (sectors[i].owner === team) count++;
  }
  return count;
}

/**
 * True only when every warfare sector belongs to the specified team.
 * Ensures the match cannot end in victory before all sectors (A–F) are captured.
 */
export function hasCapturedAllSectors(
  sectors: ReadonlyArray<{ owner: 'blu' | 'red' | 'neutral' }>,
  team: 'blu' | 'red' = 'blu'
): boolean {
  if (sectors.length === 0) return false;
  for (let i = 0; i < sectors.length; i++) {
    if (sectors[i].owner !== team) return false;
  }
  return true;
}

/**
 * Find the closest sector that does not yet belong to `team` so allied squadmates push forward.
 */
export function pickNextUncapturedSector(
  x: number,
  z: number,
  sectors: ReadonlyArray<{ x: number; z: number; owner: 'blu' | 'red' | 'neutral' }>,
  team: 'blu' | 'red' = 'blu'
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestD2 = Infinity;
  for (let i = 0; i < sectors.length; i++) {
    const s = sectors[i];
    if (s.owner === team) continue;
    const dx = s.x - x;
    const dz = s.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = { x: s.x, z: s.z };
    }
  }
  return best;
}

