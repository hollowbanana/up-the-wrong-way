import EventEmitter from 'eventemitter3';
import type {
  CatchKind,
  FrustrationTier,
  GameScreen,
  InputDeviceType,
  MovementState,
  PersistedSettings,
  PlayerSnapshot,
  RegionDefinition,
  SurfaceType,
} from './types';

export interface GameEventMap {
  'screen:changed': (screen: GameScreen) => void;
  'settings:changed': (settings: PersistedSettings) => void;
  'region:changed': (region: RegionDefinition) => void;
  'input:device_changed': (device: InputDeviceType) => void;
  'input:pointerlock_changed': (locked: boolean) => void;
  'player:telemetry': (snapshot: PlayerSnapshot) => void;
  'player:state_changed': (next: MovementState, prev: MovementState) => void;
  'player:jump': (sprinting: boolean) => void;
  'player:land': (impactSpeed: number, surface: SurfaceType) => void;
  'player:footstep': (surface: SurfaceType, speedRatio: number) => void;
  'player:stop_scuff': (surface: SurfaceType) => void;
  'player:catch': (surface: SurfaceType, kind: CatchKind) => void;
  'player:release': (launchSpeed: number) => void;
  'player:swing_whoosh': (intensity: number) => void;
  'player:cloth_rustle': (intensity: number) => void;
  'player:slip': (surface: SurfaceType) => void;
  'player:long_fall_start': (fallSpeed: number, frustrationTier: FrustrationTier) => void;
  'player:fall_impact': (fallDistance: number, totalFalls: number) => void;
  'player:recover': (frustrationTier: FrustrationTier, totalFalls: number) => void;
  'player:voice_idle': (frustrationTier: FrustrationTier) => void;
  'status:banner': (message: string | null) => void;
  'ui:click': () => void;
  'env:switch_activated': (id: string, label: string) => void;
  'env:structure_creak': (surface: SurfaceType, intensity: number) => void;
  'env:steam_warn': (distance: number) => void;
  'env:steam_burst': (distance: number) => void;
  'env:machinery_hum': (intensity: number) => void;
  'env:vibration': (intensity: number) => void;
  'top:section_voice': (cue: 'threshold' | 'quiet') => void;
  'top:ending_triggered': (payload: {
    completionTime: number;
    falls: number;
    frustrationTier: FrustrationTier;
    finalAltitude: number;
  }) => void;
  'run:reset': () => void;
}

export class GameEventBus extends EventEmitter<GameEventMap> {}
