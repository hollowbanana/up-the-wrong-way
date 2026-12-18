import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { GameEventBus } from './events';
import { PlatformAdapter } from './platform';
import { SettingsManager } from './settings/SettingsManager';
import { InputManager } from './input/InputManager';
import { RendererManager } from './rendering/RendererManager';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { WorldManager } from './world/WorldManager';
import { SurfaceGrabSystem } from './systems/SurfaceGrabSystem';
import { EnvironmentInteractionSystem } from './systems/EnvironmentInteractionSystem';
import { FallRecoverySystem } from './systems/FallRecoverySystem';
import { CharacterAnimator } from './player/CharacterAnimator';
import { PlayerController } from './player/PlayerController';
import { ThirdPersonCamera } from './camera/ThirdPersonCamera';
import { AudioManager } from './audio/AudioManager';
import { UIManager } from './ui/UIManager';
import type { GameScreen, GraphicsPreset } from './types';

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
  private readonly world: WorldManager;
  private readonly grabSystem: SurfaceGrabSystem;
  private readonly envSystem: EnvironmentInteractionSystem;
  private readonly fallSystem: FallRecoverySystem;
  private readonly animator = new CharacterAnimator();
  private readonly player: PlayerController;
  private readonly thirdPersonCam: ThirdPersonCamera;
  private readonly audio: AudioManager;
  private readonly ui: UIManager;

  private readonly timer = new THREE.Timer();
  private screen: GameScreen = 'title';
  private settingsOpenOnTitle = false;
  private rafId = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.settings = new SettingsManager(this.platform, this.events);
    this.input = new InputManager(canvas, this.settings, this.platform);
    this.rendererManager = new RendererManager(canvas);
    this.world = new WorldManager(this.physics, this.rendererManager, this.events);
    this.grabSystem = new SurfaceGrabSystem(this.physics, this.events);
    this.envSystem = new EnvironmentInteractionSystem(this.physics, this.world, this.events);
    this.fallSystem = new FallRecoverySystem(this.events);
    this.player = new PlayerController(
      this.physics,
      this.events,
      this.grabSystem,
      this.envSystem,
      this.fallSystem,
      this.animator,
    );
    this.thirdPersonCam = new ThirdPersonCamera(this.rendererManager.camera, this.physics);
    this.audio = new AudioManager(this.events);

    this.ui = new UIManager(this.events, this.settings, this.input, this.platform, {
      onPlay: () => this.startPlaying(),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
    });

    this.input.onPauseRequested(() => {
      if (this.screen === 'playing') {
        this.openSettings();
      } else if (this.screen === 'paused' || this.settingsOpenOnTitle) {
        this.closeSettings();
      }
    });

    this.events.on('settings:changed', (s) => {
      this.rendererManager.applyGraphicsSettings(s.graphics);
      this.thirdPersonCam.applySettings(s.camera);
      this.audio.applySettings(s.audio);
      this.syncWindowHandle();
    });
  }

  async init(): Promise<void> {
    await this.physics.init();
    await this.settings.hydrate();
    await Promise.all([this.world.init(), this.animator.load()]);

    this.rendererManager.scene.add(this.animator.root);
    this.player.init(this.world.spawnPoint);

    // Apply hydrated settings to renderer, camera, and audio
    const s = this.settings.current;
    this.rendererManager.applyGraphicsSettings(s.graphics);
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
    this.screen = 'playing';
    this.ui.setScreen('playing');
    this.input.setGameplayActive(true);
    this.thirdPersonCam.snapToTarget(this.player.position);
    this.canvas.focus();
    this.events.emit('screen:changed', 'playing');
    this.syncWindowHandle();
  }

  private openSettings(): void {
    this.audio.unlock();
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
      this.input.setGameplayActive(true);
      this.canvas.focus();
      this.events.emit('screen:changed', 'playing');
    }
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
      const inputSnap = this.input.sample();
      this.physics.stepAccumulated(dt, (fixedDt) => {
        this.player.step(fixedDt, inputSnap, this.thirdPersonCam);
      });
      this.thirdPersonCam.update(
        dt,
        this.player.position,
        this.player.velocity.y,
        inputSnap.lookDeltaX,
        inputSnap.lookDeltaY,
        inputSnap.zoomDelta,
        (newDist) => this.settings.updateCamera({ distance: newDist }),
      );
      this.world.updateRegionByAltitude(Math.max(0, this.player.position.y));
      const snap = this.player.getSnapshot();
      this.events.emit('player:telemetry', snap);
    } else if (this.screen === 'title') {
      this.player.updateIdleAnimation(dt);
      this.thirdPersonCam.updateTitleShowcase(dt, this.player.position);
    }

    this.rendererManager.updateAtmosphere(dt, this.player.position);
    this.rendererManager.render();
    this.syncWindowHandle();
  };

  private sim(seconds: number): void {
    const steps = Math.max(1, Math.round(seconds / this.physics.fixedTimeStep));
    for (let i = 0; i < steps; i++) {
      const inputSnap = this.input.sample();
      this.physics.stepOnce((fixedDt) => {
        this.player.step(fixedDt, inputSnap, this.thirdPersonCam);
      });
      this.thirdPersonCam.update(
        this.physics.fixedTimeStep,
        this.player.position,
        this.player.velocity.y,
        0,
        0,
        0,
      );
    }
    this.world.updateRegionByAltitude(Math.max(0, this.player.position.y));
    const snap = this.player.getSnapshot();
    this.events.emit('player:telemetry', snap);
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
        player: this.player.getSnapshot(),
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
    };
  }

  private syncWindowHandle(): void {
    if (!window.game) return;
    const snap = this.player.getSnapshot();
    window.game.state.screen = this.screen === 'paused' ? 'playing' : this.screen;
    window.game.state.score = Math.round(snap.peakAltitude * 10);
    window.game.state.region = this.world.activeRegion.id;
    window.game.state.regionName = this.world.activeRegion.name;
    window.game.state.graphicsPreset = this.settings.current.graphics.preset;
    window.game.state.player = snap;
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
