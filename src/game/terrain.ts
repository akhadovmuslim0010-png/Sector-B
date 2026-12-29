import * as THREE from 'three';
import { batchStaticGroupMeshes } from './meshBatching';
import { getTerrainHeight, getTerrainNormal, isOnRoad } from './rules';
import type { GameTextureSet } from './textures';
import { ARENA_COLLIDERS, type RectCollider } from './types';
import { applyBoxWorldUVs } from './utils';

interface SharedTerrainMaterials {
  containerBodies: Map<number, THREE.MeshStandardMaterial>;
  containerFrame: THREE.MeshStandardMaterial;
  containerSkirt: THREE.MeshStandardMaterial;
  watchSteel: THREE.MeshStandardMaterial;
  watchWood: THREE.MeshStandardMaterial;
  watchBag: THREE.MeshStandardMaterial;
  watchRoof: THREE.MeshStandardMaterial;
  truckHulls: Map<number, THREE.MeshStandardMaterial>;
  truckCanvases: Map<number, THREE.MeshStandardMaterial>;
  truckChassis: THREE.MeshStandardMaterial;
  truckTire: THREE.MeshStandardMaterial;
  truckGlass: THREE.MeshStandardMaterial;
  truckShadow: THREE.MeshBasicMaterial;
  bunkerWall: THREE.MeshStandardMaterial;
  bunkerCap: THREE.MeshStandardMaterial;
  warehouseConcrete: THREE.MeshStandardMaterial;
  warehouseRoof: THREE.MeshStandardMaterial;
  warehouseDarkBay: THREE.MeshStandardMaterial;
}

const _sharedTerrainMats = new WeakMap<GameTextureSet, SharedTerrainMaterials>();

function getSharedTerrainMaterials(textures: GameTextureSet): SharedTerrainMaterials {
  const existing = _sharedTerrainMats.get(textures);
  if (existing) return existing;
  const mats: SharedTerrainMaterials = {
    containerBodies: new Map(),
    containerFrame: new THREE.MeshStandardMaterial({
      color: 0x26282a,
      roughness: 0.58,
      metalness: 0.72,
    }),
    containerSkirt: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteDarkMap,
      roughness: 0.96,
    }),
    watchSteel: new THREE.MeshStandardMaterial({
      color: 0x3a3d3f,
      roughness: 0.56,
      metalness: 0.72,
    }),
    watchWood: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.14,
      roughnessMap: textures.woodRough,
      roughness: 1.0,
    }),
    watchBag: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.sandbagMap,
      bumpMap: textures.sandbagBump,
      bumpScale: 0.12,
      roughnessMap: textures.sandbagRough,
      roughness: 1.0,
    }),
    watchRoof: new THREE.MeshStandardMaterial({
      color: 0x4b5146,
      bumpMap: textures.rustCarBump,
      bumpScale: 0.06,
      roughnessMap: textures.rustCarRough,
      roughness: 0.84,
      metalness: 0.42,
    }),
    truckHulls: new Map(),
    truckCanvases: new Map(),
    truckChassis: new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.85, metalness: 0.5 }),
    truckTire: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.95, metalness: 0.03 }),
    truckGlass: new THREE.MeshStandardMaterial({
      color: 0x1e2c36,
      roughness: 0.18,
      metalness: 0.72,
    }),
    truckShadow: new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
    bunkerWall: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.2,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.03,
    }),
    bunkerCap: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.sandbagMap,
      bumpMap: textures.sandbagBump,
      bumpScale: 0.1,
      roughnessMap: textures.sandbagRough,
      roughness: 1.0,
    }),
    warehouseConcrete: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.2,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.05,
    }),
    warehouseRoof: new THREE.MeshStandardMaterial({
      color: 0x3b3e42,
      bumpMap: textures.rustCarBump,
      bumpScale: 0.1,
      roughnessMap: textures.rustCarRough,
      roughness: 0.82,
      metalness: 0.58,
    }),
    warehouseDarkBay: new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.95 }),
  };
  _sharedTerrainMats.set(textures, mats);
  return mats;
}


