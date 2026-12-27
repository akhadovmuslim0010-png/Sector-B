/**
 * Pure Room / Building Interior Culling, RAM Prop State Store & NPC LOD/Dormancy Logic.
 * Zero Three.js / DOM dependencies so it stays fast, predictable, and unit-testable in Node.
 */

export type PropState = 'intact' | 'damaged' | 'destroyed';

export interface RoomPropData {
  id: string;
  buildingId: string;
  roomId: string;
  floor: 1 | 2;
  type: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  topY: number;
  isCover: boolean;
  solid: boolean;
  colW: number;
  colD: number;
  colH: number;
  hp: number;
  maxHp: number;
  state: PropState;
}

export interface RoomNode {
  id: string;
  buildingId: string;
  name: string;
  floor: 1 | 2;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  neighbors: string[];
}

export interface BuildingCullZone {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  hasSecondFloor: boolean;
  interiorActiveDist: number;
  rooms: RoomNode[];
}

export interface BuildingPropInput {
  asset: string;
  ox: number;
  oz: number;
  scale: number;
  rotY?: number;
  solid?: boolean;
  colW?: number;
  colD?: number;
  colH?: number;
}

export interface BuildingRoomInput {
  id: string;
  name: string;
  ox: number;
  oz: number;
  w: number;
  d: number;
}

export interface BuildingCullInput {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  floorHeight: number;
  rooms?: BuildingRoomInput[];
  interiorProps: BuildingPropInput[];
  interiorStair?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    climbDir: '-z' | '+z';
  };
  secondFloor?: {
    w: number;
    d: number;
    height: number;
    rooms: BuildingRoomInput[];
    interiorProps: BuildingPropInput[];
  };
}

export interface RoomCullingGraph {
  buildings: BuildingCullZone[];
  buildingMap: Map<string, BuildingCullZone>;
  rooms: Map<string, RoomNode>;
  props: RoomPropData[];
  propMap: Map<string, RoomPropData>;
  roomPropsMap: Map<string, RoomPropData[]>;
  neighborMap: Map<string, string[]>;
}

export interface ActiveCullingResult {
  currentBuildingId: string | null;
  currentRoomId: string | null;
  activeBuildingInteriors: Set<string>;
  activeRoomIds: Set<string>;
}

const DEFAULT_PROP_HP: Record<string, number> = {
  sandbags: 180,
  crate: 120,
  crateLong: 140,
  crateStack: 220,
  barrel: 80,
  propaneTank: 60,
  weaponLootbox: 160,
  tableLarge: 95,
  chair: 55,
  cabinet: 110,
  shelfTall: 125,
  shelfLarge: 125,
  bookshelf: 100,
  tacticalConsole: 150,
  pillar: 9999,
};

function getInitialPropHp(asset: string, solid: boolean): number {
  if (DEFAULT_PROP_HP[asset] !== undefined) return DEFAULT_PROP_HP[asset];
  return solid ? 130 : 80;
}

function rectsTouchOrNear(a: RoomNode, b: RoomNode, gap: number): boolean {
  if (a.buildingId !== b.buildingId) return false;
  if (a.floor !== b.floor) return false;
  const overlapX = a.minX <= b.maxX + gap && a.maxX >= b.minX - gap;
  const overlapZ = a.minZ <= b.maxZ + gap && a.maxZ >= b.minZ - gap;
  return overlapX && overlapZ;
}

function stairTouchesRoom(
  stair: NonNullable<BuildingCullInput['interiorStair']>,
  room: RoomNode,
  gap: number
): boolean {
  const overlapX = stair.minX <= room.maxX + gap && stair.maxX >= room.minX - gap;
  const overlapZ = stair.minZ <= room.maxZ + gap && stair.maxZ >= room.minZ - gap;
  return overlapX && overlapZ;
}

/**
 * Find the closest room ID on a given building & floor for a world (x, z) point.
 */
export function assignPointToRoom(
  x: number,
  z: number,
  roomsOnFloor: RoomNode[],
  fallbackRoomId: string
): string {
  if (roomsOnFloor.length === 0) return fallbackRoomId;
  // Exact AABB match first
  for (const r of roomsOnFloor) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.id;
    }
  }
  // Nearest room center fallback (for props placed right on doorway edges)
  let bestId = roomsOnFloor[0].id;
  let bestDistSq = Infinity;
  for (const r of roomsOnFloor) {
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const dx = x - cx;
    const dz = z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestId = r.id;
    }
  }
  return bestId;
}

