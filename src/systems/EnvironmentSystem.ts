import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { BottomMaterials } from '../world/TheBottomBuilder';
import type { EnvironmentStatus, EnvEffectsQuality, SurfaceType } from '../types';

interface CableVisual {
  mesh: THREE.Mesh;
  topAnchor: THREE.Vector3;
  bottomOffset: THREE.Vector3;
}

interface MovingPlatform {
  id: string;
  label: string;
  mode: 'patrol' | 'hoist' | 'counterweight';
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  curPos: THREE.Vector3;
  prevPos: THREE.Vector3;
  delta: THREE.Vector3;
  velocity: THREE.Vector3;
  size: [number, number, number];
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  group: THREE.Group;
  cables: CableVisual[];
  // Patrol state
  speed: number;
  pauseDuration: number;
  progress: number; // 0..1
  direction: 1 | -1;
  pauseTimer: number;
  // Counterweight visual mesh (moves opposite to platform)
  counterweightMesh?: THREE.Mesh;
  counterweightBaseY?: number;
  counterweightCable?: CableVisual;
  // Hoist / counterweight activation state
  targetProgress: number;
  autoReturnTimer: number;
}

interface UnstableStructure {
  id: string;
  label: string;
  surface: SurfaceType;
  basePos: THREE.Vector3;
  size: [number, number, number];
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  group: THREE.Group;
  cables: CableVisual[];
  swayAmpX: number;
  swayFreq: number;
  maxDip: number;
  maxTiltRad: number;
  // Runtime state
  curPos: THREE.Vector3;
  prevPos: THREE.Vector3;
  delta: THREE.Vector3;
  velocity: THREE.Vector3;
  curDip: number;
  dipVel: number;
  curTiltX: number;
  curTiltZ: number;
  weightOn: boolean;
  weightLocalX: number;
  weightLocalZ: number;
  creakCooldown: number;
  warningTimer: number;
}

interface InteractiveSwitch {
  id: string;
  label: string;
  promptIdle: string;
  promptActive: string;
  worldPos: THREE.Vector3;
  attachPlatformId?: string;
  localOffset?: THREE.Vector3;
  radius: number;
  active: boolean;
  leverPivot: THREE.Group;
  lampMat: THREE.MeshStandardMaterial;
  leverAngle: number;
  cooldown: number;
  onActivate: () => void;
}

interface DynamicProp {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mesh: THREE.Mesh;
}

interface HangingProp {
  anchor: THREE.Vector3;
  length: number;
  pivot: THREE.Group;
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
  windScale: number;
  phase: number;
}

interface SteamVentHazard {
  id: string;
  label: string;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  range: number;
  radius: number;
  pushAccel: number;
  safeDuration: number;
  warnDuration: number;
  burstDuration: number;
  timer: number;
  phase: 'safe' | 'warn' | 'burst';
  lampMat: THREE.MeshStandardMaterial;
  plumeGroup: THREE.Group;
  plumePuffs: THREE.Sprite[];
  pipeMesh: THREE.Mesh;
  basePipePos: THREE.Vector3;
}

interface SwingingLoadHazard {
  id: string;
  label: string;
  pivotPos: THREE.Vector3;
  dropLength: number;
  ampX: number;
  period: number;
  phase: number;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  group: THREE.Group;
  cables: CableVisual[];
  beaconMat: THREE.MeshStandardMaterial;
  curPos: THREE.Vector3;
  prevPos: THREE.Vector3;
  delta: THREE.Vector3;
  velocity: THREE.Vector3;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

const smoothstep = (t: number): number => t * t * (3 - 2 * t);

/**
 * Phase 4.1: Refined Environmental Interactions & Hazards for THE BOTTOM.
 *
 * Selectively integrates only the strongest, architecturally grounded
 * interactions across Sections A–E while keeping every Phase 3.1 route,
 * shortcut, ledge mantle, swing arc, and camera sightline unobstructed.
 */
export class EnvironmentSystem {
  public readonly root = new THREE.Group();

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly events: GameEventBus;
  private readonly mats: BottomMaterials;

  private readonly platforms: MovingPlatform[] = [];
  private readonly platformByCollider = new Map<number, MovingPlatform>();
  private readonly platformById = new Map<string, MovingPlatform>();

  private readonly unstables: UnstableStructure[] = [];
  private readonly unstableByCollider = new Map<number, UnstableStructure>();

  private readonly switches: InteractiveSwitch[] = [];
  private readonly dynamicProps: DynamicProp[] = [];
  private readonly hangingProps: HangingProp[] = [];
  private readonly steamVents: SteamVentHazard[] = [];
  private swingingLoad: SwingingLoadHazard | null = null;

  // High-altitude wind gust state (Section E of THE BOTTOM)
  private windCycleTimer = 0;
  private windPhase: 'calm' | 'warn' | 'gust' = 'calm';
  private windStrength = 0; // 0..1
  private windStreakPoints: THREE.Points | null = null;
  private windStreakBase: Float32Array | null = null;

  // Phase 5D: Wind Altars (Region 5 Section C) predictable crosswind cycle
  private altarWindTimer = 0;
  private altarWindPhase: 'calm' | 'warn' | 'gust' = 'calm';
  private altarWindStrength = 0; // 0..1
  private altarWindStreaks: THREE.Points | null = null;
  private altarWindBase: Float32Array | null = null;

  // Distant animated construction machinery & ambient vibration
  private distantCraneBoom: THREE.Group | null = null;
  private distantHoistMesh: THREE.Mesh | null = null;
  private ambientVibrationTimer = 20.0;
  private elapsed = 0;
  private envEffectsLevel: EnvEffectsQuality = 'medium';

  // Machinery state flags
  private hoistPowered = false;
  private hoistTargetTop = true;
  private winchBrakeActive = false;
  private craneBeaconMats: THREE.MeshStandardMaterial[] = [];

  // Shared materials & textures created for Phase 4.1 visuals
  private steamTexture!: THREE.CanvasTexture;
  private cableGeo!: THREE.CylinderGeometry;
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpPos = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    rendererManager: RendererManager,
    events: GameEventBus,
    mats: BottomMaterials,
  ) {
    this.physics = physics;
    this.rendererManager = rendererManager;
    this.events = events;
    this.mats = mats;
    this.root.name = 'THE_BOTTOM_PHASE4_INTERACTIONS';
  }

  build(): void {
    this.cableGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    this.steamTexture = this.createSteamPuffTexture();

    this.buildSectionAInteractions();
    this.buildSectionBInteractions();
    this.buildSectionCInteractions();
    this.buildSectionDInteractions();
    this.buildSectionEInteractions();
    this.buildDiscardedInteractions();
    this.buildMachineInteractions();
    this.buildWrongNeighborhoodInteractions();
    this.buildAboveEverythingInteractions();
    this.buildTheTopInteractions();
    this.buildDistantLivingMachinery();
  }

  // ===========================================================================
  // PHASE 5A: THE DISCARDED — SELECTIVE SUSPENDED INTERACTIONS (Unobstructed)
  // ===========================================================================
  private buildDiscardedInteractions(): void {
    // 1. Section B (DB5): Weight-Reactive Suspended Scrap Platform ([5.8, 82.6, -90.0])
    this.addUnstableStructure({
      id: 'DB5_SCRAP_PAD',
      label: 'Suspended Scrap Platform DB5',
      surface: 'rusted_steel',
      pos: [5.8, 82.6, -90.0],
      size: [3.4, 0.36, 3.4],
      swayAmpX: 0.12,
      swayFreq: 0.62,
      maxDip: 0.14,
      maxTiltRad: 0.075,
      supportType: 'cables',
      cableCeilingY: 98.0,
    });

    // 2. Section C (DC4): Suspended Patrol Transfer Platform ([6.6, 101.2, -75.4] <-> [6.6, 105.0, -81.8])
    this.addMovingPlatform({
      id: 'DC4_TRANSFER_CRADLE',
      label: 'Hanging Yard Transfer Cradle DC4',
      mode: 'patrol',
      startPos: [6.6, 101.2, -75.4],
      endPos: [6.6, 105.0, -81.8],
      size: [3.6, 0.36, 3.6],
      surface: 'rusted_steel',
      speed: 2.2,
      pauseDuration: 1.8,
      initialProgress: 0.0,
      cableCeilingY: 124.5,
      addCageRailings: false,
    });

    // 3. Section D (DD7): Weight-Reactive Broken Truss Bridge ([9.2, 125.0, -85.2])
    this.addUnstableStructure({
      id: 'DD7_TRUSS_BRIDGE',
      label: 'Reactive Truss Bridge DD7',
      surface: 'rusted_steel',
      pos: [9.2, 125.0, -85.2],
      size: [2.6, 0.3, 4.4],
      swayAmpX: 0.14,
      swayFreq: 0.58,
      maxDip: 0.15,
      maxTiltRad: 0.085,
      supportType: 'cables',
      cableCeilingY: 144.0,
    });

    // 4. Section E (DE6): Weight-Reactive Final Salvage Pad ([7.4, 145.8, -128.4])
    this.addUnstableStructure({
      id: 'DE6_SALVAGE_PAD',
      label: 'Final Salvage Pad DE6',
      surface: 'rusted_steel',
      pos: [7.4, 145.8, -128.4],
      size: [3.8, 0.4, 3.8],
      swayAmpX: 0.10,
      swayFreq: 0.52,
      maxDip: 0.12,
      maxTiltRad: 0.065,
      supportType: 'cables',
      cableCeilingY: 165.0,
    });
  }