/**
 * 920m x 920m real-relief heightfield terrain mesh (500m x 500m playable zone + outer mountain ring).
 * Combines real scanned earth/gravel/grass PBR textures with photo-derived bump/roughness maps
 * and smooth vertex-color biome splatting (meadow, ochre dirt, cliff strata, scorched town, ridge rock).
 */
export function createTerrainMesh(
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Mesh {
  const size = 920;
  const segs = 136;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const cEarth = new THREE.Color(0xd2bc9a); // warm arid earth multiplier (bright so photo albedo stays natural!)
  const cGrass = new THREE.Color(0xa6a882); // dry Mediterranean olive-grass
  const cRock = new THREE.Color(0x9b9288); // weathered limestone/slate cliff strata
  const cDust = new THREE.Color(0xb6a48e); // dusty gravel shoulder
  const cTown = new THREE.Color(0x8e8378); // scorched concrete dust in Sector B town
  const cPeak = new THREE.Color(0xbfa98f); // sunlit high mountain rock

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const n = getTerrainNormal(x, z);
    const slope = 1 - n.ny; // 0 = flat, >0.22 = steep cliff/ridge

    // Subtle macro tonal variation so 500m never looks uniform or tiled
    const macro = Math.sin(x * 0.023 + z * 0.017) * Math.cos(x * 0.015 - z * 0.027);
    const grassPatch = Math.max(0, Math.min(1, (macro + 0.35) * 0.9)) * Math.max(0, 1 - slope * 4.2);

    c.copy(cEarth).lerp(cGrass, grassPatch * 0.55);

    // Town avenue rubble/ash darkening
    const townDist = Math.hypot(x / 46, z / 52);
    if (townDist < 1.25) {
      const tw = Math.max(0, 1 - townDist / 1.25);
      c.lerp(cTown, tw * 0.72);
    }

    // Highway dusty gravel shoulder
    if (Math.abs(x) < 15 && Math.abs(z) < 238) {
      const sh = Math.max(0, 1 - Math.abs(x - 0) / 15);
      c.lerp(cDust, sh * 0.45);
    }

    // Exposed rock strata on steeper slopes & outer mountain ridges
    const rockAmt = Math.max(0, Math.min(1, (slope - 0.14) * 3.8));
    c.lerp(cRock, rockAmt * 0.85);

    // High altitude sunlit mountain cap
    if (y > 20) {
      const altT = Math.max(0, Math.min(1, (y - 20) / 48));
      c.lerp(cPeak, altT * 0.48);
    }

    // Subtle ambient shading variation using slope noise
    const micro = 0.9 + 0.12 * Math.sin(x * 0.11 + z * 0.08);
    colors[i * 3] = Math.min(1, c.r * micro);
    colors[i * 3 + 1] = Math.min(1, c.g * micro);
    colors[i * 3 + 2] = Math.min(1, c.b * micro);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // High-frequency crisp procedural earth tiling across 920m (~10m per tile)
  textures.terrainMap.repeat.set(92, 92);
  textures.terrainBump.repeat.set(92, 92);
  textures.terrainRough.repeat.set(92, 92);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.terrainMap,
    bumpMap: textures.terrainBump,
    bumpScale: 0.56,
    roughnessMap: textures.terrainRough,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.34,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'OperationalTerrain500m';
  mesh.receiveShadow = !isSoftwareGl;
  return mesh;
}

/**
 * Build a road ribbon mesh hugging getTerrainHeight(x, z) along a straight axis-aligned segment.
 */
function buildRoadStrip(opts: {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;
  segments: number;
  mat: THREE.Material;
  yOffset?: number;
  isSoftwareGl: boolean;
  tileLength?: number;
}): THREE.Mesh {
  const { x0, z0, x1, z1, width, segments, mat, yOffset = 0.06, isSoftwareGl, tileLength = 10 } = opts;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const totalLen = Math.hypot(dx, dz);
  const dirX = dx / totalLen;
  const dirZ = dz / totalLen;
  // For right-handed Y-up: right = normalize(forward x up) = (-dirZ, dirX)
  const rightX = -dirZ;
  const rightZ = dirX;
  const hw = width * 0.5;

  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const cx = x0 + dx * t;
    const cz = z0 + dz * t;
    const lx = cx - rightX * hw;
    const lz = cz - rightZ * hw;
    const rx = cx + rightX * hw;
    const rz = cz + rightZ * hw;

    // Slight crown at center of road, edges blend tightly to terrain
    const yl = getTerrainHeight(lx, lz) + yOffset;
    const yc = getTerrainHeight(cx, cz) + yOffset + 0.04;
    const yr = getTerrainHeight(rx, rz) + yOffset;

    verts.push(lx, yl, lz, cx, yc, cz, rx, yr, rz);
    const vCoord = (t * totalLen) / tileLength;
    uvs.push(0, vCoord, 0.5 * (width / 10), vCoord, width / 10, vCoord);

    if (i < segments) {
      const base = i * 3;
      // Upward-facing (+Y) CCW winding
      indices.push(base, base + 1, base + 3, base + 1, base + 4, base + 3);
      indices.push(base + 1, base + 2, base + 4, base + 2, base + 5, base + 4);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = !isSoftwareGl;
  return mesh;
}

/**
 * Build contoured asphalt highway network, cross-roads, warehouse pad, town sidewalks, and faded lane markings.
 */
export function createHighwayNetwork(
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'OperationalRoadNetwork';

  textures.asphaltMap.repeat.set(1, 1);
  textures.asphaltBump.repeat.set(1, 1);
  textures.asphaltRough.repeat.set(1, 1);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.32,
    roughnessMap: textures.asphaltRough,
    roughness: 1.0,
    metalness: 0.05,
    envMapIntensity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // 1. Main N-S paved operational highway (476m length!)
  group.add(
    buildRoadStrip({
      x0: 0,
      z0: -238,
      x1: 0,
      z1: 238,
      width: 19.0,
      segments: 112,
      mat: asphaltMat,
      yOffset: 0.05,
      isSoftwareGl,
      tileLength: 9.0,
    })
  );

  // 2. West cross-road spur to FOB
  group.add(
    buildRoadStrip({
      x0: -8,
      z0: -18,
      x1: -124,
      z1: -18,
      width: 8.4,
      segments: 42,
      mat: asphaltMat,
      yOffset: 0.06,
      isSoftwareGl,
      tileLength: 8.0,
    })
  );

  // 3. East cross-road spur climbing toward Hilltop Radar Outpost
  group.add(
    buildRoadStrip({
      x0: 8,
      z0: -22,
      x1: 118,
      z1: -22,
      width: 8.4,
      segments: 42,
      mat: asphaltMat,
      yOffset: 0.06,
      isSoftwareGl,
      tileLength: 8.0,
    })
  );

  // 4. North Industrial Warehouse paved concrete yard apron
  const padGeo = new THREE.PlaneGeometry(92, 48, 12, 8);
  padGeo.rotateX(-Math.PI * 0.5);
  const padPos = padGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < padPos.count; i++) {
    const wx = padPos.getX(i);
    const wz = padPos.getZ(i) - 110;
    padPos.setY(i, getTerrainHeight(wx, wz) + 0.05);
  }
  padGeo.computeVertexNormals();
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteDarkMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.22,
    roughnessMap: textures.concreteRough,
    roughness: 1.0,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const padUv = padGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < padUv.count; i++) {
    padUv.setXY(i, padUv.getX(i) * 14, padUv.getY(i) * 7);
  }
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, 0, -110);
  padMesh.receiveShadow = !isSoftwareGl;
  group.add(padMesh);

  // 5. Faded weathered yellow/white highway center dashed markings (InstancedMesh)
  const dashCount = 48;
  const dashGeo = new THREE.PlaneGeometry(0.24, 3.6);
  dashGeo.rotateX(-Math.PI * 0.5);
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xc2ab74,
    roughness: 0.92,
    metalness: 0.02,
    transparent: true,
    opacity: 0.58,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const dummy = new THREE.Object3D();
  let di = 0;
  for (let z = -225; z <= 225 && di < dashCount; z += 9.5) {
    const y0 = getTerrainHeight(0, z - 1.5);
    const y1 = getTerrainHeight(0, z + 1.5);
    dummy.position.set(0, (y0 + y1) * 0.5 + 0.13, z);
    dummy.rotation.set(Math.atan2(y1 - y0, 3.0), 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashes.setMatrixAt(di++, dummy.matrix);
  }
  dashes.count = di;
  dashes.instanceMatrix.needsUpdate = true;
  dashes.computeBoundingSphere();
  group.add(dashes);

  // 6. Central Sector B raised concrete sidewalks with curbs (world-scale UVs)
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.2,
    roughnessMap: textures.concreteRough,
    roughness: 1.0,
    metalness: 0.03,
    envMapIntensity: 0.3,
  });
  for (const side of [-1, 1]) {
    const swGeo = new THREE.BoxGeometry(4.4, 0.28, 78);
    applyBoxWorldUVs(swGeo, 4.5);
    const sw = new THREE.Mesh(swGeo, sidewalkMat);
    sw.position.set(side * 11.7, 0.14, -1.5);
    sw.receiveShadow = !isSoftwareGl;
    group.add(sw);
  }

  return group;
}

