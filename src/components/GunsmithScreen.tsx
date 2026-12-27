import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowLeft, Check, Crosshair, RotateCcw, Trash2, X } from 'lucide-react';
import {
  cloneAndAssembleWeapon,
  loadAllGameAssets,
  type LoadedGameAssets,
} from '../game/assets';
import {
  CAMO_OPTIONS,
  WEAPON_SLOTS,
  cloneLoadouts,
  computeEffectiveWeaponSpec,
  computeLoadoutStatBars,
  getSelectedAttachment,
  getSlotOptions,
  stripWeaponAttachments,
  type AllLoadouts,
  type AttachmentSlot,
  type CamoId,
} from '../game/loadout';
import {
  formatLocalizedEffectTags,
  getAttachmentText,
  getCamoText,
  getTranslations,
  localizeStatLabel,
  type LanguageCode,
} from '../game/i18n';
import { createGameTextures, type GameTextureSet } from '../game/textures';
import { WEAPONS, type WeaponId } from '../game/types';
import { disposeWeaponAssembly } from '../game/weaponCustomization';
import { LanguageSwitcher } from './LanguageSwitcher';

type GunsmithTab = 'modify' | 'camo' | 'weapons';

interface GunsmithScreenProps {
  initialLoadouts: AllLoadouts;
  onChangeLoadouts: (next: AllLoadouts) => void;
  onClose: () => void;
  onDeploy: () => void;
  lang: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
}

interface ProjectedAnchor {
  slot: AttachmentSlot;
  sx: number;
  sy: number;
  visible: boolean;
}

// Radial floating card positions (% of viewport) carefully balanced around the horizontal rifle silhouette
const SLOT_CARD_LAYOUT: Record<
  AttachmentSlot,
  { x: number; y: number; anchorSide: 'right' | 'left' | 'bottom' | 'top' }
> = {
  muzzle: { x: 10, y: 50, anchorSide: 'right' },
  barrel: { x: 18, y: 20, anchorSide: 'bottom' },
  rail: { x: 34, y: 14, anchorSide: 'bottom' },
  optic: { x: 54, y: 14, anchorSide: 'bottom' },
  stock: { x: 87, y: 42, anchorSide: 'left' },
  underbarrel: { x: 25, y: 80, anchorSide: 'top' },
  mag: { x: 52, y: 84, anchorSide: 'top' },
};

function defaultOrbitDist(wId: WeaponId): number {
  return wId === 'g18' ? 0.78 : wId === 'm870' ? 1.78 : 1.56;
}

const WEAPON_ORDER: WeaponId[] = ['m4a1x', 'm870', 'g18'];

