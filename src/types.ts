import type * as THREE from 'three';

export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover';

export type GraphicsPreset = 'ultra' | 'medium' | 'low' | 'potato';

export type ShadowQuality = 'high' | 'medium' | 'low' | 'off';
export type AmbientQuality = 'high' | 'medium' | 'low';
export type TextureQuality = 'high' | 'medium' | 'low' | 'potato';
export type EnvEffectsQuality = 'high' | 'medium' | 'off';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  shadows: ShadowQuality;
  ambientLighting: AmbientQuality;
  postProcessing: boolean;
  textureQuality: TextureQuality;
  environmentalEffects: EnvEffectsQuality;
  drawDistance: number;
}

export interface CameraSettings {
  sensitivity: number;
  invertX: boolean;
  invertY: boolean;
  distance: number;
  smoothing: number;
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

export type InputDeviceType = 'keyboard' | 'gamepad' | 'touch';

export type InputAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'catch'
  | 'sprint'
  | 'camLeft'
  | 'camRight'
  | 'camUp'
  | 'camDown'
  | 'pause';

export type KeyBindingMap = Record<InputAction, string>;

export interface PersistedSettings {
  schemaVersion: number;
  graphics: GraphicsSettings;
  camera: CameraSettings;
  audio: AudioSettings;
  bindings: KeyBindingMap;
}

export type RegionId =
  | 'THE_BOTTOM'
  | 'THE_DISCARDED'
  | 'THE_MACHINE'
  | 'THE_WRONG_NEIGHBORHOOD'
  | 'ABOVE_EVERYTHING'
  | 'THE_TOP';

export interface RegionDefinition {
  id: RegionId;
  index: number;
  name: string;
  subtitle: string;
  minAltitude: number;
  maxAltitude: number;
  implementedInPhase1: boolean;
  fogColor: string;
  skyZenith: string;
  skyHorizon: string;
}

export type SurfaceType = 'concrete' | 'rusted_steel' | 'wood' | 'hazard';

export type MovementState =
  | 'IDLE'
  | 'WALKING'
  | 'RUNNING'
  | 'SPRINTING'
  | 'JUMPING'
  | 'AIRBORNE'
  | 'CATCHING'
  | 'HANGING'
  | 'SWINGING'
  | 'RELEASING'
  | 'LANDING'
  | 'SLIPPING'
  | 'FALLING'
  | 'RECOVERING';

export type CatchKind = 'auto' | 'precision';
export type CatchShape = 'bar' | 'ledge';

export interface CatchSurface {
  id: string;
  kind: CatchKind;
  shape: CatchShape;
  start: THREE.Vector3;
  end: THREE.Vector3;
  normal: THREE.Vector3;
  surface: SurfaceType;
  reachRadius: number;
  label: string;
  colliderHandle?: number;
}

export interface CatchCandidate {
  surface: CatchSurface;
  point: THREE.Vector3;
  distance: number;
  alignment: number;
}

export type TestAreaId = 'A' | 'B' | 'C' | 'D' | 'E' | 'SUMMIT';

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  yaw: number;
  state: MovementState;
  grounded: boolean;
  sprinting: boolean;
  catching: boolean;
  hanging: boolean;
  swinging: boolean;
  slipping: boolean;
  recovering: boolean;
  narrowSurface: boolean;
  altitude: number;
  peakAltitude: number;
  falls: number;
  surfaceType: SurfaceType;
  catchableKind: 'none' | CatchKind;
  catchableLabel: string;
  swingAngle: number;
  swingSpeed: number;
  leanForward: number;
  leanSide: number;
  activeDevice: InputDeviceType;
}

export interface GameHandle {
  state: {
    screen: GameScreen;
    score: number;
    lives: number;
    region: RegionId;
    regionName: string;
    graphicsPreset: GraphicsPreset;
    debugOverlay: boolean;
    player: PlayerSnapshot;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setGraphicsPreset(preset: GraphicsPreset): void;
  teleportTo(x: number, y: number, z: number): void;
  teleportToArea(area: TestAreaId): void;
  setDebugOverlay(enabled: boolean): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave?(
          callback: (reason: string) => Record<string, unknown> | unknown | void,
          options?: { intervalMs?: number; key?: string },
        ): () => void;
      };
      gamepad?: {
        setControls(controls: Record<string, unknown> | null): void;
      };
    };
  }
}