/**
 * Realistic corrugated steel ISO shipping container seated solidly on terrain.
 */
export function createShippingContainer(
  c: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(c.x, c.z);
  g.position.set(c.x, baseY, c.z);
  if (c.rotY) g.rotation.y = c.rotY;

  const palette =
    c.variant === 'rust'
      ? 0x7a3b2a
      : c.variant === 'slate'
        ? 0x3b4852
        : c.variant === 'desert'
          ? 0x9b8662
          : 0x45503a; // olive military default

  const shared = getSharedTerrainMaterials(textures);
  let bodyMat = shared.containerBodies.get(palette);
  if (!bodyMat) {
    bodyMat = new THREE.MeshStandardMaterial({
      color: palette,
      map: textures.rustCarMap,
      bumpMap: textures.rustCarBump,
      bumpScale: 0.075,
      roughnessMap: textures.rustCarRough,
      roughness: 0.9,
      metalness: 0.42,
      envMapIntensity: 0.45,
    });
    shared.containerBodies.set(palette, bodyMat);
  }
  const frameMat = shared.containerFrame;

  // Main container box with world-scale UVs
  const bodyGeo = new THREE.BoxGeometry(c.w, c.h, c.d);
  applyBoxWorldUVs(bodyGeo, 3.0);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = c.h * 0.5;
  body.castShadow = !isSoftwareGl;
  body.receiveShadow = !isSoftwareGl;
  g.add(body);

  // Corrugation ribs along long axis
  const alongX = c.w >= c.d;
  const len = alongX ? c.w : c.d;
  const wide = alongX ? c.d : c.w;
  const ribCount = Math.max(6, Math.floor(len / 0.55));
  const ribGeo = alongX
    ? new THREE.BoxGeometry(0.14, c.h - 0.24, wide + 0.08)
    : new THREE.BoxGeometry(wide + 0.08, c.h - 0.24, 0.14);
  for (let i = 0; i < ribCount; i++) {
    const pos = -len * 0.46 + (i / (ribCount - 1)) * len * 0.92;
    const rib = new THREE.Mesh(ribGeo, bodyMat);
    if (alongX) rib.position.set(pos, c.h * 0.5, 0);
    else rib.position.set(0, c.h * 0.5, pos);
    g.add(rib);
  }

  // Heavy steel end lock bars
  for (const s of [-0.3, 0.3]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, c.h - 0.3, 6), frameMat);
    if (alongX) bar.position.set(len * 0.5 + 0.04, c.h * 0.5, s * wide);
    else bar.position.set(s * wide, c.h * 0.5, len * 0.5 + 0.04);
    g.add(bar);
  }

  // Concrete leveling foundation pad extending below slope so container never floats
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.1, 1.8, c.d + 0.1), shared.containerSkirt);
  skirt.position.y = -0.89;
  g.add(skirt);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Multi-part military steel truss observation watchtower with sandbag parapet & corrugated roof.
 */
