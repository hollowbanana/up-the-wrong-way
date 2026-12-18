import type { PlatformAdapter } from '../platform';
import type { SettingsManager } from '../settings/SettingsManager';
import type { InputAction, KeyBindingMap } from '../types';

export interface InputStateSnapshot {
  moveX: number;
  moveZ: number;
  lookDeltaX: number;
  lookDeltaY: number;
  zoomDelta: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  sprintHeld: boolean;
  interactHeld: boolean;
  interactPressed: boolean;
  braceHeld: boolean;
  gripLeftHeld: boolean;
  gripRightHeld: boolean;
  recoverPressed: boolean;
}

const ACTION_LABELS: Record<InputAction, string> = {
  moveForward: 'Move Forward',
  moveBackward: 'Move Backward',
  moveLeft: 'Move Left',
  moveRight: 'Move Right',
  jump: 'Jump',
  sprint: 'Sprint',
  interact: 'Grab / Interact',
  brace: 'Brace & Stabilize',
  gripLeft: 'Left-Hand Grip',
  gripRight: 'Right-Hand Grip',
  recover: 'Balance Recovery',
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
  return code;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly settings: SettingsManager;
  private readonly platform: PlatformAdapter;

  private readonly pressedCodes = new Set<string>();
  private readonly justPressedCodes = new Set<string>();

  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private gameplayActive = false;

  private rebindAction: InputAction | null = null;
  private rebindCallback: ((code: string) => void) | null = null;
  private pauseHandler: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, settings: SettingsManager, platform: PlatformAdapter) {
    this.canvas = canvas;
    this.settings = settings;
    this.platform = platform;
    this.bindListeners();
  }

  onPauseRequested(handler: () => void): void {
    this.pauseHandler = handler;
  }

  setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.pressedCodes.clear();
      this.justPressedCodes.clear();
      this.lookDeltaX = 0;
      this.lookDeltaY = 0;
      this.zoomDelta = 0;
      this.draggingLook = false;
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.();
      }
      this.platform.setTouchControls(null);
    } else {
      this.platform.setTouchControls({
        dpad: 'wasd',
        a: { label: 'Jump', key: 'Space' },
        b: { label: 'Grip', key: 'E' },
        x: { label: 'Brace', key: 'Q' },
        y: { label: 'Recover', key: 'R' },
        look: (dx: number, dy: number) => {
          this.lookDeltaX += dx * 1.4;
          this.lookDeltaY += dy * 1.4;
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

    let moveX = 0;
    let moveZ = 0;
    if (this.isCodeDown(b.moveForward) || this.pressedCodes.has('ArrowUp')) moveZ += 1;
    if (this.isCodeDown(b.moveBackward) || this.pressedCodes.has('ArrowDown')) moveZ -= 1;
    if (this.isCodeDown(b.moveRight) || this.pressedCodes.has('ArrowRight')) moveX += 1;
    if (this.isCodeDown(b.moveLeft) || this.pressedCodes.has('ArrowLeft')) moveX -= 1;

    let jumpHeld = this.isCodeDown(b.jump);
    let jumpPressed = this.isCodeJustPressed(b.jump);
    let sprintHeld = this.isCodeDown(b.sprint);
    let interactHeld = this.isCodeDown(b.interact);
    let interactPressed = this.isCodeJustPressed(b.interact);
    let braceHeld = this.isCodeDown(b.brace);
    let gripLeftHeld = this.isCodeDown(b.gripLeft);
    let gripRightHeld = this.isCodeDown(b.gripRight);
    let recoverPressed = this.isCodeJustPressed(b.recover);

    // Hardware gamepad support (standard mapping)
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const pad of pads) {
        if (!pad) continue;
        const lx = Math.abs(pad.axes[0] ?? 0) > 0.18 ? pad.axes[0] : 0;
        const ly = Math.abs(pad.axes[1] ?? 0) > 0.18 ? pad.axes[1] : 0;
        const rx = Math.abs(pad.axes[2] ?? 0) > 0.18 ? pad.axes[2] : 0;
        const ry = Math.abs(pad.axes[3] ?? 0) > 0.18 ? pad.axes[3] : 0;
        moveX += lx;
        moveZ -= ly;
        this.lookDeltaX += rx * 14;
        this.lookDeltaY += ry * 10;
        if (pad.buttons[0]?.pressed) jumpHeld = true;
        if (pad.buttons[1]?.pressed) braceHeld = true;
        if (pad.buttons[2]?.pressed) interactHeld = true;
        if (pad.buttons[3]?.pressed) recoverPressed = true;
        if (pad.buttons[4]?.pressed || pad.buttons[6]?.pressed) gripLeftHeld = true;
        if (pad.buttons[5]?.pressed || pad.buttons[7]?.pressed) gripRightHeld = true;
        if (pad.buttons[10]?.pressed) sprintHeld = true;
        break;
      }
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const snapshot: InputStateSnapshot = {
      moveX,
      moveZ,
      lookDeltaX: this.lookDeltaX,
      lookDeltaY: this.lookDeltaY,
      zoomDelta: this.zoomDelta,
      jumpHeld,
      jumpPressed,
      sprintHeld,
      interactHeld,
      interactPressed,
      braceHeld,
      gripLeftHeld,
      gripRightHeld,
      recoverPressed,
    };

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.justPressedCodes.clear();
    return snapshot;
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

    if (!this.gameplayActive) return;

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

    const code = `Mouse${e.button}`;
    if (!this.pressedCodes.has(code)) {
      this.justPressedCodes.add(code);
    }
    this.pressedCodes.add(code);

    // Engage pointer lock on primary canvas click on desktop; fallback to drag-look if unavailable
    if (document.pointerLockElement !== this.canvas && !this.platform.isTouchDevice()) {
      try {
        const res = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            /* fallback to drag look */
          });
        }
      } catch {
        // Fallback drag look
      }
      this.draggingLook = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.pressedCodes.delete(`Mouse${e.button}`);
    this.draggingLook = false;
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.gameplayActive) return;
    if (document.pointerLockElement === this.canvas) {
      this.lookDeltaX += e.movementX;
      this.lookDeltaY += e.movementY;
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.lookDeltaX += dx;
      this.lookDeltaY += dy;
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.gameplayActive) return;
    this.zoomDelta += Math.sign(e.deltaY) * 0.35;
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
