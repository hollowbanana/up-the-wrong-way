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
  distance: number;
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

export type InputAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'interact'
  | 'brace'
  | 'gripLeft'
  | 'gripRight'
  | 'recover'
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
  implementedInPhase0: boolean;
  fogColor: string;
  skyZenith: string;
  skyHorizon: string;
}

export type SurfaceType = 'concrete' | 'rusted_steel' | 'wood' | 'hazard';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'climb_grip'
  | 'brace'
  | 'dazed'
  | 'recover';

export interface HandGripState {
  gripping: boolean;
  canGrip: boolean;
  worldPoint: { x: number; y: number; z: number } | null;
  surfaceNormal: { x: number; y: number; z: number } | null;
  surfaceType: SurfaceType;
}

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  sprinting: boolean;
  bracing: boolean;
  dazed: boolean;
  stamina: number;
  frustration: number;
  falls: number;
  altitude: number;
  peakAltitude: number;
  surfaceType: SurfaceType;
  animState: CharacterAnimState;
  leftGrip: boolean;
  rightGrip: boolean;
}

export interface GameHandle {
  state: {
    screen: GameScreen;
    score: number;
    lives: number;
    region: RegionId;
    regionName: string;
    graphicsPreset: GraphicsPreset;
    player: PlayerSnapshot;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setGraphicsPreset(preset: GraphicsPreset): void;
  teleportTo(x: number, y: number, z: number): void;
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
