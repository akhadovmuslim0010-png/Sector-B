import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPropDamageInData,
  buildRoomCullingGraph,
  computeActiveCullingSet,
  findContainingRoom,
  getNpcLodLevel,
  pickSameFloorPatrolWaypoint,
  shouldNpcBeDormant,
  type BuildingCullInput,
} from './roomCulling';

const MOCK_BUILDINGS: BuildingCullInput[] = [
  {
    id: 'hq',
    x: 0,
    z: 0,
    w: 24,
    d: 24,
    floorHeight: 4.6,
    rooms: [
      { id: 'atrium', name: 'Atrium', ox: 0, oz: 6, w: 12, d: 12 },
      { id: 'west', name: 'West Armory', ox: -8, oz: 6, w: 6, d: 12 },
      { id: 'north', name: 'North Vault', ox: 0, oz: -6, w: 20, d: 12 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: 0, oz: 4, scale: 1, solid: true, colW: 2.2, colD: 0.9, colH: 1.0 },
      { asset: 'crate', ox: -8, oz: 6, scale: 1, solid: true, colW: 1.2, colD: 1.2, colH: 1.1 },
      { asset: 'tableLarge', ox: 0, oz: -6, scale: 1, solid: true, colW: 2.0, colD: 1.4, colH: 0.9 },
    ],
    interiorStair: { minX: -2, maxX: 2, minZ: -2, maxZ: 6, climbDir: '-z' },
    secondFloor: {
      w: 16,
      d: 16,
      height: 4.2,
      rooms: [
        { id: '2f-south', name: 'Overwatch South', ox: 0, oz: 4, w: 16, d: 8 },
        { id: '2f-north', name: 'Overwatch North', ox: 0, oz: -4, w: 16, d: 8 },
      ],
      interiorProps: [
        { asset: 'tacticalConsole', ox: 0, oz: -4, scale: 1, solid: true, colW: 1.8, colD: 1.0, colH: 1.5 },
      ],
    },
  },
  {
    id: 'outpost',
    x: 90,
    z: 0,
    w: 14,
    d: 14,
    floorHeight: 4.0,
    rooms: [{ id: 'main', name: 'Outpost', ox: 0, oz: 0, w: 14, d: 14 }],
    interiorProps: [
      { asset: 'barrel', ox: 2, oz: 2, scale: 1, solid: true, colW: 0.8, colD: 0.8, colH: 1.0 },
    ],
  },
];

const flatGround = () => 0;

test('buildRoomCullingGraph builds rooms, neighbors, stairwell links, and RAM props', () => {
  const graph = buildRoomCullingGraph(MOCK_BUILDINGS, flatGround);
  assert.equal(graph.buildings.length, 2);
  assert.equal(graph.rooms.size, 6);
  assert.equal(graph.props.length, 5);

  const atriumNeighbors = graph.neighborMap.get('hq:atrium') ?? [];
  assert.ok(atriumNeighbors.includes('hq:west'), 'atrium should connect to adjacent west armory');
  assert.ok(atriumNeighbors.includes('hq:north'), 'atrium should connect to north vault');
  assert.ok(atriumNeighbors.includes('hq:2f-south'), 'stairwell should link floor 1 atrium to floor 2');

  const sandbag = graph.props.find((p) => p.type === 'sandbags');
  assert.ok(sandbag);
  assert.equal(sandbag.roomId, 'hq:atrium');
  assert.equal(sandbag.state, 'intact');
  assert.equal(sandbag.isCover, true);
});

test('distant player culls building interiors so only exterior shell remains active', () => {
  const graph = buildRoomCullingGraph(MOCK_BUILDINGS, flatGround);
  const res = computeActiveCullingSet(45, 0, 50, graph);
  assert.equal(res.currentBuildingId, null);
  assert.equal(res.currentRoomId, null);
  assert.equal(res.activeBuildingInteriors.size, 0);
  assert.equal(res.activeRoomIds.size, 0);
});

test('entering a room activates current room and its neighbors while culling far building', () => {
  const graph = buildRoomCullingGraph(MOCK_BUILDINGS, flatGround);
  const loc = findContainingRoom(0, 1, 6, graph);
  assert.equal(loc.buildingId, 'hq');
  assert.equal(loc.roomId, 'hq:atrium');

  const res = computeActiveCullingSet(0, 1, 6, graph);
  assert.ok(res.activeBuildingInteriors.has('hq'));
  assert.ok(!res.activeBuildingInteriors.has('outpost'));
  assert.ok(res.activeRoomIds.has('hq:atrium'));
  assert.ok(res.activeRoomIds.has('hq:west'));
  assert.ok(res.activeRoomIds.has('hq:north'));
  assert.ok(!res.activeRoomIds.has('outpost:main'));
});