export function createWatchtower(
  c: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(c.x, c.z);
  g.position.set(c.x, baseY, c.z);

  const shared = getSharedTerrainMaterials(textures);
  const steelMat = shared.watchSteel;
  const woodMat = shared.watchWood;
  const bagMat = shared.watchBag;
  const roofMat = shared.watchRoof;

  const deckH = Math.max(5.0, c.h - 3.2);
  const hw = c.w * 0.44;
  const hd = c.d * 0.44;
  const legGeo = new THREE.BoxGeometry(0.22, deckH + 4.4, 0.22);

  // 4 corner steel support legs (extending 1.6m into ground for slope stability)
  const corners: Array<[number, number]> = [
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
  ];
  for (const [cx, cz] of corners) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(cx, (deckH + 4.4) * 0.5 - 1.6, cz);
    leg.castShadow = !isSoftwareGl;
    g.add(leg);
  }

  // Horizontal steel cross beams
  for (const by of [deckH * 0.35, deckH * 0.68, deckH]) {
    const bx = new THREE.Mesh(new THREE.BoxGeometry(c.w * 0.92, 0.16, 0.16), steelMat);
    bx.position.set(0, by, hd);
    g.add(bx);
    const bx2 = bx.clone();
    bx2.position.z = -hd;
    g.add(bx2);
    const bz = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, c.d * 0.92), steelMat);
    bz.position.set(hw, by, 0);
    g.add(bz);
    const bz2 = bz.clone();
    bz2.position.x = -hw;
    g.add(bz2);
  }

  // Timber observation deck floor
  const deck = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.5, 0.28, c.d + 0.5), woodMat);
  deck.position.y = deckH;
  deck.castShadow = !isSoftwareGl;
  deck.receiveShadow = !isSoftwareGl;
  g.add(deck);

  // Sandbag parapet waist walls around all 4 sides
  const paraH = 1.08;
  const pF = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.35, paraH, 0.36), bagMat);
  pF.position.set(0, deckH + paraH * 0.5, hd + 0.08);
  g.add(pF);
  const pB = pF.clone();
  pB.position.z = -hd - 0.08;
  g.add(pB);
  const pL = new THREE.Mesh(new THREE.BoxGeometry(0.36, paraH, c.d + 0.35), bagMat);
  pL.position.set(-hw - 0.08, deckH + paraH * 0.5, 0);
  g.add(pL);
  const pR = pL.clone();
  pR.position.x = hw + 0.08;
  g.add(pR);

  // Corrugated steel roof slab slightly pitched
  const roof = new THREE.Mesh(new THREE.BoxGeometry(c.w + 1.15, 0.18, c.d + 1.15), roofMat);
  roof.position.y = deckH + 2.9;
  roof.rotation.x = 0.06;
  roof.castShadow = !isSoftwareGl;
  g.add(roof);

  // Ladder rungs on south face
  const rungGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.56, 6);
  rungGeo.rotateZ(Math.PI * 0.5);
  for (let y = 0.5; y < deckH; y += 0.45) {
    const r = new THREE.Mesh(rungGeo, steelMat);
    r.position.set(0, y, hd + 0.18);
    g.add(r);
  }

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Heavy 6x6 tactical armored cargo truck (MRAP / Ural-style) with canvas canopy and lugged wheels.
 */
