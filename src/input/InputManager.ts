import type { GameEventBus } from '../events';
import type { PlatformAdapter } from '../platform';
import type { SettingsManager } from '../settings/SettingsManager';
import type { InputAction, InputDeviceType, KeyBindingMap } from '../types';

export interface InputStateSnapshot {
  moveX: number;
  moveZ: number;
  /** Instantaneous pointer/drag pixel delta for optional mouse look */
  mouseLookX: number;
  mouseLookY: number;
  /** Continuous angular orbit input [-1..1] from Arrow keys or Controller Right Stick */
  orbitYawInput: number;
  orbitPitchInput: number;
  zoomDelta: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  releaseHeld: boolean;
  releasePressed: boolean;
  sprintHeld: boolean;
  activeDevice: InputDeviceType;
}

const ACTION_LABELS: Record<InputAction, string> = {
  moveForward: 'Move / Weight Forward',
  moveBackward: 'Move / Weight Backward',
  moveLeft: 'Move / Weight Left',
  moveRight: 'Move / Weight Right',
  jump: 'Jump / Catch / Mantle',
  release: 'Drop / Release Ledge',
  sprint: 'Sprint',
  camLeft: 'Camera Orbit Left',
  camRight: 'Camera Orbit Right',
  camUp: 'Camera Orbit Up',
  camDown: 'Camera Orbit Down',
  pause: 'Pause / Settings',
};

export function getActionLabel(action: InputAction): string {
  return ACTION_LABELS[action];
}

