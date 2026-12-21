import * as THREE from 'three';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { RegionDefinition, RegionId, TestAreaId, EnvEffectsQuality } from '../types';
import { TheBottomBuilder, type BottomMaterials } from './TheBottomBuilder';
import { TheDiscardedBuilder } from './TheDiscardedBuilder';
import { TheMachineBuilder, type RotatingMachinePart } from './TheMachineBuilder';
import {
  TheWrongNeighborhoodBuilder,
  type SwayingNeighborhoodPart,
} from './TheWrongNeighborhoodBuilder';
import {
  AboveEverythingBuilder,
  type AboveEverythingAnimatedPart,
} from './AboveEverythingBuilder';
import { TheTopBuilder, type TheTopAnimatedPart } from './TheTopBuilder';
import { EnvironmentSystem } from '../systems/EnvironmentSystem';

/**
 * Six-region vertical world architecture for THE STACK.
 * Region 1: THE BOTTOM             (y =   0.0m ->  65.0m)
 * Region 2: THE DISCARDED          (y =  65.0m -> 156.8m) — Phase 5A
 * Region 3: THE MACHINE            (y = 156.8m -> 284.0m) — Phase 5B
 * Region 4: THE WRONG NEIGHBORHOOD (y = 284.0m -> 403.0m) — Phase 5C
 * Region 5: ABOVE EVERYTHING       (y = 403.0m -> 553.0m) — Phase 5D
 * Region 6: THE TOP                (y = 553.0m -> 686.0m) — Phase 6
 */
export const STACK_REGIONS: readonly RegionDefinition[] = [
  {
    id: 'THE_BOTTOM',
    index: 1,
    name: 'THE BOTTOM',
    subtitle: 'Abandoned Construction Site',
    minAltitude: -20,
    maxAltitude: 65,
    implementedInPhase1: true,
    fogColor: '#6f757c',
    skyZenith: '#223142',
    skyHorizon: '#949490',
  },
  {
    id: 'THE_DISCARDED',
    index: 2,
    name: 'THE DISCARDED',
    subtitle: 'Enormous Suspended Junkyard',
    minAltitude: 65,
    maxAltitude: 156.8,
    implementedInPhase1: true,
    fogColor: '#7b6859',
    skyZenith: '#2d2521',
    skyHorizon: '#a88c72',
  },
  {
    id: 'THE_MACHINE',
    index: 3,
    name: 'THE MACHINE',
    subtitle: 'Industrial Machinery Complex',
    minAltitude: 156.8,
    maxAltitude: 284,
    implementedInPhase1: true,
    fogColor: '#48515c',
    skyZenith: '#141a24',
    skyHorizon: '#636e7a',
  },
  {
    id: 'THE_WRONG_NEIGHBORHOOD',
    index: 4,
    name: 'THE WRONG NEIGHBORHOOD',
    subtitle: 'Impossible Floating Residential Environment',
    minAltitude: 284,
    maxAltitude: 403.0,
    implementedInPhase1: true,
    fogColor: '#a7b4c2',
    skyZenith: '#567091',
    skyHorizon: '#d3dce6',
  },
  {
    id: 'ABOVE_EVERYTHING',
    index: 5,
    name: 'ABOVE EVERYTHING',
    subtitle: 'Exposed High-Altitude Monoliths & Peaks',
    minAltitude: 403.0,
    maxAltitude: 553.0,
    implementedInPhase1: true,
    fogColor: '#9eb1c4',
    skyZenith: '#162540',
    skyHorizon: '#cad6e2',
  },
  {
    id: 'THE_TOP',
    index: 6,
    name: 'THE TOP',
    subtitle: 'Final Destination Above The Stack',
    minAltitude: 553.0,
    maxAltitude: 9999,
    implementedInPhase1: true,
    fogColor: '#d4c7b4',
    skyZenith: '#0d182e',
    skyHorizon: '#f2dfbe',
  },
];

export interface SectionInfo {
  id: TestAreaId;
  name: string;
  minY: number;
}