export function GunsmithScreen({
  initialLoadouts,
  onChangeLoadouts,
  onClose,
  onDeploy,
  lang,
  onChangeLanguage,
}: GunsmithScreenProps) {
  const t = getTranslations(lang);
  const gs = t.gunsmith;
  const [loadouts, setLoadouts] = useState<AllLoadouts>(() => cloneLoadouts(initialLoadouts));
  const [weaponId, setWeaponId] = useState<WeaponId>('m4a1x');
  const [tab, setTab] = useState<GunsmithTab>('modify');
  const [selectedSlot, setSelectedSlot] = useState<AttachmentSlot | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const svgLinesRef = useRef<SVGSVGElement | null>(null);
  const assetsRef = useRef<LoadedGameAssets | null>(null);
  const texturesRef = useRef<GameTextureSet | null>(null);
  const weaponPivotRef = useRef<THREE.Group | null>(null);
  const socketsLocalRef = useRef<Partial<Record<AttachmentSlot, THREE.Vector3>>>({});
  const anchorsDomRef = useRef<Record<string, SVGLineElement | null>>({});
  const dotsDomRef = useRef<Record<string, SVGCircleElement | null>>({});
  const cardDomRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const orbitRef = useRef({
    yaw: -Math.PI * 0.5, // Muzzle points LEFT, Stock points RIGHT — matches Delta Force Gunsmith!
    pitch: 0.05,
    dist: 1.56,
    targetYaw: -Math.PI * 0.5,
    targetPitch: 0.05,
    targetDist: 1.56,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const tabRef = useRef<GunsmithTab>(tab);
  const selectedSlotRef = useRef<AttachmentSlot | null>(selectedSlot);
  const weaponIdRef = useRef<WeaponId>(weaponId);
  const projectedRef = useRef<ProjectedAnchor[]>([]);

  tabRef.current = tab;
  selectedSlotRef.current = selectedSlot;
  weaponIdRef.current = weaponId;

  const currentLoadout = loadouts[weaponId];
  const baseSpec = WEAPONS[weaponId];
  const effSpec = useMemo(
    () => computeEffectiveWeaponSpec(baseSpec, currentLoadout),
    [baseSpec, currentLoadout]
  );
  const statBars = useMemo(
    () => computeLoadoutStatBars(baseSpec, currentLoadout),
    [baseSpec, currentLoadout]
  );
  const activeSlots = WEAPON_SLOTS[weaponId];

  const loadoutsRef = useRef<AllLoadouts>(loadouts);
  loadoutsRef.current = loadouts;

  const updateLoadouts = useCallback(
    (updater: (prev: AllLoadouts) => AllLoadouts) => {
      const next = updater(loadoutsRef.current);
      loadoutsRef.current = next;
      setLoadouts(next);
      onChangeLoadouts(next);
    },
    [onChangeLoadouts]
  );

  const selectAttachment = useCallback(
    (slot: AttachmentSlot, optionId: string) => {
      updateLoadouts((prev) => ({
        ...prev,
        [weaponId]: {
          ...prev[weaponId],
          [slot]: optionId,
        },
      }));
    },
    [updateLoadouts, weaponId]
  );

  const selectCamo = useCallback(
    (camoId: CamoId) => {
      updateLoadouts((prev) => ({
        ...prev,
        [weaponId]: {
          ...prev[weaponId],
          camo: camoId,
        },
      }));
    },
    [updateLoadouts, weaponId]
  );

  const handleStripAll = useCallback(() => {
    updateLoadouts((prev) => ({
      ...prev,
      [weaponId]: stripWeaponAttachments(weaponId, prev[weaponId].camo),
    }));
  }, [updateLoadouts, weaponId]);

  const handleResetView = useCallback(() => {
    const d = defaultOrbitDist(weaponId);
    orbitRef.current.targetYaw = -Math.PI * 0.5;
    orbitRef.current.targetPitch = 0.05;
    orbitRef.current.targetDist = d;
  }, [weaponId]);

  // Reframe nicely when weapon switches
  useEffect(() => {
    setSelectedSlot(null);
    const d = defaultOrbitDist(weaponId);
    orbitRef.current.targetYaw = -Math.PI * 0.5;
    orbitRef.current.targetPitch = 0.05;
    orbitRef.current.targetDist = d;
  }, [weaponId]);

  // Build / rebuild real 3D weapon whenever weaponId or loadout changes
  const rebuildPreviewWeapon = useCallback(
    (wId: WeaponId, wLoadout: AllLoadouts[WeaponId]) => {
      const pivot = weaponPivotRef.current;
      const assets = assetsRef.current;
      const textures = texturesRef.current;
      if (!pivot || !assets || !textures) return;

      while (pivot.children.length > 0) {
        const old = pivot.children[0];
        disposeWeaponAssembly(old);
        pivot.remove(old);
      }

      const built = cloneAndAssembleWeapon(assets, wId, textures, false, true, wLoadout);
      const assembly = built.assembly;

      // Hide long first-person laser beam in studio preview AND exclude it from bounding box centering!
      const toHide: THREE.Object3D[] = [];
      assembly.traverse((obj) => {
        if (obj.name === 'laser_beam') toHide.push(obj);
      });
      toHide.forEach((obj) => {
        disposeWeaponAssembly(obj);
        obj.parent?.remove(obj);
      });

      // Center bounding box horizontally on actual gun metal so the entire weapon sits dead-center!
      assembly.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(assembly);
      const center = new THREE.Vector3();
      box.getCenter(center);

      assembly.position.set(-center.x, -center.y, -center.z);
      pivot.add(assembly);

      // Shift sockets to match centered receiver pivot
      const shiftedSockets: Partial<Record<AttachmentSlot, THREE.Vector3>> = {};
      for (const [slot, pos] of Object.entries(built.sockets)) {
        if (pos) {
          shiftedSockets[slot as AttachmentSlot] = pos.clone().sub(center);
        }
      }
      socketsLocalRef.current = shiftedSockets;
    },
    []
  );

  // Initialize isolated Three.js studio WebGL viewport
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();

    // RoomEnvironment PMREM for studio-grade metallic reflections on steel, optics, and gold camos
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.04,
      20
    );

    // Three-point armory studio lighting (Key warm, Fill cool, Rim bright back separation!)
    const hemi = new THREE.HemisphereLight(0xdce8f4, 0x1e242b, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    keyLight.position.set(2.8, 3.2, 2.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x9bc4e8, 1.15);
    fillLight.position.set(-2.6, 1.0, 1.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xeef6ff, 1.9);
    rimLight.position.set(-1.5, 2.2, -3.2);
    scene.add(rimLight);

    const pivot = new THREE.Group();
    scene.add(pivot);
    weaponPivotRef.current = pivot;

    // Subtle soft reflective armory shadow disc beneath floating weapon
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(128, 64, 8, 128, 64, 118);
    grad.addColorStop(0, 'rgba(0,0,0,0.48)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 128);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.65),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.y = -0.34;
    scene.add(shadowPlane);

    const textures = createGameTextures(renderer.capabilities.getMaxAnisotropy());
    texturesRef.current = textures;

    let alive = true;
    loadAllGameAssets()
      .then((assets) => {
        if (!alive) return;
        assetsRef.current = assets;
        setAssetsReady(true);
      })
      .catch(() => {});

    const handleResize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const handlePointerDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.targetYaw -= dx * 0.0085;
      orbitRef.current.targetPitch = Math.max(
        -0.55,
        Math.min(0.65, orbitRef.current.targetPitch + dy * 0.0065)
      );
    };
    const handlePointerUp = () => {
      orbitRef.current.dragging = false;
    };
    const handleWheel = (e: WheelEvent) => {
      const minD = weaponIdRef.current === 'g18' ? 0.34 : 0.68;
      const maxD = weaponIdRef.current === 'g18' ? 1.1 : 2.15;
      orbitRef.current.targetDist = Math.max(
        minD,
        Math.min(maxD, orbitRef.current.targetDist + e.deltaY * 0.0012)
      );
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: true });

    const projVec = new THREE.Vector3();
    let rafId = 0;
    const t0 = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const t = (now - t0) * 0.001;
      const o = orbitRef.current;
      o.yaw += (o.targetYaw - o.yaw) * 0.14;
      o.pitch += (o.targetPitch - o.pitch) * 0.14;
      o.dist += (o.targetDist - o.dist) * 0.14;

      // Subtle floating studio breathing motion
      pivot.position.y = Math.sin(t * 1.1) * 0.008 + (tabRef.current === 'camo' ? 0.06 : 0.02);
      pivot.rotation.y = Math.sin(t * 0.45) * 0.025;
      pivot.rotation.z = 0;
      pivot.updateMatrixWorld(true);

      const cx = Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist;
      const cy = Math.sin(o.pitch) * o.dist + (tabRef.current === 'camo' ? 0.04 : 0.02);
      const cz = Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist;
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, tabRef.current === 'camo' ? 0.04 : 0.0, 0);

      shadowPlane.scale.setScalar(weaponIdRef.current === 'g18' ? 0.45 : 1.0);
      shadowPlane.position.y = weaponIdRef.current === 'g18' ? -0.18 : -0.34;

      renderer.render(scene, camera);

      // Update SVG hairline leader lines from the REAL bounding rect of each floating card straight to its 3D socket!
      if (tabRef.current === 'modify' && svgLinesRef.current) {
        const svgRect = svgLinesRef.current.getBoundingClientRect();
        const w = host.clientWidth;
        const h = host.clientHeight;
        const slots = WEAPON_SLOTS[weaponIdRef.current];
        const nextProj: ProjectedAnchor[] = [];
        for (const slot of slots) {
          const localPos = socketsLocalRef.current[slot];
          const lineEl = anchorsDomRef.current[slot];
          const dotEl = dotsDomRef.current[slot];
          const cardEl = cardDomRef.current[slot];
          if (!localPos || !lineEl || !dotEl || !cardEl) continue;

          projVec.copy(localPos).applyMatrix4(pivot.matrixWorld).project(camera);
          const sx = (projVec.x * 0.5 + 0.5) * w;
          const sy = (-projVec.y * 0.5 + 0.5) * h;
          const visible = projVec.z > -1 && projVec.z < 1;
          nextProj.push({ slot, sx, sy, visible });

          const cr = cardEl.getBoundingClientRect();
          const side = SLOT_CARD_LAYOUT[slot].anchorSide;
          let tx = cr.left - svgRect.left + cr.width * 0.5;
          let ty = cr.top - svgRect.top + cr.height * 0.5;
          if (side === 'right') tx = cr.right - svgRect.left;
          else if (side === 'left') tx = cr.left - svgRect.left;
          else if (side === 'bottom') ty = cr.bottom - svgRect.top;
          else if (side === 'top') ty = cr.top - svgRect.top;

          lineEl.setAttribute('x1', `${tx.toFixed(1)}`);
          lineEl.setAttribute('y1', `${ty.toFixed(1)}`);
          lineEl.setAttribute('x2', `${sx.toFixed(1)}`);
          lineEl.setAttribute('y2', `${sy.toFixed(1)}`);
          lineEl.style.opacity = visible ? '1' : '0';

          dotEl.setAttribute('cx', `${sx.toFixed(1)}`);
          dotEl.setAttribute('cy', `${sy.toFixed(1)}`);
          dotEl.style.opacity = visible ? '1' : '0';
        }
        projectedRef.current = nextProj;
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      envTex.dispose();
      pmrem.dispose();
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Refresh the 3D weapon immediately whenever assets load, weapon changes, or any attachment/camo changes!
  useEffect(() => {
    if (!assetsReady) return;
    rebuildPreviewWeapon(weaponId, currentLoadout);
  }, [assetsReady, weaponId, currentLoadout, rebuildPreviewWeapon]);

  // Escape closes drawer first, then Gunsmith
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (selectedSlot) {
          setSelectedSlot(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedSlot, onClose]);

  const activeSlotOptions = selectedSlot ? getSlotOptions(weaponId, selectedSlot) : [];
  const selectedCamoDef = CAMO_OPTIONS.find((c) => c.id === currentLoadout.camo) ?? CAMO_OPTIONS[0];

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col overflow-hidden text-zinc-100 select-none"
      style={{
        background:
          'radial-gradient(ellipse 68% 58% at 52% 46%, #242d35 0%, #141a1f 52%, #0b0f13 100%)',
      }}
    >
      {/* Subtle studio vertical light shaft matching the Delta Force Gunsmith backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(108deg, transparent 62%, rgba(186,230,253,0.06) 72%, rgba(255,255,255,0.11) 76%, transparent 86%), linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 18%, transparent 82%, rgba(0,0,0,0.58) 100%)',
        }}
      />

      {/* Interactive 3D Weapon Studio Canvas */}
      <div
        ref={canvasHostRef}
        data-testid="gunsmith-canvas-host"
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
        style={{
          visibility: tab === 'weapons' ? 'hidden' : 'visible',
        }}
      />

      {contextLost && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-950/90 font-mono-hud text-sm tracking-widest text-zinc-300">
          {gs.recovering3d}
        </div>
      )}

      {/* Live Hairline SVG Leader Lines connecting exact 3D weapon sockets to slot cards */}
      {tab === 'modify' && (
        <svg
          ref={svgLinesRef}
          className="pointer-events-none absolute inset-0 z-10 hidden h-full w-full md:block"
        >
          {activeSlots.map((slot) => {
            const isSel = selectedSlot === slot;
            return (
              <g key={slot}>
                <line
                  ref={(el) => {
                    anchorsDomRef.current[slot] = el;
                  }}
                  stroke={isSel ? '#2dd4bf' : 'rgba(203, 213, 225, 0.34)'}
                  strokeWidth={isSel ? 1.5 : 1}
                />
                <circle
                  ref={(el) => {
                    dotsDomRef.current[slot] = el;
                  }}
                  r={isSel ? 4.2 : 2.8}
                  fill={isSel ? '#2dd4bf' : '#e2e8f0'}
                  stroke="#0f172a"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
        </svg>
      )}

      {/* Top Navigation Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-zinc-950/75 px-5 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-2 font-display text-lg font-bold tracking-[0.14em] text-zinc-200">
            <Crosshair className="h-4 w-4 text-teal-400" />
            <span>{gs.armory}</span>
          </div>

          {/* Segmented primary tabs styled after the reference */}
          <nav className="flex border border-white/15 bg-zinc-950/55">
            {(
              [
                ['modify', gs.tabs.modify],
                ['camo', gs.tabs.camo],
                ['weapons', gs.tabs.weapons],
              ] as [GunsmithTab, string][]
            ).map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-gs-tab={id}
                  onClick={() => {
                    setTab(id);
                    if (id !== 'modify') setSelectedSlot(null);
                  }}
                  className={`relative cursor-pointer px-4 py-1.5 font-mono-hud text-[11px] font-semibold tracking-[0.14em] transition-colors sm:px-5 ${
                    active
                      ? 'bg-teal-400/12 text-white'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-teal-400" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher lang={lang} onChange={onChangeLanguage} ariaLabel={t.langSwitcherAria} compact />
          {/* Weapon Selector */}
          <div className="flex items-center gap-1 border border-white/15 bg-zinc-950/55 p-0.5">
            {WEAPON_ORDER.map((id) => {
              const active = weaponId === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-gs-weapon={id}
                  onClick={() => setWeaponId(id)}
                  className={`cursor-pointer px-3.5 py-1 font-display text-sm font-bold tracking-[0.1em] transition-colors ${
                    active
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {WEAPONS[id].name}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Weapon Title Lockup (top-left) */}
      <div className="pointer-events-none relative z-20 px-5 pt-4 sm:px-8">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-3xl font-bold tracking-[0.06em] text-white sm:text-4xl">
            {baseSpec.name}{' '}
            <span className="font-normal text-zinc-300">{t.weapons[weaponId].label}</span>
          </h1>
          <span className="font-mono-hud text-[11px] tracking-[0.14em] text-zinc-400">
            {t.weapons[weaponId].penetrationLabel}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-4 font-mono-hud text-[11px] tracking-[0.12em] text-zinc-400">
          <span>{gs.mag}: {effSpec.magSize} / {effSpec.reserveStart}</span>
          <span>{gs.camo}: {getCamoText(lang, selectedCamoDef.id, selectedCamoDef.name, selectedCamoDef.note).name}</span>
          {effSpec.suppressed && <span className="text-teal-300">{gs.suppressed}</span>}
          {effSpec.muzzleId === 'bayonet' && <span className="text-amber-300">{gs.bayonetKey}</span>}
        </div>
      </div>

      {/* Center Interactive Layer */}
      <div className="relative z-20 flex-1">
        {/* MODİFİKASİYA: Floating Radial Attachment Slot Cards (desktop) */}
        {tab === 'modify' && (
          <>
            <div className="pointer-events-none absolute inset-0 hidden md:block">
              {activeSlots.map((slot) => {
                const layout = SLOT_CARD_LAYOUT[slot];
                const chosen = getSelectedAttachment(weaponId, slot, currentLoadout);
                const isSel = selectedSlot === slot;
                const isModified = chosen && chosen.id !== 'none' && chosen.id !== 'standard';
                return (
                  <button
                    key={slot}
                    ref={(el) => {
                      cardDomRef.current[slot] = el;
                    }}
                    type="button"
                    data-gs-slot={slot}
                    onClick={() => setSelectedSlot(isSel ? null : slot)}
                    style={{
                      left: `${selectedSlot && layout.x > 75 ? 70 : layout.x}%`,
                      top: `${selectedSlot && layout.x > 75 ? 20 : layout.y}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={`pointer-events-auto absolute flex min-w-[144px] cursor-pointer flex-col items-start border px-3 py-2 text-left transition-colors ${
                      isSel
                        ? 'border-teal-400 bg-teal-950/85 text-white'
                        : isModified
                          ? 'border-white/30 bg-zinc-950/85 text-zinc-100 hover:border-teal-300/70'
                          : 'border-white/15 bg-zinc-950/75 text-zinc-300 hover:border-white/35'
                    }`}
                  >
                    <span className="font-mono-hud text-[9px] font-semibold tracking-[0.18em] text-zinc-400">
                      {t.slots[slot]}
                    </span>
                    <span className="mt-0.5 flex w-full items-center justify-between gap-2 font-display text-[15px] font-semibold leading-tight tracking-[0.04em]">
                      <span className="truncate">
                        {chosen ? getAttachmentText(lang, weaponId, chosen).name : gs.standard}
                      </span>
                      <span
                        className={`h-1.5 w-1.5 shrink-0 ${
                          isSel
                            ? 'bg-teal-400'
                            : isModified
                              ? 'bg-amber-400'
                              : 'bg-zinc-600'
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Mobile Slot Strip */}
            <div className="absolute inset-x-0 bottom-2 flex gap-1.5 overflow-x-auto px-4 pb-1 md:hidden">
              {activeSlots.map((slot) => {
                const chosen = getSelectedAttachment(weaponId, slot, currentLoadout);
                const isSel = selectedSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(isSel ? null : slot)}
                    className={`shrink-0 border px-3 py-2 text-left ${
                      isSel
                        ? 'border-teal-400 bg-teal-950/85 text-white'
                        : 'border-white/20 bg-zinc-950/75 text-zinc-200'
                    }`}
                  >
                    <div className="font-mono-hud text-[9px] tracking-[0.16em] text-zinc-400">
                      {t.slots[slot]}
                    </div>
                    <div className="font-display text-sm font-semibold">
                      {chosen ? getAttachmentText(lang, weaponId, chosen).name : gs.standard}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Attachment Selector Panel (slides in when a slot is selected) */}
            {selectedSlot && (
              <aside className="absolute right-4 top-2 bottom-4 flex w-[290px] max-w-[calc(100vw-2rem)] flex-col border border-white/20 bg-zinc-950/92 sm:right-6">
                <div className="flex items-center justify-between border-b border-white/12 px-4 py-3">
                  <div>
                    <div className="font-mono-hud text-[10px] tracking-[0.18em] text-teal-400">
                      {t.slots[selectedSlot]}
                    </div>
                    <div className="font-display text-lg font-bold tracking-[0.06em] text-white">
                      {gs.attachmentSelect}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={gs.close}
                    onClick={() => setSelectedSlot(null)}
                    className="cursor-pointer p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {activeSlotOptions.map((opt) => {
                    const active = currentLoadout[selectedSlot] === opt.id;
                    const optText = getAttachmentText(lang, weaponId, opt);
                    const tags = formatLocalizedEffectTags(lang, opt);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-gs-opt={opt.id}
                        onClick={() => selectAttachment(selectedSlot, opt.id)}
                        className={`flex w-full cursor-pointer flex-col gap-1.5 border p-3 text-left transition-colors ${
                          active
                            ? 'border-teal-400 bg-teal-500/12'
                            : 'border-white/12 bg-zinc-900/65 hover:border-white/30 hover:bg-zinc-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-[17px] font-bold tracking-[0.04em] text-white">
                            {optText.name}
                          </span>
                          {active && <Check className="h-4 w-4 shrink-0 text-teal-400" />}
                        </div>
                        <p className="text-[11px] leading-snug text-zinc-400">{optText.note}</p>
                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 font-mono-hud text-[10px]">
                            {tags.map((tg) => (
                              <span
                                key={tg.text}
                                className={tg.positive ? 'text-teal-300' : 'text-rose-300'}
                              >
                                {tg.text}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}
          </>
        )}

        {/* CAMO TAB: Visual Camo Swatch Strip over live 3D weapon */}
        {tab === 'camo' && (
          <div className="absolute inset-x-0 bottom-3 flex flex-col gap-2 px-5 sm:px-8">
            <div className="font-mono-hud text-[10px] tracking-[0.18em] text-zinc-400">
              {gs.finishAndCamo}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              {CAMO_OPTIONS.map((camo) => {
                const active = currentLoadout.camo === camo.id;
                const camoText = getCamoText(lang, camo.id, camo.name, camo.note);
                return (
                  <button
                    key={camo.id}
                    type="button"
                    data-gs-camo={camo.id}
                    onClick={() => selectCamo(camo.id)}
                    className={`group flex cursor-pointer flex-col overflow-hidden border text-left transition-colors ${
                      active
                        ? 'border-teal-400 bg-teal-950/60'
                        : 'border-white/15 bg-zinc-950/75 hover:border-white/40'
                    }`}
                  >
                    <div
                      className="relative h-10 w-full"
                      style={{
                        background: `linear-gradient(125deg, ${camo.previewPrimary} 0%, ${camo.previewPrimary} 44%, ${camo.previewSecondary} 44%, ${camo.previewSecondary} 76%, ${camo.previewAccent} 76%, ${camo.previewAccent} 100%)`,
                      }}
                    >
                      {active && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center bg-teal-400 text-zinc-950">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="truncate font-display text-sm font-bold tracking-[0.04em] text-white">
                        {camoText.name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* WEAPONS TAB: Full Loadout Summary across M4A1-X, M870, G18 */}
        {tab === 'weapons' && (
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-5 pt-4 md:grid-cols-3 sm:px-8">
            {WEAPON_ORDER.map((id) => {
              const spec = WEAPONS[id];
              const l = loadouts[id];
              const eff = computeEffectiveWeaponSpec(spec, l);
              const camo = CAMO_OPTIONS.find((c) => c.id === l.camo) ?? CAMO_OPTIONS[0];
              const camoText = getCamoText(lang, camo.id, camo.name, camo.note);
              return (
                <div
                  key={id}
                  className={`flex flex-col justify-between border p-5 ${
                    weaponId === id
                      ? 'border-amber-400/60 bg-zinc-950/90'
                      : 'border-white/15 bg-zinc-950/80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-mono-hud text-[10px] tracking-[0.18em] text-zinc-400">
                          {t.weapons[id].penetrationLabel}
                        </div>
                        <h3 className="font-display text-2xl font-bold tracking-[0.06em] text-white">
                          {spec.name}
                        </h3>
                      </div>
                      <span
                        className="h-6 w-12 border border-white/25"
                        style={{
                          background: `linear-gradient(125deg, ${camo.previewPrimary} 45%, ${camo.previewSecondary} 45%, ${camo.previewSecondary} 78%, ${camo.previewAccent} 78%)`,
                        }}
                      />
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 font-mono-hud text-[11px]">
                      {WEAPON_SLOTS[id].map((slot) => {
                        const att = getSelectedAttachment(id, slot, l);
                        return (
                          <div key={slot} className="flex items-center justify-between gap-2">
                            <span className="text-zinc-500">{t.slots[slot]}</span>
                            <span className="truncate text-right text-zinc-200">
                              {att ? getAttachmentText(lang, id, att).name : gs.standard}
                            </span>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-zinc-500">{gs.camoLabel}</span>
                        <span className="text-amber-300">{camoText.name}</span>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 font-mono-hud text-[11px] tabular-nums">
                      <div>
                        <div className="text-[9px] text-zinc-500">{gs.damage}</div>
                        <div className="font-semibold text-white">
                          {eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : eff.damage}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] text-zinc-500">{gs.range}</div>
                        <div className="font-semibold text-white">{eff.range}{t.stats.meterUnit}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-zinc-500">{gs.magShort}</div>
                        <div className="font-semibold text-white">{eff.magSize}</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setWeaponId(id);
                        setTab('modify');
                      }}
                      className="flex-1 cursor-pointer border border-white/25 bg-white/5 py-2 font-mono-hud text-[10px] font-semibold tracking-[0.14em] text-white hover:border-teal-400 hover:bg-teal-500/15"
                    >
                      {gs.modifyAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWeaponId(id);
                        setTab('camo');
                      }}
                      className="cursor-pointer border border-white/15 px-3 py-2 font-mono-hud text-[10px] font-semibold tracking-[0.12em] text-zinc-300 hover:border-amber-400 hover:text-amber-300"
                    >
                      {gs.colorAction}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Live Stat Comparison Strip (visible during 3D editing) */}
      {tab === 'modify' && !selectedSlot && (
        <div className="pointer-events-none relative z-20 hidden px-8 pb-2 md:flex">
          <div className="grid w-full max-w-4xl grid-cols-7 gap-4 border-t border-white/10 pt-2.5 font-mono-hud">
            {statBars.map((s) => {
              const displayValue =
                s.key === 'range'
                  ? `${effSpec.range}${t.stats.meterUnit}`
                  : s.key === 'reload'
                    ? `${effSpec.reloadTime.toFixed(2)}${t.stats.secUnit}`
                    : s.key === 'stealth' && effSpec.suppressed
                      ? t.stats.suppressedShort
                      : s.rawValueText;
              return (
                <div key={s.key} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-1 text-[10px]">
                    <span className="truncate tracking-wider text-zinc-400">
                      {localizeStatLabel(lang, s.key)}
                    </span>
                    <span
                      className={`tabular-nums font-semibold ${
                        s.delta > 0
                          ? 'text-teal-300'
                          : s.delta < 0
                            ? 'text-rose-300'
                            : 'text-zinc-200'
                      }`}
                    >
                      {displayValue}
                    </span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden bg-white/12">
                    {/* Base stock level */}
                    <div
                      className="absolute inset-y-0 left-0 bg-zinc-400/75"
                      style={{ width: `${Math.min(s.base, s.value)}%` }}
                    />
                    {/* Delta gain or loss */}
                    {s.delta > 0 && (
                      <div
                        className="absolute inset-y-0 bg-teal-400"
                        style={{ left: `${s.base}%`, width: `${s.delta}%` }}
                      />
                    )}
                    {s.delta < 0 && (
                      <div
                        className="absolute inset-y-0 bg-rose-400/85"
                        style={{ left: `${s.value}%`, width: `${-s.delta}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Action Bar */}
      <footer className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-t border-white/12 bg-zinc-950/85 px-5 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-gs-back="true"
            onClick={onClose}
            className="flex cursor-pointer items-center gap-1.5 border border-white/20 bg-white/5 px-4 py-2 font-mono-hud text-[11px] font-semibold tracking-[0.12em] text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {gs.back}
          </button>

          <button
            type="button"
            data-gs-strip="true"
            onClick={handleStripAll}
            className="flex cursor-pointer items-center gap-1.5 border border-white/15 px-3.5 py-2 font-mono-hud text-[11px] tracking-[0.1em] text-zinc-300 transition-colors hover:border-rose-400/60 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {gs.clearAll}
          </button>

          <button
            type="button"
            onClick={handleResetView}
            className="hidden cursor-pointer items-center gap-1.5 border border-white/15 px-3 py-2 font-mono-hud text-[11px] tracking-[0.1em] text-zinc-400 transition-colors hover:text-white sm:flex"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {gs.viewMode}
          </button>
        </div>

        <div className="flex items-center gap-4">
          <span className="hidden font-mono-hud text-[10px] tracking-wider text-zinc-500 lg:inline">
            {gs.dragHint}
          </span>
          <button
            type="button"
            data-gs-deploy="true"
            onClick={onDeploy}
            className="cursor-pointer bg-amber-500 px-6 py-2 font-display text-base font-bold tracking-[0.14em] text-zinc-950 transition-colors hover:bg-amber-400"
          >
            {gs.deploy}
          </button>
        </div>
      </footer>
    </div>
  );
}