export function formatBindingCode(code: string): string {
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Mouse2') return 'RMB';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  return code;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly settings: SettingsManager;
  private readonly platform: PlatformAdapter;
  private readonly events: GameEventBus;

  private readonly pressedCodes = new Set<string>();
  private readonly justPressedCodes = new Set<string>();

  private mouseLookX = 0;
  private mouseLookY = 0;
  private zoomDelta = 0;
  private gameplayActive = false;

  private prevPadJump = false;
  private prevPadRelease = false;
  private prevPadPause = false;
  private prevPadL3 = false;
  private padSprintToggle = false;
  private activeDevice: InputDeviceType = 'keyboard';

  // Pending edge latches: preserved across 0-step render frames (e.g. 120Hz/144Hz)
  // and consumed exactly once on the first fixed physics step that runs!
  private pendingJumpPressed = false;
  private pendingReleasePressed = false;

  private rebindAction: InputAction | null = null;
  private rebindCallback: ((code: string) => void) | null = null;
  private pauseHandler: (() => void) | null = null;
  private debugToggleHandler: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    settings: SettingsManager,
    platform: PlatformAdapter,
    events: GameEventBus,
  ) {
    this.canvas = canvas;
    this.settings = settings;
    this.platform = platform;
    this.events = events;
    if (this.platform.isTouchDevice()) {
      this.activeDevice = 'touch';
    }
    this.bindListeners();
  }

  get device(): InputDeviceType {
    return this.activeDevice;
  }

  onPauseRequested(handler: () => void): void {
    this.pauseHandler = handler;
  }

  onDebugToggleRequested(handler: () => void): void {
    this.debugToggleHandler = handler;
  }

  setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.pressedCodes.clear();
      this.justPressedCodes.clear();
      this.pendingJumpPressed = false;
      this.pendingReleasePressed = false;
      this.mouseLookX = 0;
      this.mouseLookY = 0;
      this.zoomDelta = 0;
      this.prevPadJump = false;
      this.prevPadRelease = false;
      this.padSprintToggle = false;
      this.exitPointerLock();
      this.platform.setTouchControls(null);
    } else {
      // Sync gamepad button latch state so holding A/B across pause/resume never emits a phantom rising edge
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (const pad of pads) {
          if (!pad || !pad.connected) continue;
          this.prevPadJump = Boolean(pad.buttons[0]?.pressed);
          this.prevPadRelease = Boolean(pad.buttons[1]?.pressed);
          break;
        }
      }
      this.platform.setTouchControls({
        dpad: 'wasd',
        a: { label: 'Jump/Grab', key: 'Space' },
        b: { label: 'Drop', key: 'E' },
        x: { label: 'Sprint', key: 'ShiftLeft' },
        look: (dx: number, dy: number) => {
          this.setActiveDevice('touch');
          this.mouseLookX += dx * 1.4;
          this.mouseLookY += dy * 1.4;
        },
        zoom: true,
      });
    }
  }

  startRebind(action: InputAction, onCaptured: (code: string) => void): void {
    this.rebindAction = action;
    this.rebindCallback = onCaptured;
  }

  cancelRebind(): void {
    this.rebindAction = null;
    this.rebindCallback = null;
  }

  private isPointerLocked = false;
  private ignoreNextLockedMoves = 0;

  get pointerLocked(): boolean {
    return this.isPointerLocked;
  }

  requestPointerLock(): void {
    if (!this.gameplayActive) return;
    if (this.platform.isTouchDevice()) return;
    if (document.pointerLockElement === this.canvas) return;
    if (typeof this.canvas.requestPointerLock !== 'function') return;

    try {
      const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Safely ignore pointer-lock denial/unavailability
          this.isPointerLocked = document.pointerLockElement === this.canvas;
          this.events.emit('input:pointerlock_changed', this.isPointerLocked);
        });
      }
    } catch {
      // Safely ignore synchronous pointer-lock errors
      this.isPointerLocked = false;
      this.events.emit('input:pointerlock_changed', false);
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore
      }
    }
    if (this.isPointerLocked) {
      this.isPointerLocked = false;
      this.mouseLookX = 0;
      this.mouseLookY = 0;
      this.events.emit('input:pointerlock_changed', false);
    }
  }

  private setActiveDevice(device: InputDeviceType): void {
    if (this.activeDevice !== device) {
      this.activeDevice = device;
      this.events.emit('input:device_changed', device);
    }
  }

  private isCodeDown(code: string): boolean {
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      return this.pressedCodes.has('ShiftLeft') || this.pressedCodes.has('ShiftRight');
    }
    return this.pressedCodes.has(code);
  }

  private isCodeJustPressed(code: string): boolean {
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      return this.justPressedCodes.has('ShiftLeft') || this.justPressedCodes.has('ShiftRight');
    }
    return this.justPressedCodes.has(code);
  }

  /**
   * Samples continuous inputs once per render frame and latches any rising-edge
   * triggers (jumpPressed, releasePressed) into pending flags so high-refresh-rate
   * 0-step frames NEVER drop inputs and low-FPS multi-step frames NEVER duplicate edge triggers.
   */
  sampleFrame(): InputStateSnapshot {
    const b: KeyBindingMap = this.settings.current.bindings;

    // 1. Keyboard inputs (100% playable without mouse)
    let moveX = 0;
    let moveZ = 0;
    if (this.isCodeDown(b.moveForward)) moveZ += 1;
    if (this.isCodeDown(b.moveBackward)) moveZ -= 1;
    if (this.isCodeDown(b.moveRight)) moveX += 1;
    if (this.isCodeDown(b.moveLeft)) moveX -= 1;

    let orbitYawInput = 0;
    let orbitPitchInput = 0;
    if (this.isCodeDown(b.camLeft)) orbitYawInput -= 1;
    if (this.isCodeDown(b.camRight)) orbitYawInput += 1;
    if (this.isCodeDown(b.camUp)) orbitPitchInput -= 1;
    if (this.isCodeDown(b.camDown)) orbitPitchInput += 1;

    let jumpHeld = this.isCodeDown(b.jump);
    let jumpPressed = this.isCodeJustPressed(b.jump);
    let releaseHeld = this.isCodeDown(b.release);
    let releasePressed = this.isCodeJustPressed(b.release);
    let sprintHeld = this.isCodeDown(b.sprint);

    // 2. Controller inputs (Hardware Gamepad API — standard mapping)
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const pad of pads) {
        if (!pad || !pad.connected) continue;

        const rawLx = pad.axes[0] ?? 0;
        const rawLy = pad.axes[1] ?? 0;
        const lMag = Math.hypot(rawLx, rawLy);
        let lx = 0;
        let ly = 0;
        if (lMag > 0.16) {
          const scaled = Math.min(1, (lMag - 0.16) / 0.84);
          lx = (rawLx / lMag) * scaled;
          ly = (rawLy / lMag) * scaled;
          this.setActiveDevice('gamepad');
        }

        const rawRx = pad.axes[2] ?? 0;
        const rawRy = pad.axes[3] ?? 0;
        const rMag = Math.hypot(rawRx, rawRy);
        let rx = 0;
        let ry = 0;
        if (rMag > 0.16) {
          const scaled = Math.min(1, (rMag - 0.16) / 0.84);
          rx = (rawRx / rMag) * scaled;
          ry = (rawRy / rMag) * scaled;
          this.setActiveDevice('gamepad');
        }

        moveX += lx;
        moveZ -= ly;
        orbitYawInput += rx;
        orbitPitchInput += ry;

        // A / Cross (button 0) -> Universal Jump / Catch / Mantle / Bar Release (strictly rising-edge)
        const padJump = Boolean(pad.buttons[0]?.pressed);
        if (padJump) {
          this.setActiveDevice('gamepad');
          jumpHeld = true;
          if (!this.prevPadJump) jumpPressed = true;
        }
        this.prevPadJump = padJump;

        // B / Circle (button 1) -> Secondary Drop / Release Ledge (strictly rising-edge)
        const padRelease = Boolean(pad.buttons[1]?.pressed);
        if (padRelease) {
          this.setActiveDevice('gamepad');
          releaseHeld = true;
          if (!this.prevPadRelease) releasePressed = true;
        }
        this.prevPadRelease = padRelease;

        // Left stick click (button 10) -> Sprint (hold or toggle while moving)
        const padL3 = Boolean(pad.buttons[10]?.pressed);
        if (padL3 && !this.prevPadL3) {
          this.setActiveDevice('gamepad');
          this.padSprintToggle = !this.padSprintToggle;
        }
        this.prevPadL3 = padL3;
        if (lMag < 0.18) {
          this.padSprintToggle = false;
        }
        if (padL3 || this.padSprintToggle) {
          sprintHeld = true;
        }

        // Options / Menu (button 9) -> Pause
        const padPause = Boolean(pad.buttons[9]?.pressed);
        if (padPause && !this.prevPadPause) {
          this.setActiveDevice('gamepad');
          this.pauseHandler?.();
        }
        this.prevPadPause = padPause;

        break;
      }
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    // Latch edge triggers into pending flags until consumed by a fixed physics step
    if (jumpPressed) this.pendingJumpPressed = true;
    if (releasePressed) this.pendingReleasePressed = true;

    const snapshot: InputStateSnapshot = {
      moveX,
      moveZ,
      mouseLookX: this.mouseLookX,
      mouseLookY: this.mouseLookY,
      orbitYawInput: Math.max(-1, Math.min(1, orbitYawInput)),
      orbitPitchInput: Math.max(-1, Math.min(1, orbitPitchInput)),
      zoomDelta: this.zoomDelta,
      jumpHeld,
      jumpPressed: this.pendingJumpPressed,
      releaseHeld,
      releasePressed: this.pendingReleasePressed,
      sprintHeld,
      activeDevice: this.activeDevice,
    };

    this.mouseLookX = 0;
    this.mouseLookY = 0;
    this.zoomDelta = 0;
    this.justPressedCodes.clear();
    return snapshot;
  }

  /**
   * Produces a per-fixed-step input snapshot from the current frame's continuous state,
   * transferring any latched edge triggers exactly once and clearing them.
   */
  consumeFixedStepInput(frameSnap: InputStateSnapshot): InputStateSnapshot {
    const stepSnap: InputStateSnapshot = {
      ...frameSnap,
      jumpPressed: this.pendingJumpPressed,
      releasePressed: this.pendingReleasePressed,
    };
    this.pendingJumpPressed = false;
    this.pendingReleasePressed = false;
    return stepSnap;
  }

  /** Convenience single-step sampler used by deterministic sim(seconds) */
  sample(): InputStateSnapshot {
    const frameSnap = this.sampleFrame();
    return this.consumeFixedStepInput(frameSnap);
  }

  /** Poll gamepad pause even while paused so Options/Menu can close Settings */
  pollPausedGamepad(): void {
    const pads = navigator.getGamepads?.();
    if (!pads) return;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const padPause = Boolean(pad.buttons[9]?.pressed);
      if (padPause && !this.prevPadPause) {
        this.setActiveDevice('gamepad');
        this.pauseHandler?.();
      }
      this.prevPadPause = padPause;
      break;
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.rebindAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        this.cancelRebind();
        return;
      }
      const action = this.rebindAction;
      const cb = this.rebindCallback;
      this.rebindAction = null;
      this.rebindCallback = null;
      this.settings.setBinding(action, e.code);
      cb?.(e.code);
      return;
    }

    if (e.code === this.settings.current.bindings.pause) {
      if (!e.repeat) {
        this.pauseHandler?.();
      }
      return;
    }

    if (e.code === 'F3' && this.gameplayActive) {
      e.preventDefault();
      if (!e.repeat) {
        this.debugToggleHandler?.();
      }
      return;
    }

    if (!this.gameplayActive) return;

    this.setActiveDevice('keyboard');

    if (
      e.code === 'Space' ||
      e.code === this.settings.current.bindings.jump ||
      e.code.startsWith('Arrow')
    ) {
      e.preventDefault();
    }

    // Ignore OS key-repeat for rising-edge triggers (prevents repeated jump triggers while held)
    if (!e.repeat && !this.pressedCodes.has(e.code)) {
      this.justPressedCodes.add(e.code);
    }
    this.pressedCodes.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressedCodes.delete(e.code);
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    const code = `Mouse${e.button}`;
    if (this.rebindAction) {
      e.preventDefault();
      const action = this.rebindAction;
      const cb = this.rebindCallback;
      this.rebindAction = null;
      this.rebindCallback = null;
      this.settings.setBinding(action, code);
      cb?.(code);
      return;
    }

    if (!this.gameplayActive) return;

    // Only interact with canvas clicks (leave UI buttons/settings/inputs clickable)
    if (e.target !== this.canvas && !this.isPointerLocked) return;

    this.setActiveDevice('keyboard');

    // Track mouse button bindings (if user bound catch/jump/etc. to LMB/RMB) without conflicting with camera
    if (!this.pressedCodes.has(code)) {
      this.justPressedCodes.add(code);
    }
    this.pressedCodes.add(code);

    // Request Pointer Lock on left-click inside active gameplay canvas when unlocked
    if (!this.isPointerLocked && e.target === this.canvas && e.button === 0) {
      this.requestPointerLock();
    }
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.pressedCodes.delete(`Mouse${e.button}`);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.gameplayActive) return;
    if (document.pointerLockElement !== this.canvas) return;

    // Discard first locked move event to prevent Chromium lock-entry delta spikes
    if (this.ignoreNextLockedMoves > 0) {
      this.ignoreNextLockedMoves -= 1;
      return;
    }

    // Clamp extreme single-event deltas to avoid sudden camera jumps
    const dx = Math.max(-140, Math.min(140, e.movementX));
    const dy = Math.max(-140, Math.min(140, e.movementY));
    this.mouseLookX += dx;
    this.mouseLookY += dy;
  };

  private readonly onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    this.isPointerLocked = locked;
    // Clear any residual look delta on lock/unlock to prevent camera jumps
    this.mouseLookX = 0;
    this.mouseLookY = 0;
    if (locked) {
      this.ignoreNextLockedMoves = 1;
    }
    this.events.emit('input:pointerlock_changed', locked);
  };

  private readonly onPointerLockError = (): void => {
    this.isPointerLocked = false;
    this.mouseLookX = 0;
    this.mouseLookY = 0;
    this.events.emit('input:pointerlock_changed', false);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.gameplayActive) return;
    this.zoomDelta += Math.sign(e.deltaY) * 0.4;
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (this.gameplayActive || e.target === this.canvas) {
      e.preventDefault();
    }
  };

  private readonly onBlur = (): void => {
    this.pressedCodes.clear();
    this.justPressedCodes.clear();
    this.pendingJumpPressed = false;
    this.pendingReleasePressed = false;
    this.mouseLookX = 0;
    this.mouseLookY = 0;
    this.prevPadJump = false;
    this.prevPadRelease = false;
  };

  private bindListeners(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
  }

  dispose(): void {
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.platform.setTouchControls(null);
  }
}
