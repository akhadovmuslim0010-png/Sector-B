import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { batchStaticGroupMeshes } from './meshBatching';
import { getTerrainHeight } from './rules';
import { OBJECTIVE_B, PUDDLE_ZONES } from './types';
import type { GameTextureSet } from './textures';

/**
 * Post-processing helper pass that clears only the depth buffer on the active
 * render target before rendering the isolated first-person viewmodel scene.
 */
export class ClearDepthPass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
  }
}

/**
 * Build a custom HDR PMREM environment matching our sunlit smoky canyon so puddles,
 * armor bevels, car wrecks, visors, and metal finishes reflect golden sky & firelight.
 */
export function buildAtmosphericEnvTarget(
  renderer: THREE.WebGLRenderer,
  sunDir: THREE.Vector3
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const envGeo = new THREE.SphereGeometry(24, 24, 14);
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      uniform vec3 uSunDir;
      void main() {
        vec3 d = normalize(vPos);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 ground = vec3(0.08, 0.065, 0.05);
        vec3 horiz = vec3(0.85, 0.58, 0.34);
        vec3 zenith = vec3(0.14, 0.22, 0.36);
        vec3 col = d.y < 0.0 ? mix(horiz * 0.42, ground, smoothstep(0.0, -0.5, d.y))
                             : mix(horiz, zenith, smoothstep(0.0, 0.72, h));
        float s = max(dot(d, uSunDir), 0.0);
        col += vec3(3.2, 2.3, 1.4) * pow(s, 42.0);
        float fireL = pow(max(dot(d, normalize(vec3(-0.85, -0.05, 0.1))), 0.0), 8.0);
        float fireR = pow(max(dot(d, normalize(vec3(0.75, -0.05, -0.4))), 0.0), 8.0);
        col += vec3(1.15, 0.42, 0.12) * (fireL + fireR) * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envSky = new THREE.Mesh(envGeo, envMat);
  envScene.add(envSky);

  const envRT = pmrem.fromScene(envScene, 0.03);
  envGeo.dispose();
  envMat.dispose();
  pmrem.dispose();
  return envRT;
}

export interface WorldBackdropResult {
  group: THREE.Group;
  puddleMat: THREE.ShaderMaterial;
  beamMat: THREE.ShaderMaterial;
  beamGroup: THREE.Group;
}

/**
 * Build batched static street atmosphere & battlefield backdrop details:
 * - Ground-contact curb AO strips
 * - Objective B tactical ring decal
 * - Animated Fresnel puddle decals (batched into 1 draw call)
 * - Volumetric canyon sun shafts (batched into 1 draw call, toggleable on LOW)
 * - Solar corona sprites
 * - Instanced concrete rubble scatter
 * - Batched overhead cables, bent street lamp poles & distant ridge radar bases
 */
export function buildWorldBackdrop(
  textures: GameTextureSet,
  sunDir: THREE.Vector3
): WorldBackdropResult {
  const group = new THREE.Group();
  group.name = 'WorldAtmosphereBackdrop';

  // 1. Ground-contact Ambient Occlusion darkening strips along both curbs
  const aoStripMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.x, 1.9);
        gl_FragColor = vec4(0.05, 0.04, 0.03, fade * 0.52);
      }
    `,
  });
  const aoGroup = new THREE.Group();
  const aoL = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 110), aoStripMat);
  aoL.rotation.x = -Math.PI * 0.5;
  aoL.position.set(-8.2, 0.022, -4);
  aoGroup.add(aoL);
  const aoR = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 110), aoStripMat);
  aoR.rotation.x = -Math.PI * 0.5;
  aoR.rotation.z = Math.PI;
  aoR.position.set(8.2, 0.022, -4);
  aoGroup.add(aoR);
  batchStaticGroupMeshes(aoGroup);
  group.add(aoGroup);

  // 2. Objective Point B tactical zone decal
  const ringGeo = new THREE.RingGeometry(OBJECTIVE_B.radius - 0.18, OBJECTIVE_B.radius, 48);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x7cb8e8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const objRing = new THREE.Mesh(ringGeo, ringMat);
  objRing.position.set(OBJECTIVE_B.x, 0.03, OBJECTIVE_B.z);
  group.add(objRing);

  // 3. Fresnel wet puddles batched into a single draw call (tier-scaled: 2=realtime, 1=static, 0=off)
  const puddleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uAlphaMap: { value: textures.puddleMap },
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uReflectMode: { value: 2.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform sampler2D uAlphaMap;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uReflectMode;

      void main() {
        float mask = texture2D(uAlphaMap, vUv).r;
        float edgeFade = smoothstep(0.08, 0.88, mask);
        if (edgeFade < 0.01) discard;

        if (uReflectMode < 0.5) {
          gl_FragColor = vec4(vec3(0.082, 0.074, 0.064), edgeFade * 0.44);
          return;
        }

        vec3 N = vec3(0.0, 1.0, 0.0);
        if (uReflectMode > 1.5) {
          vec2 p = vWorldPos.xz;
          float r1 = sin(dot(p, vec2(4.2, 2.7)) + uTime * 1.45);
          float r2 = cos(dot(p, vec2(-3.1, 5.4)) - uTime * 1.15);
          float r3 = sin(dot(p, vec2(8.7, -6.3)) + uTime * 1.9);
          N = normalize(vec3((r1 + r3 * 0.4) * 0.006, 1.0, (r2 - r3 * 0.4) * 0.006));
        }

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        float NdotV = max(dot(N, V), 0.0);
        float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 3.8);

        float h = clamp(R.y, 0.0, 1.0);
        vec3 reflSky = mix(vec3(0.76, 0.56, 0.36), vec3(0.18, 0.27, 0.42), smoothstep(0.0, 0.5, h));
        float sunRefl = pow(max(dot(R, uSunDir), 0.0), 40.0);
        reflSky += vec3(1.9, 1.32, 0.72) * sunRefl;

        if (uReflectMode > 1.5) {
          float canyon = smoothstep(0.32, 0.88, abs(R.x)) * (1.0 - smoothstep(0.15, 0.55, h));
          reflSky = mix(reflSky, vec3(0.12, 0.11, 0.10), canyon * 0.52);

          float fireGlow = pow(max(dot(R, normalize(vec3(-0.6, 0.14, -0.78))), 0.0), 10.0)
                         * (0.8 + 0.2 * sin(uTime * 8.5 + vWorldPos.z));
          reflSky += vec3(1.0, 0.44, 0.12) * fireGlow * 0.36;
        }

        vec3 deepWater = vec3(0.075, 0.068, 0.06);
        vec3 col = mix(deepWater, reflSky, fresnel);
        float alpha = edgeFade * (0.48 + fresnel * 0.44);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const puddleGroup = new THREE.Group();
  for (const pZone of PUDDLE_ZONES) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(pZone.sx, pZone.sz), puddleMat);
    p.rotation.x = -Math.PI * 0.5;
    p.rotation.z = pZone.rot;
    p.position.set(pZone.x, getTerrainHeight(pZone.x, pZone.z) + 0.118, pZone.z);
    puddleGroup.add(p);
  }
  batchStaticGroupMeshes(puddleGroup);
  group.add(puddleGroup);

  // 4. Animated volumetric golden god-ray sunbeams batched into 1 toggleable mesh
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xffc97d) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      uniform vec3 uColor;
      uniform float uTime;
      void main() {
        float edgeX = sin(vUv.x * 3.14159);
        float fadeY = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float viewFade = pow(abs(dot(vNormalW, vViewDirW)), 0.75);
        float shafts = 0.72 + 0.28 * sin(vUv.x * 16.0 - uTime * 0.35 + sin(vUv.y * 5.0 + uTime * 0.25));
        float alpha = pow(edgeX, 2.3) * fadeY * viewFade * shafts * 0.105;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const beamGroup = new THREE.Group();
  const beams: Array<[number, number, number, number, number]> = [
    [-3.4, 9.6, 8.5, 9.5, 23],
    [-2.8, 10.2, -5.0, 12.0, 25],
    [-3.6, 10.8, -20.0, 12.5, 27],
    [-3.2, 9.6, -34.0, 13.5, 27],
  ];
  for (const [bx, by, bz, bw, bh] of beams) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), beamMat);
    ray.position.set(bx, by, bz);
    ray.rotation.set(0.14, 0.2, -0.26);
    beamGroup.add(ray);
  }
  batchStaticGroupMeshes(beamGroup);
  group.add(beamGroup);

  // 5. Solar corona sprites anchored behind the northern mountain ridge pass
  const sunCoreMat = new THREE.SpriteMaterial({
    map: textures.emberMap,
    color: new THREE.Color(1.0, 0.72, 0.36),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sunHalo = new THREE.Sprite(sunCoreMat);
  sunHalo.position.copy(sunDir).multiplyScalar(645);
  sunHalo.scale.set(96, 96, 1);
  group.add(sunHalo);

  const sunInnerMat = new THREE.SpriteMaterial({
    map: textures.emberMap,
    color: new THREE.Color(1.0, 0.91, 0.72),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sunCore = new THREE.Sprite(sunInnerMat);
  sunCore.position.copy(sunDir).multiplyScalar(642);
  sunCore.scale.set(34, 34, 1);
  group.add(sunCore);

  // 6. Instanced street rubble chunks
  const rubbleGeo = new THREE.DodecahedronGeometry(0.18, 0);
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteDarkMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.22,
    roughnessMap: textures.concreteRough,
    roughness: 1.0,
    metalness: 0.04,
  });
  const rubbleCount = 130;
  const rubbleInst = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
  const tempCol = new THREE.Color();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const mat4 = new THREE.Matrix4();
  for (let i = 0; i < rubbleCount; i++) {
    const rx = ((i * 73) % 240) / 10 - 12;
    const rz = ((i * 137) % 620) / 10 - 34;
    const sx = 0.6 + ((i * 19) % 14) * 0.12;
    const sy = 0.25 + ((i * 29) % 7) * 0.08;
    const sz = 0.6 + ((i * 41) % 12) * 0.12;
    eul.set(i * 0.6, i * 1.1, i * 0.4);
    quat.setFromEuler(eul);
    const ry = getTerrainHeight(rx, rz);
    mat4.compose(pos.set(rx, ry + sy * 0.08 + 0.04, rz), quat, scl.set(sx, sy, sz));
    rubbleInst.setMatrixAt(i, mat4);
    const shade = 0.72 + ((i * 17) % 30) * 0.015;
    tempCol.setRGB(shade, shade * 0.94, shade * 0.86);
    rubbleInst.setColorAt(i, tempCol);
  }
  rubbleInst.instanceMatrix.needsUpdate = true;
  if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
  rubbleInst.computeBoundingSphere();
  group.add(rubbleInst);

  // 7. Batched static street decor (overhead cables, bent lamp poles, ridge radar bases)
  const decorGroup = new THREE.Group();
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x1e1d1b });
  for (let z = -26; z <= 18; z += 11) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-12.8, 9.2 + Math.sin(z) * 0.6, z),
      new THREE.Vector3(0, 7.6 + Math.cos(z) * 0.4, z + 0.5),
      new THREE.Vector3(12.8, 9.0 + Math.sin(z + 1) * 0.5, z + 1.0)
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.032, 4, false), cableMat);
    decorGroup.add(tube);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3134, roughness: 0.62, metalness: 0.78 });
  const lampPositions: Array<[number, number, number]> = [
    [-10.2, 6, 0.05],
    [10.2, -12, -0.14],
    [-10.2, -18, 0.09],
    [10.2, 16, -0.06],
  ];
  for (const [lx, lz, lean] of lampPositions) {
    const pole = new THREE.Group();
    pole.position.set(lx, 0, lz);
    pole.rotation.z = lean;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 5.6, 8), poleMat);
    shaft.position.y = 2.8;
    pole.add(shaft);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.09), poleMat);
    arm.position.set(lx < 0 ? 0.65 : -0.65, 5.5, 0);
    pole.add(arm);
    decorGroup.add(pole);
  }

  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x585e5b,
    map: textures.concreteDarkMap,
    roughness: 0.94,
    metalness: 0.16,
    envMapIntensity: 0.2,
  });
  const mastMat = new THREE.MeshBasicMaterial({ color: 0x262b2d });
  const tipMat = new THREE.MeshBasicMaterial({ color: 0xff3b24 });
  const towers: Array<[number, number, number, number, number]> = [
    [-58, -168, 16, 16, 12],
    [62, -172, 18, 18, 12],
    [-32, -205, 16, 20, 12],
    [36, -208, 18, 22, 12],
  ];
  for (let i = 0; i < towers.length; i++) {
    const [tx, tz, tw, th, td] = towers[i];
    const ty = getTerrainHeight(tx, tz);
    const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th + 6, td), skylineMat);
    b.position.set(tx, ty + (th - 6) * 0.5, tz);
    decorGroup.add(b);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(tw * 0.62, 3.6 + (i % 3) * 1.4, td * 0.68),
      skylineMat
    );
    crown.position.set(tx + (i % 2 === 0 ? -tw * 0.14 : tw * 0.14), ty + th + 1.2, tz);
    decorGroup.add(crown);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 10 + (i % 2) * 4, 6), mastMat);
    mast.position.set(crown.position.x, ty + th + 7.5, tz);
    decorGroup.add(mast);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), tipMat);
    tip.position.set(mast.position.x, ty + th + 12.6 + (i % 2) * 2, tz);
    decorGroup.add(tip);
  }
  batchStaticGroupMeshes(decorGroup);
  group.add(decorGroup);

  return { group, puddleMat, beamMat, beamGroup };
}

/**
 * Dispose all geometries and materials owned by a backdrop group on engine teardown
 * (shared texture assets remain owned by GameTextureSet).
 */
export function disposeWorldBackdrop(group: THREE.Group): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (m && !disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    } else if (obj instanceof THREE.Sprite) {
      if (obj.material && !disposedMats.has(obj.material)) {
        disposedMats.add(obj.material);
        obj.material.dispose();
      }
    }
  });
}