export function createArmoredTruck(
  c: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(c.x, c.z);
  g.position.set(c.x, baseY, c.z);
  g.rotation.y = c.rotY ?? 0;

  const shared = getSharedTerrainMaterials(textures);
  const hullColor = c.variant === 'desert' ? 0x9b8662 : 0x4b533e;
  let hullMat = shared.truckHulls.get(hullColor);
  if (!hullMat) {
    hullMat = new THREE.MeshStandardMaterial({
      color: hullColor,
      bumpMap: textures.rustCarBump,
      bumpScale: 0.055,
      roughnessMap: textures.rustCarRough,
      roughness: 0.78,
      metalness: 0.34,
      envMapIntensity: 0.45,
    });
    shared.truckHulls.set(hullColor, hullMat);
  }
  const canvasColor = c.variant === 'desert' ? 0x867454 : 0x3f4335;
  let canvasMat = shared.truckCanvases.get(canvasColor);
  if (!canvasMat) {
    canvasMat = new THREE.MeshStandardMaterial({
      color: canvasColor,
      map: textures.sandbagMap,
      bumpMap: textures.sandbagBump,
      bumpScale: 0.08,
      roughnessMap: textures.sandbagRough,
      roughness: 1.0,
      metalness: 0.02,
    });
    shared.truckCanvases.set(canvasColor, canvasMat);
  }
  const chassisMat = shared.truckChassis;
  const tireMat = shared.truckTire;
  const glassMat = shared.truckGlass;

  // Heavy steel chassis frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.55, 6.8), chassisMat);
  chassis.position.set(0, 0.88, 0);
  chassis.castShadow = !isSoftwareGl;
  g.add(chassis);

  // Armored engine hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 1.85), hullMat);
  hood.position.set(0, 1.56, 2.38);
  hood.castShadow = !isSoftwareGl;
  g.add(hood);

  // Steel armored cab
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.65, 1.65), hullMat);
  cab.position.set(0, 1.98, 0.88);
  cab.castShadow = !isSoftwareGl;
  g.add(cab);

  // Slit ballistic windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.58, 0.12), glassMat);
  windshield.position.set(0, 2.3, 1.72);
  g.add(windshield);

  // Cargo bed floor & steel sideboards
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.82, 3.85), hullMat);
  bed.position.set(0, 1.52, -1.68);
  bed.castShadow = !isSoftwareGl;
  g.add(bed);

  // Curved canvas troop canopy roof
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(1.24, 1.24, 3.78, 12, 1, false, 0, Math.PI),
    canvasMat
  );
  canopy.rotation.z = Math.PI * 0.5;
  canopy.rotation.y = Math.PI * 0.5;
  canopy.position.set(0, 1.9, -1.68);
  canopy.scale.set(1.0, 0.96, 1.0);
  canopy.castShadow = !isSoftwareGl;
  g.add(canopy);

  // 6 heavy off-road tires
  const wGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.36, 14);
  wGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10);
  hubGeo.rotateZ(Math.PI * 0.5);
  for (const wz of [2.25, -0.85, -2.2]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(wGeo, tireMat);
      wheel.position.set(side * 1.18, 0.56, wz);
      g.add(wheel);
      const hub = new THREE.Mesh(hubGeo, hullMat);
      hub.position.set(side * 1.18, 0.56, wz);
      g.add(hub);
    }
  }

  // Contact shadow disc
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 8.2),
    shared.truckShadow
  );
  sh.rotation.x = -Math.PI * 0.5;
  sh.position.y = 0.04;
  g.add(sh);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Reinforced military Hesco gabion earth bastion / concrete blast wall with slope foundation skirt.
 */