export const WORLD_SECTIONS: readonly SectionInfo[] = [
  { id: 'A', name: 'SECTION A — THE FOUNDATION', minY: -20 },
  { id: 'B', name: 'SECTION B — THE SCAFFOLDING', minY: 6.8 },
  { id: 'C', name: 'SECTION C — THE CRANE YARD', minY: 19.4 },
  { id: 'D', name: 'SECTION D — THE CONCRETE SPINE', minY: 35.0 },
  { id: 'E', name: 'SECTION E — THE FIRST ASCENT', minY: 49.8 },
  { id: 'SUMMIT', name: 'THE FIRST ASCENT — ABOVE: THE DISCARDED', minY: 63.6 },
  { id: 'D_A', name: 'THE DISCARDED · SECTION A — THE ARRIVAL', minY: 65.2 },
  { id: 'D_B', name: 'THE DISCARDED · SECTION B — THE SCRAP FIELDS', minY: 76.4 },
  { id: 'D_C', name: 'THE DISCARDED · SECTION C — THE HANGING YARD', minY: 94.6 },
  { id: 'D_D', name: 'THE DISCARDED · SECTION D — THE WRECKAGE', minY: 115.8 },
  { id: 'D_E', name: 'THE DISCARDED · SECTION E — THE LAST DEPOSIT', minY: 135.4 },
  { id: 'D_SUMMIT', name: 'THE LAST DEPOSIT COMPLETE — ABOVE: THE MACHINE', minY: 156.0 },
  { id: 'M_A', name: 'THE MACHINE · SECTION A — THE INTAKE', minY: 158.0 },
  { id: 'M_B', name: 'THE MACHINE · SECTION B — THE PROCESSING FLOOR', minY: 177.6 },
  { id: 'M_C', name: 'THE MACHINE · SECTION C — THE PRESSURE CHAMBERS', minY: 202.6 },
  { id: 'M_D', name: 'THE MACHINE · SECTION D — THE CORE', minY: 228.1 },
  { id: 'M_E', name: 'THE MACHINE · SECTION E — THE ASCENSION SHAFT', minY: 254.6 },
  { id: 'M_SUMMIT', name: 'THE MACHINE SUMMIT — ABOVE: THE WRONG NEIGHBORHOOD', minY: 282.0 },
  { id: 'WN_A', name: 'THE WRONG NEIGHBORHOOD · SECTION A — THE ARRIVAL', minY: 284.2 },
  { id: 'WN_B', name: 'THE WRONG NEIGHBORHOOD · SECTION B — THE EMPTY STREETS', minY: 300.2 },
  { id: 'WN_C', name: 'THE WRONG NEIGHBORHOOD · SECTION C — THE HOUSES ABOVE', minY: 325.1 },
  { id: 'WN_D', name: 'THE WRONG NEIGHBORHOOD · SECTION D — THE IMPOSSIBLE BLOCK', minY: 351.4 },
  { id: 'WN_E', name: 'THE WRONG NEIGHBORHOOD · SECTION E — THE LAST STREET', minY: 376.3 },
  { id: 'WN_SUMMIT', name: 'THE LAST STREET OVERLOOK — ABOVE: ABOVE EVERYTHING', minY: 402.0 },
  { id: 'AE_A', name: 'ABOVE EVERYTHING · SECTION A — THE CLOUDLINE', minY: 403.0 },
  { id: 'AE_B', name: 'ABOVE EVERYTHING · SECTION B — THE BROKEN PEAKS', minY: 430.8 },
  { id: 'AE_C', name: 'ABOVE EVERYTHING · SECTION C — THE WIND ALTARS', minY: 461.6 },
  { id: 'AE_D', name: 'ABOVE EVERYTHING · SECTION D — THE HIGH SILENCE', minY: 492.7 },
  { id: 'AE_E', name: 'ABOVE EVERYTHING · SECTION E — THE LAST HORIZON', minY: 522.4 },
  { id: 'AE_SUMMIT', name: 'THE LAST HORIZON — ABOVE: THE TOP', minY: 552.1 },
  { id: 'TT_A', name: 'THE TOP · SECTION A — THE THRESHOLD', minY: 553.0 },
  { id: 'TT_B', name: 'THE TOP · SECTION B — THE FORGOTTEN SUMMIT', minY: 582.3 },
  { id: 'TT_C', name: 'THE TOP · SECTION C — THE IMPOSSIBLE ASCENT', minY: 616.0 },
  { id: 'TT_D', name: 'THE TOP · SECTION D — THE QUIET PLACE', minY: 661.3 },
  { id: 'TT_E', name: 'THE TOP · SECTION E — THE TOP', minY: 670.5 },
  { id: 'TT_SUMMIT', name: 'THE TOP — APEX OF THE STACK', minY: 672.6 },
];

