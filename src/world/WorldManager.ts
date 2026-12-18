import * as THREE from 'three';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { CatchKind, RegionDefinition, RegionId, SurfaceType, TestAreaId } from '../types';

/**
 * Six-region vertical world architecture for THE STACK.
 * Phase 1 establishes the region framework and hosts the dedicated Movement Test Environment in THE BOTTOM.
 */
export const STACK_REGIONS: readonly RegionDefinition[] = [
  {
    id: 'THE_BOTTOM',
    index: 1,
    name: 'THE BOTTOM',
    subtitle: 'Movement & Momentum Test Courtyard',
    minAltitude: -20,
    maxAltitude: 80,
    implementedInPhase1: true,
    fogColor: '#6f7780',
    skyZenith: '#243548',
    skyHorizon: '#8f9499',
  },
  {
    id: 'THE_DISCARDED',
    index: 2,
    name: 'THE DISCARDED',
    subtitle: 'Enormous Suspended Junkyard',
    minAltitude: 80,
    maxAltitude: 180,
    implementedInPhase1: false,
    fogColor: '#7a6f62',
    skyZenith: '#332d29',
    skyHorizon: '#9c8a74',
  },
  {
    id: 'THE_MACHINE',
    index: 3,
    name: 'THE MACHINE',
    subtitle: 'Industrial Machinery Complex',
    minAltitude: 180,
    maxAltitude: 300,
    implementedInPhase1: false,
    fogColor: '#5c6066',
    skyZenith: '#1e2228',
    skyHorizon: '#787b80',
  },
  {
    id: 'THE_WRONG_NEIGHBORHOOD',
    index: 4,
    name: 'THE WRONG NEIGHBORHOOD',
    subtitle: 'Impossible Floating Residential Environment',
    minAltitude: 300,
    maxAltitude: 430,
    implementedInPhase1: false,
    fogColor: '#8a8f96',
    skyZenith: '#3a4b63',
    skyHorizon: '#b5bac2',
  },
  {
    id: 'ABOVE_EVERYTHING',
    index: 5,
    name: 'ABOVE EVERYTHING',
    subtitle: 'Dangerous Mountainous Structures',
    minAltitude: 430,
    maxAltitude: 570,
    implementedInPhase1: false,
    fogColor: '#9fb0c4',
    skyZenith: '#1b2c4a',
    skyHorizon: '#bfd0e0',
  },
  {
    id: 'THE_TOP',
    index: 6,
    name: 'THE TOP',
    subtitle: 'Mysterious Final Destination',
    minAltitude: 570,
    maxAltitude: 9999,
    implementedInPhase1: false,
    fogColor: '#d9c7a8',
    skyZenith: '#0f1626',
    skyHorizon: '#f0dec0',
  },
];

export const TEST_AREA_SPAWNS: Record<TestAreaId, { pos: [number, number, number]; yaw: number }> = {
  A: { pos: [0, 0.05, 11.0], yaw: Math.PI },
  B: { pos: [-11.5, 0.05, 7.5], yaw: Math.PI },
  C: { pos: [11.5, 0.05, 7.5], yaw: Math.PI },
  D: { pos: [0, 1.85, -1.5], yaw: Math.PI },
  E: { pos: [0, 0.05, -17.5], yaw: Math.PI * 0.5 },
  SUMMIT: { pos: [14.5, 8.65, -24.0], yaw: -Math.PI * 0.5 },
};

export class WorldManager {
  public readonly root = new THREE.Group();
  public readonly spawnPoint = new THREE.Vector3(0, 0.05, 11.0);
  public readonly summitPos = new THREE.Vector3(14.5, 8.6, -24.0);

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly events: GameEventBus;
  private readonly texLoader = new THREE.TextureLoader();

