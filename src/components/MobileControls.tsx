import { useRef, useState } from 'react';
import { ArrowUp, Bomb, ChevronDown, Crosshair, RotateCw } from 'lucide-react';
import { getTranslations, type LanguageCode } from '../game/i18n';
import type { HudSnapshot } from '../game/types';

interface MobileControlsProps {
  hud: HudSnapshot;
  lang: LanguageCode;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFire: (active: boolean) => void;
  onToggleAds: () => void;
  onReload: () => void;
  onGrenade: () => void;
  onToggleCrouch: () => void;
  onJump: () => void;
}

const JOY_MAX_RADIUS = 44;

function safeSetPointerCapture(el: Element, pointerId: number): void {
  try {
    if (typeof el.setPointerCapture === 'function') {
      el.setPointerCapture(pointerId);
    }
  } catch {
    // Ignore InvalidStateError / NotFoundError on inactive, canceled, or synthetic pointers
  }
}

export function MobileControls({
  hud,
  lang,
  onMove,
  onLook,
  onFire,
  onToggleAds,
  onReload,
  onGrenade,
  onToggleCrouch,
  onJump,
}: MobileControlsProps) {
  const m = getTranslations(lang).mobile;
  // Multi-touch pointer tracking refs so movement + aiming + shooting work simultaneously
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const firePointerId = useRef<number | null>(null);
  const lastFireLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [joyActive, setJoyActive] = useState(false);
  const [fireActive, setFireActive] = useState(false);

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenter.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    setJoyActive(true);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyActive(false);
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onMove(0, 0);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(JOY_MAX_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`;
    }
    onMove(ox / JOY_MAX_RADIUS, -oy / JOY_MAX_RADIUS);
  };

  // Right-side transparent swipe pad for smooth FPS camera look
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    lastLook.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastLook.current.x;
    const dy = e.clientY - lastLook.current.y;
    lastLook.current = { x: e.clientX, y: e.clientY };
    onLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (firePointerId.current !== null) return;
    firePointerId.current = e.pointerId;
    lastFireLook.current = { x: e.clientX, y: e.clientY };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    setFireActive(true);
    onFire(true);
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lastFireLook.current.x;
    const dy = e.clientY - lastFireLook.current.y;
    lastFireLook.current = { x: e.clientX, y: e.clientY };
    onLook(dx, dy);
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (firePointerId.current !== e.pointerId) return;
    firePointerId.current = null;
    setFireActive(false);
    onFire(false);
  };

  return (
    <div
      data-mobile-control="true"
      className="pointer-events-none fixed inset-0 z-20 select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* Full right-side swipe-to-aim surface */}
      <div
        aria-label={m.lookArea}
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        onLostPointerCapture={handleLookUp}
        className="pointer-events-auto absolute inset-y-16 right-0 left-[38%]"
        style={{ touchAction: 'none' }}
      />

      {/* LEFT THUMB ZONE: Floating Virtual Analog Joystick */}
      <div
        aria-label={m.moveJoystick}
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        onLostPointerCapture={handleJoyUp}
        className="pointer-events-auto absolute bottom-6 left-5 flex h-28 w-28 items-center justify-center rounded-full border border-white/25 bg-black/35"
        style={{
          touchAction: 'none',
          bottom: 'max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))',
          left: 'max(1.25rem, calc(env(safe-area-inset-left) + 0.75rem))',
        }}
      >
        <div className="pointer-events-none h-20 w-20 rounded-full border border-dashed border-white/15" />
        {/* Sprint indicator notch at top of ring */}
        <div className="pointer-events-none absolute top-1.5 h-1.5 w-5 rounded-full bg-amber-400/50" />
        <div
          ref={joyKnobRef}
          className={`pointer-events-none absolute flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-lg transition-colors will-change-transform ${
            joyActive ? 'border-amber-400 bg-amber-400/35' : 'border-white/55 bg-white/20'
          }`}
          style={{
            transform: 'translate3d(0px, 0px, 0)',
          }}
        >
          <div className="h-3 w-3 rounded-full bg-white/80" />
        </div>
      </div>

      {/* Crouch Toggle above left joystick so bottom-center weapon strip stays unobstructed */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={m.crouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          onToggleCrouch();
        }}
        style={{
          touchAction: 'none',
          bottom: 'max(9.25rem, calc(env(safe-area-inset-bottom) + 8.75rem))',
          left: 'max(1.25rem, calc(env(safe-area-inset-left) + 0.75rem))',
        }}
        className={`pointer-events-auto absolute flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-full border shadow-lg active:scale-95 ${
          hud.crouching
            ? 'border-sky-300 bg-sky-500/65 text-white'
            : 'border-white/25 bg-black/55 text-zinc-100'
        }`}
      >
        <ChevronDown className="h-5 w-5" />
      </button>

      {/* RIGHT THUMB ARC: Primary Fire + ADS + Reload + Grenade + Jump */}
      <div
        className="pointer-events-none absolute h-[220px] w-[144px]"
        style={{
          bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.75rem))',
          right: 'max(0.75rem, calc(env(safe-area-inset-right) + 0.5rem))',
        }}
      >
        {/* Primary Fire Button (72px ergonomic circle — drag while holding to aim!) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={m.fire}
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          onLostPointerCapture={handleFireUp}
          style={{ touchAction: 'none', bottom: 10, right: 6 }}
          className={`pointer-events-auto absolute flex h-[72px] w-[72px] cursor-pointer items-center justify-center rounded-full border-2 shadow-xl transition-transform active:scale-95 ${
            fireActive
              ? 'border-amber-300 bg-amber-500/80 text-zinc-950'
              : 'border-amber-400/85 bg-black/55 text-amber-300'
          }`}
        >
          <Crosshair className="h-8 w-8" />
        </button>

        {/* ADS Scope Toggle */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={m.ads}
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleAds();
          }}
          style={{ touchAction: 'none', bottom: 98, right: 6 }}
          className={`pointer-events-auto absolute flex h-[48px] w-[48px] cursor-pointer flex-col items-center justify-center rounded-full border shadow-lg active:scale-95 ${
            hud.ads
              ? 'border-sky-300 bg-sky-500/70 text-white'
              : 'border-white/30 bg-black/55 text-zinc-100'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="6.5" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" />
            <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
          </svg>
        </button>

        {/* Jump */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={m.jump}
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          style={{ touchAction: 'none', bottom: 162, right: 12 }}
          className="pointer-events-auto absolute flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/55 text-zinc-100 shadow-lg active:scale-95 active:bg-white/25"
        >
          <ArrowUp className="h-5 w-5" />
        </button>

        {/* Reload */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={m.reload}
          onPointerDown={(e) => {
            e.stopPropagation();
            onReload();
          }}
          style={{ touchAction: 'none', bottom: 90, right: 72 }}
          className="pointer-events-auto absolute flex h-[46px] w-[46px] cursor-pointer items-center justify-center rounded-full border border-white/30 bg-black/55 text-zinc-100 shadow-lg active:scale-95 active:bg-white/25"
        >
          <RotateCw className={`h-5 w-5 ${hud.reloading ? 'animate-spin text-amber-400' : ''}`} />
        </button>

        {/* Grenade */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={m.grenade}
          onPointerDown={(e) => {
            e.stopPropagation();
            onGrenade();
          }}
          disabled={hud.grenades <= 0}
          style={{ touchAction: 'none', bottom: 152, right: 74 }}
          className={`pointer-events-auto absolute flex h-[46px] w-[46px] cursor-pointer flex-col items-center justify-center rounded-full border shadow-lg active:scale-95 ${
            hud.grenades > 0
              ? 'border-white/30 bg-black/55 text-zinc-100 active:bg-amber-500/40'
              : 'border-white/15 bg-black/35 text-zinc-500'
          }`}
        >
          <Bomb className="h-4 w-4" />
          <span className="font-mono-hud text-[9px] font-bold leading-none">{hud.grenades}</span>
        </button>
      </div>
    </div>
  );
}
