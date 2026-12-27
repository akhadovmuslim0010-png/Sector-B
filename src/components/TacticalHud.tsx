import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Crosshair, Gamepad2, Pause, Sun, Users, Vibrate, VibrateOff, Volume2, VolumeX } from 'lucide-react';
import { ENTERABLE_BUILDINGS, WARFARE_SECTORS } from '../game/deltaForceMap';
import {
  formatLocalizedRoomCode,
  getSectorText,
  getTranslations,
  isLocalKillerLabel,
  localizeKillFeedEntry,
  type LanguageCode,
} from '../game/i18n';
import { formatPerfBadgeText } from '../game/perfGovernor';
import { ARENA_COLLIDERS, type HudSnapshot, type WeaponId } from '../game/types';

interface TacticalHudProps {
  hud: HudSnapshot;
  lang: LanguageCode;
  isMobile?: boolean;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleHaptics: () => void;
  onToggleShadows: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
}

const COMPASS_LABELS: Array<{ deg: number; key: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' }> = [
  { deg: 0, key: 'N' },
  { deg: 45, key: 'NE' },
  { deg: 90, key: 'E' },
  { deg: 135, key: 'SE' },
  { deg: 180, key: 'S' },
  { deg: 225, key: 'SW' },
  { deg: 270, key: 'W' },
  { deg: 315, key: 'NW' },
];

const WEAPON_TABS: Array<[WeaponId, string, string]> = [
  ['m4a1x', '1', 'M4A1-X'],
  ['m870', '2', 'M870'],
  ['g18', '3', 'G18'],
];

