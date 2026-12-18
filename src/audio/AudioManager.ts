import { Howl, Howler } from 'howler';
import type { GameEventBus } from '../events';
import type { AudioSettings, SurfaceType } from '../types';

type SfxKey =
  | 'footstep_concrete'
  | 'footstep_metal'
  | 'jump'
  | 'land'
  | 'catch_metal'
  | 'catch_concrete'
  | 'release'
  | 'swing_whoosh'
  | 'cloth_rustle'
  | 'slip'
  | 'stop_scuff'
  | 'fall_impact'
  | 'recover'
  | 'ui_click';

export class AudioManager {
  private readonly events: GameEventBus;
  private bgm: Howl | null = null;
  private readonly sfx = new Map<SfxKey, Howl>();
  private unlocked = false;
  private lastWhooshTime = 0;
  private lastRustleTime = 0;
  private settings: AudioSettings = {
    masterVolume: 0.75,
    musicVolume: 0.42,
    sfxVolume: 0.82,
  };

  constructor(events: GameEventBus) {
    this.events = events;
    this.bindEvents();
  }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;

    Howler.volume(this.settings.masterVolume);

    this.bgm = new Howl({
      src: ['assets/audio/bgm_the_bottom.mp3'],
      loop: true,
      volume: this.settings.musicVolume,
      html5: false,
    });
    this.bgm.play();

    const sfxList: SfxKey[] = [
      'footstep_concrete',
      'footstep_metal',
      'jump',
      'land',
      'catch_metal',
      'catch_concrete',
      'release',
      'swing_whoosh',
      'cloth_rustle',
      'slip',
      'stop_scuff',
      'fall_impact',
      'recover',
      'ui_click',
    ];
    for (const key of sfxList) {
      this.sfx.set(
        key,
        new Howl({
          src: [`assets/audio/${key}.wav`],
          volume: this.settings.sfxVolume,
        }),
      );
    }
  }

  applySettings(audio: AudioSettings): void {
    this.settings = { ...audio };
    Howler.volume(audio.masterVolume);
    if (this.bgm) {
      this.bgm.volume(audio.musicVolume);
    }
    for (const sound of this.sfx.values()) {
      sound.volume(audio.sfxVolume);
    }
  }

  playSfx(key: SfxKey, rate = 1.0, volumeScale = 1.0): void {
    if (!this.unlocked) return;
    const sound = this.sfx.get(key);
    if (!sound) return;
    const id = sound.play();
    sound.rate(rate, id);
    sound.volume(Math.min(1, this.settings.sfxVolume * volumeScale), id);
  }

  private bindEvents(): void {
    this.events.on('player:jump', (sprinting) => {
      this.playSfx('jump', (sprinting ? 1.04 : 0.96) + Math.random() * 0.06, sprinting ? 0.92 : 0.78);
    });

    this.events.on('player:land', (impactSpeed, surface) => {
      const vol = Math.min(1, Math.max(0.32, impactSpeed / 13));
      this.playSfx('land', 0.9 + Math.random() * 0.14, vol);
      if (surface === 'rusted_steel' || surface === 'hazard') {
        this.playSfx('footstep_metal', 0.82 + Math.random() * 0.12, vol * 0.7);
      }
    });

    this.events.on('player:footstep', (surface: SurfaceType, speedRatio: number) => {
      const key = surface === 'rusted_steel' || surface === 'hazard' ? 'footstep_metal' : 'footstep_concrete';
      const vol = 0.45 + Math.min(0.4, speedRatio * 0.38);
      this.playSfx(key, 0.88 + Math.random() * 0.2 + speedRatio * 0.08, vol);
    });

    this.events.on('player:stop_scuff', () => {
      this.playSfx('stop_scuff', 0.92 + Math.random() * 0.16, 0.62);
    });

    this.events.on('player:catch', (surface, kind) => {
      const isMetal = surface === 'rusted_steel' || surface === 'hazard';
      const key: SfxKey = isMetal ? 'catch_metal' : 'catch_concrete';
      const rate = (kind === 'precision' ? 1.08 : 0.96) + Math.random() * 0.08;
      this.playSfx(key, rate, 0.92);
    });

    this.events.on('player:release', (launchSpeed) => {
      const vol = Math.min(0.95, 0.55 + launchSpeed * 0.04);
      this.playSfx('release', 0.94 + Math.random() * 0.12, vol);
    });

    this.events.on('player:swing_whoosh', (intensity) => {
      const now = performance.now();
      if (now - this.lastWhooshTime < 380) return;
      this.lastWhooshTime = now;
      this.playSfx('swing_whoosh', 0.88 + intensity * 0.28, Math.min(0.75, 0.25 + intensity * 0.5));
    });

    this.events.on('player:cloth_rustle', (intensity) => {
      const now = performance.now();
      if (now - this.lastRustleTime < 420) return;
      this.lastRustleTime = now;
      this.playSfx('cloth_rustle', 0.92 + Math.random() * 0.16, Math.min(0.55, intensity * 0.5));
    });

    this.events.on('player:slip', () => {
      this.playSfx('slip', 0.94 + Math.random() * 0.12, 0.85);
    });

    this.events.on('player:fall_impact', () => {
      this.playSfx('fall_impact', 0.95, 1.0);
    });

    this.events.on('player:recover', () => {
      this.playSfx('recover', 1.0, 0.8);
    });

    this.events.on('ui:click', () => {
      this.playSfx('ui_click', 1.0, 0.7);
    });
  }

  dispose(): void {
    this.bgm?.stop();
    this.bgm?.unload();
    for (const s of this.sfx.values()) {
      s.stop();
      s.unload();
    }
    this.sfx.clear();
  }
}
