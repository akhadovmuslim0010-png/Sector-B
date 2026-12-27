import * as THREE from 'three';
import type { DeviceProfile } from './deviceProfile';
import { getTerrainHeight } from './rules';
import type { GameTextureSet } from './textures';
import { FIRE_SPOTS } from './types';

export interface PuffParticle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  active: boolean;
  originX: number;
  originY: number;
  originZ: number;
}

export interface TracerBeam {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  active: boolean;
}

export interface ShellCasing {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  bounces: number;
  isShotgun: boolean;
  active: boolean;
}

export interface GrenadeEntity {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  bounces: number;
  active: boolean;
}

export interface FirePoolItem {
  mat: THREE.MeshBasicMaterial;
  baseOpacity: number;
  phase: number;
}

interface EmberData {
  vx: number;
  vy: number;
  vz: number;
  phase: number;
}

const _dirTmp = new THREE.Vector3();

/**
 * Self-contained, zero-allocation particle, tracer, shell casing, fire pool, and grenade pool manager.
 * Uses a single draw call (THREE.Points) for all ambient embers and shared SpriteMaterials/geometries
 * to minimize mobile shader state switches and dispose cleanly on teardown.
 */
export class FxPoolManager {
  public readonly smokePool: PuffParticle[] = [];
  public readonly flamePool: PuffParticle[] = [];
  public readonly dustPool: PuffParticle[] = [];
  public readonly tracers: TracerBeam[] = [];
  public readonly shells: ShellCasing[] = [];
  public readonly grenades: GrenadeEntity[] = [];
  public readonly firePools: FirePoolItem[] = [];
  public readonly firePoolMeshes: THREE.Mesh[] = [];

  public readonly tracerMatPlayer: THREE.MeshBasicMaterial;
  public readonly tracerMatEnemy: THREE.MeshBasicMaterial;
  public readonly tracerMatBlu: THREE.MeshBasicMaterial;

  private readonly scene: THREE.Scene;
  private readonly grenadeGeo: THREE.SphereGeometry;
  private readonly grenadeMat: THREE.MeshStandardMaterial;
  private readonly tracerGeo: THREE.CylinderGeometry;
  private readonly shellGeo: THREE.CylinderGeometry;
  private readonly shellMat: THREE.MeshStandardMaterial;
  private readonly firePoolGeo: THREE.PlaneGeometry;
  private readonly coreGlowMat: THREE.SpriteMaterial;
  private readonly coreGlowSprites: THREE.Sprite[] = [];

  private emberPoints: THREE.Points | null = null;
  private emberGeo: THREE.BufferGeometry | null = null;
  private emberPos: Float32Array = new Float32Array(0);
  private emberData: EmberData[] = [];

  private readonly ownedMaterials: THREE.Material[] = [];