export const TEST_AREA_SPAWNS: Record<TestAreaId, { pos: [number, number, number]; yaw: number }> = {
  A: { pos: [0, 0.05, 22.0], yaw: Math.PI },
  B: { pos: [-9.6, 7.25, -9.8], yaw: Math.PI * 0.5 },
  C: { pos: [-9.6, 20.0, -21.2], yaw: Math.PI * 0.5 },
  D: { pos: [-10.8, 35.7, 5.4], yaw: Math.PI },
  E: { pos: [6.2, 50.5, -20.2], yaw: -Math.PI * 0.5 },
  SUMMIT: { pos: [-3.2, 64.15, -48.6], yaw: Math.PI },
  D_A: { pos: [-3.2, 65.75, -60.6], yaw: Math.PI },
  D_B: { pos: [15.8, 76.85, -75.8], yaw: Math.PI },
  D_C: { pos: [-11.8, 95.05, -70.6], yaw: Math.PI * 0.5 },
  D_D: { pos: [-10.4, 116.25, -99.8], yaw: Math.PI * 0.5 },
  D_E: { pos: [-2.8, 135.85, -104.2], yaw: Math.PI },
  D_SUMMIT: { pos: [-2.8, 156.55, -143.6], yaw: Math.PI },
  M_A: { pos: [-2.8, 158.55, -159.4], yaw: Math.PI },
  M_B: { pos: [11.4, 178.05, -181.2], yaw: Math.PI },
  M_C: { pos: [-3.2, 203.05, -193.0], yaw: -Math.PI * 0.5 },
  M_D: { pos: [1.8, 228.55, -197.8], yaw: Math.PI * 0.5 },
  M_E: { pos: [0.6, 255.05, -204.2], yaw: Math.PI },
  M_SUMMIT: { pos: [3.0, 282.55, -217.2], yaw: Math.PI },
  WN_A: { pos: [3.0, 284.75, -231.0], yaw: Math.PI },
  WN_B: { pos: [6.8, 300.65, -266.2], yaw: -Math.PI * 0.5 },
  WN_C: { pos: [4.2, 325.55, -297.6], yaw: Math.PI },
  WN_D: { pos: [9.2, 351.85, -338.0], yaw: -Math.PI * 0.5 },
  WN_E: { pos: [-14.2, 376.75, -366.8], yaw: Math.PI },
  WN_SUMMIT: { pos: [0.4, 402.55, -415.6], yaw: Math.PI },
  AE_A: { pos: [0.4, 403.2, -424.6], yaw: Math.PI },
  AE_B: { pos: [4.8, 431.25, -482.0], yaw: Math.PI },
  AE_C: { pos: [-2.6, 462.05, -554.0], yaw: Math.PI * 0.5 },
  AE_D: { pos: [-2.6, 493.15, -575.4], yaw: Math.PI },
  AE_E: { pos: [4.4, 522.85, -656.0], yaw: -Math.PI * 0.5 },
  AE_SUMMIT: { pos: [-3.4, 552.65, -714.8], yaw: Math.PI },
  TT_A: { pos: [-3.4, 553.45, -725.4], yaw: Math.PI },
  TT_B: { pos: [-5.0, 582.85, -771.0], yaw: Math.PI },
  TT_C: { pos: [-3.4, 616.55, -804.0], yaw: Math.PI },
  TT_D: { pos: [-3.4, 661.85, -866.4], yaw: Math.PI },
  TT_E: { pos: [-3.4, 671.05, -896.0], yaw: Math.PI },
  TT_SUMMIT: { pos: [-3.4, 673.05, -905.2], yaw: 0 },
};

export class WorldManager {
  public readonly root = new THREE.Group();
  public readonly spawnPoint = new THREE.Vector3(0, 0.05, 22.0);
  public readonly summitPos = new THREE.Vector3(-3.2, 64.15, -48.6);
  public readonly discardedApexPos = new THREE.Vector3(-2.8, 156.55, -143.6);
  public readonly machineSummitPos = new THREE.Vector3(3.0, 282.55, -217.2);
  public readonly neighborhoodSummitPos = new THREE.Vector3(0.4, 402.55, -415.6);
  public readonly aboveEverythingSummitPos = new THREE.Vector3(-3.4, 552.65, -714.8);
  public readonly theTopOverlookPos = new THREE.Vector3(-3.4, 673.0, -906.0);
  public readonly theTopTargetElevation = 673.0;

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly events: GameEventBus;
  private readonly texLoader = new THREE.TextureLoader();