export function createBunkerWall(
  c: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(c.x, c.z);
  g.position.set(c.x, baseY, c.z);

  const geo = new THREE.BoxGeometry(c.w, c.h + 2.2, c.d);
  applyBoxWorldUVs(geo, 3.2);
  const shared = getSharedTerrainMaterials(textures);
  const wall = new THREE.Mesh(geo, shared.bunkerWall);
  wall.position.y = (c.h - 2.2) * 0.5;
  wall.castShadow = !isSoftwareGl;
  wall.receiveShadow = !isSoftwareGl;
  g.add(wall);

  // Earth/sandbag top crown along blast wall
  const cap = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.16, 0.34, c.d + 0.16), shared.bunkerCap);
  cap.position.y = c.h + 0.14;
  g.add(cap);

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Large multi-bay war-damaged industrial warehouse with steel frame, concrete walls, and corrugated roof.
 */
export function createWarehouse(
  c: RectCollider,
  textures: GameTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(c.x, c.z);
  g.position.set(c.x, baseY, c.z);

  const wallGeo = new THREE.BoxGeometry(c.w, c.h + 2.8, c.d);
  applyBoxWorldUVs(wallGeo, 4.4);
  const shared = getSharedTerrainMaterials(textures);
  const concreteMat = shared.warehouseConcrete;
  const roofMat = shared.warehouseRoof;
  const darkBayMat = shared.warehouseDarkBay;

  const body = new THREE.Mesh(wallGeo, concreteMat);
  body.position.y = (c.h - 2.8) * 0.5;
  body.castShadow = !isSoftwareGl;
  body.receiveShadow = !isSoftwareGl;
  g.add(body);

  // Dark recessed industrial roller bay doors along front/south face
  const bayGeo = new THREE.BoxGeometry(4.6, 4.8, 0.32);
  for (const bx of [-c.w * 0.28, c.w * 0.28]) {
    const bay = new THREE.Mesh(bayGeo, darkBayMat);
    bay.position.set(bx, 2.4, c.d * 0.5 + 0.06);
    g.add(bay);
  }

  // Corrugated steel roof overhang
  const roof = new THREE.Mesh(new THREE.BoxGeometry(c.w + 1.2, 0.48, c.d + 1.2), roofMat);
  roof.position.y = c.h + 0.2;
  roof.castShadow = !isSoftwareGl;
  g.add(roof);

  // Industrial roof vents
  for (let i = -1; i <= 1; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), roofMat);
    vent.position.set(i * c.w * 0.28, c.h + 0.85, 0);
    g.add(vent);
  }

  batchStaticGroupMeshes(g);
  return g;
}

