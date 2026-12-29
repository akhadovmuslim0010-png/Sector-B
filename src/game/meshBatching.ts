import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface StaticBatchOptions {
  /** Subtrees (like culled interiorGroups) that must stay independent from exterior batches */
  excludeRoots?: Set<THREE.Object3D>;
}

function isDescendantOfAny(obj: THREE.Object3D, roots?: Set<THREE.Object3D>): boolean {
  if (!roots || roots.size === 0) return false;
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (roots.has(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Normalize a BufferGeometry into a non-indexed clone with canonical attributes
 * (`position`, `normal`, and optional `uv`) and the baked relative transform applied.
 */
function prepareGeometryForBatch(
  srcGeo: THREE.BufferGeometry,
  relMatrix: THREE.Matrix4,
  includeUv: boolean,
  includeColor: boolean
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  geo.applyMatrix4(relMatrix);

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }

  const vertCount = geo.getAttribute('position').count;
  if (includeUv) {
    const uvAttr = geo.getAttribute('uv');
    if (!uvAttr || uvAttr.count !== vertCount || uvAttr.itemSize !== 2) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2));
    }
  } else if (geo.getAttribute('uv')) {
    geo.deleteAttribute('uv');
  }

  if (includeColor) {
    const colAttr = geo.getAttribute('color');
    if (!colAttr || colAttr.count !== vertCount || colAttr.itemSize < 3) {
      const ones = new Float32Array(vertCount * 3);
      ones.fill(1);
      geo.setAttribute('color', new THREE.BufferAttribute(ones, 3));
    } else if (colAttr.itemSize === 4) {
      const rgb = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        rgb[i * 3] = colAttr.getX(i);
        rgb[i * 3 + 1] = colAttr.getY(i);
        rgb[i * 3 + 2] = colAttr.getZ(i);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    }
  } else if (geo.getAttribute('color')) {
    geo.deleteAttribute('color');
  }

  // Strip mismatched extra attributes (tangent, uv1, etc.) so mergeGeometries never fails
  const attrNames = Object.keys(geo.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const name = attrNames[i];
    if (
      name !== 'position' &&
      name !== 'normal' &&
      !(includeUv && name === 'uv') &&
      !(includeColor && name === 'color')
    ) {
      geo.deleteAttribute(name);
    }
  }

  return geo;
}

/**
 * Collapse static sibling/descendant `THREE.Mesh`es inside `root` that share the same
 * `(material, castShadow, receiveShadow)` signature into single merged `THREE.Mesh` draw calls.
 * Preserves local raycasting, world transforms, and excluded subtrees (e.g. room interior groups).
 */
export function batchStaticGroupMeshes(root: THREE.Group, options?: StaticBatchOptions): number {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
    matrices: THREE.Matrix4[];
    anyUv: boolean;
    anyColor: boolean;
  }

  const buckets = new Map<string, Bucket>();
  const excludeRoots = options?.excludeRoots;

  root.traverse((obj) => {
    if (obj === root) return;
    if (isDescendantOfAny(obj, excludeRoots)) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh || (obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (!mesh.visible || !mesh.geometry || !mesh.material || Array.isArray(mesh.material)) return;

    relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
    if (relMatrix.determinant() <= 1e-6) return;

    const key = `${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        meshes: [],
        matrices: [],
        anyUv: false,
        anyColor: false,
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(mesh);
    bucket.matrices.push(relMatrix.clone());
    if (mesh.geometry.getAttribute('uv')) {
      bucket.anyUv = true;
    }
    if (mesh.geometry.getAttribute('color') && (mesh.material as THREE.MeshStandardMaterial).vertexColors) {
      bucket.anyColor = true;
    }
  });

  let mergedDrawCallsSaved = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared: THREE.BufferGeometry[] = [];
    for (let i = 0; i < bucket.meshes.length; i++) {
      const g = prepareGeometryForBatch(bucket.meshes[i].geometry, bucket.matrices[i], bucket.anyUv, bucket.anyColor);
      if (g) prepared.push(g);
    }

    if (prepared.length < 2) {
      for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
      continue;
    }

    const mergedGeo = mergeGeometries(prepared, false);
    for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
    if (!mergedGeo) continue;

    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = `Batched_${bucket.material.name || 'Static'}`;

    for (let i = 0; i < bucket.meshes.length; i++) {
      const oldMesh = bucket.meshes[i];
      oldMesh.parent?.remove(oldMesh);
    }
    root.add(mergedMesh);
    mergedDrawCallsSaved += bucket.meshes.length - 1;
  }

  return mergedDrawCallsSaved;
}

/**
 * Freeze transform matrix auto-updates on immovable static subtrees after baking
 * their world matrices once, eliminating thousands of redundant matrix multiplies per frame.
 */
export function freezeStaticTree(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false;
  });
}