  // ===========================================================================
  // PHASE 5B: THE MACHINE — PREDICTABLE ENGINEERED MOVING MACHINERY & VENTS
  // ===========================================================================
  private buildMachineInteractions(): void {
    // 1. Section B (MB4): Processing Floor Transfer Carriage ([0.6, 180.8, -188.0] <-> [-5.2, 182.6, -188.0])
    this.addMovingPlatform({
      id: 'M_PROC_CARRIAGE',
      label: 'Processing Transfer Carriage MB4',
      mode: 'patrol',
      startPos: [0.6, 180.8, -188.0],
      endPos: [-5.2, 182.6, -188.0],
      size: [3.6, 0.36, 3.6],
      surface: 'rusted_steel',
      speed: 2.1,
      pauseDuration: 1.8,
      initialProgress: 0.0,
      cableCeilingY: 203.0,
      addCageRailings: false,
    });

    // 2. Section B (MB11): Weight-Reactive Suspended Maintenance Grate ([6.2, 192.6, -174.4])
    this.addUnstableStructure({
      id: 'M_PROC_GRATE',
      label: 'Suspended Maintenance Grate MB11',
      surface: 'rusted_steel',
      pos: [6.2, 192.6, -174.4],
      size: [3.4, 0.36, 3.4],
      swayAmpX: 0.09,
      swayFreq: 0.56,
      maxDip: 0.12,
      maxTiltRad: 0.065,
      supportType: 'cables',
      cableCeilingY: 204.5,
    });

    // 3. Section C (MC7): Vertical Pressure Chamber Piston Lift ([4.0, 212.6, -204.0] <-> [4.0, 218.2, -204.0])
    this.addMovingPlatform({
      id: 'M_PRESSURE_LIFT',
      label: 'Pressure Chamber Piston Lift MC7',
      mode: 'patrol',
      startPos: [4.0, 212.6, -204.0],
      endPos: [4.0, 218.2, -204.0],
      size: [3.6, 0.36, 3.6],
      surface: 'rusted_steel',
      speed: 2.0,
      pauseDuration: 2.0,
      initialProgress: 0.0,
      cableCeilingY: 232.0,
      addCageRailings: false,
    });

    // 4. Section C (MC9): Predictable Telegraphed Pressure Relief Steam Vent across Beam MC9 midpoint
    this.addSteamVent({
      id: 'M_STEAM_C',
      label: 'Pressure Manifold Relief Vent',
      origin: [-6.4, 219.55, -206.4],
      dir: [0, 0, 1],
      range: 3.6,
      radius: 0.9,
      pushAccel: 3.1,
      safeDuration: 4.8,
      warnDuration: 1.6,
      burstDuration: 1.6,
      initialOffset: 1.2,
    });

    // 5. Section D (MD8): Core Maintenance Shuttle ([2.8, 238.6, -225.8] <-> [-7.8, 241.6, -225.8])
    this.addMovingPlatform({
      id: 'M_CORE_SHUTTLE',
      label: 'Core Maintenance Shuttle MD8',
      mode: 'patrol',
      startPos: [2.8, 238.6, -225.8],
      endPos: [-7.8, 241.6, -225.8],
      size: [3.8, 0.36, 3.6],
      surface: 'rusted_steel',
      speed: 2.3,
      pauseDuration: 1.8,
      initialProgress: 0.0,
      cableCeilingY: 256.5,
      addCageRailings: false,
    });

    // 6. Section D (MD14): Weight-Reactive Core Suspension Pad ([-8.2, 251.7, -204.2])
    this.addUnstableStructure({
      id: 'M_CORE_PAD',
      label: 'Core Suspension Pad MD14',
      surface: 'rusted_steel',
      pos: [-8.2, 251.7, -204.2],
      size: [3.4, 0.36, 3.4],
      swayAmpX: 0.08,
      swayFreq: 0.54,
      maxDip: 0.11,
      maxTiltRad: 0.06,
      supportType: 'cables',
      cableCeilingY: 262.0,
    });

    // 7. Section E (ME9): Ascension Shaft Counterweight Lift ([-1.0, 267.1, -196.8] <-> [-1.0, 271.4, -196.8])
    this.addMovingPlatform({
      id: 'M_ASCENT_LIFT',
      label: 'Ascension Shaft Lift ME9',
      mode: 'patrol',
      startPos: [-1.0, 267.1, -196.8],
      endPos: [-1.0, 271.4, -196.8],
      size: [3.6, 0.36, 3.6],
      surface: 'rusted_steel',
      speed: 1.9,
      pauseDuration: 2.0,
      initialProgress: 0.0,
      cableCeilingY: 289.5,
      addCageRailings: false,
    });

    // 8. Phase 8 Section E: Alternate Ascension Shaft Cross-Shuttle (connects ME4 west toward ME9/ME10!)
    this.addMovingPlatform({
      id: 'M_SHAFT_SHUTTLE',
      label: 'Ascension Shaft Cross-Shuttle',
      mode: 'patrol',
      startPos: [5.4, 260.4, -206.6],
      endPos: [-1.0, 265.2, -202.2],
      size: [2.8, 0.34, 2.8],
      surface: 'rusted_steel',
      speed: 2.2,
      pauseDuration: 1.6,
      initialProgress: 0.25,
      cableCeilingY: 289.5,
      addCageRailings: false,
    });

    // 9. Phase 8 Section E: Telegraphed Exhaust Steam Vent across narrow beam ME3 midpoint
    this.addSteamVent({
      id: 'M_STEAM_E',
      label: 'Ascension Shaft Exhaust Vent',
      origin: [5.3, 257.85, -212.5],
      dir: [0, 0, 1],
      range: 3.8,
      radius: 0.9,
      pushAccel: 3.3,
      safeDuration: 4.4,
      warnDuration: 1.4,
      burstDuration: 1.6,
      initialOffset: 0.8,
    });
  }

  // ===========================================================================
  // PHASE 5C: THE WRONG NEIGHBORHOOD — CREAKING WOODEN DECKS & DRIFTING SLAB
  // ===========================================================================
  private buildWrongNeighborhoodInteractions(): void {
    // 1. Section B (WNB13): Weight-Reactive Creaking Suspended Wooden Porch Deck
    this.addUnstableStructure({
      id: 'WN_CREAK_PORCH',
      label: 'Creaking Suspended Porch WNB13',
      surface: 'wood',
      pos: [-6.4, 319.5, -291.2],
      size: [4.0, 0.36, 4.2],
      swayAmpX: 0.07,
      swayFreq: 0.45,
      maxDip: 0.12,
      maxTiltRad: 0.065,
      supportType: 'blocks',
    });

    // 2. Section C (WNC12): Weight-Reactive Creaking Wooden Balcony Bridge
    this.addUnstableStructure({
      id: 'WN_CREAK_BALCONY',
      label: 'Creaking Balcony Bridge WNC12',
      surface: 'wood',
      pos: [3.2, 344.3, -323.8],
      size: [4.4, 0.34, 3.6],
      swayAmpX: 0.06,
      swayFreq: 0.48,
      maxDip: 0.11,
      maxTiltRad: 0.06,
      supportType: 'blocks',
    });

    // 3. Section D (WND9): Surreal Drifting Floating Sidewalk Slab ([5.8, 364.8, -360.8] <-> [5.8, 368.4, -360.8])
    this.addMovingPlatform({
      id: 'WN_DRIFT_SIDEWALK',
      label: 'Drifting Sidewalk Slab WND9',
      mode: 'patrol',
      startPos: [5.8, 364.8, -360.8],
      endPos: [5.8, 368.4, -360.8],
      size: [4.0, 0.4, 4.0],
      surface: 'concrete',
      speed: 1.55,
      pauseDuration: 2.0,
      initialProgress: 0.0,
      addCageRailings: false,
    });
  }

