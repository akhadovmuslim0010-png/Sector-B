import { applyGamepadDeadzone, getHapticProfile } from './rules';
import type { HapticEventKind } from './types';

export interface GamepadInputState {
  connected: boolean;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  fireHeld: boolean;
  fireJustPressed: boolean;
  adsHeld: boolean;
  sprintHeld: boolean;
  reloadJustPressed: boolean;
  grenadeJustPressed: boolean;
  switchJustPressed: boolean;
  jumpJustPressed: boolean;
  crouchJustPressed: boolean;
  pauseJustPressed: boolean;
}

interface GamepadHapticActuatorLike {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration?: number;
      weakMagnitude?: number;
      strongMagnitude?: number;
      leftTrigger?: number;
      rightTrigger?: number;
    }
  ) => Promise<unknown>;
  effects?: string[];
  type?: string;
}

type GamepadExtended = Omit<Gamepad, 'vibrationActuator' | 'hapticActuators'> & {
  vibrationActuator?: GamepadHapticActuatorLike | null;
  hapticActuators?: ReadonlyArray<{ pulse?: (value: number, duration: number) => Promise<unknown> }>;
};

const EMPTY_INPUT: GamepadInputState = {
  connected: false,
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  fireHeld: false,
  fireJustPressed: false,
  adsHeld: false,
  sprintHeld: false,
  reloadJustPressed: false,
  grenadeJustPressed: false,
  switchJustPressed: false,
  jumpJustPressed: false,
  crouchJustPressed: false,
  pauseJustPressed: false,
};

const HAPTICS_STORAGE_KEY = 'sektor_b_haptics_v1';

/**
 * Multi-channel tactile haptic feedback + Gamepad input controller:
 * 1. Gamepad API dual-rumble & impulse trigger-rumble (Xbox / DualSense / XInput)
 * 2. Mobile Navigator.vibrate pattern engine
 * 3. Desktop/keyboard visual-kinesthetic impulse signal (crosshair recoil kick, edge shockwave, pulse state)
 */
export class HapticEngine {
  private enabled = true;
  private connected = false;
  private activePadIndex: number | null = null;
  private lastVibrateMs = 0;
  private prevButtons: boolean[] = [];
  private userGestureSeen = false;

  // Decaying visual-tactile impulse for keyboard/desktop feedback
  public screenPulse = 0;
  public screenKind: 'none' | 'fire' | 'heavy' | 'hit' | 'hurt' | 'step' | 'whiz' = 'none';

  private onUserGesture = (): void => {
    this.userGestureSeen = true;
  };

  private onConnect = (e: GamepadEvent): void => {
    this.activePadIndex = e.gamepad.index;
    this.connected = true;
    // Brief tactile handshake confirming controller link
    this.trigger('weapon_switch', 0.85);
  };

  private onDisconnect = (e: GamepadEvent): void => {
    if (this.activePadIndex === e.gamepad.index) {
      this.activePadIndex = null;
      this.connected = false;
      this.prevButtons = [];
    }
  };

  constructor() {
    try {
      const saved = localStorage.getItem(HAPTICS_STORAGE_KEY);
      if (saved === '0') this.enabled = false;
    } catch {
      this.enabled = true;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this.onConnect);
      window.addEventListener('gamepaddisconnected', this.onDisconnect);
      window.addEventListener('pointerdown', this.onUserGesture, { once: true, passive: true });
      window.addEventListener('keydown', this.onUserGesture, { once: true, passive: true });
      window.addEventListener('touchstart', this.onUserGesture, { once: true, passive: true });
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    try {
      localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!enabled) {
      this.stopRumble();
      this.screenPulse = 0;
      this.screenKind = 'none';
    }
  }

  public isGamepadConnected(): boolean {
    return this.connected;
  }

  /**
   * Fire calibrated haptic feedback across gamepad motors, impulse triggers, mobile vibration,
   * and keyboard/desktop visual-kinesthetic pulse.
   */
  public trigger(event: HapticEventKind, intensity = 1.0): void {
    if (!this.enabled) return;
    const profile = getHapticProfile(event, intensity);

    // 1. Desktop / Keyboard tactile-visual impulse (stronger peaks overwrite weaker lingering pulses)
    if (profile.screenImpulse >= this.screenPulse * 0.88 && profile.screenKind !== 'none') {
      this.screenPulse = Math.min(1, profile.screenImpulse);
      this.screenKind = profile.screenKind;
    }

    // 2. Gamepad API dual-rumble & Xbox impulse trigger-rumble
    const pad = this.getActiveGamepad();
    if (pad) {
      const actuator = pad.vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        const supportsTriggers =
          Array.isArray(actuator.effects) && actuator.effects.includes('trigger-rumble');
        const effectType = supportsTriggers ? 'trigger-rumble' : 'dual-rumble';
        try {
          actuator
            .playEffect(effectType, {
              startDelay: 0,
              duration: profile.durationMs,
              weakMagnitude: profile.weak,
              strongMagnitude: profile.strong,
              leftTrigger: supportsTriggers ? profile.leftTrigger : undefined,
              rightTrigger: supportsTriggers ? profile.rightTrigger : undefined,
            })
            ?.catch(() => {});
        } catch {
          // Graceful fallback if browser rejects effect type
        }
      } else if (Array.isArray(pad.hapticActuators) && pad.hapticActuators[0]?.pulse) {
        try {
          pad.hapticActuators[0].pulse(Math.max(profile.strong, profile.weak), profile.durationMs)?.catch(() => {});
        } catch {
          // Ignore unsupported legacy API
        }
      }
      return;
    }

