import EventEmitter from 'eventemitter3';
import type {
  CatchKind,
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
  'player:fall_impact': (fallDistance: number, totalFalls: number) => void;
  'player:recover': () => void;
  'status:banner': (message: string | null) => void;
  'ui:click': () => void;
}

export class GameEventBus extends EventEmitter<GameEventMap> {}
