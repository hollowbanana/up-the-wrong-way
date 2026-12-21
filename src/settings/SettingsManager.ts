import type { GameEventBus } from '../events';
import type { PlatformAdapter } from '../platform';
import type {
  GraphicsPreset,
  GraphicsSettings,
  InputAction,
  KeyBindingMap,
  PersistedSettings,
} from '../types';

const STORAGE_KEY = 'up_the_wrong_way_settings_v3';
const CURRENT_SCHEMA_VERSION = 3;

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsSettings> = {
  ultra: {
    preset: 'ultra',
    shadows: 'high',
    ambientLighting: 'high',
    postProcessing: true,
    textureQuality: 'high',
    environmentalEffects: 'high',
    drawDistance: 200,
  },
  medium: {
    preset: 'medium',
    shadows: 'medium',
    ambientLighting: 'medium',
    postProcessing: true,
    textureQuality: 'medium',
    environmentalEffects: 'medium',
    drawDistance: 150,
  },
  low: {
    preset: 'low',
    shadows: 'low',
    ambientLighting: 'medium',
    postProcessing: false,
    textureQuality: 'low',
    environmentalEffects: 'off',
    drawDistance: 105,
  },
  potato: {
    preset: 'potato',
    shadows: 'off',
    ambientLighting: 'low',
    postProcessing: false,
    textureQuality: 'potato',
    environmentalEffects: 'off',
    drawDistance: 70,
  },
};

export const DEFAULT_BINDINGS: KeyBindingMap = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  release: 'KeyE',
  sprint: 'ShiftLeft',
  camLeft: 'ArrowLeft',
  camRight: 'ArrowRight',
  camUp: 'ArrowUp',
  camDown: 'ArrowDown',
  pause: 'Escape',
};

