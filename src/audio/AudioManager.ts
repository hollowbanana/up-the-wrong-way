import { Howl, Howler } from 'howler';
import type { GameEventBus } from '../events';
import type { AudioSettings, FrustrationTier, SurfaceType } from '../types';

type SfxKey =
  | 'footstep_concrete'
  | 'footstep_metal'
  | 'footstep_wood'
  | 'footstep_shingles'
  | 'footstep_container'
  | 'footstep_steel_reverb'
  | 'footstep_stone'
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
  | 'ui_click'
  | 'amb_metal_creak_1'
  | 'amb_metal_creak_2'
  | 'amb_chain_rattle'
  | 'amb_hull_groan'
  | 'amb_machine_impact'
  | 'amb_metal_reverb_clang'
  | 'amb_dog_bark'
  | 'amb_house_noise'
  | 'amb_stone_creak'
  | 'amb_distant_chime'
  | 'switch_clunk'
  | 'lift_hum'
  | 'steam_warn'
  | 'steam_burst'
  | 'wood_creak';

type VoiceKey =
  | 'vo_fall_1'
  | 'vo_fall_2'
  | 'vo_fall_3'
  | 'vo_fall_4'
  | 'vo_recover_1'
  | 'vo_recover_2'
  | 'vo_recover_3'
  | 'vo_recover_4'
  | 'vo_recover_5'
  | 'vo_idle_sigh'
  | 'vo_idle_fume'
  | 'vo_top_threshold'
  | 'vo_top_quiet'
  | 'vo_top_ending_calm'
  | 'vo_top_ending_weary';

/**
 * Environmental soundscape + tactile movement SFX + Jian Loca voice reactions
 * across all six regions of THE STACK through THE TOP.
 */
export class AudioManager {
  private readonly events: GameEventBus;
  private bgm: Howl | null = null;
  private bgmDiscarded: Howl | null = null;
  private bgmMachine: Howl | null = null;
  private bgmNeighborhood: Howl | null = null;
  private bgmAboveEverything: Howl | null = null;
  private bgmTheTop: Howl | null = null;
  private ambWind: Howl | null = null;
  private ambJunkyardWind: Howl | null = null;
  private ambMachinery: Howl | null = null;
  private ambTurbine: Howl | null = null;
  private ambVentilation: Howl | null = null;
  private ambNeighborhoodWind: Howl | null = null;
  private ambElectricalHum: Howl | null = null;
  private ambHighAltitudeWind: Howl | null = null;
  private readonly sfx = new Map<SfxKey, Howl>();
  private readonly voices = new Map<VoiceKey, Howl>();

  private activeVoice: Howl | null = null;
  private lastFallVoiceIdx = -1;
  private lastRecoverVoiceIdx = -1;

  private unlocked = false;
  private lastWhooshTime = 0;
  private lastRustleTime = 0;
  private nextCreakTimer = 11.0;
  private nextJunkyardEventTimer = 9.0;
  private nextMachineEventTimer = 7.5;
  private nextNeighborhoodEventTimer = 12.0;
  private nextAboveEventTimer = 15.0;
  private musicCycleTimer = 28.0;
  private musicActive = true;
  private musicGainMult = 0.65;
  private currentAltitude = 0;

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

    // Sparse ambient scores crossfaded by altitude across Regions 01-04
    this.bgm = new Howl({
      src: ['assets/audio/bgm_the_bottom.mp3'],
      loop: true,
      volume: this.settings.musicVolume * this.musicGainMult,
      html5: false,
    });
    this.bgm.play();

