import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { GameEventBus } from './events';
import { PlatformAdapter } from './platform';
import { SettingsManager } from './settings/SettingsManager';
import { InputManager } from './input/InputManager';
import { RendererManager } from './rendering/RendererManager';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { WorldManager, TEST_AREA_SPAWNS } from './world/WorldManager';
import { SurfaceCatchSystem } from './systems/SurfaceCatchSystem';
import { CharacterAnimator } from './player/CharacterAnimator';
import { PlayerController } from './player/PlayerController';
import { ThirdPersonCamera } from './camera/ThirdPersonCamera';
import { AudioManager } from './audio/AudioManager';
import { UIManager } from './ui/UIManager';
import type { GameScreen, GraphicsPreset, TestAreaId } from './types';

// Enable BVH-accelerated raycasting globally once at startup
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export class GameApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly events = new GameEventBus();
  private readonly platform = new PlatformAdapter();
  private readonly settings: SettingsManager;
  private readonly input: InputManager;
  private readonly rendererManager: RendererManager;
  private readonly physics = new PhysicsWorld();
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly world: WorldManager;
  private readonly animator = new CharacterAnimator();
  private readonly player: PlayerController;
  private readonly thirdPersonCam: ThirdPersonCamera;
  private readonly audio: AudioManager;
  private readonly ui: UIManager;

  private readonly timer = new THREE.Timer();
  private screen: GameScreen = 'title';
  private settingsOpenOnTitle = false;
  private completionModalOpen = false;
  private debugOverlayEnabled = false;
  private elapsedTime = 0;
  private completed = false;
  private completionTime: number | null = null;
  private rafId = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.settings = new SettingsManager(this.platform, this.events);
    this.input = new InputManager(canvas, this.settings, this.platform, this.events);
    this.rendererManager = new RendererManager(canvas);
    this.catchSystem = new SurfaceCatchSystem(this.physics);
    this.world = new WorldManager(this.physics, this.rendererManager, this.catchSystem, this.events);
    this.player = new PlayerController(
      this.physics,
      this.events,
      this.catchSystem,
      this.animator,
    );
    this.thirdPersonCam = new ThirdPersonCamera(this.rendererManager.camera, this.physics);
    this.audio = new AudioManager(this.events);

    this.ui = new UIManager(this.events, this.settings, this.input, this.platform, {
      onPlay: () => this.startPlaying(),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
      onToggleDebug: () => this.setDebugOverlay(!this.debugOverlayEnabled),
      onTeleportArea: (area) => this.teleportToArea(area),
      onContinueExploring: () => this.continueExploring(),
      onNewClimb: () => this.resetRun(),
    });

    this.input.onPauseRequested(() => {
      if (this.completionModalOpen) {
        this.continueExploring();
      } else if (this.screen === 'playing') {
        this.openSettings();
      } else if (this.screen === 'paused' || this.settingsOpenOnTitle) {
        this.closeSettings();
      }
    });

    this.input.onDebugToggleRequested(() => {
      this.setDebugOverlay(!this.debugOverlayEnabled);
    });

    this.events.on('settings:changed', (s) => {
      this.rendererManager.applyGraphicsSettings(s.graphics);
      this.world.setEffectsQuality(s.graphics.environmentalEffects);
      this.thirdPersonCam.applySettings(s.camera);
      this.audio.applySettings(s.audio);
      this.syncWindowHandle();
    });

    this.events.on('env:vibration', (intensity) => {
      if (this.screen === 'playing') {
        this.thirdPersonCam.triggerMicroVibration(intensity);
      }
    });
  }

  async init(): Promise<void> {
    await this.physics.init();
    await this.settings.hydrate();
    await Promise.all([this.world.init(), this.animator.load()]);

    this.rendererManager.scene.add(this.animator.root);
    this.rendererManager.scene.add(this.catchSystem.indicatorRoot);
    this.player.setEnvironmentSystem(this.world.environment);
    this.player.setCustomInteractHandler(() => {
      const dist = this.player.position.distanceTo(this.world.theTopOverlookPos);
      if (dist <= 4.2 && this.player.position.y >= 671.5) {
        return {
          prompt: this.completed ? 'LOOK OUT FROM THE TOP' : 'LOOK OUT FROM THE TOP',
          onActivate: () => {
            this.triggerTopEnding();
          },
        };
      }
      return null;
    });
    this.player.init(this.world.spawnPoint);

    // Apply hydrated settings to renderer, camera, and audio
    const s = this.settings.current;
    this.rendererManager.applyGraphicsSettings(s.graphics);
    this.world.setEffectsQuality(s.graphics.environmentalEffects);
    this.thirdPersonCam.applySettings(s.camera);
    this.audio.applySettings(s.audio);

    this.thirdPersonCam.snapToTarget(this.player.position);
    this.thirdPersonCam.updateTitleShowcase(0, this.player.position);

    window.addEventListener('resize', this.onResize);
    this.exposeWindowHandle();

    // Warm up WebGL2 shaders before enabling Play CTA
    await this.rendererManager.warmupShaders();
    this.ui.setReady();
    this.ui.setScreen('title');

    this.rafId = requestAnimationFrame(this.loop);
  }

  private startPlaying(): void {
    this.audio.unlock();
    this.settingsOpenOnTitle = false;
    this.completionModalOpen = false;
    this.screen = 'playing';
    this.ui.setScreen('playing');
    this.input.setGameplayActive(true);
    this.thirdPersonCam.snapToTarget(this.player.position);
    this.canvas.focus();
    this.input.requestPointerLock();
    this.events.emit('screen:changed', 'playing');
    this.syncWindowHandle();
  }

  private triggerTopEnding(): boolean {
    const firstCompletion = !this.completed;
    if (firstCompletion) {
      this.completed = true;
      this.completionTime = this.elapsedTime;
    }
    this.player.setSummitSerenity(true);
    this.completionModalOpen = true;
    this.input.exitPointerLock();
    this.input.setGameplayActive(false);

    const finalTime = this.completionTime ?? this.elapsedTime;
    const payload = {
      completionTime: finalTime,
      falls: this.player.falls,
      frustrationTier: this.player.frustrationTier,
      finalAltitude: Math.max(this.world.theTopTargetElevation, Math.round(this.player.position.y * 10) / 10),
    };
    this.events.emit('top:ending_triggered', payload);
    this.ui.showCompletionOverlay(payload);
    this.ui.updateRunProgress(finalTime, payload.finalAltitude, this.world.theTopTargetElevation, true);
    this.syncWindowHandle();
    return true;
  }

  private continueExploring(): void {
    this.completionModalOpen = false;
    this.ui.hideCompletionOverlay();
    if (this.screen === 'playing') {
      this.input.setGameplayActive(true);
      this.canvas.focus();
      this.input.requestPointerLock();
    }
    this.syncWindowHandle();
  }

  private resetRun(): void {
    this.completionModalOpen = false;
    this.ui.hideCompletionOverlay();
    this.elapsedTime = 0;
    this.completed = false;
    this.completionTime = null;
    this.player.resetRunStats();
    this.world.resetRunFlags();
    this.player.teleportTo(
      this.world.spawnPoint.x,
      this.world.spawnPoint.y,
      this.world.spawnPoint.z,
      Math.PI,
    );
    this.thirdPersonCam.snapToTarget(this.player.position);
    this.world.updateRegionByAltitude(0);
    this.events.emit('run:reset');
    this.screen = 'playing';
    this.ui.setScreen('playing');
    this.ui.updateRunProgress(0, 0, this.world.theTopTargetElevation, false);
    this.input.setGameplayActive(true);
    this.canvas.focus();
    this.input.requestPointerLock();
    this.syncWindowHandle();
  }

  private openSettings(): void {
    this.audio.unlock();
    this.input.exitPointerLock();
    if (this.screen === 'title') {
      this.settingsOpenOnTitle = true;
      this.ui.setSettingsOpen(true);
    } else if (this.screen === 'playing') {
      this.screen = 'paused';
      this.input.setGameplayActive(false);
      this.ui.setScreen('paused');
      this.events.emit('screen:changed', 'paused');
    }
    this.syncWindowHandle();
  }

  private closeSettings(): void {
    if (this.settingsOpenOnTitle) {
      this.settingsOpenOnTitle = false;
      this.ui.setSettingsOpen(false);
    } else if (this.screen === 'paused') {
      this.screen = 'playing';
      this.ui.setScreen('playing');
      this.input.setGameplayActive(!this.completionModalOpen);
      if (!this.completionModalOpen) {
        this.canvas.focus();
        this.input.requestPointerLock();
      }
      this.events.emit('screen:changed', 'playing');
    }
    this.syncWindowHandle();
  }

  private setDebugOverlay(enabled: boolean): void {
    this.debugOverlayEnabled = enabled;
    this.ui.setDebugVisible(enabled);
    this.syncWindowHandle();
  }

  private teleportToArea(area: TestAreaId): void {
    const dest = TEST_AREA_SPAWNS[area];
    if (!dest) return;
    this.player.teleportTo(dest.pos[0], dest.pos[1], dest.pos[2], dest.yaw);
    this.thirdPersonCam.snapToTarget(this.player.position);
    this.world.updateRegionByAltitude(Math.max(0, dest.pos[1]));
    this.syncWindowHandle();
  }

  private readonly onResize = (): void => {
    this.rendererManager.resize();
  };

  private readonly loop = (time: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.05);

    if (this.screen === 'playing') {
      if (!this.completed && !this.completionModalOpen) {
        this.elapsedTime += dt;
      }
      if (!this.completionModalOpen) {
        const frameInput = this.input.sampleFrame();
        this.physics.stepAccumulated(dt, (fixedDt) => {
          const stepInput = this.input.consumeFixedStepInput(frameInput);
          this.world.stepFixed(fixedDt, this.player.position);
          this.player.step(fixedDt, stepInput, this.thirdPersonCam);
        });
        this.thirdPersonCam.update(
          dt,
          this.player.position,
          this.player.velocity,
          this.player.state,
          frameInput.mouseLookX,
          frameInput.mouseLookY,
          frameInput.orbitYawInput,
          frameInput.orbitPitchInput,
          frameInput.zoomDelta,
          (newDist) => this.settings.updateCamera({ distance: newDist }),
        );
      } else {
        this.player.updateIdleAnimation(dt);
      }
      this.world.update(dt, this.player.position);
      this.world.updateRegionByAltitude(Math.max(0, this.player.position.y));
      const snap = this.player.getSnapshot();
      this.events.emit('player:telemetry', snap);
      this.ui.updateRunProgress(
        this.completed ? (this.completionTime ?? this.elapsedTime) : this.elapsedTime,
        snap.altitude,
        this.world.theTopTargetElevation,
        this.completed,
      );
    } else if (this.screen === 'paused') {
      this.input.pollPausedGamepad();
    } else if (this.screen === 'title') {
      this.player.updateIdleAnimation(dt);
      this.thirdPersonCam.updateTitleShowcase(dt, this.player.position);
    }

    this.audio.updateAmbience(dt, this.player.position.y, this.screen === 'playing');
    this.rendererManager.updateAtmosphere(dt, this.player.position);
    this.rendererManager.render();
    this.syncWindowHandle();
  };

  private sim(seconds: number): void {
    const steps = Math.max(1, Math.round(seconds / this.physics.fixedTimeStep));
    for (let i = 0; i < steps; i++) {
      if (this.screen === 'playing' && !this.completed && !this.completionModalOpen) {
        this.elapsedTime += this.physics.fixedTimeStep;
      }
      const inputSnap = this.input.sample();
      this.physics.stepOnce((fixedDt) => {
        this.world.stepFixed(fixedDt, this.player.position);
        this.player.step(fixedDt, inputSnap, this.thirdPersonCam);
      });
      this.thirdPersonCam.update(
        this.physics.fixedTimeStep,
        this.player.position,
        this.player.velocity,
        this.player.state,
        inputSnap.mouseLookX,
        inputSnap.mouseLookY,
        inputSnap.orbitYawInput,
        inputSnap.orbitPitchInput,
        inputSnap.zoomDelta,
      );
    }
    this.world.update(seconds, this.player.position);
    this.world.updateRegionByAltitude(Math.max(0, this.player.position.y));
    const snap = this.player.getSnapshot();
    this.events.emit('player:telemetry', snap);
    this.ui.updateRunProgress(
      this.completed ? (this.completionTime ?? this.elapsedTime) : this.elapsedTime,
      snap.altitude,
      this.world.theTopTargetElevation,
      this.completed,
    );
    this.syncWindowHandle();
  }

  private exposeWindowHandle(): void {
    const self = this;
    window.game = {
      state: {
        screen: this.screen,
        score: 0,
        lives: 1,
        region: this.world.activeRegion.id,
        regionName: this.world.activeRegion.name,
        graphicsPreset: this.settings.current.graphics.preset,
        debugOverlay: this.debugOverlayEnabled,
        elapsedTime: 0,
        completed: false,
        completionTime: null,
        progressPercent: 0,
        player: this.player.getSnapshot(),
        environment: this.world.environment?.getStatus(),
      },
      sim(seconds: number) {
        self.sim(seconds);
      },
      pause() {
        self.openSettings();
      },
      resume() {
        if (self.screen === 'title') {
          self.startPlaying();
        } else {
          self.closeSettings();
        }
      },
      setGraphicsPreset(preset: GraphicsPreset) {
        self.settings.applyGraphicsPreset(preset);
      },
      teleportTo(x: number, y: number, z: number) {
        self.player.teleportTo(x, y, z);
        self.thirdPersonCam.snapToTarget(self.player.position);
        self.world.updateRegionByAltitude(Math.max(0, y));
        self.syncWindowHandle();
      },
      teleportToArea(area: TestAreaId) {
        self.teleportToArea(area);
      },
      setDebugOverlay(enabled: boolean) {
        self.setDebugOverlay(enabled);
      },
      setJumpConfig(config: { coyoteTime?: number; jumpBufferTime?: number }) {
        self.player.setJumpConfig(config);
      },
      triggerInteract() {
        const ok = self.player.triggerNearbyInteract();
        self.syncWindowHandle();
        return ok;
      },
      triggerTopEnding() {
        return self.triggerTopEnding();
      },
      resetRun() {
        self.resetRun();
      },
    };
  }

  private syncWindowHandle(): void {
    if (!window.game) return;
    const snap = this.player.getSnapshot();
    const progress = Math.min(100, Math.max(0, Math.round((snap.altitude / this.world.theTopTargetElevation) * 1000) / 10));
    window.game.state.screen = this.screen === 'paused' ? 'playing' : this.screen;
    window.game.state.score = Math.round(snap.peakAltitude * 10);
    window.game.state.region = this.world.activeRegion.id;
    window.game.state.regionName = this.world.activeRegion.name;
    window.game.state.graphicsPreset = this.settings.current.graphics.preset;
    window.game.state.debugOverlay = this.debugOverlayEnabled;
    window.game.state.elapsedTime = Math.round(this.elapsedTime * 100) / 100;
    window.game.state.completed = this.completed;
    window.game.state.completionTime =
      this.completionTime !== null ? Math.round(this.completionTime * 100) / 100 : null;
    window.game.state.progressPercent = progress;
    window.game.state.player = snap;
    window.game.state.environment = this.world.environment?.getStatus();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.input.dispose();
    this.audio.dispose();
    this.physics.dispose();
    this.rendererManager.dispose();
  }
}
