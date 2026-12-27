import type * as THREE from 'three';

/**
 * Deterministic fast PRNG (Mulberry32) shared across procedural textures, terrain, and cosmetics.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Triplanar box-space UV projection so concrete, steel, and wood textures never stretch
 * on resized building facades, barriers, containers, or chassis boxes.
 */
export function applyBoxWorldUVs(geo: THREE.BufferGeometry, tileSize = 4.2): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!pos || !norm || !uv) return;

  const invTile = 1 / Math.max(0.01, tileSize);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny > nx && ny > nz) {
      uv.setXY(i, x * invTile, z * invTile);
    } else if (nx > nz) {
      uv.setXY(i, z * invTile, y * invTile);
    } else {
      uv.setXY(i, x * invTile, y * invTile);
    }
  }
  uv.needsUpdate = true;
}
