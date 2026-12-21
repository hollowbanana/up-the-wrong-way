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
  InputDeviceType,
  PersistedSettings,
  PlayerSnapshot,
  ShadowQuality,
  TestAreaId,
  TextureQuality,
} from '../types';

export interface UIActions {
  onPlay: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onToggleDebug: () => void;
  onTeleportArea: (area: TestAreaId) => void;
  onContinueExploring: () => void;
  onNewClimb: () => void;
}

export interface CompletionSummary {
  completionTime: number;
  falls: number;
  frustrationTier: string;
  finalAltitude: number;
}

function formatSpeedrunTime(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return `${mm}:${ss}.${cc}`;
}

const REBINDABLE_ACTIONS: InputAction[] = [
  'moveForward',
  'moveBackward',
  'moveLeft',
  'moveRight',
  'jump',
  'release',
  'sprint',
  'camLeft',
  'camRight',
  'camUp',
  'camDown',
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
  private readonly hudTimer: HTMLElement;
  private readonly hudRegion: HTMLElement;
  private readonly hudState: HTMLElement;
  private readonly hudFalls: HTMLElement;
  private readonly hudProgressFill: HTMLElement;
  private readonly hudProgressPct: HTMLElement;
  private readonly hudStatusBanner: HTMLElement;
  private readonly hudCatchPrompt: HTMLElement;
  private readonly hudPointerLockPrompt: HTMLElement;
  private readonly hudControlHint: HTMLElement;
  private readonly btnHudDebug: HTMLButtonElement;
  private readonly btnHudSettings: HTMLButtonElement;

  private readonly completionModal: HTMLElement;
  private readonly compTime: HTMLElement;
  private readonly compFalls: HTMLElement;
  private readonly compAltitude: HTMLElement;
  private readonly compQuote: HTMLElement;
  private readonly btnContinueExploring: HTMLButtonElement;
  private readonly btnNewClimb: HTMLButtonElement;

  private readonly debugPanel: HTMLElement;
  private readonly dbgState: HTMLElement;
  private readonly dbgVel: HTMLElement;
  private readonly dbgSwing: HTMLElement;
  private readonly dbgSurface: HTMLElement;
  private readonly dbgCatch: HTMLElement;
  private readonly dbgCatchTarget: HTMLElement;
  private readonly dbgCatchInput: HTMLElement;
  private readonly areaButtons: NodeListOf<HTMLButtonElement>;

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
  private readonly optCamSmooth: HTMLInputElement;
  private readonly valCamSmooth: HTMLElement;
  private readonly optCamInvertX: HTMLInputElement;
  private readonly optCamInvertY: HTMLInputElement;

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
  private activeDevice: InputDeviceType = 'keyboard';
  private debugVisible = false;
  private currentScreen: GameScreen = 'title';
  private pointerLocked = false;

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
    this.activeDevice = this.platform.isTouchDevice() ? 'touch' : 'keyboard';

    this.titleOverlay = document.getElementById('title-overlay')!;
    this.btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
    this.btnTitleSettings = document.getElementById('btn-title-settings') as HTMLButtonElement;
    this.hudLayer = document.getElementById('hud-layer')!;
    this.hudAltitude = document.getElementById('hud-altitude')!;
    this.hudTimer = document.getElementById('hud-timer')!;
    this.hudRegion = document.getElementById('hud-region')!;
    this.hudState = document.getElementById('hud-state')!;
    this.hudFalls = document.getElementById('hud-falls')!;
    this.hudProgressFill = document.getElementById('hud-progress-fill')!;
    this.hudProgressPct = document.getElementById('hud-progress-pct')!;
    this.hudStatusBanner = document.getElementById('hud-status-banner')!;
    this.hudCatchPrompt = document.getElementById('hud-catch-prompt')!;
    this.hudPointerLockPrompt = document.getElementById('hud-pointer-lock-prompt')!;
    this.hudControlHint = document.getElementById('hud-control-hint')!;
    this.btnHudDebug = document.getElementById('btn-hud-debug') as HTMLButtonElement;
    this.btnHudSettings = document.getElementById('btn-hud-settings') as HTMLButtonElement;

    this.completionModal = document.getElementById('completion-modal')!;
    this.compTime = document.getElementById('comp-time')!;
    this.compFalls = document.getElementById('comp-falls')!;
    this.compAltitude = document.getElementById('comp-altitude')!;
    this.compQuote = document.getElementById('comp-quote')!;
    this.btnContinueExploring = document.getElementById('btn-continue-exploring') as HTMLButtonElement;
    this.btnNewClimb = document.getElementById('btn-new-climb') as HTMLButtonElement;

    this.debugPanel = document.getElementById('debug-panel')!;
    this.dbgState = document.getElementById('dbg-state')!;
    this.dbgVel = document.getElementById('dbg-vel')!;
    this.dbgSwing = document.getElementById('dbg-swing')!;
    this.dbgSurface = document.getElementById('dbg-surface')!;
    this.dbgCatch = document.getElementById('dbg-catch')!;
    this.dbgCatchTarget = document.getElementById('dbg-catch-target')!;
    this.dbgCatchInput = document.getElementById('dbg-catch-input')!;
    this.areaButtons = document.querySelectorAll<HTMLButtonElement>('.area-jump-btn');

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
    this.optCamSmooth = document.getElementById('opt-cam-smooth') as HTMLInputElement;
    this.valCamSmooth = document.getElementById('val-cam-smooth')!;
    this.optCamInvertX = document.getElementById('opt-cam-invert-x') as HTMLInputElement;
    this.optCamInvertY = document.getElementById('opt-cam-invert-y') as HTMLInputElement;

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

    this.bindDOM();
    this.bindEvents();
    this.syncSettingsUI(this.settings.current);
    this.updateControlHint();
    this.updatePointerLockPrompt();
  }

  setReady(): void {
    this.btnPlay.disabled = false;
    this.btnPlay.dataset.gate = 'ready';
    this.btnPlay.textContent = 'PLAY';
  }

  setScreen(screen: GameScreen): void {
    this.currentScreen = screen;
    const isTitle = screen === 'title';
    const isPlaying = screen === 'playing';
    const isPaused = screen === 'paused';

    this.titleOverlay.classList.toggle('hidden', !isTitle);
    this.hudLayer.classList.toggle('active', isPlaying || isPaused);
    this.settingsModal.classList.toggle('open', isPaused);
    this.updatePointerLockPrompt();

    if (!isPaused && this.listeningButton) {
      this.input.cancelRebind();
      this.listeningButton.classList.remove('listening');
      this.listeningButton = null;
    }
  }

  updateRunProgress(elapsedSec: number, altitude: number, targetElevation: number, completed: boolean): void {
    this.hudTimer.textContent = formatSpeedrunTime(elapsedSec);
    this.hudTimer.classList.toggle('completed', completed);
    const pct = Math.min(100, Math.max(0, (altitude / Math.max(1, targetElevation)) * 100));
    this.hudProgressFill.style.width = `${pct.toFixed(1)}%`;
    this.hudProgressPct.textContent = `${Math.round(pct)}%`;
  }

  showCompletionOverlay(summary: CompletionSummary): void {
    this.compTime.textContent = formatSpeedrunTime(summary.completionTime);
    this.compFalls.textContent = String(summary.falls);
    this.compAltitude.textContent = `${summary.finalAltitude.toFixed(1)} m`;
    if (summary.falls === 0) {
      this.compQuote.textContent =
        '"Not a single fall... Look how far down it goes. I actually made it up the wrong way." — Jian Loca';
    } else if (summary.falls <= 5) {
      this.compQuote.textContent =
        '"Look how far down it goes. I actually made it... up the wrong way and everything." — Jian Loca';
    } else {
      this.compQuote.textContent =
        `"${summary.falls} falls, every stubborn ledge... I can't believe I didn't quit. Still — what is this place?" — Jian Loca`;
    }
    this.completionModal.classList.add('open');
  }

  hideCompletionOverlay(): void {
    this.completionModal.classList.remove('open');
  }

  private updatePointerLockPrompt(): void {
    const show =
      this.currentScreen === 'playing' &&
      !this.pointerLocked &&
      this.activeDevice === 'keyboard' &&
      !this.platform.isTouchDevice();
    this.hudPointerLockPrompt.classList.toggle('visible', show);
  }

  setSettingsOpen(open: boolean): void {
    this.settingsModal.classList.toggle('open', open);
    if (!open && this.listeningButton) {
      this.input.cancelRebind();
      this.listeningButton.classList.remove('listening');
      this.listeningButton = null;
    }
  }

  setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.debugPanel.classList.toggle('visible', visible);
    this.btnHudDebug.classList.toggle('active', visible);
  }

  private updateControlHint(): void {
    const b = this.settings.current.bindings;
    if (this.activeDevice === 'gamepad') {
      this.hudControlHint.textContent =
        'L-Stick Move / Weight · A Jump / Catch / Mantle · B Drop / Interact · L3 Sprint · R-Stick Camera · Menu Pause';
    } else if (this.activeDevice === 'touch') {
      this.hudControlHint.textContent =
        'Stick Move / Weight · Drag Camera · Jump / Grab · Drop / Interact · Sprint';
    } else {
      const moveStr = `${formatBindingCode(b.moveForward)}${formatBindingCode(b.moveLeft)}${formatBindingCode(b.moveBackward)}${formatBindingCode(b.moveRight)}`;
      const actionStr = formatBindingCode(b.jump);
      const releaseStr = formatBindingCode(b.release);
      const sprintStr = formatBindingCode(b.sprint);
      this.hudControlHint.textContent =
        `${moveStr} Move / Weight · ${actionStr} Jump / Catch / Mantle · ${releaseStr} Drop / Interact · ${sprintStr} Sprint · Arrows / Mouse Camera · Esc Pause`;
    }
  }

  private bindDOM(): void {
    this.btnPlay.addEventListener('click', () => {
      this.btnPlay.blur();
      this.events.emit('ui:click');
      this.actions.onPlay();
    });

    this.btnTitleSettings.addEventListener('click', () => {
      this.btnTitleSettings.blur();
      this.events.emit('ui:click');
      this.actions.onOpenSettings();
    });

    this.btnHudDebug.addEventListener('click', () => {
      this.btnHudDebug.blur();
      this.events.emit('ui:click');
      this.actions.onToggleDebug();
    });

    this.btnHudSettings.addEventListener('click', () => {
      this.btnHudSettings.blur();
      this.events.emit('ui:click');
      this.actions.onOpenSettings();
    });

    this.btnContinueExploring.addEventListener('click', () => {
      this.btnContinueExploring.blur();
      this.events.emit('ui:click');
      this.actions.onContinueExploring();
    });

    this.btnNewClimb.addEventListener('click', () => {
      this.btnNewClimb.blur();
      this.events.emit('ui:click');
      this.actions.onNewClimb();
    });

    this.areaButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        this.events.emit('ui:click');
        const area = btn.dataset.area as TestAreaId;
        this.actions.onTeleportArea(area);
      });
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

    // Camera & Audio controls
    this.optCamSens.addEventListener('input', () => {
      this.settings.updateCamera({ sensitivity: Number(this.optCamSens.value) });
    });
    this.optCamDist.addEventListener('input', () => {
      this.settings.updateCamera({ distance: Number(this.optCamDist.value) });
    });
    this.optCamSmooth.addEventListener('input', () => {
      this.settings.updateCamera({ smoothing: Number(this.optCamSmooth.value) });
    });
    this.optCamInvertX.addEventListener('change', () => {
      this.settings.updateCamera({ invertX: this.optCamInvertX.checked });
    });
    this.optCamInvertY.addEventListener('change', () => {
      this.settings.updateCamera({ invertY: this.optCamInvertY.checked });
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
    this.events.on('settings:changed', (s) => {
      this.syncSettingsUI(s);
      this.updateControlHint();
    });
    this.events.on('input:device_changed', (device) => {
      this.activeDevice = device;
      this.updateControlHint();
      this.updatePointerLockPrompt();
    });
    this.events.on('input:pointerlock_changed', (locked) => {
      this.pointerLocked = locked;
      this.updatePointerLockPrompt();
    });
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
    this.hudState.textContent = snap.state;
    this.hudFalls.textContent = String(snap.falls);

    // Contextual action / hang / mantle prompt (adapts to active input device & custom bindings)
    const actionKey =
      this.activeDevice === 'gamepad'
        ? 'A'
        : this.activeDevice === 'touch'
          ? 'JUMP/GRAB'
          : formatBindingCode(this.settings.current.bindings.jump);
    const releaseKey =
      this.activeDevice === 'gamepad'
        ? 'B'
        : this.activeDevice === 'touch'
          ? 'DROP'
          : formatBindingCode(this.settings.current.bindings.release);

    if (snap.activeInteractionType === 'LEDGE') {
      if (snap.mantling) {
        const phaseLabels = ['', 'CATCHING LEDGE', 'HANGING ON LEDGE', 'PULLING UP', 'CLIMBING ONTO LEDGE', 'RECOVERING'];
        const phaseText = phaseLabels[snap.mantlePhase] || 'MANTLING';
        this.hudCatchPrompt.textContent = `LEDGE · ${phaseText}`;
        this.hudCatchPrompt.className = 'catch-prompt visible active';
      } else if (snap.ledgeCanClimb) {
        this.hudCatchPrompt.textContent = `LEDGE HANG · [${actionKey}] MANTLE · [${releaseKey}] DROP`;
        this.hudCatchPrompt.className = 'catch-prompt visible active';
      } else {
        this.hudCatchPrompt.textContent = `HANGING LEDGE · [${releaseKey}] DROP`;
        this.hudCatchPrompt.className = 'catch-prompt visible active';
      }
    } else if (snap.activeInteractionType === 'OVERHEAD_SWING') {
      this.hudCatchPrompt.textContent = `OVERHEAD BAR · MOVE TO SWING · [${actionKey}] RELEASE & LAUNCH`;
      this.hudCatchPrompt.className = 'catch-prompt visible active';
    } else if (snap.catchableKind !== 'none') {
      const kindTag = snap.catchableKind === 'precision' ? 'PRECISION' : 'AUTO';
      if (snap.grounded) {
        this.hudCatchPrompt.textContent = `[${actionKey}] JUMP → [${actionKey}] CATCH (${kindTag}) · ${snap.catchableLabel.toUpperCase()}`;
      } else {
        this.hudCatchPrompt.textContent = `[${actionKey}] CATCH (${kindTag}) · ${snap.catchableLabel.toUpperCase()}`;
      }
      this.hudCatchPrompt.className = `catch-prompt visible ${snap.catchableKind}`;
    } else if (snap.interactPrompt) {
      this.hudCatchPrompt.textContent = `[${releaseKey}] ${snap.interactPrompt}`;
      this.hudCatchPrompt.className = 'catch-prompt visible active';
    } else if (snap.hazardWarning) {
      this.hudCatchPrompt.textContent = `⚠ ${snap.hazardWarning}`;
      this.hudCatchPrompt.className = 'catch-prompt visible';
    } else {
      this.hudCatchPrompt.className = 'catch-prompt';
    }

    if (this.debugVisible) {
      const diag = snap.catchDiagnostics;
      this.dbgState.textContent = `${snap.state}${snap.mantlePhase > 0 ? ` [P${snap.mantlePhase}]` : ''}${snap.narrowSurface ? ' [NARROW]' : ''}`;
      this.dbgVel.textContent = `${snap.speed.toFixed(2)} m/s (vy ${snap.vy.toFixed(1)})`;
      this.dbgSwing.textContent = `${snap.swingAngle.toFixed(1)}° / ${snap.swingSpeed.toFixed(2)} rad/s`;
      this.dbgSurface.textContent = `${snap.surfaceType} · ${snap.activeInteractionType} · lean (${snap.leanForward.toFixed(2)}, ${snap.leanSide.toFixed(2)})`;
      this.dbgCatch.textContent =
        snap.catchableKind === 'none'
          ? diag.nearestLabel !== 'NONE'
            ? `NONE (near: ${diag.nearestLabel} [${diag.nearestKind}])`
            : 'NONE'
          : `${snap.catchableInteractionType} [${snap.catchableKind.toUpperCase()}]${snap.catchableInteractionType === 'LEDGE' ? (snap.catchableCanClimb ? ' [CLIMB]' : ' [HANG]') : ''} · ${snap.catchableLabel}`;
      const distStr = diag.handToTargetDist >= 0 ? `${diag.handToTargetDist.toFixed(2)}m` : '--';
      this.dbgCatchTarget.textContent = `${diag.targetActive ? 'ACTIVE' : 'INACTIVE'} · dist ${distStr} · ${diag.eligible ? 'ELIGIBLE' : 'NOT_ELIGIBLE'}`;
      this.dbgCatchInput.textContent = `FRESH: ${diag.freshPressDetected ? 'YES' : 'NO'} · ${diag.rejectionReason}`;
    }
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
    this.optCamSmooth.value = String(s.camera.smoothing);
    this.valCamSmooth.textContent = `${Math.round(s.camera.smoothing * 100)}%`;
    this.optCamInvertX.checked = s.camera.invertX;
    this.optCamInvertY.checked = s.camera.invertY;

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
