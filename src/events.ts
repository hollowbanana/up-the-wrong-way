import EventEmitter from 'eventemitter3';
import type {
  GameScreen,
  PersistedSettings,
  PlayerSnapshot,
  RegionDefinition,
  SurfaceType,
} from './types';

export interface GameEventMap {
  'screen:changed': (screen: GameScreen) => void;
  'settings:changed': (settings: PersistedSettings) => void;
  'region:changed': (region: RegionDefinition) => void;
  'player:telemetry': (snapshot: PlayerSnapshot) => void;
  'player:jump': () => void;
  'player:land': (impactSpeed: number, surface: SurfaceType) => void;
  'player:footstep': (surface: SurfaceType) => void;
  'player:grip': (hand: 'left' | 'right', engaged: boolean) => void;
  'player:brace': (engaged: boolean) => void;
  'player:fall_daze': (fallDistance: number, totalFalls: number) => void;
  'player:recover': () => void;
  'status:banner': (message: string | null) => void;
  'ui:click': () => void;
}

export class GameEventBus extends EventEmitter<GameEventMap> {}