/**
 * Build the complete building/room culling graph and lightweight RAM prop store.
 * Props are stored strictly as plain data objects — Three.js meshes are pooled/activated only when visible.
 */
export function buildRoomCullingGraph(
  buildingsInput: BuildingCullInput[],
  getTerrainHeightFn: (x: number, z: number) => number
): RoomCullingGraph {
  const buildings: BuildingCullZone[] = [];
  const buildingMap = new Map<string, BuildingCullZone>();
  const rooms = new Map<string, RoomNode>();
  const props: RoomPropData[] = [];
  const propMap = new Map<string, RoomPropData>();
  const roomPropsMap = new Map<string, RoomPropData[]>();
  const neighborMap = new Map<string, string[]>();

  for (const b of buildingsInput) {
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    const baseY = getTerrainHeightFn(b.x, b.z);
    const f1MinY = baseY;
    const f1MaxY = baseY + b.floorHeight;
    const f2Height = b.secondFloor?.height ?? 0;
    const totalMaxY = f1MaxY + (b.secondFloor ? f2Height + 0.5 : 0.4);
    const buildingRooms: RoomNode[] = [];
    const f1Rooms: RoomNode[] = [];
    const f2Rooms: RoomNode[] = [];

    // Floor 1 rooms (synthesize one full-building room if spec omitted rooms)
    const rawF1Rooms: BuildingRoomInput[] =
      b.rooms && b.rooms.length > 0
        ? b.rooms
        : [{ id: 'main', name: 'Main Interior', ox: 0, oz: 0, w: b.w, d: b.d }];

    for (const r of rawF1Rooms) {
      const fullId = `${b.id}:${r.id}`;
      const node: RoomNode = {
        id: fullId,
        buildingId: b.id,
        name: r.name,
        floor: 1,
        minX: b.x + r.ox - r.w * 0.5,
        maxX: b.x + r.ox + r.w * 0.5,
        minZ: b.z + r.oz - r.d * 0.5,
        maxZ: b.z + r.oz + r.d * 0.5,
        minY: f1MinY - 0.5,
        maxY: f1MaxY + 0.35,
        neighbors: [],
      };
      buildingRooms.push(node);
      f1Rooms.push(node);
      rooms.set(fullId, node);
      roomPropsMap.set(fullId, []);
    }

    // Floor 2 rooms
    if (b.secondFloor) {
      const sf = b.secondFloor;
      const f2BaseY = f1MaxY + 0.16;
      const f2MaxY = f2BaseY + sf.height + 0.45;
      const rawF2Rooms: BuildingRoomInput[] =
        sf.rooms && sf.rooms.length > 0
          ? sf.rooms
          : [{ id: '2f-main', name: 'Level 2', ox: 0, oz: 0, w: sf.w, d: sf.d }];

      for (const r of rawF2Rooms) {
        const fullId = `${b.id}:${r.id}`;
        const node: RoomNode = {
          id: fullId,
          buildingId: b.id,
          name: r.name,
          floor: 2,
          minX: b.x + r.ox - r.w * 0.5,
          maxX: b.x + r.ox + r.w * 0.5,
          minZ: b.z + r.oz - r.d * 0.5,
          maxZ: b.z + r.oz + r.d * 0.5,
          minY: f2BaseY - 0.25,
          maxY: f2MaxY,
          neighbors: [],
        };
        buildingRooms.push(node);
        f2Rooms.push(node);
        rooms.set(fullId, node);
        roomPropsMap.set(fullId, []);
      }
    }

    // Compute same-floor adjacency neighbors (doorways / shared walls within 2.4m)
    const addEdge = (a: RoomNode, c: RoomNode) => {
      if (a.id === c.id) return;
      if (!a.neighbors.includes(c.id)) a.neighbors.push(c.id);
      if (!c.neighbors.includes(a.id)) c.neighbors.push(a.id);
    };
    for (let i = 0; i < buildingRooms.length; i++) {
      for (let j = i + 1; j < buildingRooms.length; j++) {
        if (rectsTouchOrNear(buildingRooms[i], buildingRooms[j], 2.4)) {
          addEdge(buildingRooms[i], buildingRooms[j]);
        }
      }
    }

    // Connect Floor 1 <-> Floor 2 rooms touching the interior stairwell so climbing never pops!
    if (b.interiorStair && f2Rooms.length > 0) {
      const f1StairRooms = f1Rooms.filter((r) => stairTouchesRoom(b.interiorStair!, r, 3.2));
      const f2StairRooms = f2Rooms.filter((r) => stairTouchesRoom(b.interiorStair!, r, 3.2));
      for (const r1 of f1StairRooms) {
        for (const r2 of f2StairRooms) {
          addEdge(r1, r2);
        }
      }
    }

    for (const r of buildingRooms) {
      neighborMap.set(r.id, r.neighbors);
    }

    // Store interior Floor 1 props strictly as lightweight RAM data records
    const f1Fallback = f1Rooms[0].id;
    for (let i = 0; i < b.interiorProps.length; i++) {
      const p = b.interiorProps[i];
      const wx = b.x + p.ox;
      const wz = b.z + p.oz;
      const wy = baseY + 0.14;
      const colW = p.colW ?? 1.2;
      const colD = p.colD ?? 1.2;
      const colH = p.colH ?? 1.1;
      const solid = Boolean(p.solid);
      const hp = getInitialPropHp(p.asset, solid);
      const roomId = assignPointToRoom(wx, wz, f1Rooms, f1Fallback);
      const rec: RoomPropData = {
        id: `${b.id}-prop-${i}`,
        buildingId: b.id,
        roomId,
        floor: 1,
        type: p.asset,
        x: wx,
        y: wy,
        z: wz,
        rotY: p.rotY ?? 0,
        scale: p.scale,
        topY: wy + colH,
        isCover: solid && colH >= 0.7,
        solid,
        colW,
        colD,
        colH,
        hp,
        maxHp: hp,
        state: 'intact',
      };
      props.push(rec);
      propMap.set(rec.id, rec);
      roomPropsMap.get(roomId)?.push(rec);
    }

    // Store interior Floor 2 props strictly as lightweight RAM data records
    if (b.secondFloor && f2Rooms.length > 0) {
      const f2Fallback = f2Rooms[0].id;
      const f2Y = f1MaxY + 0.18;
      for (let i = 0; i < b.secondFloor.interiorProps.length; i++) {
        const p = b.secondFloor.interiorProps[i];
        const wx = b.x + p.ox;
        const wz = b.z + p.oz;
        const colW = p.colW ?? 1.2;
        const colD = p.colD ?? 1.2;
        const colH = p.colH ?? 1.1;
        const solid = Boolean(p.solid);
        const hp = getInitialPropHp(p.asset, solid);
        const roomId = assignPointToRoom(wx, wz, f2Rooms, f2Fallback);
        const rec: RoomPropData = {
          id: `${b.id}-2f-prop-${i}`,
          buildingId: b.id,
          roomId,
          floor: 2,
          type: p.asset,
          x: wx,
          y: f2Y,
          z: wz,
          rotY: p.rotY ?? 0,
          scale: p.scale,
          topY: f2Y + colH,
          isCover: solid && colH >= 0.7,
          solid,
          colW,
          colD,
          colH,
          hp,
          maxHp: hp,
          state: 'intact',
        };
        props.push(rec);
        propMap.set(rec.id, rec);
        roomPropsMap.get(roomId)?.push(rec);
      }
    }

    // Larger breach threshold so doorways reveal the interior cleanly before stepping through
    const zone: BuildingCullZone = {
      id: b.id,
      x: b.x,
      z: b.z,
      w: b.w,
      d: b.d,
      minX: b.x - hw,
      maxX: b.x + hw,
      minZ: b.z - hd,
      maxZ: b.z + hd,
      minY: f1MinY - 1.0,
      maxY: totalMaxY,
      hasSecondFloor: Boolean(b.secondFloor),
      interiorActiveDist: b.id === 'op-central-complex' ? 14 : 11,
      rooms: buildingRooms,
    };
    buildings.push(zone);
    buildingMap.set(b.id, zone);
  }

  return { buildings, buildingMap, rooms, props, propMap, roomPropsMap, neighborMap };
}