  // ===========================================================================
  // PHASE 5D: ABOVE EVERYTHING — SUSPENDED SLAB, ALTAR LIFT & WIND ALTARS GUSTS
  // ===========================================================================
  private buildAboveEverythingInteractions(): void {
    // 1. Section B (AEB7): Weight-Reactive Suspended Stone Slab hanging from natural stone arch
    this.addUnstableStructure({
      id: 'AE_B_SUSP_SLAB',
      label: 'Suspended Stone Slab AEB7',
      surface: 'concrete',
      pos: [-9.6, 438.0, -507.6],
      size: [3.8, 0.45, 3.8],
      swayAmpX: 0.09,
      swayFreq: 0.44,
      maxDip: 0.13,
      maxTiltRad: 0.06,
      supportType: 'cables',
      cableCeilingY: 449.5,
    });

    // 2. Section C (AEC9): Wind Altars Vertical Counterweight Stone Lift
    this.addMovingPlatform({
      id: 'AE_C_ALTAR_LIFT',
      label: 'Wind Altar Counterweight Lift AEC9',
      mode: 'patrol',
      startPos: [-9.2, 473.5, -566.6],
      endPos: [-9.2, 478.2, -566.6],
      size: [3.8, 0.45, 3.8],
      surface: 'concrete',
      speed: 1.6,
      pauseDuration: 2.2,
      initialProgress: 0.0,
      cableCeilingY: 485.0,
      addCageRailings: false,
    });

    // 3. Section C (THE WIND ALTARS): Readable horizontal wind streaks across y = 461..493m
    const count = 110;
    this.altarWindBase = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = -14 + Math.random() * 30;
      const y = 461.5 + Math.random() * 31.5;
      const z = -572 + Math.random() * 28;
      this.altarWindBase[i * 3] = x;
      this.altarWindBase[i * 3 + 1] = y;
      this.altarWindBase[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e8f1fa',
      size: 0.16,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.altarWindStreaks = new THREE.Points(geo, mat);
    this.root.add(this.altarWindStreaks);
  }

  // ===========================================================================
  // PHASE 6: THE TOP — SUSPENDED OBSERVATION SLAB, COMPLEX LIFT & SKY SLAB
  // ===========================================================================
  private buildTheTopInteractions(): void {
    // 1. Section B (TTB5): Weight-Reactive Suspended Observation Slab ([1.4, 588.2, -790.2])
    this.addUnstableStructure({
      id: 'TT_B_SUSP_SLAB',
      label: 'Suspended Observation Slab TTB5',
      surface: 'concrete',
      pos: [1.4, 588.2, -790.2],
      size: [3.8, 0.45, 3.8],
      swayAmpX: 0.08,
      swayFreq: 0.42,
      maxDip: 0.12,
      maxTiltRad: 0.055,
      supportType: 'cables',
      cableCeilingY: 599.0,
    });

    // 2. Section B (TTB11): Forgotten Summit Vertical Counterweight Lift ([-6.6, 597.8..604.0, -790.2])
    this.addMovingPlatform({
      id: 'TT_B_COMPLEX_LIFT',
      label: 'Forgotten Summit Counterweight Lift TTB11',
      mode: 'patrol',
      startPos: [-6.6, 597.8, -790.2],
      endPos: [-6.6, 604.0, -790.2],
      size: [3.8, 0.45, 3.8],
      surface: 'concrete',
      speed: 1.7,
      pauseDuration: 2.2,
      initialProgress: 0.0,
      cableCeilingY: 611.5,
      addCageRailings: false,
    });

    // 3. Section C (TTC14): Weight-Reactive Suspended Sky Slab ([-9.4, 634.7, -826.0])
    this.addUnstableStructure({
      id: 'TT_C_SKY_SLAB',
      label: 'Suspended Sky Slab TTC14',
      surface: 'concrete',
      pos: [-9.4, 634.7, -826.0],
      size: [3.8, 0.45, 3.8],
      swayAmpX: 0.09,
      swayFreq: 0.46,
      maxDip: 0.13,
      maxTiltRad: 0.06,
      supportType: 'cables',
      cableCeilingY: 646.0,
    });
  }

  private createSteamPuffTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    // Layered soft off-center radial lobes for natural wispy steam rather than a hard circle
    const lobes: Array<[number, number, number, number]> = [
      [64, 64, 56, 0.55],
      [50, 56, 38, 0.38],
      [78, 60, 36, 0.35],
      [62, 78, 34, 0.32],
    ];
    for (const [cx, cy, r, a] of lobes) {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0.0, `rgba(226, 232, 238, ${a})`);
      grad.addColorStop(0.45, `rgba(205, 214, 222, ${a * 0.52})`);
      grad.addColorStop(1.0, 'rgba(190, 200, 210, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  setEffectsQuality(quality: EnvEffectsQuality): void {
    this.envEffectsLevel = quality;
    if (this.windStreakPoints) {
      this.windStreakPoints.visible = quality !== 'off';
    }
    if (this.altarWindStreaks) {
      this.altarWindStreaks.visible = quality !== 'off';
    }
  }

  // ===========================================================================
  // SECTION A — THE FOUNDATION (Unstable timber plank + 2 grounded yard crates)
  // ===========================================================================
  private buildSectionAInteractions(): void {
    // 1. Unstable Timber Plank Bridge (East side approach between A2/A3 — clear of main route)
    this.addUnstableStructure({
      id: 'A_TILT_PLANK',
      label: 'Unstable Timber Bridge',
      surface: 'wood',
      pos: [4.0, 1.65, 6.4],
      size: [2.2, 0.22, 4.6],
      swayAmpX: 0.0,
      swayFreq: 0.0,
      maxDip: 0.13,
      maxTiltRad: 0.095,
      supportType: 'blocks',
    });

    // 2. Two lightweight pushable wooden supply crates flanking the Foundation yard (clear of climb line)
    this.addDynamicProp([-3.2, 0.42, 13.5], [0.72, 0.72, 0.72], 'wood', 'Supply Crate');
    this.addDynamicProp([3.5, 0.42, 14.2], [0.72, 0.72, 0.72], 'wood', 'Supply Crate');
  }

  // ===========================================================================
  // SECTION B — THE SCAFFOLDING (Unlockable Construction Hoist Lift)
  // ===========================================================================
  private buildSectionBInteractions(): void {
    // Construction Hoist Lift (East flank of B5: Yard y=0.22 <-> B5 y=10.22)
    // All obstructive Phase 4 additions (B_SWAY_DECK, HAZ_B_STEAM, B1/B8 crates, hanging lamp)
    // removed so Shortcut A, B1, B3, B4, and B8 remain 100% unobstructed.
    const hoistX = 13.1;
    const hoistZ = -9.8;
    // Static vertical guide rails & overhead hoist gantry frame (outside walkway)
    for (const gz of [hoistZ - 1.35, hoistZ + 1.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 13.8, 0.18), this.mats.craneYellow);
      rail.position.set(hoistX + 1.48, 6.9, gz);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.root.add(rail);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 3.0), this.mats.darkSteel);
    header.position.set(hoistX + 0.1, 13.8, hoistZ);
    header.castShadow = true;
    this.root.add(header);

    const hoist = this.addMovingPlatform({
      id: 'B_HOIST_LIFT',
      label: 'Construction Hoist Lift',
      mode: 'hoist',
      startPos: [hoistX, 0.22, hoistZ],
      endPos: [hoistX, 10.22, hoistZ],
      size: [2.8, 0.34, 2.8],
      surface: 'rusted_steel',
      speed: 2.8,
      pauseDuration: 0,
      initialProgress: 1.0, // Starts parked at B5 until powered on at B5!
      cableCeilingY: 13.8,
      addCageRailings: true,
    });

    // B5 Master Hoist Lever (unlocks & toggles hoist)
    this.addSwitch({
      id: 'SW_B5_HOIST',
      label: 'Construction Hoist Master Lever',
      promptIdle: 'POWER ON & SEND HOIST',
      promptActive: 'CALL / SEND CONSTRUCTION HOIST',
      pos: [10.8, 10.4, -8.5],
      radius: 2.3,
      onActivate: () => {
        if (!this.hoistPowered) {
          this.hoistPowered = true;
          this.hoistTargetTop = false;
          hoist.targetProgress = 0;
          this.events.emit('status:banner', 'CONSTRUCTION HOIST POWERED — DESCENDING TO YARD');
        } else {
          this.hoistTargetTop = !this.hoistTargetTop;
          hoist.targetProgress = this.hoistTargetTop ? 1 : 0;
          this.events.emit(
            'status:banner',
            this.hoistTargetTop ? 'HOIST ASCENDING TO SCAFFOLDING' : 'HOIST DESCENDING TO YARD',
          );
        }
        this.events.emit('env:machinery_hum', 0.8);
      },
    });

    // Yard Base Hoist Call Switch
    this.addSwitch({
      id: 'SW_YARD_HOIST',
      label: 'Yard Hoist Call Switch',
      promptIdle: 'HOIST UNPOWERED (ENABLE AT B5)',
      promptActive: 'CALL / SEND CONSTRUCTION HOIST',
      pos: [11.1, 0.0, -8.5],
      radius: 2.4,
      onActivate: () => {
        if (!this.hoistPowered) {
          this.events.emit('status:banner', 'HOIST UNPOWERED — FLIP MASTER LEVER AT SCAFFOLD DECK B5');
          return;
        }
        this.hoistTargetTop = !this.hoistTargetTop;
        hoist.targetProgress = this.hoistTargetTop ? 1 : 0;
        this.events.emit(
          'status:banner',
          this.hoistTargetTop ? 'HOIST ASCENDING TO SCAFFOLDING' : 'HOIST DESCENDING TO YARD',
        );
        this.events.emit('env:machinery_hum', 0.8);
      },
    });