    this.bgmDiscarded = new Howl({
      src: ['assets/audio/bgm_the_discarded.mp3'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.bgmDiscarded.play();

    this.bgmMachine = new Howl({
      src: ['assets/audio/bgm_the_machine.mp3'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.bgmMachine.play();

    this.bgmNeighborhood = new Howl({
      src: ['assets/audio/bgm_the_wrong_neighborhood.mp3'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.bgmNeighborhood.play();

    this.bgmAboveEverything = new Howl({
      src: ['assets/audio/bgm_above_everything.mp3'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.bgmAboveEverything.play();

    this.bgmTheTop = new Howl({
      src: ['assets/audio/bgm_the_top.mp3'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.bgmTheTop.play();

    // Continuous atmospheric layers: wind, junkyard wind, distant machinery, turbine hum, ventilation, neighborhood wind, electrical hum & high-altitude wind
    this.ambWind = new Howl({
      src: ['assets/audio/amb_wind_scaffolding.wav'],
      loop: true,
      volume: this.settings.sfxVolume * 0.22,
      html5: false,
    });
    this.ambWind.play();

    this.ambJunkyardWind = new Howl({
      src: ['assets/audio/amb_junkyard_wind.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambJunkyardWind.play();

    this.ambMachinery = new Howl({
      src: ['assets/audio/amb_distant_machinery.wav'],
      loop: true,
      volume: this.settings.sfxVolume * 0.24,
      html5: false,
    });
    this.ambMachinery.play();

    this.ambTurbine = new Howl({
      src: ['assets/audio/amb_turbine_hum.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambTurbine.play();

    this.ambVentilation = new Howl({
      src: ['assets/audio/amb_ventilation.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambVentilation.play();

    this.ambNeighborhoodWind = new Howl({
      src: ['assets/audio/amb_neighborhood_wind.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambNeighborhoodWind.play();

    this.ambElectricalHum = new Howl({
      src: ['assets/audio/amb_electrical_hum.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambElectricalHum.play();

    this.ambHighAltitudeWind = new Howl({
      src: ['assets/audio/amb_high_altitude_wind.wav'],
      loop: true,
      volume: 0,
      html5: false,
    });
    this.ambHighAltitudeWind.play();

    const sfxList: SfxKey[] = [
      'footstep_concrete',
      'footstep_metal',
      'footstep_wood',
      'footstep_shingles',
      'footstep_container',
      'footstep_steel_reverb',
      'footstep_stone',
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
      'amb_metal_creak_1',
      'amb_metal_creak_2',
      'amb_chain_rattle',
      'amb_hull_groan',
      'amb_machine_impact',
      'amb_metal_reverb_clang',
      'amb_dog_bark',
      'amb_house_noise',
      'amb_stone_creak',
      'amb_distant_chime',
      'switch_clunk',
      'lift_hum',
      'steam_warn',
      'steam_burst',
      'wood_creak',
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

    const voiceList: VoiceKey[] = [
      'vo_fall_1',
      'vo_fall_2',
      'vo_fall_3',
      'vo_fall_4',
      'vo_recover_1',
      'vo_recover_2',
      'vo_recover_3',
      'vo_recover_4',
      'vo_recover_5',
      'vo_idle_sigh',
      'vo_idle_fume',
      'vo_top_threshold',
      'vo_top_quiet',
      'vo_top_ending_calm',
      'vo_top_ending_weary',
    ];
    for (const key of voiceList) {
      this.voices.set(
        key,
        new Howl({
          src: [`assets/audio/${key}.mp3`],
          volume: this.settings.sfxVolume * 0.92,
        }),
      );
    }
  }

  /**
   * Modulates wind, container resonance, turbine hum, ventilation, residential wind,
   * electrical hum, sparse music silence windows, and periodic regional sound events.
   */
  updateAmbience(dt: number, altitude: number, playing: boolean): void {
    if (!this.unlocked) return;
    this.currentAltitude = Math.max(0, altitude);
    const bottomHeightT = Math.min(1, this.currentAltitude / 64.0);
    // Smooth 0..1 crossfade into THE DISCARDED between y = 60m and y = 72m
    const discardedBlend = Math.max(0, Math.min(1, (this.currentAltitude - 60.0) / 12.0));
    // Smooth 0..1 crossfade into THE MACHINE between y = 148m and y = 164m
    const machineBlend = Math.max(0, Math.min(1, (this.currentAltitude - 148.0) / 16.0));
    // Smooth 0..1 crossfade into THE WRONG NEIGHBORHOOD between y = 278m and y = 290m
    const neighborhoodBlend = Math.max(0, Math.min(1, (this.currentAltitude - 278.0) / 12.0));
    // Smooth 0..1 crossfade into ABOVE EVERYTHING between y = 398m and y = 412m
    const aboveBlend = Math.max(0, Math.min(1, (this.currentAltitude - 398.0) / 14.0));
    // Smooth 0..1 crossfade into THE TOP between y = 550m and y = 564m
    const topBlend = Math.max(0, Math.min(1, (this.currentAltitude - 550.0) / 14.0));
    // Smooth hush into THE QUIET PLACE & THE TOP sanctuary (y = 659m..671m)
    const quietPlaceBlend = Math.max(0, Math.min(1, (this.currentAltitude - 659.0) / 8.0));

    const pureDiscarded = discardedBlend * (1 - machineBlend);
    const pureMachine = machineBlend * (1 - neighborhoodBlend);
    const pureNeighborhood = neighborhoodBlend * (1 - aboveBlend);
    const pureAbove = aboveBlend * (1 - topBlend);

    if (this.ambWind) {
      const windVol =
        this.settings.sfxVolume *
        (0.16 + bottomHeightT * 0.30) *
        (1 - discardedBlend * 0.65) *
        (1 - machineBlend * 0.85) *
        (1 - neighborhoodBlend);
      this.ambWind.volume(Math.max(0, windVol));
    }
    if (this.ambJunkyardWind) {
      const junkWindVol = this.settings.sfxVolume * (0.34 * pureDiscarded);
      this.ambJunkyardWind.volume(junkWindVol);
    }
    if (this.ambMachinery) {
      const baseMach = 0.24 - bottomHeightT * 0.16;
      const machVol = this.settings.sfxVolume * Math.max(0.0, (baseMach + pureMachine * 0.24) * (1 - neighborhoodBlend * 0.92) * (1 - aboveBlend));
      this.ambMachinery.volume(machVol);
    }
    if (this.ambTurbine) {
      // Deep turbine hum swells inside THE MACHINE, fading out cleanly as Jian enters the quiet neighborhood
      const coreBoost =
        this.currentAltitude >= 224 && this.currentAltitude <= 260 ? 0.10 : 0.0;
      const turbineVol = this.settings.sfxVolume * (0.28 + coreBoost) * pureMachine;
      this.ambTurbine.volume(turbineVol);
    }
    if (this.ambVentilation) {
      const ventVol = this.settings.sfxVolume * 0.22 * pureMachine;
      this.ambVentilation.volume(ventVol);
    }
    if (this.ambNeighborhoodWind) {
      const highStreetBoost = Math.max(0, Math.min(1, (this.currentAltitude - 365.0) / 38.0)) * 0.12;
      const nbWindVol = this.settings.sfxVolume * (0.22 + highStreetBoost) * pureNeighborhood;
      this.ambNeighborhoodWind.volume(nbWindVol);
    }
    if (this.ambElectricalHum) {
      const humVol = this.settings.sfxVolume * 0.11 * pureNeighborhood;
      this.ambElectricalHum.volume(humVol);
    }
    if (this.ambHighAltitudeWind) {
      // Strong distant wind in Cloudline/Broken Peaks/Wind Altars; hushed in High Silence;
      // gentle subtle high-altitude breeze in THE TOP, dropping to a serene whisper in THE QUIET PLACE
      const inHighSilence = this.currentAltitude >= 492.5 && this.currentAltitude <= 523.5;
      const inWindAltars = this.currentAltitude >= 461.5 && this.currentAltitude <= 492.5;
      const aboveWindBase = inHighSilence ? 0.10 : inWindAltars ? 0.38 : 0.27;
      const topWindBase = 0.16 * (1 - quietPlaceBlend * 0.65); // 0.16 -> 0.056 whisper in Quiet Place / The Top
      const windLevel = aboveWindBase * pureAbove + topWindBase * topBlend;
      this.ambHighAltitudeWind.volume(this.settings.sfxVolume * windLevel);
    }

    // Use music sparingly: alternate quiet atmospheric stretches with subtle score presence.
    // In THE QUIET PLACE & THE TOP, let bgmTheTop breathe gently with deliberate silence windows.
    this.musicCycleTimer -= dt;
    if (this.musicCycleTimer <= 0) {
      this.musicActive = !this.musicActive;
      const silenceExtra =
        topBlend > 0.5 && !this.musicActive
          ? 14
          : aboveBlend > 0.5 && !this.musicActive
            ? 18
            : neighborhoodBlend > 0.5 && !this.musicActive
              ? 10
              : 0;
      this.musicCycleTimer = this.musicActive
        ? (topBlend > 0.5 ? 28 : aboveBlend > 0.5 ? 24 : 32) + Math.random() * 14
        : 20 + silenceExtra + Math.random() * 14;
    }
    const targetMusicMult = this.musicActive
      ? topBlend > 0.5
        ? 0.46 + quietPlaceBlend * 0.12
        : aboveBlend > 0.5
          ? 0.42
          : neighborhoodBlend > 0.5
            ? 0.48
            : 0.58
      : 0.0;
    this.musicGainMult += (targetMusicMult - this.musicGainMult) * Math.min(1, dt * 0.35);
    if (this.bgm) {
      this.bgm.volume(this.settings.musicVolume * this.musicGainMult * (1 - discardedBlend));
    }
    if (this.bgmDiscarded) {
      this.bgmDiscarded.volume(this.settings.musicVolume * this.musicGainMult * pureDiscarded);
    }
    if (this.bgmMachine) {
      this.bgmMachine.volume(this.settings.musicVolume * this.musicGainMult * pureMachine);
    }
    if (this.bgmNeighborhood) {
      this.bgmNeighborhood.volume(this.settings.musicVolume * this.musicGainMult * pureNeighborhood);
    }
    if (this.bgmAboveEverything) {
      this.bgmAboveEverything.volume(this.settings.musicVolume * this.musicGainMult * pureAbove);
    }
    if (this.bgmTheTop) {
      this.bgmTheTop.volume(this.settings.musicVolume * this.musicGainMult * topBlend);
    }

    // Occasional regional ambient one-shots
    if (playing) {
      if (neighborhoodBlend < 0.5) {
        this.nextCreakTimer -= dt;
        if (this.nextCreakTimer <= 0) {
          this.nextCreakTimer = 11.0 + Math.random() * 14.0;
          const creakKey: SfxKey = Math.random() < 0.5 ? 'amb_metal_creak_1' : 'amb_metal_creak_2';
          const rate = 0.84 + Math.random() * 0.28;
          const vol = (0.18 + bottomHeightT * 0.14) * (1 - machineBlend * 0.5);
          this.playSfx(creakKey, rate, vol);
        }
      }

      if (pureDiscarded > 0.35) {
        this.nextJunkyardEventTimer -= dt;
        if (this.nextJunkyardEventTimer <= 0) {
          this.nextJunkyardEventTimer = 8.5 + Math.random() * 12.5;
          const isChain = Math.random() < 0.55;
          const key: SfxKey = isChain ? 'amb_chain_rattle' : 'amb_hull_groan';
          const rate = 0.88 + Math.random() * 0.22;
          const vol = (isChain ? 0.24 : 0.28) * pureDiscarded;
          this.playSfx(key, rate, vol);
        }
      }

      if (pureMachine > 0.35) {
        this.nextMachineEventTimer -= dt;
        if (this.nextMachineEventTimer <= 0) {
          this.nextMachineEventTimer = 6.5 + Math.random() * 9.5;
          const isImpact = Math.random() < 0.58;
          const key: SfxKey = isImpact ? 'amb_machine_impact' : 'amb_metal_reverb_clang';
          const rate = 0.86 + Math.random() * 0.24;
          const vol = (isImpact ? 0.32 : 0.24) * pureMachine;
          this.playSfx(key, rate, vol);
          if (isImpact && Math.random() < 0.45) {
            this.events.emit('env:vibration', 0.32 * pureMachine);
          }
        }
      }

      if (pureNeighborhood > 0.35) {
        // Sparse, eerie residential sounds separated by quiet open-air silence
        this.nextNeighborhoodEventTimer -= dt;
        if (this.nextNeighborhoodEventTimer <= 0) {
          this.nextNeighborhoodEventTimer = 13.0 + Math.random() * 16.0;
          const r = Math.random();
          if (r < 0.36) {
            this.playSfx('amb_dog_bark', 0.9 + Math.random() * 0.18, 0.20 * pureNeighborhood);
          } else if (r < 0.72) {
            this.playSfx('amb_house_noise', 0.88 + Math.random() * 0.2, 0.24 * pureNeighborhood);
          } else {
            this.playSfx('wood_creak', 0.82 + Math.random() * 0.18, 0.20 * pureNeighborhood);
          }
        }
      }

      if (aboveBlend > 0.35) {
        // Rare subtle rock creaking in Above Everything; serene distant harmonic chimes in THE TOP
        this.nextAboveEventTimer -= dt;
        if (this.nextAboveEventTimer <= 0) {
          this.nextAboveEventTimer = (topBlend > 0.5 ? 18.0 : 15.0) + Math.random() * 18.0;
          if (topBlend > 0.5) {
            this.playSfx('amb_distant_chime', 0.88 + Math.random() * 0.14, 0.14 * topBlend);
          } else {
            const r = Math.random();
            if (r < 0.55) {
              this.playSfx('amb_stone_creak', 0.84 + Math.random() * 0.22, 0.22 * pureAbove);
            } else {
              this.playSfx('amb_distant_chime', 0.92 + Math.random() * 0.16, 0.16 * pureAbove);
            }
          }
        }
      }
    }
  }

  applySettings(audio: AudioSettings): void {
    this.settings = { ...audio };
    Howler.volume(audio.masterVolume);
    const discardedBlend = Math.max(0, Math.min(1, (this.currentAltitude - 60.0) / 12.0));
    const machineBlend = Math.max(0, Math.min(1, (this.currentAltitude - 148.0) / 16.0));
    const neighborhoodBlend = Math.max(0, Math.min(1, (this.currentAltitude - 278.0) / 12.0));
    const aboveBlend = Math.max(0, Math.min(1, (this.currentAltitude - 398.0) / 14.0));
    const topBlend = Math.max(0, Math.min(1, (this.currentAltitude - 550.0) / 14.0));
    const pureDiscarded = discardedBlend * (1 - machineBlend);
    const pureMachine = machineBlend * (1 - neighborhoodBlend);
    const pureNeighborhood = neighborhoodBlend * (1 - aboveBlend);
    const pureAbove = aboveBlend * (1 - topBlend);
    if (this.bgm) {
      this.bgm.volume(audio.musicVolume * this.musicGainMult * (1 - discardedBlend));
    }
    if (this.bgmDiscarded) {
      this.bgmDiscarded.volume(audio.musicVolume * this.musicGainMult * pureDiscarded);
    }
    if (this.bgmMachine) {
      this.bgmMachine.volume(audio.musicVolume * this.musicGainMult * pureMachine);
    }
    if (this.bgmNeighborhood) {
      this.bgmNeighborhood.volume(audio.musicVolume * this.musicGainMult * pureNeighborhood);
    }
    if (this.bgmAboveEverything) {
      this.bgmAboveEverything.volume(audio.musicVolume * this.musicGainMult * pureAbove);
    }
    if (this.bgmTheTop) {
      this.bgmTheTop.volume(audio.musicVolume * this.musicGainMult * topBlend);
    }
    for (const sound of this.sfx.values()) {
      sound.volume(audio.sfxVolume);
    }
    for (const vo of this.voices.values()) {
      vo.volume(audio.sfxVolume * 0.92);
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

  private playVoice(key: VoiceKey, volumeScale = 0.92, interrupt = true): void {
    if (!this.unlocked) return;
    const next = this.voices.get(key);
    if (!next) return;
    if (this.activeVoice && this.activeVoice.playing()) {
      if (!interrupt) return;
      this.activeVoice.stop();
    }
    this.activeVoice = next;
    const id = next.play();
    next.volume(Math.min(1, this.settings.sfxVolume * volumeScale), id);
  }

  private bindEvents(): void {
    this.events.on('player:jump', (sprinting) => {
      this.playSfx('jump', (sprinting ? 1.04 : 0.96) + Math.random() * 0.06, sprinting ? 0.92 : 0.78);
    });

    this.events.on('player:land', (impactSpeed, surface) => {
      const vol = Math.min(1, Math.max(0.32, impactSpeed / 13));
      this.playSfx('land', 0.9 + Math.random() * 0.14, vol);
      if (surface === 'rusted_steel' || surface === 'hazard') {
        const key: SfxKey =
          this.currentAltitude >= 283.0
            ? 'footstep_metal'
            : this.currentAltitude >= 156.2
              ? 'footstep_steel_reverb'
              : this.currentAltitude >= 64.5
                ? 'footstep_container'
                : 'footstep_metal';
        this.playSfx(key, 0.82 + Math.random() * 0.12, vol * 0.75);
      } else if (surface === 'shingles') {
        this.playSfx('footstep_shingles', 0.88 + Math.random() * 0.14, vol * 0.78);
      } else if (surface === 'wood') {
        this.playSfx('footstep_wood', 0.86 + Math.random() * 0.12, vol * 0.75);
      } else if (this.currentAltitude >= 403.0) {
        this.playSfx('footstep_stone', 0.88 + Math.random() * 0.14, vol * 0.8);
      }
    });

    this.events.on('player:footstep', (surface: SurfaceType, speedRatio: number) => {
      let key: SfxKey = this.currentAltitude >= 403.0 ? 'footstep_stone' : 'footstep_concrete';
      if (surface === 'rusted_steel' || surface === 'hazard') {
        key =
          this.currentAltitude >= 283.0
            ? 'footstep_metal'
            : this.currentAltitude >= 156.2
              ? 'footstep_steel_reverb'
              : this.currentAltitude >= 64.5
                ? 'footstep_container'
                : 'footstep_metal';
      } else if (surface === 'shingles') {
        key = 'footstep_shingles';
      } else if (surface === 'wood') {
        key = 'footstep_wood';
      }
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

    // Jian Loca startled/panicked voice line during long falls
    this.events.on('player:long_fall_start', () => {
      const fallPool: VoiceKey[] = ['vo_fall_1', 'vo_fall_2', 'vo_fall_3', 'vo_fall_4'];
      let idx = Math.floor(Math.random() * fallPool.length);
      if (idx === this.lastFallVoiceIdx) {
        idx = (idx + 1) % fallPool.length;
      }
      this.lastFallVoiceIdx = idx;
      this.playVoice(fallPool[idx], 0.92, true);
    });

    this.events.on('player:fall_impact', () => {
      this.playSfx('fall_impact', 0.95, 1.0);
    });

    // Jian Loca comedic recovery voice line scaled by frustration tier
    this.events.on('player:recover', (tier: FrustrationTier) => {
      this.playSfx('recover', 1.0, 0.72);
      const poolByTier: Record<FrustrationTier, VoiceKey[]> = {
        DETERMINED: ['vo_recover_1', 'vo_recover_2'],
        ANNOYED: ['vo_recover_2', 'vo_recover_3'],
        EXASPERATED: ['vo_recover_3', 'vo_recover_4'],
        FUMING: ['vo_recover_4', 'vo_recover_5'],
      };
      const pool = poolByTier[tier];
      let idx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && idx === this.lastRecoverVoiceIdx) {
        idx = (idx + 1) % pool.length;
      }
      this.lastRecoverVoiceIdx = idx;
      this.playVoice(pool[idx], 0.95, true);
    });

    // Subtle idle mutter / sigh when frustrated and standing still
    this.events.on('player:voice_idle', (tier: FrustrationTier) => {
      const key: VoiceKey = tier === 'FUMING' ? 'vo_idle_fume' : 'vo_idle_sigh';
      this.playVoice(key, 0.72, false);
    });

    this.events.on('ui:click', () => {
      this.playSfx('ui_click', 1.0, 0.7);
    });

    this.events.on('env:switch_activated', () => {
      this.playSfx('switch_clunk', 0.96 + Math.random() * 0.08, 0.9);
    });

    this.events.on('env:structure_creak', (surface, intensity) => {
      const key: SfxKey =
        this.currentAltitude >= 403.0 && surface === 'concrete'
          ? 'amb_stone_creak'
          : surface === 'wood' || surface === 'shingles'
            ? 'wood_creak'
            : Math.random() < 0.5
              ? 'amb_metal_creak_1'
              : 'amb_metal_creak_2';
      this.playSfx(key, 0.9 + Math.random() * 0.16, Math.min(0.85, 0.35 + intensity * 0.45));
    });

    this.events.on('env:steam_warn', (distance) => {
      const atten = Math.max(0.12, 1 - distance / 20);
      this.playSfx('steam_warn', 0.96 + Math.random() * 0.08, 0.65 * atten);
    });

    this.events.on('env:steam_burst', (distance) => {
      const atten = Math.max(0.15, 1 - distance / 20);
      this.playSfx('steam_burst', 0.94 + Math.random() * 0.12, 0.78 * atten);
    });

    this.events.on('env:machinery_hum', (intensity) => {
      this.playSfx('lift_hum', 0.95 + Math.random() * 0.1, Math.min(0.8, 0.4 + intensity * 0.4));
    });

    this.events.on('env:vibration', (intensity) => {
      const key: SfxKey =
        this.currentAltitude >= 156.2
          ? 'amb_metal_reverb_clang'
          : Math.random() < 0.5
            ? 'amb_metal_creak_1'
            : 'amb_metal_creak_2';
      this.playSfx(key, 0.76 + Math.random() * 0.12, Math.min(0.5, intensity * 0.6));
    });

    // Phase 6: THE TOP narrative voice lines & journey-aware final character moment
    this.events.on('top:section_voice', (cue) => {
      if (cue === 'threshold') {
        this.playVoice('vo_top_threshold', 0.94, false);
      } else if (cue === 'quiet') {
        this.playVoice('vo_top_quiet', 0.95, true);
      }
    });

    this.events.on('top:ending_triggered', ({ falls }) => {
      // Gently swell music and play resonant chime + journey-aware voice line
      this.musicActive = true;
      this.musicCycleTimer = 45.0;
      this.playSfx('amb_distant_chime', 0.94, 0.42);
      const endingKey: VoiceKey = falls > 5 ? 'vo_top_ending_weary' : 'vo_top_ending_calm';
      this.playVoice(endingKey, 0.98, true);
    });
  }

  dispose(): void {
    this.bgm?.stop();
    this.bgm?.unload();
    this.bgmDiscarded?.stop();
    this.bgmDiscarded?.unload();
    this.bgmMachine?.stop();
    this.bgmMachine?.unload();
    this.bgmNeighborhood?.stop();
    this.bgmNeighborhood?.unload();
    this.bgmAboveEverything?.stop();
    this.bgmAboveEverything?.unload();
    this.bgmTheTop?.stop();
    this.bgmTheTop?.unload();
    this.ambWind?.stop();
    this.ambWind?.unload();
    this.ambJunkyardWind?.stop();
    this.ambJunkyardWind?.unload();
    this.ambMachinery?.stop();
    this.ambMachinery?.unload();
    this.ambTurbine?.stop();
    this.ambTurbine?.unload();
    this.ambVentilation?.stop();
    this.ambVentilation?.unload();
    this.ambNeighborhoodWind?.stop();
    this.ambNeighborhoodWind?.unload();
    this.ambElectricalHum?.stop();
    this.ambElectricalHum?.unload();
    this.ambHighAltitudeWind?.stop();
    this.ambHighAltitudeWind?.unload();
    for (const s of this.sfx.values()) {
      s.stop();
      s.unload();
    }
    this.sfx.clear();
    for (const v of this.voices.values()) {
      v.stop();
      v.unload();
    }
    this.voices.clear();
  }
}
