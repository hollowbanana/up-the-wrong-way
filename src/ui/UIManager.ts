import type { GameEventBus } from '../events';
import { formatBindingCode, getActionLabel, type InputManager } from '../input/InputManager';
import type { PlatformAdapter } from '../platform';
import type { SettingsManager } from '../settings/SettingsManager';
import type {
  AmbientQuality,
  EnvEffectsQuality,
  GameScreen,
  GraphicsPreset,
  InputAction,
  PersistedSettings,
  PlayerSnapshot,
  ShadowQuality,
  TextureQuality,
} from '../types';

export interface UIActions {
  onPlay: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
}

const REBINDABLE_ACTIONS: InputAction[] = [
  'moveForward',
  'moveBackward',
  'moveLeft',
  'moveRight',
  'jump',
  'sprint',
  'interact',
  'brace',
  'gripLeft',
  'gripRight',
  'recover',
];

export class UIManager {
  private readonly events: GameEventBus;
  private readonly settings: SettingsManager;
  private readonly input: InputManager;
  private readonly platform: PlatformAdapter;
  private readonly actions: UIActions;

  private readonly titleOverlay: HTMLElement;
  private readonly btnPlay: HTMLButtonElement;
  private readonly btnTitleSettings: HTMLButtonElement;
  private readonly hudLayer: HTMLElement;
  private readonly hudAltitude: HTMLElement;
  private readonly hudRegion: HTMLElement;
  private readonly hudFalls: HTMLElement;
  private readonly hudStatusBanner: HTMLElement;
  private readonly badgeGripL: HTMLElement;
  private readonly badgeGripR: HTMLElement;
  private readonly hudStaminaFill: HTMLElement;
  private readonly hudControlHint: HTMLElement;
  private readonly btnHudSettings: HTMLButtonElement;

  private readonly settingsModal: HTMLElement;
  private readonly btnSettingsClose: HTMLButtonElement;
  private readonly btnResetDefaults: HTMLButtonElement;
  private readonly btnResumePlay: HTMLButtonElement;

  private readonly optShadows: HTMLSelectElement;
  private readonly optAmbient: HTMLSelectElement;
  private readonly optPostFx: HTMLSelectElement;
  private readonly optTextures: HTMLSelectElement;
  private readonly optEnvFx: HTMLSelectElement;
  private readonly optDrawDist: HTMLInputElement;
  private readonly valDrawDist: HTMLElement;

  private readonly optCamSens: HTMLInputElement;
  private readonly valCamSens: HTMLElement;
  private readonly optCamDist: HTMLInputElement;
  private readonly valCamDist: HTMLElement;
  private readonly optVolMaster: HTMLInputElement;
  private readonly valVolMaster: HTMLElement;
  private readonly optVolMusic: HTMLInputElement;
  private readonly valVolMusic: HTMLElement;
  private readonly optVolSfx: HTMLInputElement;
  private readonly valVolSfx: HTMLElement;

  private readonly bindingsList: HTMLElement;
  private readonly presetButtons: NodeListOf<HTMLButtonElement>;
  private readonly tabButtons: NodeListOf<HTMLButtonElement>;
  private readonly tabPanes: NodeListOf<HTMLElement>;

  private listeningButton: HTMLButtonElement | null = null;