  private currentRegion: RegionDefinition = STACK_REGIONS[0];
  private currentSection: SectionInfo = WORLD_SECTIONS[0];
  private materials!: BottomMaterials;
  public environment!: EnvironmentSystem;
  private beaconMesh: THREE.Mesh | null = null;
  private discardedBeaconMesh: THREE.Mesh | null = null;
  private machineSummitBeaconMesh: THREE.Mesh | null = null;
  private neighborhoodSummitBeaconMesh: THREE.Mesh | null = null;
  private aboveEverythingSummitBeaconMesh: THREE.Mesh | null = null;
  private machineCoolBlueMat: THREE.MeshStandardMaterial | null = null;
  private neighborhoodWindowMat: THREE.MeshStandardMaterial | null = null;
  private theTopGlowMat: THREE.MeshStandardMaterial | null = null;
  private machineGears: THREE.Object3D[] = [];
  private machineRotatingParts: RotatingMachinePart[] = [];
  private neighborhoodSwayingParts: SwayingNeighborhoodPart[] = [];
  private aboveEverythingAnimatedParts: AboveEverythingAnimatedPart[] = [];
  private theTopAnimatedParts: TheTopAnimatedPart[] = [];
  private bannerTimer = 0;
  private elapsed = 0;
  private summitAnnounced = false;
  private discardedApexAnnounced = false;
  private machineSummitAnnounced = false;
  private neighborhoodSummitAnnounced = false;
  private aboveEverythingSummitAnnounced = false;
  private topThresholdVoicePlayed = false;
  private topQuietVoicePlayed = false;

  constructor(
    physics: PhysicsWorld,
    rendererManager: RendererManager,
    catchSystem: SurfaceCatchSystem,
    events: GameEventBus,
  ) {
    this.physics = physics;
    this.rendererManager = rendererManager;
    this.catchSystem = catchSystem;
    this.events = events;
    this.root.name = 'THE_STACK_WORLD';
  }

  get activeRegion(): RegionDefinition {
    return this.currentRegion;
  }

  get activeSection(): SectionInfo {
    return this.currentSection;
  }

  getRegions(): readonly RegionDefinition[] {
    return STACK_REGIONS;
  }

