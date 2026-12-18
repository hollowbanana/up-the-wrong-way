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
  catchHeld: boolean;
  catchPressed: boolean;
  catchReleased: boolean;
  sprintHeld: boolean;
  activeDevice: InputDeviceType;
}

const ACTION_LABELS: Record<InputAction, string> = {
  moveForward: 'Move / Weight Forward',
  moveBackward: 'Move / Weight Backward',
  moveLeft: 'Move / Weight Left',
  moveRight: 'Move / Weight Right',
  jump: 'Jump',
  catch: 'Catch / Maintain Grip (Hold)',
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
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private gameplayActive = false;

  private prevCatchHeld = false;
  private prevPadJump = false;
  private prevPadPause = false;
  private prevPadL3 = false;
  private padSprintToggle = false;
  private activeDevice: InputDeviceType = 'keyboard';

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
      this.mouseLookX = 0;
      this.mouseLookY = 0;
      this.zoomDelta = 0;
      this.draggingLook = false;
      this.prevCatchHeld = false;
      this.padSprintToggle = false;
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.();
      }
      this.platform.setTouchControls(null);
    } else {
      this.platform.setTouchControls({
        dpad: 'wasd',
        a: { label: 'Jump', key: 'Space' },
        b: { label: 'Catch', key: 'E' },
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

  sample(): InputStateSnapshot {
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
    let catchHeld = this.isCodeDown(b.catch);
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

        // A / Cross (button 0) -> Jump
        const padJump = Boolean(pad.buttons[0]?.pressed);
        if (padJump) {
          this.setActiveDevice('gamepad');
          jumpHeld = true;
          if (!this.prevPadJump) jumpPressed = true;
        }
        this.prevPadJump = padJump;

        // RT / R2 (button 7) -> Catch / Maintain Grip (hold)
        const rtBtn = pad.buttons[7];
        const padCatch = Boolean(rtBtn && (rtBtn.pressed || rtBtn.value > 0.25));
        if (padCatch) {
          this.setActiveDevice('gamepad');
          catchHeld = true;
        }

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

    const catchPressed = catchHeld && !this.prevCatchHeld;
    const catchReleased = !catchHeld && this.prevCatchHeld;
    this.prevCatchHeld = catchHeld;

    const snapshot: InputStateSnapshot = {
      moveX,
      moveZ,
      mouseLookX: this.mouseLookX,
      mouseLookY: this.mouseLookY,
      orbitYawInput: Math.max(-1, Math.min(1, orbitYawInput)),
      orbitPitchInput: Math.max(-1, Math.min(1, orbitPitchInput)),
      zoomDelta: this.zoomDelta,
      jumpHeld,
      jumpPressed,
      catchHeld,
      catchPressed,
      catchReleased,
      sprintHeld,
      activeDevice: this.activeDevice,
    };

    this.mouseLookX = 0;
    this.mouseLookY = 0;
    this.zoomDelta = 0;
    this.justPressedCodes.clear();
    return snapshot;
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
      this.pauseHandler?.();
      return;
    }

    if (e.code === 'F3' && this.gameplayActive) {
      e.preventDefault();
      this.debugToggleHandler?.();
      return;
    }

    if (!this.gameplayActive) return;

    this.setActiveDevice('keyboard');

    if (e.code === 'Space' || e.code.startsWith('Arrow')) {
      e.preventDefault();
    }

    if (!this.pressedCodes.has(e.code)) {
      this.justPressedCodes.add(e.code);
    }
    this.pressedCodes.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressedCodes.delete(e.code);
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (this.rebindAction) {
      e.preventDefault();
      const code = `Mouse${e.button}`;
      const action = this.rebindAction;
      const cb = this.rebindCallback;
      this.rebindAction = null;
      this.rebindCallback = null;
      this.settings.setBinding(action, code);
      cb?.(code);
      return;
    }

    if (!this.gameplayActive) return;
    if (e.target !== this.canvas) return;

    this.setActiveDevice('keyboard');

    // Optional mouse orbit: engage drag-look cleanly without forcing pointer lock
    if (!this.platform.isTouchDevice()) {
      this.draggingLook = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private readonly onMouseUp = (): void => {
    this.draggingLook = false;
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.gameplayActive) return;
    if (document.pointerLockElement === this.canvas) {
      this.mouseLookX += e.movementX;
      this.mouseLookY += e.movementY;
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.mouseLookX += dx;
      this.mouseLookY += dy;
    }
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
    this.draggingLook = false;
    this.prevCatchHeld = false;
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
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    this.platform.setTouchControls(null);
  }
}