  constructor(
    events: GameEventBus,
    settings: SettingsManager,
    input: InputManager,
    platform: PlatformAdapter,
    actions: UIActions,
  ) {
    this.events = events;
    this.settings = settings;
    this.input = input;
    this.platform = platform;
    this.actions = actions;

    this.titleOverlay = document.getElementById('title-overlay')!;
    this.btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
    this.btnTitleSettings = document.getElementById('btn-title-settings') as HTMLButtonElement;
    this.hudLayer = document.getElementById('hud-layer')!;
    this.hudAltitude = document.getElementById('hud-altitude')!;
    this.hudRegion = document.getElementById('hud-region')!;
    this.hudFalls = document.getElementById('hud-falls')!;
    this.hudStatusBanner = document.getElementById('hud-status-banner')!;
    this.badgeGripL = document.getElementById('badge-grip-l')!;
    this.badgeGripR = document.getElementById('badge-grip-r')!;
    this.hudStaminaFill = document.getElementById('hud-stamina-fill')!;
    this.hudControlHint = document.getElementById('hud-control-hint')!;
    this.btnHudSettings = document.getElementById('btn-hud-settings') as HTMLButtonElement;

    this.settingsModal = document.getElementById('settings-modal')!;
    this.btnSettingsClose = document.getElementById('btn-settings-close') as HTMLButtonElement;
    this.btnResetDefaults = document.getElementById('btn-reset-defaults') as HTMLButtonElement;
    this.btnResumePlay = document.getElementById('btn-resume-play') as HTMLButtonElement;

    this.optShadows = document.getElementById('opt-shadows') as HTMLSelectElement;
    this.optAmbient = document.getElementById('opt-ambient') as HTMLSelectElement;
    this.optPostFx = document.getElementById('opt-postfx') as HTMLSelectElement;
    this.optTextures = document.getElementById('opt-textures') as HTMLSelectElement;
    this.optEnvFx = document.getElementById('opt-envfx') as HTMLSelectElement;
    this.optDrawDist = document.getElementById('opt-draw-distance') as HTMLInputElement;
    this.valDrawDist = document.getElementById('val-draw-distance')!;

    this.optCamSens = document.getElementById('opt-cam-sens') as HTMLInputElement;
    this.valCamSens = document.getElementById('val-cam-sens')!;
    this.optCamDist = document.getElementById('opt-cam-dist') as HTMLInputElement;
    this.valCamDist = document.getElementById('val-cam-dist')!;
    this.optVolMaster = document.getElementById('opt-vol-master') as HTMLInputElement;
    this.valVolMaster = document.getElementById('val-vol-master')!;
    this.optVolMusic = document.getElementById('opt-vol-music') as HTMLInputElement;
    this.valVolMusic = document.getElementById('val-vol-music')!;
    this.optVolSfx = document.getElementById('opt-vol-sfx') as HTMLInputElement;
    this.valVolSfx = document.getElementById('val-vol-sfx')!;

    this.bindingsList = document.getElementById('bindings-list')!;
    this.presetButtons = document.querySelectorAll<HTMLButtonElement>('.preset-btn');
    this.tabButtons = document.querySelectorAll<HTMLButtonElement>('.tab-btn');
    this.tabPanes = document.querySelectorAll<HTMLElement>('.tab-pane');

    if (this.platform.isTouchDevice()) {
      this.hudControlHint.textContent = 'Stick Move · Drag Look · Jump · Grip · Brace · Recover';
    }

    this.bindDOM();
    this.bindEvents();
    this.syncSettingsUI(this.settings.current);
  }

  setReady(): void {
    this.btnPlay.disabled = false;
    this.btnPlay.dataset.gate = 'ready';
    this.btnPlay.textContent = 'PLAY';
  }

  setScreen(screen: GameScreen): void {
    const isTitle = screen === 'title';
    const isPlaying = screen === 'playing';
    const isPaused = screen === 'paused';

    this.titleOverlay.classList.toggle('hidden', !isTitle);
    this.hudLayer.classList.toggle('active', isPlaying || isPaused);
    this.settingsModal.classList.toggle('open', isPaused);

    if (!isPaused && this.listeningButton) {
      this.input.cancelRebind();
      this.listeningButton.classList.remove('listening');
      this.listeningButton = null;
    }
  }

  setSettingsOpen(open: boolean): void {
    this.settingsModal.classList.toggle('open', open);
    if (!open && this.listeningButton) {
      this.input.cancelRebind();
      this.listeningButton.classList.remove('listening');
      this.listeningButton = null;
    }
  }