  async init(): Promise<void> {
    this.initMaterials();
    const bottomBuilder = new TheBottomBuilder(
      this.root,
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    bottomBuilder.build();
    this.summitPos.copy(bottomBuilder.summitPos);
    this.beaconMesh = bottomBuilder.beaconMesh;

    // Phase 5A: Build THE DISCARDED seamlessly above THE FIRST ASCENT
    const discardedBuilder = new TheDiscardedBuilder(
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    discardedBuilder.build();
    this.root.add(discardedBuilder.root);
    this.discardedApexPos.copy(discardedBuilder.apexPos);
    this.discardedBeaconMesh = discardedBuilder.apexBeaconMesh;
    this.machineGears = discardedBuilder.machineGears;

    // Phase 5B: Build THE MACHINE seamlessly above THE LAST DEPOSIT
    const machineBuilder = new TheMachineBuilder(
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    machineBuilder.build();
    this.root.add(machineBuilder.root);
    this.machineSummitPos.copy(machineBuilder.summitPos);
    this.machineSummitBeaconMesh = machineBuilder.summitBeaconMesh;
    this.machineCoolBlueMat = machineBuilder.coolBlueMat;
    this.machineRotatingParts = machineBuilder.rotatingMachinery;

    // Phase 5C: Build THE WRONG NEIGHBORHOOD seamlessly above THE ASCENSION SHAFT
    const neighborhoodBuilder = new TheWrongNeighborhoodBuilder(
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    neighborhoodBuilder.build();
    this.root.add(neighborhoodBuilder.root);
    this.neighborhoodSummitPos.copy(neighborhoodBuilder.summitPos);
    this.neighborhoodSummitBeaconMesh = neighborhoodBuilder.summitBeaconMesh;
    this.neighborhoodWindowMat = neighborhoodBuilder.windowGlowMat;
    this.neighborhoodSwayingParts = neighborhoodBuilder.swayingParts;

    // Phase 5D: Build ABOVE EVERYTHING seamlessly above THE LAST STREET OVERLOOK
    const aboveEverythingBuilder = new AboveEverythingBuilder(
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    aboveEverythingBuilder.build();
    this.root.add(aboveEverythingBuilder.root);
    this.aboveEverythingSummitPos.copy(aboveEverythingBuilder.summitPos);
    this.aboveEverythingSummitBeaconMesh = aboveEverythingBuilder.summitBeaconMesh;
    this.aboveEverythingAnimatedParts = aboveEverythingBuilder.animatedParts;

    // Phase 6: Build THE TOP seamlessly north of THE LAST HORIZON OVERLOOK
    const theTopBuilder = new TheTopBuilder(
      this.physics,
      this.rendererManager,
      this.catchSystem,
      this.materials,
    );
    theTopBuilder.build();
    this.root.add(theTopBuilder.root);
    this.theTopOverlookPos.copy(theTopBuilder.overlookPos);
    this.theTopGlowMat = theTopBuilder.apexGlowMat;
    this.theTopAnimatedParts = theTopBuilder.animatedParts;

    // Phase 4 + 5A + 5B + 5C + 5D + 6: Environmental Interactions & Hazards
    this.environment = new EnvironmentSystem(
      this.physics,
      this.rendererManager,
      this.events,
      this.materials,
    );
    this.environment.build();
    this.root.add(this.environment.root);

    this.rendererManager.scene.add(this.root);
    this.rendererManager.setAtmosphere(
      this.currentRegion.fogColor,
      this.currentRegion.skyZenith,
      this.currentRegion.skyHorizon,
    );
  }

  resetRunFlags(): void {
    this.summitAnnounced = false;
    this.discardedApexAnnounced = false;
    this.machineSummitAnnounced = false;
    this.neighborhoodSummitAnnounced = false;
    this.aboveEverythingSummitAnnounced = false;
    this.topThresholdVoicePlayed = false;
    this.topQuietVoicePlayed = false;
    this.currentSection = WORLD_SECTIONS[0];
  }

  stepFixed(fixedDt: number, playerPos: THREE.Vector3): void {
    this.environment?.step(fixedDt, playerPos);
  }

  setEffectsQuality(quality: EnvEffectsQuality): void {
    this.environment?.setEffectsQuality(quality);
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    this.elapsed += dt;

    // Gentle pulse on region summit beacons
    const beaconPulse = 1.65 + Math.sin(this.elapsed * 2.8) * 0.45;
    if (this.beaconMesh) {
      (this.beaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;
    }
    if (this.discardedBeaconMesh) {
      (this.discardedBeaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;
    }
    if (this.machineCoolBlueMat) {
      this.machineCoolBlueMat.emissiveIntensity = 1.65 + Math.sin(this.elapsed * 1.9) * 0.3;
    }
    if (this.machineSummitBeaconMesh) {
      (this.machineSummitBeaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;
    }
    if (this.neighborhoodSummitBeaconMesh) {
      (this.neighborhoodSummitBeaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;
    }
    if (this.aboveEverythingSummitBeaconMesh) {
      (this.aboveEverythingSummitBeaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;
    }
    if (this.theTopGlowMat) {
      this.theTopGlowMat.emissiveIntensity = 1.5 + Math.sin(this.elapsed * 0.72) * 0.35;
    }
    if (this.neighborhoodWindowMat) {
      this.neighborhoodWindowMat.emissiveIntensity = 1.48 + Math.sin(this.elapsed * 0.75) * 0.12;
    }

    // Slow ominous rotation on distant THE MACHINE silhouette flywheels (if any)
    for (let i = 0; i < this.machineGears.length; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const speed = 0.055 - i * 0.012;
      this.machineGears[i].rotation.z += dt * dir * speed;
    }

    // Continuous smooth rotation on THE MACHINE turbines, gears & central core rings
    for (let i = 0; i < this.machineRotatingParts.length; i++) {
      const part = this.machineRotatingParts[i];
      part.object.rotation[part.axis] += dt * part.speed;
    }

    // Subtle wind sway on curtains and suspended tree canopies in THE WRONG NEIGHBORHOOD
    for (let i = 0; i < this.neighborhoodSwayingParts.length; i++) {
      const s = this.neighborhoodSwayingParts[i];
      s.object.rotation[s.axis] = s.baseRot + Math.sin(this.elapsed * s.speed + s.phase) * s.amp;
    }

    // High-altitude anemometer rotors, wind cloth strips & distant apex rotation
    for (let i = 0; i < this.aboveEverythingAnimatedParts.length; i++) {
      const p = this.aboveEverythingAnimatedParts[i];
      if (p.mode === 'spin') {
        p.object.rotation[p.axis] += dt * p.speed;
      } else {
        p.object.rotation[p.axis] = p.baseRot + Math.sin(this.elapsed * p.speed + p.phase) * p.amp;
      }
    }

    // Phase 6: THE TOP halo ring, astrolabe, lanterns, quiet banners, and floating apex crown
    for (let i = 0; i < this.theTopAnimatedParts.length; i++) {
      const p = this.theTopAnimatedParts[i];
      if (p.mode === 'spin') {
        p.object.rotation[p.axis] += dt * p.speed;
      } else if (p.mode === 'sway') {
        p.object.rotation[p.axis] = p.baseVal + Math.sin(this.elapsed * p.speed + p.phase) * p.amp;
      } else if (p.mode === 'bob') {
        p.object.position[p.axis] = p.baseVal + Math.sin(this.elapsed * p.speed + p.phase) * p.amp;
      }
    }

    // Subtle industrial generator hum/flicker on portable site work lights (uniform-only, zero recompile)
    if (this.materials?.workLightEmissive) {
      const hum = Math.sin(this.elapsed * 9.5) * 0.08 + Math.sin(this.elapsed * 23.0) * 0.04;
      this.materials.workLightEmissive.emissiveIntensity = 1.85 + hum;
    }

    // Track section transitions & auto-clear non-intrusive arrival banners
    const sec = this.getSectionForAltitude(playerPos.y);
    if (sec.id !== this.currentSection.id) {
      const climbedUp = sec.minY > this.currentSection.minY;
      this.currentSection = sec;
      if (climbedUp && sec.id !== 'A') {
        if (sec.id === 'SUMMIT') {
          this.summitAnnounced = true;
          this.events.emit('status:banner', 'THE FIRST ASCENT COMPLETE — ENTERING THE DISCARDED');
          this.bannerTimer = 4.5;
        } else if (sec.id === 'D_SUMMIT') {
          this.discardedApexAnnounced = true;
          this.events.emit('status:banner', 'THE DISCARDED COMPLETE — ENTERING THE MACHINE');
          this.bannerTimer = 5.0;
        } else if (sec.id === 'M_SUMMIT') {
          this.machineSummitAnnounced = true;
          this.events.emit('status:banner', 'THE MACHINE SUMMIT — ENTERING THE WRONG NEIGHBORHOOD');
          this.bannerTimer = 5.0;
        } else if (sec.id === 'WN_SUMMIT') {
          this.neighborhoodSummitAnnounced = true;
          this.events.emit('status:banner', 'THE LAST STREET COMPLETE — ENTERING ABOVE EVERYTHING');
          this.bannerTimer = 5.5;
        } else if (sec.id === 'AE_SUMMIT') {
          this.aboveEverythingSummitAnnounced = true;
          this.events.emit('status:banner', 'THE LAST HORIZON REACHED — ENTERING THE TOP');
          this.bannerTimer = 5.5;
        } else if (sec.id === 'TT_A') {
          this.events.emit('status:banner', 'THE TOP · SECTION A — THE THRESHOLD');
          this.bannerTimer = 4.2;
          if (!this.topThresholdVoicePlayed) {
            this.topThresholdVoicePlayed = true;
            this.events.emit('top:section_voice', 'threshold');
          }
        } else if (sec.id === 'TT_D') {
          this.events.emit('status:banner', 'THE QUIET PLACE');
          this.bannerTimer = 4.8;
          if (!this.topQuietVoicePlayed) {
            this.topQuietVoicePlayed = true;
            this.events.emit('top:section_voice', 'quiet');
          }
        } else if (sec.id === 'TT_E' || sec.id === 'TT_SUMMIT') {
          this.events.emit('status:banner', 'THE TOP');
          this.bannerTimer = 5.0;
        } else {
          this.events.emit('status:banner', sec.name);
          this.bannerTimer = 3.2;
        }
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.events.emit('status:banner', null);
      }
    }
  }

  getSectionForAltitude(altitude: number): SectionInfo {
    let found = WORLD_SECTIONS[0];
    for (const sec of WORLD_SECTIONS) {
      if (altitude >= sec.minY) {
        found = sec;
      }
    }
    return found;
  }

  updateRegionByAltitude(altitude: number): RegionDefinition {
    const found =
      STACK_REGIONS.find((r) => altitude >= r.minAltitude && altitude < r.maxAltitude) ??
      STACK_REGIONS[0];
    if (found.id !== this.currentRegion.id) {
      this.currentRegion = found;
      this.rendererManager.setAtmosphere(found.fogColor, found.skyZenith, found.skyHorizon);
      this.events.emit('region:changed', found);
    }
    return this.currentRegion;
  }

  getRegionById(id: RegionId): RegionDefinition {
    return STACK_REGIONS.find((r) => r.id === id) ?? STACK_REGIONS[0];
  }

  hasReachedSummit(): boolean {
    return this.summitAnnounced || this.currentSection.id === 'SUMMIT' || this.discardedApexAnnounced;
  }

  private loadTileTexture(url: string, repeatX: number, repeatY: number): THREE.Texture {
    const tex = this.texLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    this.rendererManager.registerManagedTexture(tex);
    return tex;
  }

  private initMaterials(): void {
    // Restrained industrial palette: concrete grey, dusty beige, weathered steel, faded construction yellow, muted orange
    const groundConcrete = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/concrete_albedo.jpg', 20, 22),
      color: '#c2c0ba',
      roughness: 0.92,
      metalness: 0.04,
    });
    const concrete = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/concrete_albedo.jpg', 1, 1),
      color: '#cac8c2',
      roughness: 0.88,
      metalness: 0.05,
    });
    const rusted_steel = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 1, 1),
      color: '#a89f96',
      roughness: 0.62,
      metalness: 0.58,
    });
    const wood = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/wood_plank_albedo.jpg', 1, 1),
      color: '#c9bba6',
      roughness: 0.87,
      metalness: 0.02,
    });
    const hazard = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/hazard_stripe_albedo.jpg', 1, 1),
      color: '#dfd0a8',
      roughness: 0.58,
      metalness: 0.25,
    });