  private currentRegion: RegionDefinition = STACK_REGIONS[0];
  private materials!: Record<SurfaceType, THREE.MeshStandardMaterial>;
  private autoRailMat!: THREE.MeshStandardMaterial;
  private precisionRailMat!: THREE.MeshStandardMaterial;
  private catchIdCounter = 0;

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
    this.root.name = 'THE_STACK_PHASE1_WORLD';
  }

  get activeRegion(): RegionDefinition {
    return this.currentRegion;
  }

  getRegions(): readonly RegionDefinition[] {
    return STACK_REGIONS;
  }

  async init(): Promise<void> {
    this.initMaterials();
    this.buildPhase1MovementTestEnvironment();
    this.rendererManager.scene.add(this.root);
    this.rendererManager.setAtmosphere(
      this.currentRegion.fogColor,
      this.currentRegion.skyZenith,
      this.currentRegion.skyHorizon,
    );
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

  private loadTileTexture(url: string, repeatX: number, repeatY: number): THREE.Texture {
    const tex = this.texLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    this.rendererManager.registerManagedTexture(tex);
    return tex;
  }

  private groundConcreteMat!: THREE.MeshStandardMaterial;

  private initMaterials(): void {
    this.groundConcreteMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/concrete_albedo.jpg', 14, 14),
      color: '#cfd2d6',
      roughness: 0.9,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/concrete_albedo.jpg', 1, 1),
      color: '#d4d7db',
      roughness: 0.88,
      metalness: 0.05,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 1, 1),
      color: '#b4aca4',
      roughness: 0.58,
      metalness: 0.62,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/wood_plank_albedo.jpg', 1, 1),
      color: '#d4c6b2',
      roughness: 0.86,
      metalness: 0.02,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/hazard_stripe_albedo.jpg', 1, 1),
      color: '#e6d8b5',
      roughness: 0.56,
      metalness: 0.28,
    });

    // Clear visual coding for catchable rails: warm amber-steel (auto) vs crisp painted steel-blue (precision)
    this.autoRailMat = new THREE.MeshStandardMaterial({
      color: '#e5a93c',
      roughness: 0.38,
      metalness: 0.68,
    });
    this.precisionRailMat = new THREE.MeshStandardMaterial({
      color: '#5fb6d9',
      roughness: 0.34,
      metalness: 0.72,
    });

    this.materials = {
      concrete: concreteMat,
      rusted_steel: steelMat,
      wood: woodMat,
      hazard: hazardMat,
    };

    for (const m of [
      this.groundConcreteMat,
      ...Object.values(this.materials),
      this.autoRailMat,
      this.precisionRailMat,
    ]) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  /**
   * Adds a solid box with world-proportional UVs and exact matching Rapier collider.
   */
  private addBlock(
    pos: [number, number, number],
    size: [number, number, number],
    surface: SurfaceType,
    options?: {
      narrow?: boolean;
      rotEuler?: [number, number, number];
      label?: string;
    },
  ): { mesh: THREE.Mesh; colliderHandle: number } {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const uvAttr = geo.attributes.uv;
    if (uvAttr) {
      const maxDim = Math.max(size[0], size[1], size[2], 1);
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * (maxDim * 0.28), uvAttr.getY(i) * (maxDim * 0.28));
      }
    }
    const mesh = new THREE.Mesh(geo, this.materials[surface]);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (options?.rotEuler) {
      mesh.rotation.set(options.rotEuler[0], options.rotEuler[1], options.rotEuler[2]);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    const col = this.physics.createStaticBox(
      { x: pos[0], y: pos[1], z: pos[2] },
      { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      {
        surface,
        climbable: true,
        narrow: options?.narrow,
        label: options?.label,
      },
      options?.rotEuler
        ? { x: options.rotEuler[0], y: options.rotEuler[1], z: options.rotEuler[2] }
        : undefined,
    );
    return { mesh, colliderHandle: col.handle };
  }

  /**
   * Adds an overhead horizontal steel bar/beam with twin support posts and registers it as a catchable swing bar.
   */
  private addOverheadBar(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
    label: string,
    supportFloorY = 0,
  ): void {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const length = dir.length();

    const radius = kind === 'auto' ? 0.085 : 0.055;
    const barGeo = new THREE.CylinderGeometry(radius, radius, length, 14);
    const barMat = kind === 'auto' ? this.autoRailMat : this.precisionRailMat;
    const barMesh = new THREE.Mesh(barGeo, barMat);
    barMesh.position.copy(mid);
    barMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    barMesh.castShadow = true;
    barMesh.receiveShadow = true;
    this.root.add(barMesh);

    // Clean vertical steel support posts at both ends (so bars look structurally grounded)
    for (const endPt of [a, b]) {
      const postHeight = Math.max(0.4, endPt.y - supportFloorY);
      this.addBlock(
        [endPt.x, supportFloorY + postHeight * 0.5, endPt.z],
        [0.18, postHeight, 0.18],
        'rusted_steel',
      );
    }

    // Register catchable bar segment (no bulky overhead collider blocking Jian's head while swinging)
    this.catchSystem.registerSurface({
      id: `bar_${++this.catchIdCounter}`,
      kind,
      shape: 'bar',
      start: a,
      end: b,
      normal: new THREE.Vector3(0, -1, 0),
      surface: 'rusted_steel',
      reachRadius: kind === 'auto' ? 1.24 : 0.78,
      label,
    });
  }

  /**
   * Adds a catchable edge rail along a ledge/platform top and registers it with SurfaceCatchSystem.
   */
  private addLedgeCatchRail(
    start: [number, number, number],
    end: [number, number, number],
    normal: [number, number, number],
    kind: CatchKind,
    surface: SurfaceType,
    label: string,
    colliderHandle?: number,
  ): void {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const length = dir.length();

    const radius = kind === 'auto' ? 0.065 : 0.042;
    const railGeo = new THREE.CylinderGeometry(radius, radius, length, 12);
    const railMat = kind === 'auto' ? this.autoRailMat : this.precisionRailMat;
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.position.copy(mid);
    railMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    railMesh.castShadow = true;
    this.root.add(railMesh);

    this.catchSystem.registerSurface({
      id: `ledge_${++this.catchIdCounter}`,
      kind,
      shape: 'ledge',
      start: a,
      end: b,
      normal: new THREE.Vector3(...normal).normalize(),
      surface,
      reachRadius: kind === 'auto' ? 1.18 : 0.74,
      label,
      colliderHandle,
    });
  }

  /**
   * Brand-new Phase 1 Movement Test Environment (Areas A through E).
   * Clean, readable industrial concrete & steel layout — zero Phase 0 map geometry.
   */
  private buildPhase1MovementTestEnvironment(): void {
    // -------------------------------------------------------------------------
    // FOUNDATION COURTYARD SLAB (64m x 64m, top at y = 0)
    // -------------------------------------------------------------------------
    const groundGeo = new THREE.BoxGeometry(64, 2, 64);
    const groundMesh = new THREE.Mesh(groundGeo, this.groundConcreteMat);
    groundMesh.position.set(0, -1, -8);
    groundMesh.receiveShadow = true;
    this.root.add(groundMesh);
    this.physics.createStaticBox(
      { x: 0, y: -1, z: -8 },
      { x: 32, y: 1, z: 32 },
      { surface: 'concrete', climbable: false },
    );

    // Subtle start pad marker under spawn (keeps forward sightline completely clear)
    this.addBlock([0, 0.03, 11.0], [3.4, 0.06, 3.4], 'hazard');

    // -------------------------------------------------------------------------
    // AREA A: GROUND MOVEMENT (Center-South: z = 14 to 2, x = -8 to 8)
    // Flat runway, acceleration/deceleration markers, low jump/landing blocks
    // -------------------------------------------------------------------------
    // Distance strip markers flush with ground
    for (const zMark of [8, 5, 2]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.02, 0.18),
        this.materials.hazard,
      );
      strip.position.set(0, 0.015, zMark);
      strip.receiveShadow = true;
      this.root.add(strip);
    }

    // Running-jump test blocks (left-center of Area A)
    this.addBlock([-4.8, 0.35, 5.5], [2.4, 0.7, 2.2], 'concrete');
    this.addBlock([-4.8, 0.35, 1.4], [2.4, 0.7, 2.2], 'concrete'); // 1.9m jump gap

    // Sprint-jump test blocks (right-center of Area A)
    this.addBlock([4.8, 0.4, 5.5], [2.4, 0.8, 2.2], 'concrete');
    this.addBlock([4.8, 0.4, 0.3], [2.4, 0.8, 2.2], 'concrete'); // 3.0m sprint jump gap

    // -------------------------------------------------------------------------
    // AREA B: NARROW SURFACES (West Wing: x = -16 to -7, z = 6 to -10)
    // Steel beams, narrow walkways, elevated platforms for weight/slip testing
    // -------------------------------------------------------------------------
    // Approach steps to Area B
    this.addBlock([-11.5, 0.4, 4.5], [3.2, 0.8, 2.0], 'concrete');
    this.addBlock([-11.5, 0.8, 2.5], [3.2, 1.6, 2.4], 'concrete'); // Deck at y = 1.6m

    // Narrow Steel I-Beam 1 (width 0.42m, length 5.0m)
    this.addBlock([-11.5, 1.48, -1.2], [0.42, 0.24, 5.0], 'rusted_steel', {
      narrow: true,
      label: 'Narrow Steel Beam (0.42m)',
    });

    // Mid elevated concrete pier (y = 1.6m)
    this.addBlock([-11.5, 0.8, -5.0], [2.8, 1.6, 2.6], 'concrete');

    // Step up to higher pier (y = 2.4m)
    this.addBlock([-15.0, 1.2, -5.0], [2.4, 2.4, 2.6], 'concrete');

    // Extra-narrow Steel Beam 2 (width 0.28m, length 5.2m) returning toward center-west
    this.addBlock([-15.0, 2.28, -9.0], [0.28, 0.24, 5.4], 'rusted_steel', {
      narrow: true,
      label: 'Precision Narrow Beam (0.28m)',
    });

    // End platform of Area B (y = 2.4m)
    this.addBlock([-15.0, 1.2, -13.0], [3.0, 2.4, 2.6], 'concrete');

    // -------------------------------------------------------------------------
    // AREA C: CATCHING (East Wing: x = 7 to 17, z = 6 to -10)
    // Automatic catches (amber rails/broad ledges) & Precision catches (cyan narrow rails/ledges)
    // -------------------------------------------------------------------------
    // C1: Broad Auto-Catch Ledge (top at y = 2.4m, easy jump + hold E)
    const c1 = this.addBlock([11.5, 1.2, 2.5], [4.2, 2.4, 2.4], 'concrete');
    this.addLedgeCatchRail(
      [9.5, 2.42, 3.72],
      [13.5, 2.42, 3.72],
      [0, 0, 1],
      'auto',
      'concrete',
      'Broad Ledge (Auto Catch)',
      c1.colliderHandle,
    );

    // C2: Large Overhead Auto-Catch Steel Beam (y = 3.2m)
    this.addOverheadBar(
      [9.5, 3.25, -1.6],
      [13.5, 3.25, -1.6],
      'auto',
      'Overhead Beam (Auto Catch)',
      0,
    );

    // C3: Precision Narrow Ledge (top at y = 2.75m, requires accurate jump & timing)
    const c3 = this.addBlock([15.6, 1.375, -5.8], [2.2, 2.75, 1.6], 'rusted_steel');
    this.addLedgeCatchRail(
      [14.7, 2.76, -4.98],
      [16.5, 2.76, -4.98],
      [0, 0, 1],
      'precision',
      'rusted_steel',
      'Narrow Ledge (Precision Catch)',
      c3.colliderHandle,
    );

    // C4: Distant Precision Overhead Rail (y = 3.5m)
    this.addOverheadBar(
      [10.2, 3.55, -7.8],
      [12.8, 3.55, -7.8],
      'precision',
      'Narrow Steel Rail (Precision Catch)',
      0,
    );

    // -------------------------------------------------------------------------
    // AREA D: SWINGING (Center Corridor: x = -4 to 4, z = -1 to -16)
    // Launch deck + 3 chained overhead hanging bars at increasing heights + landing deck
    // -------------------------------------------------------------------------
    // Launch steps & platform (y = 1.8m)
    this.addBlock([0, 0.45, 0.5], [3.6, 0.9, 1.6], 'concrete');
    this.addBlock([0, 0.9, -1.6], [4.2, 1.8, 2.8], 'concrete');

    // Swing Bar 1 (auto, reachable directly from launch jump)
    this.addOverheadBar(
      [-2.2, 4.1, -5.0],
      [2.2, 4.1, -5.0],
      'auto',
      'Swing Bar 01 (Auto)',
      0,
    );

    // Swing Bar 2 (auto, chain by building momentum & releasing from Bar 1)
    this.addOverheadBar(
      [-2.2, 4.5, -8.8],
      [2.2, 4.5, -8.8],
      'auto',
      'Swing Bar 02 (Auto)',
      0,
    );

    // Swing Bar 3 (precision, higher release timing test)
    this.addOverheadBar(
      [-1.8, 4.95, -12.6],
      [1.8, 4.95, -12.6],
      'precision',
      'Swing Bar 03 (Precision)',
      0,
    );

    // Wide Concrete Landing Deck at end of Area D (y = 2.6m)
    const dLand = this.addBlock([0, 1.3, -16.8], [5.4, 2.6, 3.6], 'concrete');
    this.addLedgeCatchRail(
      [-2.5, 2.62, -14.98],
      [2.5, 2.62, -14.98],
      [0, 0, 1],
      'auto',
      'concrete',
      'Area D Landing Ledge',
      dLand.colliderHandle,
    );

    // -------------------------------------------------------------------------
    // AREA E: COMBINED TRAVERSAL ROUTE (North Ridge: x = 0 to 16, z = -18 to -26)
    // Continuous climbing route: Run/Jump -> Narrow Beam -> Auto Swing -> Mid Deck ->
    // Precision Catch Swing -> High Bar -> Final Release to Summit (y = 8.4m)
    // -------------------------------------------------------------------------
    // E1: Approach stairs from ground (x = -1.5..2.5, z = -20.5) up to y = 1.8m start deck
    this.addBlock([-1.8, 0.45, -21.2], [2.4, 0.9, 2.2], 'concrete');
    this.addBlock([0.6, 0.9, -21.2], [2.8, 1.8, 2.8], 'concrete'); // Route Start Deck (y = 1.8m)

    // E2: Narrow Steel Beam crossing eastbound (x = 2.0 to 6.8, y = 1.8m, width 0.36m)
    this.addBlock([4.4, 1.68, -21.2], [4.8, 0.24, 0.36], 'rusted_steel', {
      narrow: true,
      label: 'Route Narrow Beam',
    });

    // E3: Mid-East Takeoff Platform (y = 2.2m)
    this.addBlock([8.0, 1.1, -21.2], [2.8, 2.2, 2.8], 'concrete');

    // E4: Auto Overhead Swing Bar (y = 4.5m, spans Z so player swings +X toward E5)
    this.addOverheadBar(
      [11.0, 4.5, -22.8],
      [11.0, 4.5, -19.6],
      'auto',
      'Route Swing Bar A (Auto)',
      0,
    );

    // E5: Mid-High Concrete Deck (y = 3.8m)
    const e5 = this.addBlock([14.5, 1.9, -21.2], [3.8, 3.8, 3.8], 'concrete');
    this.addLedgeCatchRail(
      [12.58, 3.82, -22.9],
      [12.58, 3.82, -19.5],
      [-1, 0, 0],
      'auto',
      'concrete',
      'Route Mid Deck Ledge',
      e5.colliderHandle,
    );

    // E6: Precision Swing Bar heading North (-Z) at y = 6.1m
    this.addOverheadBar(
      [13.0, 6.1, -24.8],
      [16.0, 6.1, -24.8],
      'precision',
      'Route Precision Bar B',
      0,
    );

    // E7: High Auto Swing Bar at y = 7.6m
    this.addOverheadBar(
      [13.0, 7.65, -28.4],
      [16.0, 7.65, -28.4],
      'auto',
      'Route Final Bar C',
      0,
    );

    // E8: Summit Platform (y = 8.4m) with glowing amber beacon
    const summit = this.addBlock([14.5, 4.2, -32.6], [5.2, 8.4, 4.4], 'concrete');
    this.addBlock([14.5, 8.44, -30.6], [5.2, 0.08, 0.4], 'hazard');
    this.addLedgeCatchRail(
      [12.1, 8.42, -30.38],
      [16.9, 8.42, -30.38],
      [0, 0, 1],
      'auto',
      'concrete',
      'Summit Ledge',
      summit.colliderHandle,
    );
    this.summitPos.set(14.5, 8.5, -32.6);

    const beaconGeo = new THREE.CylinderGeometry(0.2, 0.28, 0.8, 12);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#ffae3d',
      emissive: '#ff8a1f',
      emissiveIntensity: 1.9,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(this.summitPos.x, this.summitPos.y + 0.35, this.summitPos.z);
    this.root.add(beacon);

    // -------------------------------------------------------------------------
    // DISTANT SILHOUETTE OF THE STACK RISING BEHIND THE TEST COURTYARD
    // (Establishes the monumental vertical identity of the 6-region world)
    // -------------------------------------------------------------------------
    const stackSilhouetteGroup = new THREE.Group();
    const silMat = new THREE.MeshStandardMaterial({
      color: '#2b323b',
      roughness: 0.92,
      metalness: 0.2,
    });
    this.rendererManager.registerManagedMaterial(silMat);

    const towerBlocks: Array<[[number, number, number], [number, number, number]]> = [
      [[0, 26, -56], [18, 52, 12]],
      [[-15, 42, -60], [10, 68, 10]],
      [[16, 48, -58], [11, 74, 10]],
      [[0, 78, -64], [22, 56, 14]],
      [[-8, 112, -68], [14, 52, 12]],
      [[9, 138, -70], [12, 48, 10]],
    ];
    for (const [p, s] of towerBlocks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), silMat);
      m.position.set(p[0], p[1], p[2]);
      stackSilhouetteGroup.add(m);
    }
    const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(34, 1.8, 1.8), silMat);
    craneBoom.position.set(12, 66, -56);
    craneBoom.rotation.z = 0.08;
    stackSilhouetteGroup.add(craneBoom);

    this.root.add(stackSilhouetteGroup);
  }
}