/**
 * Tall 36m steel lattice communications/radar tower crowning the East Hilltop ridge
 * so players always have a crisp real-world horizon landmark across 500m!
 */
export function createCommsMastLandmark(
  x: number,
  z: number,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(x, z);
  g.position.set(x, baseY, z);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x4b4f54,
    roughness: 0.5,
    metalness: 0.78,
  });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3b28 });

  const H = 36;
  const legGeo = new THREE.BoxGeometry(0.28, H, 0.28);
  const corners: Array<[number, number]> = [
    [-2.0, -2.0],
    [2.0, -2.0],
    [-2.0, 2.0],
    [2.0, 2.0],
  ];
  for (const [cx, cz] of corners) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(cx * 0.65, H * 0.5 - 1.0, cz * 0.65);
    leg.rotation.z = cx > 0 ? 0.055 : -0.055;
    leg.rotation.x = cz > 0 ? -0.055 : 0.055;
    leg.castShadow = !isSoftwareGl;
    g.add(leg);
  }

  for (let y = 5; y <= H - 4; y += 5) {
    const span = 2.8 * (1 - (y / H) * 0.62);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, span), steelMat);
    ring.position.y = y;
    g.add(ring);
  }

  // Radar dish + aviation warning beacon
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshStandardMaterial({ color: 0xc2beb6, roughness: 0.62, metalness: 0.3, side: THREE.DoubleSide })
  );
  dish.position.set(1.4, H - 10, 1.0);
  dish.rotation.set(Math.PI * 0.48, 0.6, 0);
  g.add(dish);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 7, 8), steelMat);
  mast.position.y = H + 2.5;
  g.add(mast);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), redMat);
  beacon.position.y = H + 6.1;
  g.add(beacon);

  batchStaticGroupMeshes(g);
  return g;
}

function isNearAnyCollider(x: number, z: number, pad: number): boolean {
  for (let i = 0; i < ARENA_COLLIDERS.length; i++) {
    const c = ARENA_COLLIDERS[i];
    if (
      Math.abs(x - c.x) <= c.w * 0.5 + pad &&
      Math.abs(z - c.z) <= c.d * 0.5 + pad
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Instanced real-world environmental scatter across 500m x 500m:
 * roadside utility poles (ground rocks removed for higher FPS).
 */
export function createEnvironmentInstances(
  textures: GameTextureSet,
  _isSoftwareGl: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'EnvironmentScatter500m';

  // Trees & bushes are rendered exclusively via 6 real GLB tree species + 2 GLB bush models
  // (instanced in deltaForceMap.ts) for crisp silhouettes and zero primitive cone geometry.

  // 4. Roadside steel utility poles guiding the eye down the 500m highway (batched into 1 draw call)
  const polesGroup = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x5c5750,
    map: textures.rustCarMap,
    bumpMap: textures.rustCarBump,
    bumpScale: 0.06,
    roughnessMap: textures.rustCarRough,
    roughness: 0.88,
    metalness: 0.34,
  });
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 8.8, 6);
  const armGeo = new THREE.BoxGeometry(2.4, 0.14, 0.14);
  const poleZ = [-190, -148, -108, -68, 42, 82, 122, 165, 205];
  for (const z of poleZ) {
    const x = 10.6;
    const y = getTerrainHeight(x, z);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, y + 4.1, z);
    polesGroup.add(pole);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(x, y + 8.1, z);
    polesGroup.add(arm);
  }
  batchStaticGroupMeshes(polesGroup);
  group.add(polesGroup);

  return group;
}