    // High-clarity gameplay bar coding: Amber (standard/auto) vs Cyan (precision)
    const autoRail = new THREE.MeshStandardMaterial({
      color: '#e5a93c',
      emissive: '#a8721a',
      emissiveIntensity: 0.26,
      roughness: 0.38,
      metalness: 0.68,
    });
    const precisionRail = new THREE.MeshStandardMaterial({
      color: '#5fb6d9',
      emissive: '#2787ad',
      emissiveIntensity: 0.28,
      roughness: 0.34,
      metalness: 0.72,
    });

    const craneYellow = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 1, 1),
      color: '#c9a14a',
      roughness: 0.66,
      metalness: 0.42,
    });
    const darkSteel = new THREE.MeshStandardMaterial({
      color: '#4b5057',
      roughness: 0.68,
      metalness: 0.64,
    });
    const tarpOrange = new THREE.MeshStandardMaterial({
      color: '#b8683a',
      roughness: 0.85,
      metalness: 0.05,
    });
    const workLightEmissive = new THREE.MeshStandardMaterial({
      color: '#fff4d6',
      emissive: '#ffcf7a',
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const beaconEmissive = new THREE.MeshStandardMaterial({
      color: '#ffae3d',
      emissive: '#ff8a1f',
      emissiveIntensity: 1.9,
      roughness: 0.22,
    });
    const silhouetteMat = new THREE.MeshStandardMaterial({
      color: '#2c323a',
      roughness: 0.94,
      metalness: 0.18,
    });

    this.materials = {
      groundConcrete,
      concrete,
      rusted_steel,
      wood,
      hazard,
      autoRail,
      precisionRail,
      craneYellow,
      darkSteel,
      tarpOrange,
      workLightEmissive,
      beaconEmissive,
      silhouetteMat,
    };

    for (const m of Object.values(this.materials)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }
}