/**
 * Signed distance from a world (x, z) point to a building AABB footprint (0 when inside).
 */
export function distanceToBuildingFootprint(x: number, z: number, b: BuildingCullZone): number {
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

/**
 * Determine which building & room the player (or an NPC) currently occupies.
 */
export function findContainingRoom(
  x: number,
  y: number,
  z: number,
  graph: RoomCullingGraph
): { buildingId: string | null; roomId: string | null } {
  for (const b of graph.buildings) {
    if (x < b.minX - 0.1 || x > b.maxX + 0.1 || z < b.minZ - 0.1 || z > b.maxZ + 0.1) continue;
    if (y < b.minY - 0.5 || y > b.maxY + 0.5) continue;

    // Match exact room bounds first
    for (const r of b.rooms) {
      if (
        x >= r.minX &&
        x <= r.maxX &&
        z >= r.minZ &&
        z <= r.maxZ &&
        y >= r.minY &&
        y <= r.maxY
      ) {
        return { buildingId: b.id, roomId: r.id };
      }
    }

    // Closest room on matching floor
    const floorGuess: 1 | 2 = b.hasSecondFloor && y >= b.minY + 4.4 ? 2 : 1;
    const sameFloor = b.rooms.filter((r) => r.floor === floorGuess);
    const candidates = sameFloor.length > 0 ? sameFloor : b.rooms;
    if (candidates.length > 0) {
      let best = candidates[0];
      let bestD = Infinity;
      for (const r of candidates) {
        const cx = (r.minX + r.maxX) * 0.5;
        const cz = (r.minZ + r.maxZ) * 0.5;
        const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
        if (dSq < bestD) {
          bestD = dSq;
          best = r;
        }
      }
      return { buildingId: b.id, roomId: best.id };
    }

    return { buildingId: b.id, roomId: null };
  }
  return { buildingId: null, roomId: null };
}

/**
 * Compute which building interiors and rooms should be rendered/pooled/collidable right now.
 * - Outside & far from a building => ONLY its exterior shell is shown; interior walls, lamps & props are culled!
 * - Near a doorway (within `interiorActiveDist`) => threshold/entry rooms activate so doorways never look hollow/black.
 * - Inside a room => `currentRoomId` + all connected neighbor rooms activate immediately.
 */
export function computeActiveCullingSet(
  playerX: number,
  playerY: number,
  playerZ: number,
  graph: RoomCullingGraph,
  outBuildingSet?: Set<string>,
  outRoomSet?: Set<string>
): ActiveCullingResult {
  const activeBuildingInteriors = outBuildingSet ?? new Set<string>();
  const activeRoomIds = outRoomSet ?? new Set<string>();
  activeBuildingInteriors.clear();
  activeRoomIds.clear();

  const loc = findContainingRoom(playerX, playerY, playerZ, graph);

  if (loc.buildingId && loc.roomId) {
    activeBuildingInteriors.add(loc.buildingId);
    activeRoomIds.add(loc.roomId);
    const neighbors = graph.neighborMap.get(loc.roomId);
    if (neighbors) {
      for (let i = 0; i < neighbors.length; i++) {
        activeRoomIds.add(neighbors[i]);
      }
    }
    // Also activate adjacent rooms in the same building within 12m for clean doorway sightlines
    const curBuilding = graph.buildingMap.get(loc.buildingId);
    if (curBuilding) {
      for (let i = 0; i < curBuilding.rooms.length; i++) {
        const r = curBuilding.rooms[i];
        if (activeRoomIds.has(r.id)) continue;
        const dx = Math.max(r.minX - playerX, 0, playerX - r.maxX);
        const dz = Math.max(r.minZ - playerZ, 0, playerZ - r.maxZ);
        if (dx * dx + dz * dz <= 12 * 12) {
          activeRoomIds.add(r.id);
        }
      }
    }
  }

  // Check exterior proximity to any building doorway so approaching player sees interior before stepping inside
  for (let i = 0; i < graph.buildings.length; i++) {
    const b = graph.buildings[i];
    if (b.id === loc.buildingId) continue;
    const dist = distanceToBuildingFootprint(playerX, playerZ, b);
    if (dist <= b.interiorActiveDist) {
      activeBuildingInteriors.add(b.id);
      // Activate only exterior-facing rooms within immediate sightline range (no deep hidden backrooms!)
      const sightDistSq = (b.interiorActiveDist + 5) * (b.interiorActiveDist + 5);
      for (let j = 0; j < b.rooms.length; j++) {
        const r = b.rooms[j];
        const dx = Math.max(r.minX - playerX, 0, playerX - r.maxX);
        const dz = Math.max(r.minZ - playerZ, 0, playerZ - r.maxZ);
        if (dx * dx + dz * dz <= sightDistSq) {
          activeRoomIds.add(r.id);
        }
      }
    }
  }

  return {
    currentBuildingId: loc.buildingId,
    currentRoomId: loc.roomId,
    activeBuildingInteriors,
    activeRoomIds,
  };
}

/**
 * Mutate a RAM prop record's HP & damage state so returning to a culled room NEVER resets destroyed/damaged props.
 */
export function applyPropDamageInData(prop: RoomPropData, damage: number): RoomPropData {
  if (prop.state === 'destroyed' || damage <= 0) return prop;
  prop.hp = Math.max(0, prop.hp - damage);
  if (prop.hp <= 0) {
    prop.state = 'destroyed';
    prop.solid = false;
    prop.isCover = false;
  } else if (prop.hp < prop.maxHp * 0.55) {
    prop.state = 'damaged';
  }
  return prop;
}

/**
 * Determine whether an NPC should enter dormant/RAM state to halt heavy animation, raycast, and strafe work.
 */
export function shouldNpcBeDormant(
  npcX: number,
  npcY: number,
  npcZ: number,
  playerX: number,
  playerY: number,
  playerZ: number,
  npcBuildingId: string | null,
  npcRoomId: string | null,
  activeBuildingInteriors: Set<string>,
  activeRoomIds: Set<string>,
  npcAlive: boolean,
  maxActiveDist = 62
): boolean {
  if (!npcAlive) return true;
  const dx = npcX - playerX;
  const dy = npcY - playerY;
  const dz = npcZ - playerZ;
  const distSq = dx * dx + dy * dy + dz * dz;

  // Always simulate NPCs very close to the player regardless of room edge rounding
  if (distSq <= 10 * 10) return false;

  // Hard outer distance dormancy
  if (distSq > maxActiveDist * maxActiveDist) return true;

  // If NPC is inside a building whose interior is culled, put NPC into dormant state immediately
  if (npcBuildingId && !activeBuildingInteriors.has(npcBuildingId)) {
    return true;
  }

  // If NPC is inside an inactive room beyond 12m, keep dormant until player enters/nears that room
  if (npcRoomId && !activeRoomIds.has(npcRoomId) && distSq > 12 * 12) {
    return true;
  }

  return false;
}

/**
 * Distance-based animation LOD tier for visible NPCs:
 * - 0 (< 22m): Full IK, finger grip curl, breathing bob, head/spine bends
 * - 1 (22–42m): Reduced micro-animations (skip finger curl & breathing bob)
 * - 2 (> 42m): Minimal clip playback only (skip 2-bone arm/leg IK & spine bends)
 */
export function getNpcLodLevel(dist: number): 0 | 1 | 2 {
  if (dist < 22) return 0;
  if (dist < 42) return 1;
  return 2;
}

export interface PatrolWaypointLike {
  x: number;
  y: number;
  z: number;
  buildingId?: string;
}

/**
 * Zero-allocation patrol waypoint picker that keeps NPCs on their current floor
 * and prefers waypoints inside `preferBuildingId` (e.g. 'op-central-complex').
 */
export function pickSameFloorPatrolWaypoint<T extends PatrolWaypointLike>(
  waypoints: ReadonlyArray<T>,
  actorY: number,
  preferBuildingId = 'op-central-complex',
  preferChance = 0.85,
  rand: () => number = Math.random
): T | null {
  let floorCount = 0;
  let prefCount = 0;
  for (let i = 0; i < waypoints.length; i++) {
    const w = waypoints[i];
    if (Math.abs(w.y - actorY) >= 1.6) continue;
    floorCount++;
    if (w.buildingId === preferBuildingId) prefCount++;
  }
  if (floorCount === 0) return null;

  const usePreferred = prefCount > 0 && rand() < preferChance;
  if (usePreferred) {
    let targetIdx = Math.floor(rand() * prefCount);
    if (targetIdx >= prefCount) targetIdx = prefCount - 1;
    let seen = 0;
    for (let i = 0; i < waypoints.length; i++) {
      const w = waypoints[i];
      if (Math.abs(w.y - actorY) >= 1.6 || w.buildingId !== preferBuildingId) continue;
      if (seen === targetIdx) return w;
      seen++;
    }
  }

  let targetIdx = Math.floor(rand() * floorCount);
  if (targetIdx >= floorCount) targetIdx = floorCount - 1;
  let seen = 0;
  for (let i = 0; i < waypoints.length; i++) {
    const w = waypoints[i];
    if (Math.abs(w.y - actorY) >= 1.6) continue;
    if (seen === targetIdx) return w;
    seen++;
  }
  return null;
}
