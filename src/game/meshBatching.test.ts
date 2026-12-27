import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchStaticGroupMeshes } from './meshBatching';

test('batchStaticGroupMeshes merges same-material meshes and respects excluded subtrees', () => {
  const root = new THREE.Group();
  root.position.set(10, 2, -5);

  const matA = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const matB = new THREE.MeshStandardMaterial({ color: 0x334455 });

  // 4 boxes sharing matA across nested transforms
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matA);
    m.position.set(i * 2, 0.5, 0);
    m.castShadow = true;
    root.add(m);
  }

  // 2 mixed indexed/non-indexed meshes sharing matB
  const boxB = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), matB);
  boxB.position.set(0, 1.5, 3);
  const nonIdxGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  nonIdxGeo.deleteAttribute('uv');
  const boxB2 = new THREE.Mesh(nonIdxGeo, matB);
  boxB2.position.set(2, 1.5, 3);
  root.add(boxB, boxB2);

  // Excluded subtree (e.g. room interior group) must remain untouched
  const interior = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const im = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matA);
    im.position.set(i, 0, -2);
    interior.add(im);
  }
  root.add(interior);

  const saved = batchStaticGroupMeshes(root, { excludeRoots: new Set([interior]) });
  assert.equal(saved, 4); // (4 - 1) + (2 - 1) = 4 draw calls eliminated

  let topLevelMeshes = 0;
  for (const ch of root.children) {
    if ((ch as THREE.Mesh).isMesh) topLevelMeshes++;
  }
  assert.equal(topLevelMeshes, 2);
  assert.equal(interior.children.length, 3);

  // Bounding box of batched meshes still spans original world bounds accurately
  const boxAfter = new THREE.Box3().setFromObject(root);
  assert.ok(boxAfter.min.x <= 9.6 && boxAfter.max.x >= 16.4);
  assert.ok(boxAfter.max.y >= 3.9);
});