  private bindDOM(): void {
    this.btnPlay.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.actions.onPlay();
    });

    this.btnTitleSettings.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.actions.onOpenSettings();
    });

    this.btnHudSettings.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.actions.onOpenSettings();
    });

    this.btnSettingsClose.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.actions.onCloseSettings();
    });

    this.btnResumePlay.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.actions.onCloseSettings();
    });

    this.btnResetDefaults.addEventListener('click', () => {
      this.events.emit('ui:click');
      this.settings.resetDefaults();
    });

    // Tabs
    this.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.events.emit('ui:click');
        const target = btn.dataset.tab;
        this.tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
        this.tabPanes.forEach((pane) => pane.classList.toggle('active', pane.id === `tab-${target}`));
      });
    });

    // Graphics presets
    this.presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.events.emit('ui:click');
        const preset = btn.dataset.preset as GraphicsPreset;
        this.settings.applyGraphicsPreset(preset);
      });
    });

    // Granular graphics controls
    this.optShadows.addEventListener('change', () => {
      this.settings.updateGraphics({ shadows: this.optShadows.value as ShadowQuality });
    });
    this.optAmbient.addEventListener('change', () => {
      this.settings.updateGraphics({ ambientLighting: this.optAmbient.value as AmbientQuality });
    });
    this.optPostFx.addEventListener('change', () => {
      this.settings.updateGraphics({ postProcessing: this.optPostFx.value === 'on' });
    });
    this.optTextures.addEventListener('change', () => {
      this.settings.updateGraphics({ textureQuality: this.optTextures.value as TextureQuality });
    });
    this.optEnvFx.addEventListener('change', () => {
      this.settings.updateGraphics({
        environmentalEffects: this.optEnvFx.value as EnvEffectsQuality,
      });
    });
    this.optDrawDist.addEventListener('input', () => {
      this.settings.updateGraphics({ drawDistance: Number(this.optDrawDist.value) });
    });

    // Camera & Audio sliders
    this.optCamSens.addEventListener('input', () => {
      this.settings.updateCamera({ sensitivity: Number(this.optCamSens.value) });
    });
    this.optCamDist.addEventListener('input', () => {
      this.settings.updateCamera({ distance: Number(this.optCamDist.value) });
    });
    this.optVolMaster.addEventListener('input', () => {
      this.settings.updateAudio({ masterVolume: Number(this.optVolMaster.value) });
    });
    this.optVolMusic.addEventListener('input', () => {
      this.settings.updateAudio({ musicVolume: Number(this.optVolMusic.value) });
    });
    this.optVolSfx.addEventListener('input', () => {
      this.settings.updateAudio({ sfxVolume: Number(this.optVolSfx.value) });
    });
  }

  private bindEvents(): void {
    this.events.on('settings:changed', (s) => this.syncSettingsUI(s));
    this.events.on('player:telemetry', (snap) => this.updateTelemetry(snap));
    this.events.on('region:changed', (region) => {
      this.hudRegion.textContent = region.name;
    });
    this.events.on('status:banner', (msg) => {
      if (msg) {
        this.hudStatusBanner.textContent = msg;
        this.hudStatusBanner.classList.add('visible');
      } else {
        this.hudStatusBanner.textContent = '';
        this.hudStatusBanner.classList.remove('visible');
      }
    });
  }

  private updateTelemetry(snap: PlayerSnapshot): void {
    this.hudAltitude.textContent = `${snap.altitude.toFixed(1)} m`;
    this.hudFalls.textContent = String(snap.falls);
    this.badgeGripL.classList.toggle('active', snap.leftGrip);
    this.badgeGripR.classList.toggle('active', snap.rightGrip);
    this.hudStaminaFill.style.width = `${Math.round(snap.stamina * 100)}%`;
  }

  private syncSettingsUI(s: PersistedSettings): void {
    this.presetButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === s.graphics.preset);
    });

    this.optShadows.value = s.graphics.shadows;
    this.optAmbient.value = s.graphics.ambientLighting;
    this.optPostFx.value = s.graphics.postProcessing ? 'on' : 'off';
    this.optTextures.value = s.graphics.textureQuality;
    this.optEnvFx.value = s.graphics.environmentalEffects;
    this.optDrawDist.value = String(s.graphics.drawDistance);
    this.valDrawDist.textContent = `${s.graphics.drawDistance}m`;

    this.optCamSens.value = String(s.camera.sensitivity);
    this.valCamSens.textContent = s.camera.sensitivity.toFixed(2);
    this.optCamDist.value = String(s.camera.distance);
    this.valCamDist.textContent = `${s.camera.distance.toFixed(1)}m`;

    this.optVolMaster.value = String(s.audio.masterVolume);
    this.valVolMaster.textContent = `${Math.round(s.audio.masterVolume * 100)}%`;
    this.optVolMusic.value = String(s.audio.musicVolume);
    this.valVolMusic.textContent = `${Math.round(s.audio.musicVolume * 100)}%`;
    this.optVolSfx.value = String(s.audio.sfxVolume);
    this.valVolSfx.textContent = `${Math.round(s.audio.sfxVolume * 100)}%`;

    this.renderBindings(s);
  }

  private renderBindings(s: PersistedSettings): void {
    this.bindingsList.innerHTML = '';
    for (const action of REBINDABLE_ACTIONS) {
      const row = document.createElement('div');
      row.className = 'setting-row';

      const label = document.createElement('span');
      label.className = 'setting-label';
      label.textContent = getActionLabel(action);

      const btn = document.createElement('button');
      btn.className = 'binding-btn';
      btn.textContent = formatBindingCode(s.bindings[action]);

      btn.addEventListener('click', () => {
        this.events.emit('ui:click');
        if (this.listeningButton) {
          this.listeningButton.classList.remove('listening');
          this.input.cancelRebind();
        }
        this.listeningButton = btn;
        btn.classList.add('listening');
        btn.textContent = 'PRESS KEY...';
        this.input.startRebind(action, () => {
          this.listeningButton = null;
          btn.classList.remove('listening');
        });
      });

      row.appendChild(label);
      row.appendChild(btn);
      this.bindingsList.appendChild(row);
    }
  }
}