    // 3. Mobile / Android Chrome Vibration API fallback (only after real user gesture, throttled so motors never lock)
    const hasActivation =
      this.userGestureSeen ||
      (typeof navigator !== 'undefined' &&
        (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation?.hasBeenActive === true);
    if (
      hasActivation &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function' &&
      profile.vibratePattern.length > 0
    ) {
      const now = performance.now();
      const minGap = event === 'footstep_sprint' ? 140 : 45;
      if (now - this.lastVibrateMs >= minGap) {
        this.lastVibrateMs = now;
        try {
          navigator.vibrate(profile.vibratePattern);
        } catch {
          // Ignore blocked vibration calls
        }
      }
    }
  }

  public update(dt: number): void {
    this.screenPulse = Math.max(0, this.screenPulse - dt * 5.2);
    if (this.screenPulse <= 0.01) {
      this.screenPulse = 0;
      this.screenKind = 'none';
    }
  }

  public stopRumble(): void {
    const pad = this.getActiveGamepad();
    if (pad?.vibrationActuator?.playEffect) {
      try {
        pad.vibrationActuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: 10,
            weakMagnitude: 0,
            strongMagnitude: 0,
          })
          ?.catch(() => {});
      } catch {
        // ignore
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }

  private getActiveGamepad(): GamepadExtended | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    try {
      const pads = navigator.getGamepads();
      if (this.activePadIndex !== null && pads[this.activePadIndex]?.connected) {
        return pads[this.activePadIndex] as unknown as GamepadExtended;
      }
      for (let i = 0; i < pads.length; i++) {
        if (pads[i]?.connected) {
          this.activePadIndex = i;
          this.connected = true;
          return pads[i] as unknown as GamepadExtended;
        }
      }
    } catch {
      return null;
    }
    if (this.connected) {
      this.connected = false;
      this.activePadIndex = null;
    }
    return null;
  }

  /**
   * Poll standard XInput/DualSense gamepad layout with deadzone & edge-triggered actions.
   */
  public pollInput(): GamepadInputState {
    const pad = this.getActiveGamepad();
    if (!pad) return EMPTY_INPUT;

    const btn = (idx: number): boolean => {
      const b = pad.buttons[idx];
      return Boolean(b && (b.pressed || b.value > 0.35));
    };
    const just = (idx: number): boolean => btn(idx) && !this.prevButtons[idx];

    const rawLx = pad.axes[0] ?? 0;
    const rawLy = pad.axes[1] ?? 0;
    const rawRx = pad.axes[2] ?? 0;
    const rawRy = pad.axes[3] ?? 0;

    // Quadratic response curve on right stick for crisp micro-aiming & fast turns
    const dzRx = applyGamepadDeadzone(rawRx, 0.14);
    const dzRy = applyGamepadDeadzone(rawRy, 0.14);
    const lookX = Math.sign(dzRx) * dzRx * dzRx;
    const lookY = Math.sign(dzRy) * dzRy * dzRy;

    const state: GamepadInputState = {
      connected: true,
      moveX: applyGamepadDeadzone(rawLx, 0.15),
      moveY: -applyGamepadDeadzone(rawLy, 0.15), // Up on stick = +forward
      lookX,
      lookY,
      fireHeld: btn(7), // RT / R2
      fireJustPressed: just(7),
      adsHeld: btn(6), // LT / L2
      sprintHeld: btn(10), // L3
      reloadJustPressed: just(2), // X / Square
      grenadeJustPressed: just(5), // RB / R1
      switchJustPressed: just(4), // LB / L1
      jumpJustPressed: just(0), // A / Cross
      crouchJustPressed: just(1) || just(11), // B / Circle or R3
      pauseJustPressed: just(9), // Start / Options
    };

    this.prevButtons = pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.35)));
    return state;
  }

  public dispose(): void {
    this.stopRumble();
    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onConnect);
      window.removeEventListener('gamepaddisconnected', this.onDisconnect);
      window.removeEventListener('pointerdown', this.onUserGesture);
      window.removeEventListener('keydown', this.onUserGesture);
      window.removeEventListener('touchstart', this.onUserGesture);
    }
  }
}