export function TacticalHud({
  hud,
  lang,
  isMobile = false,
  onPause,
  onToggleMute,
  onToggleHaptics,
  onToggleShadows,
  onSwitchWeapon,
}: TacticalHudProps) {
  const t = getTranslations(lang);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const staticMapCacheRef = useRef<{ scale: number; canvas: HTMLCanvasElement } | null>(null);
  const ghostHpRef = useRef(hud.hp);
  const [roomCopied, setRoomCopied] = useState(false);

  const handleCopyRoom = () => {
    if (!hud.mp.roomCode) return;
    navigator.clipboard?.writeText(hud.mp.roomCode).catch(() => {});
    setRoomCopied(true);
    window.setTimeout(() => setRoomCopied(false), 1500);
  };

  // Smoothly decay trailing damage ghost bar
  useEffect(() => {
    if (hud.hp >= ghostHpRef.current) {
      ghostHpRef.current = hud.hp;
      return;
    }
    const timer = window.setTimeout(() => {
      ghostHpRef.current = Math.max(hud.hp, ghostHpRef.current - 6);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [hud.hp]);

  // Draw crisp live tactical minimap matching single-source ARENA_COLLIDERS
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(16, 22, 30, 0.82)';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(140, 170, 200, 0.08)';
    ctx.lineWidth = 1;
    const step = isMobile ? 16 : 24;
    for (let i = 0; i <= W; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(W, i);
      ctx.stroke();
    }

    const scale = isMobile ? 0.42 : 0.48;
    const cx = W * 0.5;
    const cy = H * 0.55;
    const toMap = (wx: number, wz: number): [number, number] => [
      cx + (wx - hud.playerX) * scale,
      cy + (wz - hud.playerZ) * scale,
    ];

    // Offscreen cache of static world roads, ARENA_COLLIDERS & ENTERABLE_BUILDINGS interior walls (drawn once per scale)
    const WORLD_MIN_X = -150;
    const WORLD_MIN_Z = -260;
    const WORLD_W = 300;
    const WORLD_H = 520;
    let cache = staticMapCacheRef.current;
    if (!cache || cache.scale !== scale) {
      const off = document.createElement('canvas');
      off.width = Math.ceil(WORLD_W * scale);
      off.height = Math.ceil(WORLD_H * scale);
      const octx = off.getContext('2d');
      if (octx) {
        const toOff = (wx: number, wz: number): [number, number] => [
          (wx - WORLD_MIN_X) * scale,
          (wz - WORLD_MIN_Z) * scale,
        ];

        // Main paved highway & cross-road network across the 500m operational zone
        octx.fillStyle = 'rgba(72, 82, 94, 0.56)';
        const [hX, hY] = toOff(-9.5, -238);
        octx.fillRect(hX, hY, 19 * scale, 476 * scale);
        const [wX, wY] = toOff(-124, -22.2);
        octx.fillRect(wX, wY, 116 * scale, 8.4 * scale);
        const [eX, eY] = toOff(8, -26.2);
        octx.fillRect(eX, eY, 110 * scale, 8.4 * scale);
        const [pX, pY] = toOff(-46, -134);
        octx.fillRect(pX, pY, 92 * scale, 48 * scale);

        // Standard arena structures & cover
        octx.lineWidth = 1;
        for (const c of ARENA_COLLIDERS) {
          const [mx, my] = toOff(c.x - c.w * 0.5, c.z - c.d * 0.5);
          const rw = Math.max(1.5, c.w * scale);
          const rh = Math.max(1.5, c.d * scale);
          if (c.kind === 'building' || c.kind === 'warehouse') {
            octx.fillStyle = 'rgba(78, 92, 108, 0.8)';
            octx.strokeStyle = 'rgba(175, 200, 220, 0.3)';
          } else if (c.kind === 'car' || c.kind === 'truck') {
            octx.fillStyle = 'rgba(155, 126, 94, 0.82)';
            octx.strokeStyle = 'rgba(225, 190, 148, 0.35)';
          } else if (c.kind === 'container') {
            octx.fillStyle = 'rgba(104, 124, 92, 0.8)';
            octx.strokeStyle = 'rgba(185, 205, 165, 0.32)';
          } else if (c.kind === 'watchtower') {
            octx.fillStyle = 'rgba(218, 178, 96, 0.85)';
            octx.strokeStyle = 'rgba(255, 228, 162, 0.55)';
          } else if (c.kind === 'sandbag' || c.kind === 'bunker') {
            octx.fillStyle = 'rgba(165, 148, 112, 0.72)';
            octx.strokeStyle = 'rgba(225, 210, 170, 0.28)';
          } else {
            octx.fillStyle = 'rgba(110, 118, 126, 0.7)';
            octx.strokeStyle = 'rgba(190, 200, 210, 0.25)';
          }
          octx.fillRect(mx, my, rw, rh);
          octx.strokeRect(mx, my, rw, rh);
        }

        // Operations ENTERABLE building interiors + interior room walls (distinct cyan blueprint)
        octx.save();
        for (const eb of ENTERABLE_BUILDINGS) {
          const [ex, ey] = toOff(eb.x - eb.w * 0.5, eb.z - eb.d * 0.5);
          const ew = eb.w * scale;
          const eh = eb.d * scale;
          octx.setLineDash([2, 1.5]);
          octx.fillStyle = 'rgba(56, 189, 248, 0.14)';
          octx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
          octx.lineWidth = 1;
          octx.fillRect(ex, ey, ew, eh);
          octx.strokeRect(ex, ey, ew, eh);

          if (eb.interiorWalls?.length) {
            octx.setLineDash([]);
            octx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
            octx.lineWidth = 1;
            for (const iw of eb.interiorWalls) {
              const halfLen = iw.length * 0.5;
              const wx1 = eb.x + iw.ox + (iw.axis === 'x' ? -halfLen : 0);
              const wz1 = eb.z + iw.oz + (iw.axis === 'z' ? -halfLen : 0);
              const wx2 = eb.x + iw.ox + (iw.axis === 'x' ? halfLen : 0);
              const wz2 = eb.z + iw.oz + (iw.axis === 'z' ? halfLen : 0);
              const [ix1, iy1] = toOff(wx1, wz1);
              const [ix2, iy2] = toOff(wx2, wz2);
              octx.beginPath();
              if (iw.doorOffset !== undefined) {
                const doorW = iw.doorWidth ?? 3.1;
                const dx = ix2 - ix1;
                const dz = iy2 - iy1;
                const segLen = Math.hypot(dx, dz) || 1;
                const doorOffsetPx = iw.doorOffset * scale;
                const halfGap = doorW * 0.5 * scale;
                const midFrac = 0.5 + doorOffsetPx / segLen;
                const gapStart = Math.max(0, midFrac - halfGap / segLen);
                const gapEnd = Math.min(1, midFrac + halfGap / segLen);
                octx.moveTo(ix1, iy1);
                octx.lineTo(ix1 + dx * gapStart, iy1 + dz * gapStart);
                octx.moveTo(ix1 + dx * gapEnd, iy1 + dz * gapEnd);
                octx.lineTo(ix2, iy2);
              } else {
                octx.moveTo(ix1, iy1);
                octx.lineTo(ix2, iy2);
              }
              octx.stroke();
            }
          }
        }
        octx.restore();
      }
      cache = { scale, canvas: off };
      staticMapCacheRef.current = cache;
    }

    const [drawX, drawY] = toMap(WORLD_MIN_X, WORLD_MIN_Z);
    ctx.drawImage(cache.canvas, drawX, drawY);

    // Draw all 6 Warfare Sector boundaries & labeled circles (A–F) colored by live owner
    const sectors = hud.sectors?.length ? hud.sectors : WARFARE_SECTORS.map((s) => ({ ...s, owner: s.initialOwner }));
    for (const s of sectors) {
      const [sxRaw, syRaw] = toMap(s.x, s.z);
      const pad = isMobile ? 7 : 9;
      const sx = Math.max(pad, Math.min(W - pad, sxRaw));
      const sy = Math.max(pad, Math.min(H - pad, syRaw));
      const inView = sxRaw >= pad && sxRaw <= W - pad && syRaw >= pad && syRaw <= H - pad;
      const strokeCol =
        s.owner === 'blu'
          ? 'rgba(56, 189, 248, 0.92)'
          : s.owner === 'red'
            ? 'rgba(239, 68, 68, 0.92)'
            : 'rgba(241, 245, 249, 0.85)';
      const fillCol =
        s.owner === 'blu'
          ? 'rgba(56, 189, 248, 0.18)'
          : s.owner === 'red'
            ? 'rgba(239, 68, 68, 0.18)'
            : 'rgba(241, 245, 249, 0.12)';
      ctx.beginPath();
      ctx.arc(sx, sy, inView ? Math.max(5.5, s.radius * scale) : isMobile ? 5 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = inView ? 1.2 : 1.0;
      ctx.stroke();
      ctx.fillStyle = s.owner === 'blu' ? '#bae6fd' : s.owner === 'red' ? '#fecaca' : '#ffffff';
      ctx.font = isMobile ? 'bold 7px IBM Plex Mono, monospace' : 'bold 8px IBM Plex Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.id, sx, sy);
    }

    for (const a of hud.minimapActors) {
      const [ax, ay] = toMap(a.x, a.z);
      if (ax < -4 || ax > W + 4 || ay < -4 || ay > H + 4) continue;
      if (a.isRemotePlayer) {
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(Math.PI * 0.25);
        const s = isMobile ? 3.1 : 3.8;
        ctx.fillStyle = '#34d399';
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 1;
        ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
        ctx.strokeRect(-s * 0.5, -s * 0.5, s, s);
        ctx.restore();
        continue;
      }
      ctx.beginPath();
      ctx.arc(ax, ay, a.team === 'blu' ? (isMobile ? 2.4 : 3.0) : isMobile ? 2.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = a.team === 'blu' ? '#5cb8ff' : '#ef5343';
      ctx.fill();
      if (a.firing) {
        ctx.beginPath();
        ctx.arc(ax, ay, isMobile ? 4.0 : 5.0, 0, Math.PI * 2);
        ctx.strokeStyle = a.team === 'blu' ? 'rgba(92,184,255,0.55)' : 'rgba(255,105,80,0.65)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#9be0ff';
    const r = isMobile ? 0.72 : 1;
    ctx.beginPath();
    ctx.moveTo(0, -6.5 * r);
    ctx.lineTo(4.6 * r, 5.0 * r);
    ctx.lineTo(0, 2.2 * r);
    ctx.lineTo(-4.6 * r, 5.0 * r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud.playerX, hud.playerZ, hud.playerYaw, hud.minimapActors, hud.sectors, isMobile]);

  const mins = Math.floor(hud.objectiveTimer / 60);
  const secs = hud.objectiveTimer % 60;
  const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Subtle low-HP & incoming damage peripheral vignette */}
      {(hud.lowHpVignette > 0 || hud.damageFlash > 0) && (
        <div
          className="absolute inset-0 transition-opacity duration-100"
          style={{
            background: `radial-gradient(circle at center, transparent 42%, rgba(165, 22, 18, ${Math.min(0.62, hud.lowHpVignette * 0.48 + hud.damageFlash * 0.42)}) 100%)`,
          }}
        />
      )}

      {/* Subtle tactile haptic edge impulse for keyboard/desktop (fire recoil, heavy blast, supersonic graze) */}
      {hud.hapticsEnabled && hud.hapticPulse > 0.08 && hud.hapticKind !== 'step' && hud.hapticKind !== 'none' && (
        <div
          data-haptic-pulse={hud.hapticKind}
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: hud.hapticPulse * (hud.hapticKind === 'heavy' ? 0.55 : hud.hapticKind === 'whiz' ? 0.42 : 0.24),
            boxShadow:
              hud.hapticKind === 'hurt'
                ? 'inset 0 0 85px rgba(220, 48, 38, 0.72)'
                : hud.hapticKind === 'heavy'
                  ? 'inset 0 0 95px rgba(255, 168, 72, 0.65)'
                  : hud.hapticKind === 'whiz'
                    ? 'inset 0 0 65px rgba(235, 240, 250, 0.5)'
                    : hud.hapticKind === 'hit'
                      ? 'inset 0 0 42px rgba(251, 191, 36, 0.35)'
                      : 'inset 0 0 38px rgba(255, 206, 128, 0.28)',
          }}
        />
      )}

      {/* Incoming directional hit arc */}
      {hud.damageDirAlpha > 0.04 && hud.damageDirAngle !== null && (
        <div
          className="absolute left-1/2 top-1/2 h-36 w-36 -translate-x-1/2 -translate-y-1/2 sm:h-40 sm:w-40"
          style={{
            opacity: hud.damageDirAlpha,
            transform: `translate(-50%, -50%) rotate(${(hud.damageDirAngle * 180) / Math.PI + 180}deg)`,
          }}
        >
          <div className="mx-auto h-2 w-12 rounded-full bg-red-500/85 shadow-[0_0_10px_rgba(239,68,68,0.85)]" />
        </div>
      )}

      {/* TOP-LEFT CORNER: Compact FPS Counter, Shadow Toggle & Multiplayer Status Badge */}
      {!isMobile && (
        <div
          className="pointer-events-auto absolute flex flex-col items-start gap-1.5"
          style={{
            top: 'max(0.6rem, env(safe-area-inset-top))',
            left: 'max(0.75rem, env(safe-area-inset-left))',
          }}
        >
          <div className="flex items-center gap-1.5">
            <div
              data-testid="fps-counter"
              className="flex h-[26px] items-center gap-1.5 border border-white/15 bg-zinc-950/75 px-2.5 font-mono-hud text-[10px] tracking-[0.04em] shadow-lg whitespace-nowrap"
            >
              <span
                className={`font-semibold tabular-nums leading-none ${
                  hud.perfBenchmarking
                    ? 'text-sky-300'
                    : hud.fps >= 55
                      ? 'text-emerald-300'
                      : hud.fps >= 45
                        ? 'text-amber-300'
                        : 'text-red-400'
                }`}
              >
                {formatPerfBadgeText(
                  {
                    mode: hud.perfMode,
                    tier: hud.perfTier,
                    benchmarking: hud.perfBenchmarking,
                    fps: hud.fps,
                    frameMs: hud.frameMs,
                  },
                  {
                    lockLabel: t.perf.lockShort,
                    bench: t.perf.benchShort,
                    auto: t.perf.autoLabel,
                    manual: t.perf.manualLabel,
                    tiers: t.perf.tiers,
                    fpsUnit: t.perf.fpsUnit,
                    msUnit: t.perf.msUnit,
                  }
                )}
              </span>
            </div>
            <button
              type="button"
              tabIndex={-1}
              data-testid="shadow-toggle-btn"
              title={hud.shadowsEnabled ? t.hud.shadowsOffTitle : t.hud.shadowsOnTitle}
              aria-label={hud.shadowsEnabled ? t.hud.shadowsOffAria : t.hud.shadowsOnAria}
              aria-pressed={hud.shadowsEnabled}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleShadows();
              }}
              className={`flex h-[26px] cursor-pointer items-center gap-1 border px-2 font-mono-hud text-[9px] tracking-[0.08em] shadow-lg transition-colors hover:bg-white/15 ${
                hud.shadowsEnabled
                  ? 'border-white/15 bg-zinc-950/75 text-amber-300'
                  : 'border-white/10 bg-zinc-950/60 text-zinc-500'
              }`}
            >
              <Sun className="h-3 w-3" />
              <span>K</span>
            </button>
          </div>

          {hud.mp.active && (
            <div
              data-testid="mp-status-badge"
              className="flex items-center gap-2.5 border border-white/20 bg-zinc-950/75 px-3 py-1.5 font-mono-hud text-[11px] shadow-lg"
            >
              <span
                className={`font-bold tracking-wider ${
                  hud.mp.role === 'host' ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {hud.mp.role === 'host' ? t.pause.host : t.pause.client}
              </span>
              <span className="h-3 w-px bg-white/15" />
              <span className="flex items-center gap-1 text-zinc-200">
                <Users className="h-3 w-3 text-zinc-400" />
                {hud.mp.playerCount}
              </span>
              <span className="h-3 w-px bg-white/15" />
              <button
                type="button"
                tabIndex={-1}
                title={t.hud.copyRoomCode}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleCopyRoom();
                }}
                className="flex cursor-pointer items-center gap-1 tracking-[0.12em] text-zinc-100 transition-colors hover:text-amber-300"
              >
                <span>{formatLocalizedRoomCode(lang, hud.mp.roomCode)}</span>
                {roomCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-zinc-400" />}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TOP-CENTER: Delta Force 6-Sector Warfare Bar (A–F) + Score */}
      <div
        className={
          isMobile
            ? `absolute flex flex-col items-center gap-1 ${hud.gamepadConnected ? 'left-[88px] right-[156px]' : 'left-[88px] right-[118px]'}`
            : 'absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-1'
        }
        style={{ top: 'max(0.5rem, env(safe-area-inset-top))' }}
      >
        <div
          className={`hud-bar-bg flex flex-col items-center border border-white/15 shadow-lg ${
            isMobile ? 'px-1.5 py-1' : 'px-4 py-1.5'
          }`}
        >
          {/* 6 Capture Sector Indicators (Friendly Blue / Neutral White / Hostile Red) */}
          <div className={`flex items-center ${isMobile ? 'gap-[3px]' : 'gap-1.5'}`}>
            {(hud.sectors ?? []).map((sec) => {
              const isActive = hud.activeSectorId === sec.id;
              const borderCol =
                sec.owner === 'blu'
                  ? 'border-sky-400 text-sky-300 bg-sky-500/20'
                  : sec.owner === 'red'
                    ? 'border-red-400 text-red-300 bg-red-500/20'
                    : 'border-white/75 text-white bg-white/15';
              const barCol =
                sec.owner === 'blu' ? 'bg-sky-400' : sec.owner === 'red' ? 'bg-red-400' : 'bg-white/80';
              return (
                <div
                  key={sec.id}
                  title={getSectorText(lang, sec.id, sec.name).name}
                  className={`relative flex flex-col items-center overflow-hidden border font-mono-hud font-bold leading-none ${
                    isMobile ? 'h-[18px] w-[18px] justify-center text-[9px]' : 'h-6 w-7 justify-center text-xs'
                  } ${borderCol} ${isActive ? 'ring-1 ring-amber-300' : ''}`}
                >
                  <span>{sec.id}</span>
                  <div className="absolute inset-x-0 bottom-0 h-[2px] bg-black/50">
                    <div
                      className={`h-full transition-all duration-150 ${barCol}`}
                      style={{ width: `${Math.min(100, Math.abs(sec.progress) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`mt-1 flex items-baseline font-display ${isMobile ? 'gap-1.5' : 'gap-3.5'}`}>
            <span className={`${isMobile ? 'text-[9px]' : 'text-xs'} font-bold tracking-wider text-sky-400`}>{t.hud.blu}</span>
            <span className={`font-mono-hud ${isMobile ? 'text-xs' : 'text-base'} font-bold leading-none text-white`}>
              {hud.bluScore}
            </span>
            <span className={`font-mono-hud ${isMobile ? 'text-[9px]' : 'text-[10px]'} text-zinc-400`}>[{timeStr}]</span>
            <span className={`font-mono-hud ${isMobile ? 'text-xs' : 'text-base'} font-bold leading-none text-white`}>
              {hud.redScore}
            </span>
            <span className={`${isMobile ? 'text-[9px]' : 'text-xs'} font-bold tracking-wider text-red-400`}>{t.hud.red}</span>
          </div>
        </div>
      </div>

      {/* TOP-RIGHT: Compact Utility Controls (Mute / Pause) + Minimal Killfeed */}
      <div
        className="pointer-events-auto absolute flex flex-col items-end gap-1.5"
        style={{
          top: 'max(0.5rem, env(safe-area-inset-top))',
          right: isMobile ? 'max(0.5rem, env(safe-area-inset-right))' : 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className={`flex items-center ${isMobile ? 'gap-1' : 'gap-1.5'}`}>
          {hud.gamepadConnected && (
            <div
              title={t.hud.gamepadConnected}
              aria-label={t.hud.gamepadConnected}
              className={`hud-panel-bg flex items-center justify-center border border-amber-400/50 text-amber-300 ${
                isMobile ? 'h-[34px] w-[34px] rounded-sm' : 'h-9 w-9'
              }`}
            >
              <Gamepad2 className="h-4 w-4" />
            </div>
          )}
          <button
            type="button"
            tabIndex={-1}
            title={hud.hapticsEnabled ? t.hud.hapticsOnTitle : t.hud.hapticsOffTitle}
            aria-label={hud.hapticsEnabled ? t.hud.hapticsOffAria : t.hud.hapticsOnAria}
            aria-pressed={hud.hapticsEnabled}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHaptics();
            }}
            className={`hud-panel-bg flex cursor-pointer items-center justify-center transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
              isMobile ? 'h-[34px] w-[34px] rounded-sm' : 'h-9 w-9'
            } ${hud.hapticsEnabled ? 'text-zinc-200' : 'text-zinc-500'}`}
          >
            {hud.hapticsEnabled ? (
              <Vibrate className={`h-4 w-4 ${hud.hapticPulse > 0.2 ? 'text-amber-300' : ''}`} />
            ) : (
              <VibrateOff className="h-4 w-4 text-red-400" />
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? t.hud.unmuteAria : t.hud.muteAria}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className={`hud-panel-bg flex cursor-pointer items-center justify-center text-zinc-200 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
              isMobile ? 'h-[34px] w-[34px] rounded-sm' : 'h-9 w-9'
            }`}
          >
            {hud.muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={t.hud.pauseAria}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className={`hud-panel-bg flex cursor-pointer items-center justify-center text-zinc-200 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
              isMobile ? 'h-[34px] w-[34px] rounded-sm' : 'h-9 w-9'
            }`}
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>

        {/* Dynamic Elimination Killfeed */}
        {hud.killFeed.length > 0 && (
          <div
            data-testid="tactical-killfeed"
            aria-live="polite"
            className="pointer-events-none mt-1.5 flex flex-col items-end gap-1"
          >
            {hud.killFeed.slice(0, isMobile ? 3 : 5).map((item) => {
              const age = Math.max(0, hud.elapsed - item.time);
              const fade = age > 4.2 ? Math.max(0, 1 - (age - 4.2) / 1.3) : 1;
              const isLocalKill = isLocalKillerLabel(item.killer);
              const loc = localizeKillFeedEntry(lang, item);
              const accentClass = isLocalKill
                ? 'border-r-2 border-amber-400 bg-zinc-950/72'
                : item.team === 'blu'
                  ? 'border-r-2 border-sky-400 bg-zinc-950/58'
                  : 'border-r-2 border-red-500 bg-zinc-950/64';

              return (
                <div
                  key={item.id}
                  data-killfeed-item="true"
                  style={{ opacity: Number(fade.toFixed(3)) }}
                  className={`killfeed-item flex items-center gap-1.5 px-2.5 py-1 transition-opacity duration-150 ${accentClass} ${
                    isMobile ? 'text-[10px]' : 'text-[11px]'
                  }`}
                >
                  <span
                    className={`font-display font-bold tracking-[0.04em] ${
                      isLocalKill
                        ? 'text-amber-300'
                        : item.team === 'blu'
                          ? 'text-sky-300'
                          : 'text-red-400'
                    }`}
                  >
                    {loc.killer}
                  </span>

                  <span className="flex items-center gap-1 px-1 font-mono-hud text-[9px] tracking-[0.08em] text-zinc-300">
                    <span>{loc.weapon}</span>
                    {item.headshot && (
                      <Crosshair
                        className="h-3 w-3 shrink-0 text-amber-400"
                        aria-label={t.hud.headshotAria}
                      />
                    )}
                  </span>

                  <span
                    className={`font-display font-semibold tracking-[0.04em] ${
                      item.team === 'blu' ? 'text-red-300' : 'text-sky-200'
                    }`}
                  >
                    {loc.victim}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* CENTER: Precision Dynamic Tactical Crosshair + Hit/Kill Marker X */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
        style={{
          transform:
            hud.hapticsEnabled && hud.hapticPulse > 0.1 && (hud.hapticKind === 'fire' || hud.hapticKind === 'heavy')
              ? `translate(-50%, -50%) scale(${(1 + hud.hapticPulse * (hud.hapticKind === 'heavy' ? 0.24 : 0.1)).toFixed(3)})`
              : 'translate(-50%, -50%)',
        }}
      >
        {!hud.ads && (
          <div className="relative h-1 w-1">
            <div className="absolute left-1/2 top-1/2 h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
            <div
              className="absolute left-1/2 h-2.5 w-[1.5px] -translate-x-1/2 bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ bottom: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute left-1/2 h-2.5 w-[1.5px] -translate-x-1/2 bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ top: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute top-1/2 h-[1.5px] w-2.5 -translate-y-1/2 bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ right: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute top-1/2 h-[1.5px] w-2.5 -translate-y-1/2 bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ left: `${hud.crosshairSpread}px` }}
            />
          </div>
        )}

        {hud.hitMarkerAlpha > 0.04 && (
          <svg
            className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2"
            style={{ opacity: hud.hitMarkerAlpha }}
            viewBox="0 0 28 28"
            fill="none"
            stroke={
              hud.hitMarker === 'headshot' ? '#fbbf24' : hud.hitMarker === 'kill' ? '#ef4444' : '#ffffff'
            }
            strokeWidth={hud.hitMarker === 'hit' ? '2' : '2.6'}
            strokeLinecap="round"
          >
            <path d="M5 5L10.5 10.5M23 5L17.5 10.5M5 23L10.5 17.5M23 23L17.5 17.5" />
          </svg>
        )}

        {hud.reloading && (
          <div className="absolute left-1/2 top-7 flex -translate-x-1/2 flex-col items-center gap-0.5">
            <div className="h-[3px] w-14 overflow-hidden bg-black/70 ring-1 ring-white/20">
              <div
                className="h-full bg-amber-300 transition-[width] duration-75"
                style={{ width: `${Math.round(Math.min(1, Math.max(0, hud.reloadProgress)) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {hud.interactHint && (
          <div className="font-mono-hud hud-text-shadow absolute left-1/2 top-9 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tracking-[0.14em] text-amber-300">
            {hud.interactHint}
          </div>
        )}
      </div>

      {/* MOBILE LAYOUT: Top-left compact minimap + HP/AP, Bottom-center weapon strip clear of thumb controls */}
      {isMobile ? (
        <>
          <div
            className="absolute flex flex-col gap-1"
            style={{
              top: 'max(0.5rem, env(safe-area-inset-top))',
              left: 'max(0.5rem, env(safe-area-inset-left))',
            }}
          >
            <div className="w-[80px] self-start overflow-hidden border border-white/25 shadow-lg">
              <canvas ref={minimapRef} width={80} height={68} className="block" />
            </div>
            {hud.mp.active && (
              <div
                data-testid="mp-status-badge"
                className="flex items-center justify-between gap-1 border border-white/20 bg-zinc-950/75 px-1.5 py-0.5 font-mono-hud text-[9px]"
              >
                <span className={hud.mp.role === 'host' ? 'font-bold text-amber-400' : 'font-bold text-emerald-400'}>
                  {hud.mp.role === 'host' ? 'H' : 'C'}·{hud.mp.playerCount}
                </span>
                <span className="truncate tracking-wider text-zinc-200">{formatLocalizedRoomCode(lang, hud.mp.roomCode)}</span>
              </div>
            )}
            <div className="hud-text-shadow flex items-baseline gap-1 font-mono-hud leading-none">
              <span className="text-sm font-bold text-white">{hud.hp}</span>
              <span className="text-[9px] font-semibold text-zinc-300">{t.hud.hp}</span>
              <span className="text-[10px] text-zinc-500">/</span>
              <span className="text-sm font-bold text-sky-300">{hud.ap}</span>
              <span className="text-[9px] font-semibold text-sky-300/80">{t.hud.ap}</span>
            </div>
            <div className="flex w-[80px] flex-col gap-[3px]">
              <div className="relative h-1 w-full overflow-hidden bg-black/65">
                <div
                  className="absolute inset-y-0 left-0 bg-amber-300/75 transition-all duration-200"
                  style={{ width: `${Math.max(0, Math.min(100, (ghostHpRef.current / hud.maxHp) * 100))}%` }}
                />
                <div
                  className={`absolute inset-y-0 left-0 transition-all duration-75 ${hud.hp < 35 ? 'bg-red-500' : 'bg-zinc-100'}`}
                  style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                />
              </div>
              <div className="relative h-[3px] w-full overflow-hidden bg-black/65">
                <div
                  className="absolute inset-y-0 left-0 bg-sky-400 transition-all duration-100"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.ap / hud.maxAp) * 100))}%` }}
                />
              </div>
            </div>
            <div
              data-testid="fps-counter"
              className="mt-0.5 inline-flex w-fit items-center border border-white/15 bg-zinc-950/75 px-1.5 py-0.5 font-mono-hud text-[8px] leading-none tracking-[0.02em] whitespace-nowrap"
            >
              <span
                className={`font-semibold tabular-nums ${
                  hud.perfBenchmarking
                    ? 'text-sky-300'
                    : hud.fps >= 55
                      ? 'text-emerald-300'
                      : hud.fps >= 45
                        ? 'text-amber-300'
                        : 'text-red-400'
                }`}
              >
                {`45+ | ${hud.perfBenchmarking ? t.perf.benchShort : `${hud.perfMode === 'auto' ? 'A' : 'M'}:${t.perf.tiers[hud.perfTier][0]}`} | ${hud.fps} (${Math.round(hud.frameMs)}${t.perf.msUnit})`}
              </span>
            </div>
          </div>

          {/* Bottom-center ammo & weapon switcher safely between joystick and fire arc */}
          <div
            data-mobile-control="true"
            className="pointer-events-auto absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-1"
            style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <div className="hud-text-shadow flex items-baseline gap-1.5 font-mono-hud leading-none">
              <span className="font-display text-sm font-bold tracking-wider text-zinc-200">{hud.weaponName}</span>
              <span className={`text-xl font-bold ${hud.ammo <= Math.ceil(hud.magSize * 0.25) ? 'text-amber-400' : 'text-white'}`}>
                {hud.ammo}
              </span>
              <span className="text-xs font-medium text-zinc-300">/ {hud.reserve}</span>
            </div>
            <div className="flex items-center gap-1">
              {WEAPON_TABS.map(([id, key]) => {
                const active = hud.weaponId === id;
                const shortLabel = id === 'm4a1x' ? 'M4' : id === 'm870' ? 'M870' : 'G18';
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.blur();
                      onSwitchWeapon(id);
                    }}
                    className={`font-mono-hud flex min-h-[30px] min-w-[40px] cursor-pointer items-center justify-center rounded-sm px-1.5 text-[10px] tracking-wider transition-colors ${
                      active
                        ? 'border border-amber-400/80 bg-amber-500/25 font-bold text-white'
                        : 'border border-white/15 bg-black/55 text-zinc-300'
                    }`}
                  >
                    {key}·{shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        /* DESKTOP LAYOUT (preserved exactly from verified round 2) */
        <>
          {/* BOTTOM-LEFT: HP / AP Readout + Live Tactical Minimap + Posture Silhouette */}
          <div className="absolute bottom-4 left-4 flex items-end gap-2.5">
            <div className="flex flex-col gap-1.5">
              <div className="hud-text-shadow flex items-baseline gap-1.5 font-mono-hud leading-none">
                <span className="text-xl font-bold text-white">{hud.hp}</span>
                <span className="text-[11px] font-semibold text-zinc-300">HP</span>
                <span className="mx-0.5 text-zinc-500">/</span>
                <span className="text-xl font-bold text-sky-300">{hud.ap}</span>
                <span className="text-[11px] font-semibold text-sky-300/80">AP</span>
              </div>
              <div className="flex w-36 flex-col gap-1">
                <div className="relative h-1.5 w-full overflow-hidden bg-black/65">
                  <div
                    className="absolute inset-y-0 left-0 bg-amber-300/75 transition-all duration-200"
                    style={{ width: `${Math.max(0, Math.min(100, (ghostHpRef.current / hud.maxHp) * 100))}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-75 ${hud.hp < 35 ? 'bg-red-500' : 'bg-zinc-100'}`}
                    style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                  />
                </div>
                <div className="relative h-1 w-full overflow-hidden bg-black/65">
                  <div
                    className="absolute inset-y-0 left-0 bg-sky-400 transition-all duration-100"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.ap / hud.maxAp) * 100))}%` }}
                  />
                </div>
              </div>

              <div className="overflow-hidden border border-white/25 shadow-xl">
                <canvas ref={minimapRef} width={144} height={124} className="block" />
              </div>
            </div>

            <div className="hud-panel-bg mb-0.5 flex h-11 w-11 items-center justify-center border border-white/20">
              {hud.crouching ? (
                <svg viewBox="0 0 28 28" className="h-7 w-7 text-white" fill="currentColor">
                  <circle cx="13" cy="8" r="2.6" />
                  <path d="M9 13h7l3 2.5h4v1.6h-5l-2-1.4-1.5 3.8 2.8 4.2-2.2 1.2-3.4-5.2-3 2.8H5.5v-2.2h2.4l2.2-2.5L9 13z" />
                </svg>
              ) : (
                <svg viewBox="0 0 28 28" className="h-7 w-7 text-white" fill="currentColor">
                  <circle cx="13" cy="5.5" r="2.6" />
                  <path d="M10 9.5h6l4 2.5h4v1.6h-4.6l-2.4-1.2v5l2 7.5h-2.5l-1.8-6-2.2 6H9.9l2-7.5v-5L10 9.5z" />
                </svg>
              )}
            </div>
          </div>

          {/* BOTTOM-RIGHT: Weapon Code, Ammo Counter, SVG Silhouette & Grenade Count */}
          <div className="absolute bottom-4 right-4 flex flex-col items-end gap-1.5">
            <div className="hud-text-shadow flex items-baseline gap-2.5 font-mono-hud">
              <span className="font-display text-xl font-bold tracking-wider text-zinc-200">{hud.weaponName}</span>
              <span className="text-sm text-zinc-500">//</span>
              <span className={`text-3xl font-bold leading-none ${hud.ammo <= Math.ceil(hud.magSize * 0.25) ? 'text-amber-400' : 'text-white'}`}>
                {hud.ammo}
              </span>
              <span className="text-lg font-medium text-zinc-300">/ {hud.reserve}</span>
            </div>
            {(hud.suppressed || hud.hasBayonet) && (
              <div className="hud-text-shadow flex items-center gap-3 font-mono-hud text-[10px] tracking-[0.14em]">
                {hud.suppressed && <span className="text-teal-300">{t.hud.suppressed}</span>}
                {hud.hasBayonet && <span className="text-amber-300">{t.hud.bayonetHint}</span>}
              </div>
            )}

            <div className="flex items-center gap-4 text-zinc-200">
              {hud.weaponId === 'm4a1x' && (
                <svg viewBox="0 0 110 34" className="h-7 w-24 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" fill="currentColor">
                  <path d="M2 14h16v3l6 1h12v-5h8v-4h16v4h26l2-3h4v3h14v2.5H92v2H72v3H54v9h-5v-9h-6l-2 9h-6l2-9h-9l-3 5h-5l1-5H2V14z" />
                </svg>
              )}
              {hud.weaponId === 'm870' && (
                <svg viewBox="0 0 110 30" className="h-6 w-24 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" fill="currentColor">
                  <path d="M2 16l18-5h28v-2h56v3.5H68v3H52v5h-6v-5H30l-12 7-16-2V16z" />
                </svg>
              )}
              {hud.weaponId === 'g18' && (
                <svg viewBox="0 0 64 34" className="h-6 w-14 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" fill="currentColor">
                  <path d="M9 7h45v7.5H33v4h-6l-2.5 12.5H13.5l4-16.5H9V7zm6 1.5h3v3h-3v-3z" />
                </svg>
              )}
              <div className="hud-text-shadow flex items-center gap-1 font-mono-hud">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
                  <path d="M10 2h5v3h-1.5v1.3C16.1 7 18 9.6 18 12.8c0 4-2.7 7.2-6 7.2s-6-3.2-6-7.2c0-3.2 1.9-5.8 4.5-6.5V5H10V2zm-2 9.5h8m-8 3h8" stroke="rgba(0,0,0,0.4)" strokeWidth="0.8" />
                </svg>
                <span className="text-base font-bold text-white">x{hud.grenades}</span>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 pt-0.5">
              {WEAPON_TABS.map(([id, key, label]) => {
                const active = hud.weaponId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSwitchWeapon(id);
                    }}
                    className={`font-mono-hud cursor-pointer px-2 py-0.5 text-[11px] tracking-wider transition-colors ${
                      active
                        ? 'border border-white/45 bg-white/15 font-semibold text-white'
                        : 'border border-white/10 bg-black/45 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {key} {label}
                  </button>
                );
              })}
            </div>
          </div>
          {/* BOTTOM-CENTER: Delta Force Tactical Compass Bearing */}
          <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5">
            <div className="font-mono-hud hud-text-shadow text-[11px] font-bold tracking-[0.14em] text-sky-300">
              {String(Math.round(hud.headingDeg) % 360).padStart(3, '0')}°
            </div>
            <div className="relative h-6 w-80 overflow-hidden border-t border-white/20 bg-zinc-950/45 px-2">
              {Array.from({ length: 24 }, (_, idx) => {
                const deg = idx * 15;
                let diff = deg - hud.headingDeg;
                if (diff > 180) diff -= 360;
                if (diff < -180) diff += 360;
                if (Math.abs(diff) > 75) return null;
                const pct = 50 + (diff / 75) * 48;
                const cardinal = COMPASS_LABELS.find((l) => l.deg === deg);
                return (
                  <div
                    key={deg}
                    className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                    style={{ left: `${pct}%` }}
                  >
                    <div className={`${cardinal ? 'h-2 bg-white/90' : 'h-1 bg-white/45'} w-px`} />
                    {cardinal && (
                      <span className="font-mono-hud hud-text-shadow mt-0.5 text-[10px] font-semibold tracking-wider text-white/90">
                        {t.hud.compass[cardinal.key]}
                      </span>
                    )}
                  </div>
                );
              })}
              <svg
                className="absolute top-0 left-1/2 h-1.5 w-2 -translate-x-1/2 text-sky-400"
                viewBox="0 0 10 6"
                fill="currentColor"
              >
                <path d="M5 6L10 0H0L5 6Z" />
              </svg>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
