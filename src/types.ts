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
  | 'release'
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

export type SurfaceType = 'concrete' | 'rusted_steel' | 'wood' | 'hazard' | 'shingles';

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
  | 'LEDGE_HANG'
  | 'MANTLING'
  | 'RELEASING'
  | 'LANDING'
  | 'SLIPPING'
  | 'FALLING'
  | 'RECOVERING';

export type CatchKind = 'auto' | 'precision';
export type CatchShape = 'bar' | 'ledge';
export type CatchInteractionType = 'OVERHEAD_SWING' | 'LEDGE';

export type LedgeCategory =
  | 'concrete_ledge'
  | 'metal_railing'
  | 'wooden_platform'
  | 'pipe_beam'
  | 'narrow_platform'
  | 'irregular_edge'
  | 'obstructed_ledge'
  | 'overhead_bar';

export interface CatchSurface {
  id: string;
  kind: CatchKind;
  interactionType: CatchInteractionType;
  shape: CatchShape;
  start: THREE.Vector3;
  end: THREE.Vector3;
  normal: THREE.Vector3;
  surface: SurfaceType;
  reachRadius: number;
  label: string;
  colliderHandle?: number;
  /** Whether sufficient clear standing space exists above the edge to auto-climb */
  canClimb?: boolean;
  /** Measured standable depth inward from the ledge edge in meters */
  topDepth?: number;
  /** True when discovered automatically from world geometry rather than manually registered */
  autoDetected?: boolean;
  /** Semantic category of the detected surface/ledge */
  ledgeCategory?: LedgeCategory;
}

export interface CatchCandidate {
  surface: CatchSurface;
  point: THREE.Vector3;
  distance: number;
  alignment: number;
}

export interface CatchDiagnostics {
  nearestLabel: string;
  nearestKind: 'none' | CatchKind;
  nearestInteractionType: 'NONE' | CatchInteractionType;
  targetActive: boolean;
  handToTargetDist: number;
  eligible: boolean;
  freshPressDetected: boolean;
  rejectionReason: string;
}

export type FrustrationTier = 'DETERMINED' | 'ANNOYED' | 'EXASPERATED' | 'FUMING';

export type TestAreaId =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'SUMMIT'
  | 'D_A'
  | 'D_B'
  | 'D_C'
  | 'D_D'
  | 'D_E'
  | 'D_SUMMIT'
  | 'M_A'
  | 'M_B'
  | 'M_C'
  | 'M_D'
  | 'M_E'
  | 'M_SUMMIT'
  | 'WN_A'
  | 'WN_B'
  | 'WN_C'
  | 'WN_D'
  | 'WN_E'
  | 'WN_SUMMIT'
  | 'AE_A'
  | 'AE_B'
  | 'AE_C'
  | 'AE_D'
  | 'AE_E'
  | 'AE_SUMMIT'
  | 'TT_A'
  | 'TT_B'
  | 'TT_C'
  | 'TT_D'
  | 'TT_E'
  | 'TT_SUMMIT';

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
  mantling: boolean;
  mantlePhase: number;
  ledgeCanClimb: boolean;
  autoDetectedLedge: boolean;
  coyoteTimeRemaining: number;
  jumpBufferRemaining: number;
  slipping: boolean;
  recovering: boolean;
  narrowSurface: boolean;
  altitude: number;
  peakAltitude: number;
  falls: number;
  surfaceType: SurfaceType;
  activeInteractionType: 'NONE' | CatchInteractionType;
  catchableKind: 'none' | CatchKind;
  catchableInteractionType: 'NONE' | CatchInteractionType;
  catchableLabel: string;
  catchableCanClimb: boolean;
  catchableCategory: string;
  catchDiagnostics: CatchDiagnostics;
  swingAngle: number;
  swingSpeed: number;
  leanForward: number;
  leanSide: number;
  activeDevice: InputDeviceType;
  interactPrompt: string | null;
  onMovingPlatform: string | null;
  hazardWarning: string | null;
  frustrationLevel: number;
  frustrationTier: FrustrationTier;
}

export interface EnvironmentStatus {
  movingPlatformCount: number;
  unstableStructureCount: number;
  switchCount: number;
  dynamicPropCount: number;
  hangingPropCount: number;
  hazardCount: number;
  hoistPowered: boolean;
  hoistFloor: 'yard' | 'b5';
  winchBrakeActive: boolean;
  counterweightPhase: string;
  activeHazards: string[];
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
    elapsedTime: number;
    completed: boolean;
    completionTime: number | null;
    progressPercent: number;
    player: PlayerSnapshot;
    environment?: EnvironmentStatus;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setGraphicsPreset(preset: GraphicsPreset): void;
  teleportTo(x: number, y: number, z: number): void;
  teleportToArea(area: TestAreaId): void;
  setDebugOverlay(enabled: boolean): void;
  setJumpConfig(config: { coyoteTime?: number; jumpBufferTime?: number }): void;
  triggerInteract?(): boolean;
  triggerTopEnding?(): boolean;
  resetRun?(): void;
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