    // On-Cage Hoist Ride Switch (rides with the platform!)
    this.addSwitch({
      id: 'SW_CAGE_HOIST',
      label: 'Hoist Cage Control',
      promptIdle: 'RIDE CONSTRUCTION HOIST',
      promptActive: 'RIDE CONSTRUCTION HOIST',
      pos: [hoistX + 1.0, 10.39, hoistZ + 1.0],
      attachPlatformId: 'B_HOIST_LIFT',
      localOffset: new THREE.Vector3(1.05, 0.17, 1.05),
      radius: 2.3,
      onActivate: () => {
        if (!this.hoistPowered) {
          this.hoistPowered = true;
        }
        this.hoistTargetTop = !this.hoistTargetTop;
        hoist.targetProgress = this.hoistTargetTop ? 1 : 0;
        this.events.emit(
          'status:banner',
          this.hoistTargetTop ? 'HOIST ASCENDING TO SCAFFOLDING' : 'HOIST DESCENDING TO YARD',
        );
        this.events.emit('env:machinery_hum', 0.8);
      },
    });
  }

  // ===========================================================================
  // SECTION C — THE CRANE YARD (Winch Brake + Reworked Swinging Crane Load)
  // ===========================================================================
  private buildSectionCInteractions(): void {
    // 1. Crane Winch Brake & Beacon Switch on C1 (repositioned 1.6m North of work light for clean deck spacing)
    this.addSwitch({
      id: 'SW_C1_WINCH_BRAKE',
      label: 'Crane Winch Brake',
      promptIdle: 'ENGAGE CRANE WINCH BRAKE (SLOW LOAD)',
      promptActive: 'RELEASE CRANE WINCH BRAKE',
      pos: [-11.6, 19.9, -20.8],
      radius: 2.3,
      onActivate: () => {
        this.winchBrakeActive = !this.winchBrakeActive;
        this.events.emit(
          'status:banner',
          this.winchBrakeActive
            ? 'CRANE WINCH BRAKE ENGAGED — SWINGING LOAD SLOWED'
            : 'CRANE WINCH BRAKE RELEASED — NORMAL SPEED',
        );
        this.events.emit('env:machinery_hum', 0.65);
      },
    });

    // Single overhead crane warning beacon right above the Swinging Crane Load
    const bMat = new THREE.MeshStandardMaterial({
      color: '#ffb84d',
      emissive: '#ff961f',
      emissiveIntensity: 0.5,
      roughness: 0.25,
    });
    this.craneBeaconMats.push(bMat);
    const bMesh = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), bMat);
    bMesh.position.set(7.9, 34.95, -11.1);
    this.root.add(bMesh);

    // 2. Reworked Swinging Crane Load Hazard across C6 midpoint (clear of Shortcut C & grounded overhead bracket)
    this.buildSwingingCraneLoad();
  }

  // ===========================================================================
  // SECTION D — THE CONCRETE SPINE (Reworked Wall-Mounted Spine Exhaust Vent)
  // ===========================================================================
  private buildSectionDInteractions(): void {
    // D_CREAK_CANTILEVER, D_MAINT_SHIFTER, and floating plumb-bob chain removed so D1 landing,
    // D1 -> D2 ledge-mantle, D7 -> D8 ledge-mantle, and camera sightlines remain 100% unobstructed.

    // Reworked Pneumatic Exhaust Vent bolted flush into West Shear Wall blowing East across Beam D3 midpoint
    this.addSteamVent({
      id: 'HAZ_D_STEAM',
      label: 'Spine Exhaust Vent',
      origin: [-13.35, 38.35, -3.35],
      dir: [1, 0, 0],
      range: 3.1,
      radius: 0.9,
      pushAccel: 3.2,
      safeDuration: 5.0,
      warnDuration: 1.35,
      burstDuration: 1.75,
      initialOffset: 2.2,
    });
  }

  // ===========================================================================
  // SECTION E — THE FIRST ASCENT (Counterweight Pulley Platform, Wind Gusts, Grounded Pennants)
  // ===========================================================================
  private buildSectionEInteractions(): void {
    // 1. Counterweight Pulley Platform (East side of E5/E6a: y=58.14 <-> y=60.64)
    const platX = 1.2;
    const platZ = -37.2;
    const cwX = 4.6;
    const beamY = 66.2;

    // Grounded vertical steel stanchion anchoring the pulley gantry to E5's NE corner (clear of climb line)
    const stanchion = new THREE.Mesh(new THREE.BoxGeometry(0.28, 7.9, 0.28), this.mats.darkSteel);
    stanchion.position.set(-0.85, 62.25, platZ);
    stanchion.castShadow = true;
    this.root.add(stanchion);

    // Overhead steel pulley gantry beam spanning stanchion, platform, and counterweight
    const pulleyBeam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.38, 0.55), this.mats.craneYellow);
    pulleyBeam.position.set(2.2, beamY, platZ);
    pulleyBeam.castShadow = true;
    this.root.add(pulleyBeam);

    // Two visible pulley wheels
    for (const px of [platX, cwX]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.16, 14), this.mats.darkSteel);
      wheel.rotation.x = Math.PI * 0.5;
      wheel.position.set(px, beamY - 0.32, platZ);
      this.root.add(wheel);
    }

    const cwPlatform = this.addMovingPlatform({
      id: 'E_COUNTERWEIGHT_LIFT',
      label: 'Counterweight Pulley Platform',
      mode: 'counterweight',
      startPos: [platX, 58.14, platZ],
      endPos: [platX, 60.64, platZ],
      size: [2.6, 0.32, 2.6],
      surface: 'rusted_steel',
      speed: 1.5,
      pauseDuration: 4.0,
      initialProgress: 0.0,
      cableCeilingY: beamY - 0.32,
      addCageRailings: false,
    });

    // Heavy concrete counterweight block hanging on opposite cable
    const cwMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 1.4), this.mats.concrete);
    cwMesh.position.set(cwX, 61.5, platZ);
    cwMesh.castShadow = true;
    cwMesh.receiveShadow = true;
    this.root.add(cwMesh);
    cwPlatform.counterweightMesh = cwMesh;
    cwPlatform.counterweightBaseY = 61.5;
    cwPlatform.counterweightCable = this.createDynamicCable(
      new THREE.Vector3(cwX, beamY - 0.32, platZ),
      new THREE.Vector3(0, 0.9, 0),
      0.032,
    );

    // Counterweight Release Lever on E5
    this.addSwitch({
      id: 'SW_E5_COUNTERWEIGHT',
      label: 'Counterweight Release Lever',
      promptIdle: 'RELEASE COUNTERWEIGHT LIFT',
      promptActive: 'CYCLE COUNTERWEIGHT LIFT',
      pos: [-1.2, 58.3, -36.8],
      radius: 2.4,
      onActivate: () => {
        cwPlatform.targetProgress = cwPlatform.targetProgress < 0.5 ? 1.0 : 0.0;
        cwPlatform.autoReturnTimer = cwPlatform.targetProgress > 0.5 ? 5.5 : 0;
        this.events.emit(
          'status:banner',
          cwPlatform.targetProgress > 0.5
            ? 'COUNTERWEIGHT RELEASED — PLATFORM RISING TO UPPER LEDGE'
            : 'COUNTERWEIGHT RESETTING TO STAGING DECK',
        );
        this.events.emit('env:machinery_hum', 0.75);
      },
    });

    // 2. High-Altitude Wind Gust visual streaks across E2 / First Ascent
    const count = 90;
    this.windStreakBase = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = -12 + Math.random() * 24;
      const y = 49.5 + Math.random() * 14.5;
      const z = -46 + Math.random() * 29;
      this.windStreakBase[i * 3] = x;
      this.windStreakBase[i * 3 + 1] = y;
      this.windStreakBase[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e5ecf2',
      size: 0.14,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.windStreakPoints = new THREE.Points(geo, mat);
    this.root.add(this.windStreakPoints);

    // 3. Reworked High-Altitude Wind Pennants mounted on grounded steel poles at E1 & E5 corners
    this.addGroundedWindPennant([8.9, 50.4, -22.2], 3.0, 1.45);
    this.addGroundedWindPennant([-5.4, 58.3, -37.2], 3.0, 1.55);
  }

  // ===========================================================================
  // DISTANT LIVING CONSTRUCTION SITE MACHINERY (Visual atmosphere only)
  // ===========================================================================
  private buildDistantLivingMachinery(): void {
    // 1. Distant background tower crane slowly slewing at [-42, 0, -36]
    const mast = new THREE.Mesh(new THREE.BoxGeometry(2.2, 58, 2.2), this.mats.silhouetteMat);
    mast.position.set(-42, 29, -36);
    this.root.add(mast);

    this.distantCraneBoom = new THREE.Group();
    this.distantCraneBoom.position.set(-42, 56, -36);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(34, 1.5, 1.5), this.mats.silhouetteMat);
    boom.position.set(11, 0, 0);
    this.distantCraneBoom.add(boom);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 18, 5), this.mats.silhouetteMat);
    cable.position.set(22, -9, 0);
    this.distantCraneBoom.add(cable);
    const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.4), this.mats.darkSteel);
    hookBlock.position.set(22, -18, 0);
    this.distantCraneBoom.add(hookBlock);
    this.root.add(this.distantCraneBoom);

    // 2. Distant vertical industrial hoist moving slowly along far east shaft [44, 0..56, -26]
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 68, 3.2), this.mats.silhouetteMat);
    shaft.position.set(44, 34, -26);
    this.root.add(shaft);
    this.distantHoistMesh = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.0, 4.2), this.mats.darkSteel);
    this.distantHoistMesh.position.set(44, 24, -26);
    this.root.add(this.distantHoistMesh);
  }

  // ===========================================================================
  // BUILDER HELPERS
  // ===========================================================================
  private addMovingPlatform(cfg: {
    id: string;
    label: string;
    mode: MovingPlatform['mode'];
    startPos: [number, number, number];
    endPos: [number, number, number];
    size: [number, number, number];
    surface: SurfaceType;
    speed: number;
    pauseDuration: number;
    initialProgress: number;
    cableCeilingY?: number;
    addCageRailings?: boolean;
  }): MovingPlatform {
    const startPos = new THREE.Vector3(...cfg.startPos);
    const endPos = new THREE.Vector3(...cfg.endPos);
    const curPos = new THREE.Vector3().lerpVectors(startPos, endPos, cfg.initialProgress);

    const group = new THREE.Group();
    group.position.copy(curPos);

    // Main deck mesh
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.size[0], cfg.size[1], cfg.size[2]),
      this.mats[cfg.surface],
    );
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // High-visibility hazard safety trim along deck perimeter
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.size[0] + 0.04, 0.08, cfg.size[2] + 0.04),
      this.mats.hazard,
    );
    trim.position.y = cfg.size[1] * 0.5 - 0.04;
    group.add(trim);

    // Optional hoist cage corner posts & back rail (open on West entry side toward B5!)
    if (cfg.addCageRailings) {
      const hw = cfg.size[0] * 0.48;
      const hd = cfg.size[2] * 0.48;
      for (const [px, pz] of [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8), this.mats.craneYellow);
        post.position.set(px, 1.1 + cfg.size[1] * 0.5, pz);
        group.add(post);
      }
      const backBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, cfg.size[2] * 0.96), this.mats.craneYellow);
      backBar.position.set(hw, 1.05 + cfg.size[1] * 0.5, 0);
      group.add(backBar);
    }

    this.root.add(group);

    // Animated suspension cables if hung from overhead structure
    const cables: CableVisual[] = [];
    if (cfg.cableCeilingY !== undefined) {
      const hw = cfg.size[0] * 0.44;
      const hd = cfg.size[2] * 0.44;
      const topY = cfg.size[1] * 0.5;
      const offsets: [number, number][] =
        cfg.mode === 'counterweight'
          ? [
              [0, -hd * 0.6],
              [0, hd * 0.6],
            ]
          : [
              [-hw, -hd],
              [hw, -hd],
              [hw, hd],
              [-hw, hd],
            ];
      for (const [ox, oz] of offsets) {
        cables.push(
          this.createDynamicCable(
            new THREE.Vector3(curPos.x + ox, cfg.cableCeilingY, curPos.z + oz),
            new THREE.Vector3(ox, topY, oz),
            0.024,
          ),
        );
      }
    }

    const { body, collider } = this.physics.createKinematicBox(
      { x: curPos.x, y: curPos.y, z: curPos.z },
      { x: cfg.size[0] * 0.5, y: cfg.size[1] * 0.5, z: cfg.size[2] * 0.5 },
      {
        surface: cfg.surface,
        climbable: true,
        label: cfg.label,
        movingPlatformId: cfg.id,
      },
    );

    const plat: MovingPlatform = {
      id: cfg.id,
      label: cfg.label,
      mode: cfg.mode,
      startPos,
      endPos,
      curPos,
      prevPos: curPos.clone(),
      delta: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      size: cfg.size,
      body,
      collider,
      group,
      cables,
      speed: cfg.speed,
      pauseDuration: cfg.pauseDuration,
      progress: cfg.initialProgress,
      direction: 1,
      pauseTimer: cfg.pauseDuration * 0.5,
      targetProgress: cfg.initialProgress,
      autoReturnTimer: 0,
    };

    this.platforms.push(plat);
    this.platformByCollider.set(collider.handle, plat);
    this.platformById.set(plat.id, plat);
    this.syncPlatformCables(plat);
    return plat;
  }

  private addUnstableStructure(cfg: {
    id: string;
    label: string;
    surface: SurfaceType;
    pos: [number, number, number];
    size: [number, number, number];
    swayAmpX: number;
    swayFreq: number;
    maxDip: number;
    maxTiltRad: number;
    supportType: 'blocks' | 'cables' | 'cantilever';
    cableCeilingY?: number;
  }): void {
    const basePos = new THREE.Vector3(...cfg.pos);
    const group = new THREE.Group();
    group.position.copy(basePos);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.size[0], cfg.size[1], cfg.size[2]),
      this.mats[cfg.surface],
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Subtle weathered orange edge strip identifying reactive/unstable footing
    const warnStrip = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.size[0] + 0.03, 0.05, cfg.size[2] + 0.03),
      this.mats.tarpOrange,
    );
    warnStrip.position.y = -cfg.size[1] * 0.5 + 0.03;
    group.add(warnStrip);

    this.root.add(group);

    // Visual support framing
    const cables: CableVisual[] = [];
    if (cfg.supportType === 'blocks') {
      // Two weathered timber sawhorse supports under the ends
      for (const oz of [-cfg.size[2] * 0.36, cfg.size[2] * 0.36]) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(cfg.size[0] * 0.85, basePos.y - 0.12, 0.35), this.mats.darkSteel);
        block.position.set(basePos.x, (basePos.y - 0.12) * 0.5, basePos.z + oz);
        this.root.add(block);
      }
    } else if (cfg.supportType === 'cables' && cfg.cableCeilingY !== undefined) {
      const hw = cfg.size[0] * 0.44;
      const hd = cfg.size[2] * 0.44;
      for (const [ox, oz] of [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ]) {
        cables.push(
          this.createDynamicCable(
            new THREE.Vector3(basePos.x + ox, cfg.cableCeilingY, basePos.z + oz),
            new THREE.Vector3(ox, cfg.size[1] * 0.5, oz),
            0.02,
          ),
        );
      }
    } else if (cfg.supportType === 'cantilever') {
      // Angled steel wall brackets tying into the West Shear Wall
      for (const oz of [-0.45, 0.45]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), this.mats.darkSteel);
        strut.position.set(basePos.x - 1.5, basePos.y - 0.55, basePos.z + oz);
        strut.rotation.z = 0.36;
        this.root.add(strut);
      }
    }

    const { body, collider } = this.physics.createKinematicBox(
      { x: basePos.x, y: basePos.y, z: basePos.z },
      { x: cfg.size[0] * 0.5, y: cfg.size[1] * 0.5, z: cfg.size[2] * 0.5 },
      {
        surface: cfg.surface,
        climbable: true,
        label: cfg.label,
        unstableId: cfg.id,
      },
    );

    const item: UnstableStructure = {
      id: cfg.id,
      label: cfg.label,
      surface: cfg.surface,
      basePos,
      size: cfg.size,
      body,
      collider,
      group,
      cables,
      swayAmpX: cfg.swayAmpX,
      swayFreq: cfg.swayFreq,
      maxDip: cfg.maxDip,
      maxTiltRad: cfg.maxTiltRad,
      curPos: basePos.clone(),
      prevPos: basePos.clone(),
      delta: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      curDip: 0,
      dipVel: 0,
      curTiltX: 0,
      curTiltZ: 0,
      weightOn: false,
      weightLocalX: 0,
      weightLocalZ: 0,
      creakCooldown: 0,
      warningTimer: 0,
    };

    this.unstables.push(item);
    this.unstableByCollider.set(collider.handle, item);
  }

  private addSwitch(cfg: {
    id: string;
    label: string;
    promptIdle: string;
    promptActive: string;
    pos: [number, number, number];
    attachPlatformId?: string;
    localOffset?: THREE.Vector3;
    radius: number;
    onActivate: () => void;
  }): void {
    const group = new THREE.Group();
    const worldPos = new THREE.Vector3(...cfg.pos);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.28), this.mats.darkSteel);
    post.position.y = 0.525;
    post.castShadow = true;
    group.add(post);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.34), this.mats.craneYellow);
    box.position.y = 1.12;
    box.castShadow = true;
    group.add(box);

    const lampMat = new THREE.MeshStandardMaterial({
      color: '#ffbe4a',
      emissive: '#ff9d22',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), lampMat);
    lamp.position.set(0, 1.38, 0);
    group.add(lamp);

    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.22, 1.12, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8), this.mats.darkSteel);
    arm.position.y = 0.18;
    leverPivot.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), this.mats.tarpOrange);
    knob.position.y = 0.36;
    leverPivot.add(knob);
    leverPivot.rotation.x = -0.45;
    group.add(leverPivot);

    if (cfg.attachPlatformId && cfg.localOffset) {
      const plat = this.platformById.get(cfg.attachPlatformId);
      if (plat) {
        group.position.copy(cfg.localOffset);
        plat.group.add(group);
      } else {
        group.position.copy(worldPos);
        this.root.add(group);
      }
    } else {
      group.position.copy(worldPos);
      this.root.add(group);
    }

    this.switches.push({
      id: cfg.id,
      label: cfg.label,
      promptIdle: cfg.promptIdle,
      promptActive: cfg.promptActive,
      worldPos,
      attachPlatformId: cfg.attachPlatformId,
      localOffset: cfg.localOffset,
      radius: cfg.radius,
      active: false,
      leverPivot,
      lampMat,
      leverAngle: -0.45,
      cooldown: 0,
      onActivate: cfg.onActivate,
    });
  }

  private addDynamicProp(
    pos: [number, number, number],
    size: [number, number, number],
    surface: SurfaceType,
    label: string,
    matOverride?: THREE.MeshStandardMaterial,
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      matOverride ?? this.mats[surface],
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    const { body, collider } = this.physics.createDynamicBox(
      { x: pos[0], y: pos[1], z: pos[2] },
      { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      { surface, climbable: false, label },
      { density: 0.45, friction: 0.72, linearDamping: 2.4, angularDamping: 3.0 },
    );

    this.dynamicProps.push({ body, collider, mesh });
  }

  private addGroundedWindPennant(
    basePos: [number, number, number],
    poleHeight: number,
    windScale: number,
  ): void {
    // Grounded steel flagpole stanchion anchored directly to the deck corner
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.042, poleHeight, 8),
      this.mats.darkSteel,
    );
    pole.position.set(basePos[0], basePos[1] + poleHeight * 0.5, basePos[2]);
    pole.castShadow = true;
    this.root.add(pole);

    const anchor = new THREE.Vector3(basePos[0], basePos[1] + poleHeight - 0.15, basePos[2]);
    const pivot = new THREE.Group();
    pivot.position.copy(anchor);

    const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.04), this.mats.tarpOrange);
    pennant.position.set(0.48, -0.18, 0);
    pivot.add(pennant);

    this.root.add(pivot);
    this.hangingProps.push({
      anchor,
      length: 0.9,
      pivot,
      angleX: 0,
      angleZ: 0,
      velX: 0,
      velZ: 0,
      windScale,
      phase: anchor.x * 0.37 + anchor.z * 0.23,
    });
  }

  private addSteamVent(cfg: {
    id: string;
    label: string;
    origin: [number, number, number];
    dir: [number, number, number];
    range: number;
    radius: number;
    pushAccel: number;
    safeDuration: number;
    warnDuration: number;
    burstDuration: number;
    initialOffset: number;
  }): void {
    const origin = new THREE.Vector3(...cfg.origin);
    const dir = new THREE.Vector3(...cfg.dir).normalize();

    // Wall-mounted steel mounting flange & exhaust housing bolted into the shear wall
    const flange = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.78), this.mats.darkSteel);
    flange.position.copy(origin).addScaledVector(dir, -0.06);
    flange.castShadow = true;
    flange.receiveShadow = true;
    this.root.add(flange);

    // Industrial pipe nozzle housing
    const pipeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 0.48, 10), this.mats.rusted_steel);
    pipeMesh.position.copy(origin).addScaledVector(dir, 0.12);
    pipeMesh.quaternion.setFromUnitVectors(UP_AXIS, dir);
    pipeMesh.castShadow = true;
    this.root.add(pipeMesh);

    // Warning beacon lamp right above the valve flange
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#4e545c',
      emissive: '#ff8a1f',
      emissiveIntensity: 0.05,
      roughness: 0.3,
    });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), lampMat);
    lamp.position.copy(origin).add(new THREE.Vector3(0.12, 0.44, 0));
    this.root.add(lamp);

    // Soft billowing steam sprite puffs (pooled, visibility/opacity driven by phase)
    const plumeGroup = new THREE.Group();
    plumeGroup.position.copy(origin).addScaledVector(dir, 0.28);
    const plumePuffs: THREE.Sprite[] = [];
    for (let i = 0; i < 8; i++) {
      const spriteMat = new THREE.SpriteMaterial({
        map: this.steamTexture,
        color: '#dce4eb',
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const puff = new THREE.Sprite(spriteMat);
      puff.visible = false;
      plumeGroup.add(puff);
      plumePuffs.push(puff);
    }
    this.root.add(plumeGroup);

    this.steamVents.push({
      id: cfg.id,
      label: cfg.label,
      origin,
      dir,
      range: cfg.range,
      radius: cfg.radius,
      pushAccel: cfg.pushAccel,
      safeDuration: cfg.safeDuration,
      warnDuration: cfg.warnDuration,
      burstDuration: cfg.burstDuration,
      timer: cfg.initialOffset,
      phase: 'safe',
      lampMat,
      plumeGroup,
      plumePuffs,
      pipeMesh,
      basePipePos: pipeMesh.position.clone(),
    });
  }

  private buildSwingingCraneLoad(): void {
    // Centered at x=7.9 with ampX=2.1 so it cleanly sweeps C6 (x=8.2) while staying 100% clear of Shortcut C (x>=10.8)
    const pivotPos = new THREE.Vector3(7.9, 35.5, -11.1);
    const dropLength = 9.95; // Hang center at y = 25.55 (clears C6 beam at 24.43 by 0.7m, chest height)
    const curPos = new THREE.Vector3(pivotPos.x, pivotPos.y - dropLength, pivotPos.z);

    // Structural dark-steel trolley cantilever arm tying pivotPos cleanly back to Crane 1's boom (z = -15.6)
    const trolleyArm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 5.2), this.mats.darkSteel);
    trolleyArm.position.set(pivotPos.x, pivotPos.y + 0.12, -13.3);
    trolleyArm.castShadow = true;
    this.root.add(trolleyArm);

    const group = new THREE.Group();
    group.position.copy(curPos);

    // Hazard-striped steel girder load bundle
    const bundle = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 1.3), this.mats.hazard);
    bundle.castShadow = true;
    bundle.receiveShadow = true;
    group.add(bundle);

    const straps = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.2, 1.36), this.mats.darkSteel);
    group.add(straps);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#ff9f2e',
      emissive: '#ff7b14',
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), beaconMat);
    beacon.position.y = 0.56;
    group.add(beacon);

    this.root.add(group);

    const cables = [
      this.createDynamicCable(new THREE.Vector3(pivotPos.x, pivotPos.y, pivotPos.z - 0.4), new THREE.Vector3(0, 0.42, -0.4), 0.025),
      this.createDynamicCable(new THREE.Vector3(pivotPos.x, pivotPos.y, pivotPos.z + 0.4), new THREE.Vector3(0, 0.42, 0.4), 0.025),
    ];

    const { body, collider } = this.physics.createKinematicBox(
      { x: curPos.x, y: curPos.y, z: curPos.z },
      { x: 0.65, y: 0.425, z: 0.65 },
      { surface: 'hazard', climbable: false, label: 'Swinging Crane Load' },
    );

    this.swingingLoad = {
      id: 'HAZ_C_CRANE_LOAD',
      label: 'Swinging Crane Load',
      pivotPos,
      dropLength,
      ampX: 2.1,
      period: 6.4,
      phase: 0,
      body,
      collider,
      group,
      cables,
      beaconMat,
      curPos,
      prevPos: curPos.clone(),
      delta: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
    };
  }

  private createDynamicCable(
    topAnchor: THREE.Vector3,
    bottomOffset: THREE.Vector3,
    radius: number,
  ): CableVisual {
    const mesh = new THREE.Mesh(this.cableGeo, this.mats.darkSteel);
    mesh.scale.set(radius, 1, radius);
    this.root.add(mesh);
    return { mesh, topAnchor, bottomOffset };
  }

  private updateCableMesh(cable: CableVisual, targetWorldPos: THREE.Vector3): void {
    const bx = targetWorldPos.x + cable.bottomOffset.x;
    const by = targetWorldPos.y + cable.bottomOffset.y;
    const bz = targetWorldPos.z + cable.bottomOffset.z;
    this.tmpDir.set(cable.topAnchor.x - bx, cable.topAnchor.y - by, cable.topAnchor.z - bz);
    const len = this.tmpDir.length();
    if (len < 1e-4) return;
    this.tmpMid.set((cable.topAnchor.x + bx) * 0.5, (cable.topAnchor.y + by) * 0.5, (cable.topAnchor.z + bz) * 0.5);
    cable.mesh.position.copy(this.tmpMid);
    cable.mesh.quaternion.setFromUnitVectors(UP_AXIS, this.tmpDir.divideScalar(len));
    cable.mesh.scale.y = len;
  }

  private syncPlatformCables(plat: MovingPlatform): void {
    for (const cable of plat.cables) {
      if (plat.mode === 'patrol') {
        cable.topAnchor.x = plat.curPos.x + cable.bottomOffset.x;
      }
      this.updateCableMesh(cable, plat.curPos);
    }
    if (plat.counterweightMesh && plat.counterweightCable) {
      this.updateCableMesh(plat.counterweightCable, plat.counterweightMesh.position);
    }
  }

  // ===========================================================================
  // FIXED-TIMESTEP SIMULATION UPDATE (Called at 60 Hz before PlayerController.step)
  // ===========================================================================
  step(dt: number, playerPos: THREE.Vector3): void {
    this.elapsed += dt;
    const craneSpeedMult = this.winchBrakeActive ? 0.55 : 1.0;

    // 1. Update Moving Platforms
    for (const plat of this.platforms) {
      plat.prevPos.copy(plat.curPos);
      const dist = Math.max(0.01, plat.startPos.distanceTo(plat.endPos));
      const progRate = plat.speed / dist;

      if (plat.mode === 'patrol') {
        if (plat.pauseTimer > 0) {
          plat.pauseTimer = Math.max(0, plat.pauseTimer - dt);
        } else {
          plat.progress += plat.direction * progRate * dt;
          if (plat.progress >= 1) {
            plat.progress = 1;
            plat.direction = -1;
            plat.pauseTimer = plat.pauseDuration;
          } else if (plat.progress <= 0) {
            plat.progress = 0;
            plat.direction = 1;
            plat.pauseTimer = plat.pauseDuration;
          }
        }
      } else {
        // Hoist or Counterweight target-driven smooth travel
        if (plat.mode === 'counterweight' && plat.autoReturnTimer > 0 && Math.abs(plat.progress - 1) < 0.01) {
          plat.autoReturnTimer -= dt;
          if (plat.autoReturnTimer <= 0) {
            plat.targetProgress = 0;
          }
        }
        const diff = plat.targetProgress - plat.progress;
        if (Math.abs(diff) > 0.001) {
          const stepProg = Math.min(Math.abs(diff), progRate * dt);
          plat.progress += Math.sign(diff) * stepProg;
        }
      }

      const eased = smoothstep(THREE.MathUtils.clamp(plat.progress, 0, 1));
      plat.curPos.lerpVectors(plat.startPos, plat.endPos, eased);
      plat.delta.subVectors(plat.curPos, plat.prevPos);
      plat.velocity.copy(plat.delta).divideScalar(Math.max(dt, 1e-4));

      plat.body.setNextKinematicTranslation({ x: plat.curPos.x, y: plat.curPos.y, z: plat.curPos.z });
      plat.group.position.copy(plat.curPos);

      // Update paired counterweight block opposite to platform
      if (plat.counterweightMesh && plat.counterweightBaseY !== undefined) {
        const travelY = plat.endPos.y - plat.startPos.y;
        plat.counterweightMesh.position.y = plat.counterweightBaseY - eased * travelY;
      }

      this.syncPlatformCables(plat);
    }

    // 2. Update Unstable Structures (weight-reactive dip/tilt + wind sway)
    for (const u of this.unstables) {
      u.prevPos.copy(u.curPos);
      u.creakCooldown = Math.max(0, u.creakCooldown - dt);
      u.warningTimer = Math.max(0, u.warningTimer - dt);

      const targetDip = u.weightOn ? u.maxDip : 0;
      const stiffness = u.weightOn ? 38.0 : 24.0;
      const damping = 8.5;
      const dipAccel = (targetDip - u.curDip) * stiffness - u.dipVel * damping;
      u.dipVel += dipAccel * dt;
      u.curDip = THREE.MathUtils.clamp(u.curDip + u.dipVel * dt, -0.02, u.maxDip * 1.18);

      const targetTiltZ = u.weightOn ? -u.weightLocalX * u.maxTiltRad : 0;
      const targetTiltX = u.weightOn ? u.weightLocalZ * u.maxTiltRad : 0;
      u.curTiltX = THREE.MathUtils.lerp(u.curTiltX, targetTiltX, 1 - Math.exp(-9.0 * dt));
      u.curTiltZ = THREE.MathUtils.lerp(u.curTiltZ, targetTiltZ, 1 - Math.exp(-9.0 * dt));

      const swayX = u.swayAmpX > 0 ? Math.sin(this.elapsed * u.swayFreq) * u.swayAmpX : 0;
      const microShake =
        u.warningTimer > 0 ? Math.sin(this.elapsed * 42.0) * 0.012 * (u.warningTimer / 0.5) : 0;

      u.curPos.set(u.basePos.x + swayX + microShake, u.basePos.y - u.curDip, u.basePos.z);
      u.delta.subVectors(u.curPos, u.prevPos);
      u.velocity.copy(u.delta).divideScalar(Math.max(dt, 1e-4));

      this.tmpEuler.set(u.curTiltX, 0, u.curTiltZ);
      this.tmpQuat.setFromEuler(this.tmpEuler);

      u.body.setNextKinematicTranslation({ x: u.curPos.x, y: u.curPos.y, z: u.curPos.z });
      u.body.setNextKinematicRotation({
        x: this.tmpQuat.x,
        y: this.tmpQuat.y,
        z: this.tmpQuat.z,
        w: this.tmpQuat.w,
      });
      u.group.position.copy(u.curPos);
      u.group.quaternion.copy(this.tmpQuat);

      for (const cable of u.cables) {
        this.updateCableMesh(cable, u.curPos);
      }

      // Reset flag each step; PlayerController calls notifyPlayerStandingOn() when grounded on it
      u.weightOn = false;
    }

    // 3. Update Interactive Switches (attached world positions & lever animations)
    for (const sw of this.switches) {
      sw.cooldown = Math.max(0, sw.cooldown - dt);
      if (sw.attachPlatformId && sw.localOffset) {
        const plat = this.platformById.get(sw.attachPlatformId);
        if (plat) {
          sw.worldPos.copy(plat.curPos).add(sw.localOffset);
        }
      }
      const isLitActive =
        (sw.id.includes('HOIST') && this.hoistPowered) ||
        (sw.id === 'SW_C1_WINCH_BRAKE' && this.winchBrakeActive) ||
        sw.active;
      const targetAngle = isLitActive ? 0.48 : -0.45;
      sw.leverAngle = THREE.MathUtils.lerp(sw.leverAngle, targetAngle, 1 - Math.exp(-12 * dt));
      sw.leverPivot.rotation.x = sw.leverAngle;
      if (isLitActive) {
        sw.lampMat.color.set('#5ee88b');
        sw.lampMat.emissive.set('#2dc964');
        sw.lampMat.emissiveIntensity = 1.65;
      } else {
        sw.lampMat.color.set('#ffbe4a');
        sw.lampMat.emissive.set('#ff9d22');
        sw.lampMat.emissiveIntensity = 1.15 + Math.sin(this.elapsed * 3.5) * 0.25;
      }
    }

    // Crane overhead beacons pulse brighter when winch brake is active
    for (const mat of this.craneBeaconMats) {
      mat.emissiveIntensity = this.winchBrakeActive
        ? 1.7 + Math.sin(this.elapsed * 5.0) * 0.45
        : 0.45;
    }

    // 4. Sync Dynamic Pushable Props from Rapier
    for (const prop of this.dynamicProps) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, t.y, t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // 5. Update Grounded Wind Pennants (damped flutter + Section E wind gust boost)
    for (const h of this.hangingProps) {
      const gustBoost = h.anchor.y >= 48 ? 1.0 + this.windStrength * 2.8 : 1.0;
      const windTorqueZ =
        Math.sin(this.elapsed * 1.15 + h.phase) * 0.16 * h.windScale * gustBoost +
        (h.anchor.y >= 48 ? this.windStrength * 0.48 : 0);
      const windTorqueX = Math.cos(this.elapsed * 0.85 + h.phase * 1.3) * 0.10 * h.windScale;

      const gravityK = 9.8 / Math.max(0.8, h.length);
      h.velX += (-gravityK * h.angleX + windTorqueX - h.velX * 1.1) * dt;
      h.velZ += (-gravityK * h.angleZ + windTorqueZ - h.velZ * 1.1) * dt;
      h.angleX = THREE.MathUtils.clamp(h.angleX + h.velX * dt, -0.55, 0.55);
      h.angleZ = THREE.MathUtils.clamp(h.angleZ + h.velZ * dt, -0.72, 0.72);
      h.pivot.rotation.set(h.angleX, 0, h.angleZ);
    }

    // 6. Update Pneumatic Steam Vent Hazards (soft wispy billboard sprites)
    for (const vent of this.steamVents) {
      vent.timer += dt;
      const prevPhase = vent.phase;
      const totalCycle = vent.safeDuration + vent.warnDuration + vent.burstDuration;
      const tMod = vent.timer % totalCycle;

      if (tMod < vent.safeDuration) {
        vent.phase = 'safe';
      } else if (tMod < vent.safeDuration + vent.warnDuration) {
        vent.phase = 'warn';
      } else {
        vent.phase = 'burst';
      }

      const distToPlayer = vent.origin.distanceTo(playerPos);
      if (vent.phase !== prevPhase && distToPlayer < 20.0) {
        if (vent.phase === 'warn') {
          this.events.emit('env:steam_warn', distToPlayer);
        } else if (vent.phase === 'burst') {
          this.events.emit('env:steam_burst', distToPlayer);
        }
      }

      // Visual telegraphs: amber pulsing lamp + pipe rattle + soft billowing steam sprites
      if (vent.phase === 'safe') {
        vent.lampMat.emissiveIntensity = 0.06;
        vent.pipeMesh.position.copy(vent.basePipePos);
        for (const puff of vent.plumePuffs) puff.visible = false;
      } else if (vent.phase === 'warn') {
        const warnT = (tMod - vent.safeDuration) / vent.warnDuration;
        vent.lampMat.emissiveIntensity = 1.1 + Math.sin(this.elapsed * 22.0) * 0.85;
        vent.pipeMesh.position.set(
          vent.basePipePos.x + Math.sin(this.elapsed * 55) * 0.018,
          vent.basePipePos.y,
          vent.basePipePos.z + Math.cos(this.elapsed * 48) * 0.018,
        );
        // Subtle warning vapor wisps near the nozzle
        const showFx = this.envEffectsLevel !== 'off';
        for (let i = 0; i < vent.plumePuffs.length; i++) {
          const puff = vent.plumePuffs[i];
          puff.visible = showFx && i < 3;
          if (puff.visible) {
            const prog = (this.elapsed * 1.9 + i * 0.33) % 1.0;
            const d = 0.15 + prog * 0.85;
            puff.position.copy(vent.dir).multiplyScalar(d);
            puff.position.y += prog * 0.22;
            const sz = 0.42 + prog * 0.45;
            puff.scale.set(sz, sz, 1);
            puff.material.rotation = prog * 1.8 + i * 1.1;
            puff.material.opacity = Math.sin(prog * Math.PI) * 0.28 * warnT;
          }
        }
      } else {
        vent.lampMat.emissiveIntensity = 2.0;
        vent.pipeMesh.position.set(
          vent.basePipePos.x + Math.sin(this.elapsed * 65) * 0.014,
          vent.basePipePos.y,
          vent.basePipePos.z,
        );
        const showFx = this.envEffectsLevel !== 'off';
        for (let i = 0; i < vent.plumePuffs.length; i++) {
          const puff = vent.plumePuffs[i];
          puff.visible = showFx;
          if (puff.visible) {
            const prog = (this.elapsed * 2.1 + i / vent.plumePuffs.length) % 1.0;
            const d = 0.15 + prog * (vent.range - 0.15);
            puff.position.copy(vent.dir).multiplyScalar(d);
            puff.position.y += prog * 0.42 + Math.sin(this.elapsed * 4.0 + i * 1.7) * 0.08;
            puff.position.z += Math.cos(this.elapsed * 3.4 + i * 2.1) * 0.12 * prog;
            const sz = 0.52 + prog * 1.15;
            puff.scale.set(sz, sz, 1);
            puff.material.rotation = prog * 2.4 + i * 0.9;
            puff.material.opacity = Math.sin(prog * Math.PI) * 0.44;
          }
        }
      }
    }

    // 7. Update Swinging Crane Load Hazard (Section C)
    if (this.swingingLoad) {
      const load = this.swingingLoad;
      load.prevPos.copy(load.curPos);
      load.phase += (dt * Math.PI * 2 * craneSpeedMult) / load.period;
      const offsetX = Math.sin(load.phase) * load.ampX;
      const arcLift = (offsetX * offsetX) / (2 * load.dropLength);

      load.curPos.set(
        load.pivotPos.x + offsetX,
        load.pivotPos.y - load.dropLength + arcLift,
        load.pivotPos.z,
      );
      load.delta.subVectors(load.curPos, load.prevPos);
      load.velocity.copy(load.delta).divideScalar(Math.max(dt, 1e-4));

      load.body.setNextKinematicTranslation({ x: load.curPos.x, y: load.curPos.y, z: load.curPos.z });
      load.group.position.copy(load.curPos);
      load.group.rotation.z = Math.atan2(offsetX, load.dropLength);
      load.beaconMat.emissiveIntensity = 1.2 + Math.sin(this.elapsed * 6.5) * 0.65;
      for (const cable of load.cables) {
        this.updateCableMesh(cable, load.curPos);
      }
    }

    // 8. Update High-Altitude Wind Gust Cycle (Section E of THE BOTTOM)
    this.windCycleTimer = (this.windCycleTimer + dt) % 9.2; // 5.5s calm, 1.5s warn, 2.2s gust
    let targetWind = 0;
    if (this.windCycleTimer < 5.5) {
      this.windPhase = 'calm';
      targetWind = 0;
    } else if (this.windCycleTimer < 7.0) {
      this.windPhase = 'warn';
      targetWind = 0.25;
    } else {
      this.windPhase = 'gust';
      targetWind = 1.0;
    }
    this.windStrength = THREE.MathUtils.lerp(this.windStrength, targetWind, 1 - Math.exp(-5.0 * dt));

    if (this.windStreakPoints && this.windStreakBase && this.envEffectsLevel !== 'off') {
      const mat = this.windStreakPoints.material as THREE.PointsMaterial;
      const nearHigh = playerPos.y > 42.0 && playerPos.y < 75.0;
      mat.opacity = nearHigh ? this.windStrength * 0.55 : 0;
      if (nearHigh && this.windStrength > 0.04) {
        const attr = this.windStreakPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const shift = (this.elapsed * (6.5 + this.windStrength * 9.0)) % 24;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] = -12 + ((this.windStreakBase[i] + 12 + shift) % 24);
          arr[i + 1] = this.windStreakBase[i + 1] + Math.sin(this.elapsed * 2.5 + i) * 0.15;
          arr[i + 2] = this.windStreakBase[i + 2];
        }
        attr.needsUpdate = true;
      }
    }

    // 8b. Update Wind Altars Predictable Crosswind Cycle (Region 5 Section C: y = 462..493m)
    // 10.5s deterministic cycle: 6.0s calm -> 2.0s readable telegraph -> 2.5s steady fair crosswind
    this.altarWindTimer = (this.altarWindTimer + dt) % 10.5;
    let targetAltarWind = 0;
    if (this.altarWindTimer < 6.0) {
      this.altarWindPhase = 'calm';
      targetAltarWind = 0;
    } else if (this.altarWindTimer < 8.0) {
      this.altarWindPhase = 'warn';
      targetAltarWind = 0.28;
    } else {
      this.altarWindPhase = 'gust';
      targetAltarWind = 1.0;
    }
    this.altarWindStrength = THREE.MathUtils.lerp(
      this.altarWindStrength,
      targetAltarWind,
      1 - Math.exp(-4.5 * dt),
    );

    if (this.altarWindStreaks && this.altarWindBase && this.envEffectsLevel !== 'off') {
      const mat = this.altarWindStreaks.material as THREE.PointsMaterial;
      const nearAltars = playerPos.y >= 455.0 && playerPos.y <= 500.0;
      mat.opacity = nearAltars ? this.altarWindStrength * 0.62 : 0;
      if (nearAltars && this.altarWindStrength > 0.04) {
        const attr = this.altarWindStreaks.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const shift = (this.elapsed * (7.0 + this.altarWindStrength * 10.5)) % 30;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] = -14 + ((this.altarWindBase[i] + 14 + shift) % 30);
          arr[i + 1] = this.altarWindBase[i + 1] + Math.sin(this.elapsed * 2.2 + i) * 0.14;
          arr[i + 2] = this.altarWindBase[i + 2];
        }
        attr.needsUpdate = true;
      }
    }

    // 9. Distant living construction machinery & occasional subtle ambient structural vibration
    if (this.distantCraneBoom) {
      this.distantCraneBoom.rotation.y = Math.sin(this.elapsed * 0.09) * 0.34;
    }
    if (this.distantHoistMesh) {
      this.distantHoistMesh.position.y = 26 + Math.sin(this.elapsed * 0.16) * 14;
    }

    this.ambientVibrationTimer -= dt;
    if (this.ambientVibrationTimer <= 0) {
      this.ambientVibrationTimer = 22.0 + Math.random() * 14.0;
      if (playerPos.y < 402.0) {
        this.events.emit('env:vibration', 0.45);
      }
    }
  }

  // ===========================================================================
  // PLAYER INTERACTION & PHYSICS QUERY API
  // ===========================================================================

  /**
   * Returns exact per-step world displacement & velocity when Jian stands on
   * a moving platform or unstable swaying structure so his footing stays rock-solid.
   */
  getPlatformDelta(
    colliderHandle: number | null,
    outDelta: THREE.Vector3,
    outVelocity: THREE.Vector3,
  ): string | null {
    outDelta.set(0, 0, 0);
    outVelocity.set(0, 0, 0);
    if (colliderHandle === null) return null;

    const plat = this.platformByCollider.get(colliderHandle);
    if (plat) {
      outDelta.copy(plat.delta);
      outVelocity.copy(plat.velocity);
      return plat.label;
    }

    const unstable = this.unstableByCollider.get(colliderHandle);
    if (unstable) {
      outDelta.copy(unstable.delta);
      outVelocity.copy(unstable.velocity);
      return unstable.label;
    }

    return null;
  }

  /**
   * Notifies an unstable structure that Jian is standing on it (or just landed on it),
   * triggering readable dip/tilt and creak audio warnings.
   */
  notifyPlayerStandingOn(
    colliderHandle: number | null,
    playerPos: THREE.Vector3,
    justLanded: boolean,
    impactSpeed: number,
  ): void {
    if (colliderHandle === null) return;
    const u = this.unstableByCollider.get(colliderHandle);
    if (!u) return;

    u.weightOn = true;
    u.weightLocalX = THREE.MathUtils.clamp((playerPos.x - u.curPos.x) / Math.max(0.5, u.size[0] * 0.5), -1, 1);
    u.weightLocalZ = THREE.MathUtils.clamp((playerPos.z - u.curPos.z) / Math.max(0.5, u.size[2] * 0.5), -1, 1);

    if (justLanded) {
      u.dipVel += Math.min(1.6, 0.45 + impactSpeed * 0.09);
      u.warningTimer = 0.45;
      if (u.creakCooldown <= 0) {
        u.creakCooldown = 1.25;
        this.events.emit('env:structure_creak', u.surface, Math.min(1, 0.5 + impactSpeed * 0.05));
      }
    } else if (u.creakCooldown <= 0 && Math.abs(u.dipVel) > 0.14) {
      u.creakCooldown = 1.8;
      this.events.emit('env:structure_creak', u.surface, 0.45);
    }
  }

  /**
   * Evaluates active steam vents & high-altitude wind gusts near Jian.
   * Writes smooth, skill-avoidable external push acceleration into `outAccel`
   * and returns a concise warning string when a nearby hazard is telegraphing or active.
   */
  getExternalForce(playerPos: THREE.Vector3, outAccel: THREE.Vector3): string | null {
    outAccel.set(0, 0, 0);
    let warning: string | null = null;

    // 1. Pneumatic Steam Vents
    for (const vent of this.steamVents) {
      const relX = playerPos.x - vent.origin.x;
      const relY = playerPos.y + 0.85 - vent.origin.y;
      const relZ = playerPos.z - vent.origin.z;
      const proj = relX * vent.dir.x + relY * vent.dir.y + relZ * vent.dir.z;
      if (proj < -0.3 || proj > vent.range + 1.2) continue;

      const perpX = relX - vent.dir.x * proj;
      const perpY = relY - vent.dir.y * proj;
      const perpZ = relZ - vent.dir.z * proj;
      const perpDist = Math.hypot(perpX, perpY, perpZ);

      if (perpDist < vent.radius + 1.4) {
        if (vent.phase === 'warn') {
          warning = `STEAM VENT BUILDING — ${vent.label.toUpperCase()}`;
        } else if (vent.phase === 'burst') {
          warning = `STEAM BLAST ACTIVE — ${vent.label.toUpperCase()}`;
          if (proj >= 0 && proj <= vent.range && perpDist <= vent.radius) {
            const falloff = 1 - (proj / vent.range) * 0.35;
            outAccel.addScaledVector(vent.dir, vent.pushAccel * falloff);
          }
        }
      }
    }

    // 2. High-Altitude Wind Gusts (Region 1 Section E, y = 49.6..63.6)
    if (playerPos.y >= 49.6 && playerPos.y <= 63.6) {
      if (this.windPhase === 'warn') {
        warning = warning ?? 'HIGH-ALTITUDE WIND GUST INCOMING';
      } else if (this.windPhase === 'gust') {
        warning = warning ?? 'CROSSWIND GUST ACTIVE';
        outAccel.x += 2.5 * this.windStrength;
      }
    }

    // 3. Wind Altars Predictable Crosswind (Region 5 Section C, y = 461.9..492.5)
    if (playerPos.y >= 461.9 && playerPos.y <= 492.5) {
      if (this.altarWindPhase === 'warn') {
        warning = warning ?? 'WIND ALTAR CROSSWIND BUILDING (EASTWARD)';
      } else if (this.altarWindPhase === 'gust') {
        warning = warning ?? 'WIND ALTAR CROSSWIND ACTIVE (EASTWARD)';
        outAccel.x += 2.3 * this.altarWindStrength;
      }
    }

    return warning;
  }

  /**
   * Finds the nearest interactive machinery switch within reach of Jian.
   */
  findNearbySwitch(playerPos: THREE.Vector3): { id: string; prompt: string } | null {
    let best: InteractiveSwitch | null = null;
    let bestDist = Infinity;

    for (const sw of this.switches) {
      const dx = sw.worldPos.x - playerPos.x;
      const dy = sw.worldPos.y - playerPos.y;
      const dz = sw.worldPos.z - playerPos.z;
      if (Math.abs(dy) > 1.8) continue;
      const d = Math.hypot(dx, dz);
      if (d <= sw.radius && d < bestDist) {
        bestDist = d;
        best = sw;
      }
    }

    if (!best) return null;
    const useActivePrompt =
      (best.id.includes('HOIST') && this.hoistPowered) ||
      (best.id === 'SW_C1_WINCH_BRAKE' && this.winchBrakeActive) ||
      best.active;
    return {
      id: best.id,
      prompt: useActivePrompt ? best.promptActive : best.promptIdle,
    };
  }

  activateSwitch(id: string): boolean {
    const sw = this.switches.find((s) => s.id === id);
    if (!sw || sw.cooldown > 0) return false;
    sw.cooldown = 0.55;
    sw.active = !sw.active;
    sw.onActivate();
    this.events.emit('env:switch_activated', sw.id, sw.label);
    return true;
  }

  getStatus(): EnvironmentStatus {
    const activeHazards: string[] = [];
    for (const v of this.steamVents) {
      if (v.phase !== 'safe') activeHazards.push(`${v.id}:${v.phase}`);
    }
    if (this.swingingLoad) {
      activeHazards.push(`HAZ_C_CRANE_LOAD:x=${this.swingingLoad.curPos.x.toFixed(1)}`);
    }
    if (this.windPhase !== 'calm') {
      activeHazards.push(`HAZ_E_WIND_GUST:${this.windPhase}`);
    }
    if (this.altarWindPhase !== 'calm') {
      activeHazards.push(`HAZ_AE_C_WIND_ALTAR:${this.altarWindPhase}`);
    }
    const cw = this.platformById.get('E_COUNTERWEIGHT_LIFT');
    const cwPhase = !cw ? 'none' : cw.progress > 0.85 ? 'top' : cw.progress < 0.15 ? 'bottom' : 'moving';

    return {
      movingPlatformCount: this.platforms.length,
      unstableStructureCount: this.unstables.length,
      switchCount: this.switches.length,
      dynamicPropCount: this.dynamicProps.length,
      hangingPropCount: this.hangingProps.length,
      hazardCount: this.steamVents.length + (this.swingingLoad ? 1 : 0) + 2,
      hoistPowered: this.hoistPowered,
      hoistFloor: this.hoistTargetTop ? 'b5' : 'yard',
      winchBrakeActive: this.winchBrakeActive,
      counterweightPhase: cwPhase,
      activeHazards,
    };
  }
}