test('prop HP and destroyed state persist in RAM across culling cycles', () => {
  const graph = buildRoomCullingGraph(MOCK_BUILDINGS, flatGround);
  const sb = graph.propMap.get('hq-prop-0')!;
  const maxHp = sb.maxHp;

  applyPropDamageInData(sb, maxHp * 0.6);
  assert.equal(sb.state, 'damaged');
  assert.equal(sb.solid, true);

  // Leave building (cull everything)
  const away = computeActiveCullingSet(45, 0, 50, graph);
  assert.equal(away.activeRoomIds.size, 0);

  // Damage to zero and re-enter: must still be destroyed and non-solid!
  applyPropDamageInData(sb, maxHp);
  const back = computeActiveCullingSet(0, 1, 6, graph);
  assert.ok(back.activeRoomIds.has('hq:atrium'));
  assert.equal(graph.propMap.get('hq-prop-0')!.state, 'destroyed');
  assert.equal(graph.propMap.get('hq-prop-0')!.solid, false);
  assert.equal(graph.propMap.get('hq-prop-0')!.hp, 0);
});

test('shouldNpcBeDormant pauses far or culled-interior NPCs and wakes nearby ones', () => {
  const graph = buildRoomCullingGraph(MOCK_BUILDINGS, flatGround);
  const culling = computeActiveCullingSet(0, 1, 6, graph);

  // Inside active HQ room -> awake
  assert.equal(
    shouldNpcBeDormant(2, 0, 6, 0, 1, 6, 'hq', 'hq:atrium', culling.activeBuildingInteriors, culling.activeRoomIds, true),
    false
  );
  // Inside far culled outpost -> dormant
  assert.equal(
    shouldNpcBeDormant(90, 0, 0, 0, 1, 6, 'outpost', 'outpost:main', culling.activeBuildingInteriors, culling.activeRoomIds, true),
    true
  );
  // Dead NPC -> always dormant
  assert.equal(
    shouldNpcBeDormant(1, 0, 5, 0, 1, 6, 'hq', 'hq:atrium', culling.activeBuildingInteriors, culling.activeRoomIds, false),
    true
  );
});

test('getNpcLodLevel selects full, mid, and far animation detail tiers cleanly', () => {
  assert.equal(getNpcLodLevel(10), 0);
  assert.equal(getNpcLodLevel(21.9), 0);
  assert.equal(getNpcLodLevel(22), 1);
  assert.equal(getNpcLodLevel(38), 1);
  assert.equal(getNpcLodLevel(42), 2);
  assert.equal(getNpcLodLevel(90), 2);
});

test('exterior approach near doorway wakes south lobby without waking deep far rooms', () => {
  const largeBuilding: BuildingCullInput[] = [
    {
      id: 'op-central-complex',
      x: 0,
      z: -12,
      w: 54,
      d: 44,
      floorHeight: 4.8,
      rooms: [
        { id: 'south-lobby', name: 'South Lobby', ox: 0, oz: 15, w: 18, d: 14 },
        { id: 'deep-north', name: 'Deep North', ox: 0, oz: -16, w: 18, d: 12 },
      ],
      interiorProps: [],
    },
  ];
  const graph = buildRoomCullingGraph(largeBuilding, flatGround);
  const res = computeActiveCullingSet(0.4, 0, 20.5, graph);
  assert.ok(res.activeBuildingInteriors.has('op-central-complex'));
  assert.ok(res.activeRoomIds.has('op-central-complex:south-lobby'));
  assert.ok(!res.activeRoomIds.has('op-central-complex:deep-north'));
});

test('pickSameFloorPatrolWaypoint keeps NPCs on same floor and handles fallbacks', () => {
  const waypoints = [
    { x: 1, y: 0.2, z: 1, buildingId: 'op-central-complex' },
    { x: 2, y: 0.4, z: 2, buildingId: 'op-central-complex' },
    { x: 10, y: 0.3, z: 10, buildingId: 'outpost' },
    { x: 3, y: 5.0, z: 3, buildingId: 'op-central-complex' },
  ];

  // When rand returns 0.1 (< 0.85), prefers same-floor HQ waypoints
  const pickedHq = pickSameFloorPatrolWaypoint(waypoints, 0.3, 'op-central-complex', 0.85, () => 0.1);
  assert.ok(pickedHq);
  assert.equal(pickedHq.buildingId, 'op-central-complex');
  assert.ok(Math.abs(pickedHq.y - 0.3) < 1.6);

  // Floor 2 actor only receives Floor 2 waypoint
  const pickedF2 = pickSameFloorPatrolWaypoint(waypoints, 5.1, 'op-central-complex', 0.85, () => 0.9);
  assert.ok(pickedF2);
  assert.equal(pickedF2.y, 5.0);

  // No waypoint on matching floor returns null
  assert.equal(pickSameFloorPatrolWaypoint(waypoints, 15.0), null);
  assert.equal(pickSameFloorPatrolWaypoint([], 0), null);
});
