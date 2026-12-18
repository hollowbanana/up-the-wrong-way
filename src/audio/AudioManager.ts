import { Howl, Howler } from 'howler';
import type { GameEventBus } from '../events';
import type { AudioSettings, SurfaceType } from '../types';

type SfxKey =
  | 'footstep_concrete'
  | 'footstep_metal'
  | 'jump'
  | 'land'
  | 'grip_grab'
  | 'grip_release'
  | 'brace'
  | 'fall_impact'
  | 'recover'
  | 'ui_click';

export class AudioManager {
  private readonly events: GameEventBus;
  private bgm: Howl | null = null;
  private readonly sfx = new Map<SfxKey, Howl>();
  private unlocked = false;
  private settings: AudioSettings = {
    masterVolume: 0.75,
    musicVolume: 0.45,
    sfxVolume: 0.8,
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
      'grip_grab',
      'grip_release',
      'brace',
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
    this.events.on('player:jump', () => this.playSfx('jump', 0.96 + Math.random() * 0.08));
    this.events.on('player:land', (impactSpeed: number) => {
      const vol = Math.min(1, Math.max(0.35, impactSpeed / 14));
      this.playSfx('land', 0.92 + Math.random() * 0.12, vol);
    });
    this.events.on('player:footstep', (surface: SurfaceType) => {
      const key = surface === 'rusted_steel' || surface === 'hazard' ? 'footstep_metal' : 'footstep_concrete';
      this.playSfx(key, 0.9 + Math.random() * 0.18, 0.65);
    });
    this.events.on('player:grip', (_hand, engaged) => {
      this.playSfx(engaged ? 'grip_grab' : 'grip_release', 0.95 + Math.random() * 0.1);
    });
    this.events.on('player:brace', (engaged) => {
      if (engaged) this.playSfx('brace', 1.0, 0.8);
    });
    this.events.on('player:fall_daze', () => {
      this.playSfx('fall_impact', 0.95, 1.0);
    });
    this.events.on('player:recover', () => {
      this.playSfx('recover', 1.0, 0.85);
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
