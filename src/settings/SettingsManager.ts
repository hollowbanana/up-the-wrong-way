import type { GameEventBus } from '../events';
import type { PlatformAdapter } from '../platform';
import type {
  GraphicsPreset,
  GraphicsSettings,
  InputAction,
  KeyBindingMap,
  PersistedSettings,
} from '../types';

const STORAGE_KEY = 'up_the_wrong_way_settings_v1';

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
    drawDistance: 145,
  },
  low: {
    preset: 'low',
    shadows: 'low',
    ambientLighting: 'medium',
    postProcessing: false,
    textureQuality: 'low',
    environmentalEffects: 'off',
    drawDistance: 100,
  },
  potato: {
    preset: 'potato',
    shadows: 'off',
    ambientLighting: 'low',
    postProcessing: false,
    textureQuality: 'potato',
    environmentalEffects: 'off',
    drawDistance: 65,
  },
};

export const DEFAULT_BINDINGS: KeyBindingMap = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  interact: 'KeyE',
  brace: 'KeyQ',
  gripLeft: 'Mouse0',
  gripRight: 'Mouse2',
  recover: 'KeyR',
  pause: 'Escape',
};

export function createDefaultSettings(): PersistedSettings {
  return {
    schemaVersion: 1,
    graphics: { ...GRAPHICS_PRESETS.medium },
    camera: {
      sensitivity: 1.0,
      distance: 4.6,
    },
    audio: {
      masterVolume: 0.75,
      musicVolume: 0.45,
      sfxVolume: 0.8,
    },
    bindings: { ...DEFAULT_BINDINGS },
  };
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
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
    if (!raw || typeof raw !== 'object') {
      this.settings = defaults;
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

    this.settings = {
      schemaVersion: 1,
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
        distance: clamp(c.distance, 2.5, 7.5, defaults.camera.distance),
      },
      audio: {
        masterVolume: clamp(a.masterVolume, 0, 1, defaults.audio.masterVolume),
        musicVolume: clamp(a.musicVolume, 0, 1, defaults.audio.musicVolume),
        sfxVolume: clamp(a.sfxVolume, 0, 1, defaults.audio.sfxVolume),
      },
      bindings: {
        ...DEFAULT_BINDINGS,
        ...(typeof b === 'object' ? b : {}),
      },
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
        distance: clamp(
          partial.distance ?? this.settings.camera.distance,
          2.5,
          7.5,
          4.6,
        ),
      },
    };
    this.commit();
  }

  updateAudio(partial: Partial<PersistedSettings['audio']>): void {
    this.settings = {
      ...this.settings,
      audio: {
        masterVolume: clamp(partial.masterVolume ?? this.settings.audio.masterVolume, 0, 1, 0.75),
        musicVolume: clamp(partial.musicVolume ?? this.settings.audio.musicVolume, 0, 1, 0.45),
        sfxVolume: clamp(partial.sfxVolume ?? this.settings.audio.sfxVolume, 0, 1, 0.8),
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