export function createDefaultSettings(): PersistedSettings {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    graphics: { ...GRAPHICS_PRESETS.medium },
    camera: {
      sensitivity: 1.0,
      invertX: false,
      invertY: false,
      distance: 4.8,
      smoothing: 0.65,
    },
    audio: {
      masterVolume: 0.75,
      musicVolume: 0.42,
      sfxVolume: 0.82,
    },
    bindings: { ...DEFAULT_BINDINGS },
  };
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export class SettingsManager {
  private settings: PersistedSettings = createDefaultSettings();
  private readonly platform: PlatformAdapter;
  private readonly events: GameEventBus;

  constructor(platform: PlatformAdapter, events: GameEventBus) {
    this.platform = platform;
    this.events = events;
  }

  get current(): PersistedSettings {
    return this.settings;
  }

  async hydrate(): Promise<PersistedSettings> {
    const defaults = createDefaultSettings();
    const raw = await this.platform.loadJson<Partial<PersistedSettings>>(STORAGE_KEY, defaults);
    if (!raw || typeof raw !== 'object' || raw.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      this.settings = defaults;
      this.events.emit('settings:changed', this.settings);
      return this.settings;
    }

    const g = raw.graphics ?? defaults.graphics;
    const preset: GraphicsPreset =
      g.preset === 'ultra' || g.preset === 'medium' || g.preset === 'low' || g.preset === 'potato'
        ? g.preset
        : defaults.graphics.preset;

    const c = raw.camera ?? defaults.camera;
    const a = raw.audio ?? defaults.audio;
    const b = raw.bindings ?? defaults.bindings;

    const sanitizedBindings: KeyBindingMap = { ...DEFAULT_BINDINGS };
    if (typeof b === 'object' && b !== null) {
      for (const key of Object.keys(DEFAULT_BINDINGS) as InputAction[]) {
        const val = (b as Record<string, unknown>)[key];
        if (typeof val === 'string' && val.length > 0) {
          sanitizedBindings[key] = val;
        }
      }
    }

    this.settings = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      graphics: {
        preset,
        shadows:
          g.shadows === 'high' || g.shadows === 'medium' || g.shadows === 'low' || g.shadows === 'off'
            ? g.shadows
            : GRAPHICS_PRESETS[preset].shadows,
        ambientLighting:
          g.ambientLighting === 'high' || g.ambientLighting === 'medium' || g.ambientLighting === 'low'
            ? g.ambientLighting
            : GRAPHICS_PRESETS[preset].ambientLighting,
        postProcessing:
          typeof g.postProcessing === 'boolean'
            ? g.postProcessing
            : GRAPHICS_PRESETS[preset].postProcessing,
        textureQuality:
          g.textureQuality === 'high' ||
          g.textureQuality === 'medium' ||
          g.textureQuality === 'low' ||
          g.textureQuality === 'potato'
            ? g.textureQuality
            : GRAPHICS_PRESETS[preset].textureQuality,
        environmentalEffects:
          g.environmentalEffects === 'high' ||
          g.environmentalEffects === 'medium' ||
          g.environmentalEffects === 'off'
            ? g.environmentalEffects
            : GRAPHICS_PRESETS[preset].environmentalEffects,
        drawDistance: clamp(g.drawDistance, 45, 240, GRAPHICS_PRESETS[preset].drawDistance),
      },
      camera: {
        sensitivity: clamp(c.sensitivity, 0.2, 2.5, defaults.camera.sensitivity),
        invertX: typeof c.invertX === 'boolean' ? c.invertX : defaults.camera.invertX,
        invertY: typeof c.invertY === 'boolean' ? c.invertY : defaults.camera.invertY,
        distance: clamp(c.distance, 2.8, 8.0, defaults.camera.distance),
        smoothing: clamp(c.smoothing, 0.2, 1.0, defaults.camera.smoothing),
      },
      audio: {
        masterVolume: clamp(a.masterVolume, 0, 1, defaults.audio.masterVolume),
        musicVolume: clamp(a.musicVolume, 0, 1, defaults.audio.musicVolume),
        sfxVolume: clamp(a.sfxVolume, 0, 1, defaults.audio.sfxVolume),
      },
      bindings: sanitizedBindings,
    };

    this.events.emit('settings:changed', this.settings);
    return this.settings;
  }

  applyGraphicsPreset(preset: GraphicsPreset): void {
    this.settings = {
      ...this.settings,
      graphics: { ...GRAPHICS_PRESETS[preset] },
    };
    this.commit();
  }

  updateGraphics(partial: Partial<GraphicsSettings>): void {
    this.settings = {
      ...this.settings,
      graphics: {
        ...this.settings.graphics,
        ...partial,
      },
    };
    this.commit();
  }

  updateCamera(partial: Partial<PersistedSettings['camera']>): void {
    this.settings = {
      ...this.settings,
      camera: {
        sensitivity: clamp(
          partial.sensitivity ?? this.settings.camera.sensitivity,
          0.2,
          2.5,
          1.0,
        ),
        invertX: partial.invertX ?? this.settings.camera.invertX,
        invertY: partial.invertY ?? this.settings.camera.invertY,
        distance: clamp(partial.distance ?? this.settings.camera.distance, 2.8, 8.0, 4.8),
        smoothing: clamp(partial.smoothing ?? this.settings.camera.smoothing, 0.2, 1.0, 0.65),
      },
    };
    this.commit();
  }

  updateAudio(partial: Partial<PersistedSettings['audio']>): void {
    this.settings = {
      ...this.settings,
      audio: {
        masterVolume: clamp(partial.masterVolume ?? this.settings.audio.masterVolume, 0, 1, 0.75),
        musicVolume: clamp(partial.musicVolume ?? this.settings.audio.musicVolume, 0, 1, 0.42),
        sfxVolume: clamp(partial.sfxVolume ?? this.settings.audio.sfxVolume, 0, 1, 0.82),
      },
    };
    this.commit();
  }

  setBinding(action: InputAction, code: string): void {
    this.settings = {
      ...this.settings,
      bindings: {
        ...this.settings.bindings,
        [action]: code,
      },
    };
    this.commit();
  }

  resetDefaults(): void {
    this.settings = createDefaultSettings();
    this.commit();
  }

  private commit(): void {
    this.events.emit('settings:changed', this.settings);
    void this.platform.saveJson(STORAGE_KEY, this.settings);
  }
}