  constructor(scene: THREE.Scene, textures: GameTextureSet, profile: DeviceProfile) {
    this.scene = scene;

    this.grenadeGeo = new THREE.SphereGeometry(0.085, 8, 8);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3f4a36, roughness: 0.65, metalness: 0.35 });
    this.tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5);
    this.tracerGeo.rotateX(Math.PI * 0.5);
    this.shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.042, 6);
    this.shellGeo.rotateZ(Math.PI * 0.5);
    this.shellMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.25, metalness: 0.92 });
    this.firePoolGeo = new THREE.PlaneGeometry(7.2, 7.2);

    this.tracerMatPlayer = new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.88 });
    this.tracerMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff6b4a, transparent: true, opacity: 0.78 });
    this.tracerMatBlu = new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.78 });

    // Single shared additive glow material for all fire cores (was 8 separate materials)
    this.coreGlowMat = new THREE.SpriteMaterial({
      map: textures.emberMap,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.ownedMaterials.push(
      this.grenadeMat,
      this.shellMat,
      this.tracerMatPlayer,
      this.tracerMatEnemy,
      this.tracerMatBlu,
      this.coreGlowMat
    );

    this.buildFireAndSmoke(textures, profile);
    this.buildEmbersPoints(textures, profile.emberCount);
    this.buildDustPool(textures, profile.dustPoolSize);
    this.buildShellPool(profile.shellPoolSize);
    this.buildGrenadePool();
    this.buildTracerPool(profile.tracerPoolSize);
  }

  private buildFireAndSmoke(textures: GameTextureSet, profile: DeviceProfile): void {
    const smokeCount = profile.smokePerFire;
    const flameCount = profile.flamePerFire;

    for (const spot of FIRE_SPOTS) {
      const baseY = getTerrainHeight(spot.x, spot.z) + spot.y;

      for (let i = 0; i < smokeCount; i++) {
        const shade = 0.16 + (i % 3) * 0.06;
        const mat = new THREE.SpriteMaterial({
          map: textures.smokeMap,
          color: new THREE.Color(shade + 0.04, shade + 0.02, shade),
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        });
        this.ownedMaterials.push(mat);
        const sprite = new THREE.Sprite(mat);
        const maxLife = 3.2 + Math.random() * 2.4;
        const life = (i / smokeCount) * maxLife;
        sprite.position.set(spot.x, baseY + life * 1.4, spot.z);
        this.scene.add(sprite);
        this.smokePool.push({
          sprite,
          vx: 0.55 + Math.random() * 0.4,
          vy: 1.45 + Math.random() * 0.85,
          vz: 0.18 + Math.random() * 0.25,
          life,
          maxLife,
          startScale: 2.0 * spot.scale,
          endScale: 6.2 * spot.scale,
          baseOpacity: 0.54,
          active: true,
          originX: spot.x,
          originY: baseY + 0.4,
          originZ: spot.z,
        });
      }

      for (let f = 0; f < flameCount; f++) {
        const mat = new THREE.SpriteMaterial({
          map: textures.flameMap,
          color: f === 1 ? 0xffe4a0 : 0xff8c2b,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: f === 1 ? 0.96 : 0.9,
        });
        this.ownedMaterials.push(mat);
        const sprite = new THREE.Sprite(mat);
        const maxLife = 0.52 + Math.random() * 0.32;
        sprite.position.set(spot.x + (f - 1) * 0.32, baseY, spot.z + (Math.random() - 0.5) * 0.3);
        this.scene.add(sprite);
        this.flamePool.push({
          sprite,
          vx: (Math.random() - 0.5) * 0.25,
          vy: 1.9 + Math.random() * 1.2,
          vz: (Math.random() - 0.5) * 0.25,
          life: Math.random() * maxLife,
          maxLife,
          startScale: (f === 1 ? 1.95 : 1.72) * spot.scale,
          endScale: 0.92 * spot.scale,
          baseOpacity: f === 1 ? 0.95 : 0.88,
          active: true,
          originX: spot.x + (f - 1) * 0.35,
          originY: baseY - 0.05,
          originZ: spot.z + (Math.random() - 0.5) * 0.32,
        });
      }

      // Shared coreGlowMat across all burning spots
      const coreGlow = new THREE.Sprite(this.coreGlowMat);
      coreGlow.position.set(spot.x, baseY + 0.45 * spot.scale, spot.z);
      coreGlow.scale.set(2.8 * spot.scale, 2.6 * spot.scale, 1);
      this.scene.add(coreGlow);
      this.coreGlowSprites.push(coreGlow);

      // Shared firePoolGeo scaled per spot
      if (spot.y < 3.0) {
        const poolMat = new THREE.MeshBasicMaterial({
          map: textures.emberMap,
          color: 0xff6e18,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        this.ownedMaterials.push(poolMat);
        const poolMesh = new THREE.Mesh(this.firePoolGeo, poolMat);
        poolMesh.scale.set(spot.scale, spot.scale, 1);
        poolMesh.rotation.x = -Math.PI * 0.5;
        poolMesh.position.set(spot.x, getTerrainHeight(spot.x, spot.z) + 0.11, spot.z);
        this.scene.add(poolMesh);
        this.firePoolMeshes.push(poolMesh);
        this.firePools.push({ mat: poolMat, baseOpacity: 0.34, phase: Math.random() * 10 });
      }
    }
  }

  /**
   * Single-draw-call GPU Points system for drifting golden embers (replaces 42 individual Sprite draw calls).
   */
  private buildEmbersPoints(textures: GameTextureSet, count: number): void {
    const positions = new Float32Array(count * 3);
    this.emberData = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = 0.5 + Math.random() * 7.5;
      positions[i * 3 + 2] = -28 + Math.random() * 52;
      this.emberData.push({
        vx: 0.45 + Math.random() * 0.6,
        vy: 0.35 + Math.random() * 0.75,
        vz: 0.2 + Math.random() * 0.5,
        phase: Math.random() * 6.28,
      });
    }
    this.emberPos = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: textures.emberMap,
      size: 0.22,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xffc864,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.emberGeo = geo;
    this.emberPoints = pts;
    this.ownedMaterials.push(mat);
  }

  private buildDustPool(textures: GameTextureSet, count: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.smokeMap,
        color: 0xcabca5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.ownedMaterials.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.dustPool.push({
        sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.6,
        startScale: 0.4,
        endScale: 1.6,
        baseOpacity: 0.65,
        active: false,
        originX: 0,
        originY: 0,
        originZ: 0,
      });
    }
  }

  private buildShellPool(count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shells.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        life: 0,
        bounces: 0,
        isShotgun: false,
        active: false,
      });
    }
  }

  private buildGrenadePool(): void {
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.grenades.push({ mesh, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fuse: 0, bounces: 0, active: false });
    }
  }

  private buildTracerPool(count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMatPlayer);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, life: 0, maxLife: 0.08, active: false });
    }
  }

  public applyTierCaps(opts: {
    maxShells: number;
    maxDust: number;
    embersEnabled: boolean;
    smokeStep: 1 | 2;
    flameStep: 1 | 2;
    firePoolsEnabled: boolean;
  }): void {
    let activeShells = 0;
    for (let i = 0; i < this.shells.length; i++) {
      const sh = this.shells[i];
      if (!sh.active) continue;
      if (activeShells >= opts.maxShells) {
        sh.active = false;
        sh.mesh.visible = false;
      } else {
        activeShells++;
      }
    }

    let activeDust = 0;
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      if (activeDust >= opts.maxDust) {
        p.active = false;
        p.sprite.visible = false;
      } else {
        activeDust++;
      }
    }

    if (this.emberPoints) this.emberPoints.visible = opts.embersEnabled;

    for (let i = 0; i < this.smokePool.length; i++) {
      this.smokePool[i].sprite.visible = i % opts.smokeStep === 0;
    }
    for (let i = 0; i < this.flamePool.length; i++) {
      this.flamePool[i].sprite.visible = i % opts.flameStep === 0;
    }
    for (let i = 0; i < this.firePoolMeshes.length; i++) {
      this.firePoolMeshes[i].visible = opts.firePoolsEnabled;
    }
    for (let i = 0; i < this.coreGlowSprites.length; i++) {
      this.coreGlowSprites[i].visible = opts.firePoolsEnabled || opts.flameStep === 1;
    }
  }

  public spawnTracer(
    from: THREE.Vector3,
    to: THREE.Vector3,
    mat: THREE.MeshBasicMaterial,
    maxLife: number
  ): void {
    const dist = from.distanceTo(to);
    if (dist < 0.5) return;
    let slot: TracerBeam | null = null;
    for (let i = 0; i < this.tracers.length; i++) {
      if (!this.tracers[i].active) {
        slot = this.tracers[i];
        break;
      }
    }
    if (!slot) slot = this.tracers[0];
    if (!slot) return;
    const len = Math.min(dist, 14);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.mesh.material = mat;
    slot.mesh.scale.set(1, 1, len);
    _dirTmp.copy(to).sub(from).normalize();
    slot.mesh.position.copy(from).addScaledVector(_dirTmp, len * 0.5 + Math.min(dist - len, 2.5));
    slot.mesh.lookAt(to);
    slot.mesh.visible = true;
  }

  public spawnImpactBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    maxDustCap: number
  ): void {
    let activeCount = 0;
    for (let i = 0; i < this.dustPool.length; i++) {
      if (this.dustPool[i].active) activeCount++;
    }
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count && activeCount < maxDustCap; i++) {
      const p = this.dustPool[i];
      if (p.active) continue;
      activeCount++;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.25;
      p.vx = (Math.random() - 0.5) * 2.2;
      p.vy = 0.6 + Math.random() * 1.8;
      p.vz = (Math.random() - 0.5) * 2.2;
      p.startScale = 0.32;
      p.endScale = 1.35;
      p.baseOpacity = 0.58;
      p.sprite.material.color.setHex(colorHex);
      p.sprite.position.set(x, y, z);
      p.sprite.visible = true;
      spawned++;
    }
  }

  public updateEnvironmentParticles(
    dt: number,
    worldTime: number,
    smokeStep: 1 | 2,
    flameStep: 1 | 2,
    embersEnabled: boolean,
    firePoolsEnabled: boolean
  ): void {
    if (firePoolsEnabled) {
      for (let i = 0; i < this.firePools.length; i++) {
        const fp = this.firePools[i];
        fp.phase += dt * 9.8;
        fp.mat.opacity = fp.baseOpacity * (0.78 + Math.sin(fp.phase) * 0.16 + Math.sin(fp.phase * 2.1) * 0.09);
      }
    }

    for (let i = 0; i < this.smokePool.length; i += smokeStep) {
      const p = this.smokePool[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.life = 0;
        p.sprite.position.set(p.originX, p.originY, p.originZ);
      }
      const t = p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.set(sc, sc, 1);
      p.sprite.material.opacity = Math.sin(t * Math.PI) * p.baseOpacity;
    }

    for (let i = 0; i < this.flamePool.length; i += flameStep) {
      const p = this.flamePool[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.life = 0;
        p.sprite.position.set(p.originX, p.originY, p.originZ);
      }
      const t = p.life / p.maxLife;
      p.sprite.position.x += Math.sin(worldTime * 8 + t * 5) * 0.35 * dt;
      p.sprite.position.y += p.vy * dt;
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.set(sc * (0.85 + Math.sin(worldTime * 15) * 0.15), sc * 1.35, 1);
      p.sprite.material.opacity = (1 - t) * p.baseOpacity;
    }

    if (embersEnabled && this.emberGeo) {
      const arr = this.emberPos;
      for (let i = 0; i < this.emberData.length; i++) {
        const d = this.emberData[i];
        d.phase += dt;
        const idx = i * 3;
        arr[idx] += (d.vx + Math.sin(worldTime * 1.8 + d.phase) * 0.3) * dt;
        arr[idx + 1] += d.vy * dt;
        arr[idx + 2] += d.vz * dt;
        if (arr[idx + 1] > 9 || arr[idx] > 14 || arr[idx + 2] > 28) {
          arr[idx] = -10 + Math.random() * 20;
          arr[idx + 1] = 0.3 + Math.random() * 2.5;
          arr[idx + 2] = -24 + Math.random() * 44;
        }
      }
      (this.emberGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.set(sc, sc, 1);
      p.sprite.material.opacity = (1 - t) * p.baseOpacity;
    }
  }

  public updateTracers(dt: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      tr.life += dt;
      if (tr.life >= tr.maxLife) {
        tr.active = false;
        tr.mesh.visible = false;
      }
    }
  }

  public resetTransients(): void {
    for (let i = 0; i < this.tracers.length; i++) {
      this.tracers[i].active = false;
      this.tracers[i].mesh.visible = false;
    }
    for (let i = 0; i < this.shells.length; i++) {
      this.shells[i].active = false;
      this.shells[i].mesh.visible = false;
    }
    for (let i = 0; i < this.grenades.length; i++) {
      this.grenades[i].active = false;
      this.grenades[i].mesh.visible = false;
    }
    for (let i = 0; i < this.dustPool.length; i++) {
      this.dustPool[i].active = false;
      this.dustPool[i].sprite.visible = false;
    }
  }

  public dispose(): void {
    for (const p of this.smokePool) this.scene.remove(p.sprite);
    for (const p of this.flamePool) this.scene.remove(p.sprite);
    for (const p of this.dustPool) this.scene.remove(p.sprite);
    for (const s of this.coreGlowSprites) this.scene.remove(s);
    for (const m of this.firePoolMeshes) this.scene.remove(m);
    for (const t of this.tracers) this.scene.remove(t.mesh);
    for (const s of this.shells) this.scene.remove(s.mesh);
    for (const g of this.grenades) this.scene.remove(g.mesh);
    if (this.emberPoints) this.scene.remove(this.emberPoints);

    this.emberGeo?.dispose();
    this.grenadeGeo.dispose();
    this.tracerGeo.dispose();
    this.shellGeo.dispose();
    this.firePoolGeo.dispose();
    for (const mat of this.ownedMaterials) mat.dispose();
    this.emberGeo = null;
    this.emberPoints = null;
  }
}
