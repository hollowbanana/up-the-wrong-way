import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { RegionDefinition, RegionId, SurfaceType } from '../types';

export const STACK_REGIONS: readonly RegionDefinition[] = [
  {
    id: 'THE_BOTTOM',
    index: 1,
    name: 'THE BOTTOM',
    subtitle: 'Abandoned Construction Site',
    minAltitude: -20,
    maxAltitude: 80,
    implementedInPhase0: true,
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
    implementedInPhase0: false,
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
    implementedInPhase0: false,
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
    implementedInPhase0: false,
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
    implementedInPhase0: false,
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
    implementedInPhase0: false,
    fogColor: '#d9c7a8',
    skyZenith: '#0f1626',
    skyHorizon: '#f0dec0',
  },
];

export interface TiltingBeamEntity {
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
  pivot: THREE.Vector3;
  halfLength: number;
  currentAngle: number;
  angularVelocity: number;
}

export class WorldManager {
  public readonly root = new THREE.Group();
  public readonly spawnPoint = new THREE.Vector3(0, 0.05, 7.5);
  public tiltingBeams: TiltingBeamEntity[] = [];
  public readonly beaconPos = new THREE.Vector3(0, 6.2, -13.5);

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly events: GameEventBus;
  private readonly texLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();

  private currentRegion: RegionDefinition = STACK_REGIONS[0];
  private materials!: Record<SurfaceType, THREE.MeshStandardMaterial>;
  private propTemplates = new Map<string, THREE.Object3D>();

  constructor(physics: PhysicsWorld, rendererManager: RendererManager, events: GameEventBus) {
    this.physics = physics;
    this.rendererManager = rendererManager;
    this.events = events;
    this.root.name = 'THE_STACK_WORLD';
  }

  get activeRegion(): RegionDefinition {
    return this.currentRegion;
  }

  getRegions(): readonly RegionDefinition[] {
    return STACK_REGIONS;
  }

  async init(): Promise<void> {
    this.initMaterials();
    await this.loadPropTemplates();
    this.buildPhase0BottomYard();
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

  private initMaterials(): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/concrete_albedo.jpg', 10, 10),
      color: '#cfd2d6',
      roughness: 0.9,
      metalness: 0.04,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 2, 2),
      color: '#b8b0a8',
      roughness: 0.62,
      metalness: 0.58,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/wood_plank_albedo.jpg', 2, 2),
      color: '#d4c6b2',
      roughness: 0.85,
      metalness: 0.02,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.loadTileTexture('assets/textures/hazard_stripe_albedo.jpg', 2, 1),
      color: '#e6d8b5',
      roughness: 0.58,
      metalness: 0.3,
    });

    this.materials = {
      concrete: concreteMat,
      rusted_steel: steelMat,
      wood: woodMat,
      hazard: hazardMat,
    };

    for (const m of Object.values(this.materials)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  private async loadPropTemplates(): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync('assets/models/construction_props.glb');
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material instanceof THREE.MeshStandardMaterial) {
            this.rendererManager.registerManagedMaterial(obj.material);
            if (obj.material.map) {
              this.rendererManager.registerManagedTexture(obj.material.map);
            }
          }
        }
      });
      for (const child of gltf.scene.children) {
        child.position.set(0, 0, 0);
        this.propTemplates.set(child.name, child);
      }
    } catch {
      // Fallback handled cleanly if GLB missing
    }
  }

  private placeProp(
    name: string,
    pos: [number, number, number],
    rotY = 0,
    scale = 1,
  ): THREE.Object3D | null {
    const tpl = this.propTemplates.get(name);
    if (!tpl) return null;
    const inst = tpl.clone(true);
    inst.position.set(pos[0], pos[1], pos[2]);
    inst.rotation.y = rotY;
    inst.scale.setScalar(scale);
    this.root.add(inst);
    return inst;
  }

  private addBlock(
    pos: [number, number, number],
    size: [number, number, number],
    surface: SurfaceType,
    climbable = true,
    rotEuler?: [number, number, number],
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    // Scale UVs proportionally to world size so tiled PBR textures never stretch
    const uvAttr = geo.attributes.uv;
    if (uvAttr) {
      const maxDim = Math.max(size[0], size[1], size[2], 1);
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * (maxDim * 0.28), uvAttr.getY(i) * (maxDim * 0.28));
      }
    }
    const mesh = new THREE.Mesh(geo, this.materials[surface]);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rotEuler) {
      mesh.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    this.physics.createStaticBox(
      { x: pos[0], y: pos[1], z: pos[2] },
      { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      { surface, climbable },
      rotEuler ? { x: rotEuler[0], y: rotEuler[1], z: rotEuler[2] } : undefined,
    );
    return mesh;
  }

  private buildPhase0BottomYard(): void {
    // 1. Main foundation slab of THE BOTTOM (42m x 42m, top at y = 0)
    const groundGeo = new THREE.BoxGeometry(44, 2, 44);
    const groundMesh = new THREE.Mesh(groundGeo, this.materials.concrete);
    groundMesh.position.set(0, -1, 0);
    groundMesh.receiveShadow = true;
    this.root.add(groundMesh);
    this.physics.createStaticBox(
      { x: 0, y: -1, z: 0 },
      { x: 22, y: 1, z: 22 },
      { surface: 'concrete', climbable: false },
    );

    // 2. Starting spawn pad (subtle hazard trim behind/under player, keeping forward sightline clear)
    this.addBlock([0, 0.04, 7.5], [3.6, 0.08, 3.6], 'hazard', false);

    // 3. Perimeter Jersey barriers & industrial floodlights framing THE BOTTOM yard
    const barrierPositions: Array<[[number, number, number], number]> = [
      [[-7.5, 0, 12], 0.1],
      [[-4.8, 0, 12.2], 0],
      [[4.8, 0, 12.2], 0],
      [[7.5, 0, 12], -0.1],
      [[-13.5, 0, 4], Math.PI * 0.5],
      [[-13.5, 0, -2], Math.PI * 0.5],
      [[13.5, 0, 4], Math.PI * 0.5],
      [[13.5, 0, -2], Math.PI * 0.5],
    ];
    for (const [pos, rot] of barrierPositions) {
      this.placeProp('Prop_JerseyBarrier', pos, rot);
      this.physics.createStaticBox(
        { x: pos[0], y: pos[1] + 0.45, z: pos[2] },
        { x: rot > 0.5 ? 0.35 : 1.1, y: 0.45, z: rot > 0.5 ? 1.1 : 0.35 },
        { surface: 'concrete', climbable: true },
      );
    }

    // Floodlight towers
    this.placeProp('Prop_Floodlight', [-8.5, 0, 6.5], 0.6);
    this.placeProp('Prop_Floodlight', [8.5, 0, 6.5], -0.6);
    this.placeProp('Prop_Floodlight', [-9.5, 0, -9.5], 2.2);
    this.placeProp('Prop_Floodlight', [9.5, 0, -9.5], -2.2);

    // 4. Phase 0 Starter Climbing Course (unobstructed straight ahead from spawn!)
    // Step 1: Wooden construction crates (left & center-left ramp-up)
    this.placeProp('Prop_WoodCrate', [-3.4, 0, 1.5], 0.08);
    this.physics.createStaticBox(
      { x: -3.4, y: 0.5, z: 1.5 },
      { x: 0.62, y: 0.5, z: 0.62 },
      { surface: 'wood', climbable: true },
    );

    this.placeProp('Prop_WoodCrate', [-1.8, 0, 0.2], -0.05);
    this.physics.createStaticBox(
      { x: -1.8, y: 0.5, z: 0.2 },
      { x: 0.62, y: 0.5, z: 0.62 },
      { surface: 'wood', climbable: true },
    );

    // Step 2: Concrete tiered footing blocks
    this.addBlock([0, 0.65, -2.0], [3.8, 1.3, 2.4], 'concrete', true);
    this.addBlock([3.2, 1.25, -4.4], [3.2, 2.5, 2.6], 'concrete', true);

    // Step 3: Steel I-beam bridge across to the central scaffolding tower
    this.placeProp('Prop_IBeam', [1.1, 2.45, -7.2], Math.PI * 0.5, 1.1);
    this.physics.createStaticBox(
      { x: 1.1, y: 2.66, z: -7.2 },
      { x: 0.25, y: 0.22, z: 2.2 },
      { surface: 'rusted_steel', climbable: true },
    );

    // Step 4: Central Scaffolding Deck (height 3.6m) with climbable vertical columns & grab wall
    this.addBlock([0, 3.45, -10.4], [5.4, 0.3, 3.6], 'wood', true);
    // Four rusted steel support legs
    for (const sx of [-2.4, 2.4]) {
      for (const sz of [-11.9, -8.9]) {
        this.addBlock([sx, 1.7, sz], [0.28, 3.4, 0.28], 'rusted_steel', true);
      }
    }

    // Climbable test wall on the left side of the yard (for testing LMB/RMB gripping & ledge pull-up)
    this.addBlock([-6.8, 2.2, -4.5], [1.4, 4.4, 5.2], 'concrete', true);
    // Horizontal steel grip bars along the test wall
    for (const gy of [1.4, 2.5, 3.6]) {
      this.addBlock([-6.02, gy, -4.5], [0.22, 0.16, 4.4], 'hazard', true);
    }

    // Step 5: Interactive Tilting Rusted Girder (connects deck at y=3.6 to upper beacon ledge at y=5.8)
    const pivot = new THREE.Vector3(-4.2, 4.65, -11.5);
    const beamMesh =
      this.propTemplates.get('Prop_IBeam')?.clone(true) ??
      new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.36, 0.72), this.materials.rusted_steel);
    beamMesh.position.copy(pivot);
    beamMesh.scale.set(1.3, 1.0, 2.1);
    this.root.add(beamMesh);

    const { body: beamBody } = this.physics.createKinematicBox(
      { x: pivot.x, y: pivot.y + 0.18, z: pivot.z },
      { x: 2.6, y: 0.2, z: 0.38 },
      { surface: 'rusted_steel', climbable: true, label: 'tilting_girder' },
    );
    this.tiltingBeams.push({
      mesh: beamMesh,
      body: beamBody,
      pivot,
      halfLength: 2.6,
      currentAngle: 0,
      angularVelocity: 0,
    });

    // Step 6: Upper Phase 0 Vantage Platform (height 6.0m) with glowing orange beacon
    this.addBlock([0, 5.85, -13.8], [5.8, 0.4, 3.4], 'concrete', true);
    this.addBlock([0, 6.08, -13.8], [5.8, 0.08, 0.42], 'hazard', true);
    for (const sx of [-2.6, 2.6]) {
      this.addBlock([sx, 2.9, -15.2], [0.45, 5.8, 0.45], 'rusted_steel', true);
    }

    // Glowing Sector 01 Beacon on top of the Phase 0 vantage platform
    const beaconGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.65, 12);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#ffae3d',
      emissive: '#ff8a1f',
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(this.beaconPos.x, this.beaconPos.y + 0.2, this.beaconPos.z);
    this.root.add(beacon);

    // 5. Distant Vertical Silhouette of THE STACK rising into the mist behind the yard
    // (Establishes the monumental vertical identity without building the other 5 regions yet)
    const stackSilhouetteGroup = new THREE.Group();
    const silMat = new THREE.MeshStandardMaterial({
      color: '#2d333b',
      roughness: 0.92,
      metalness: 0.2,
    });
    this.rendererManager.registerManagedMaterial(silMat);

    const towerBlocks: Array<[[number, number, number], [number, number, number]]> = [
      [[0, 22, -34], [14, 44, 10]],
      [[-11, 36, -38], [8, 56, 8]],
      [[12, 42, -36], [9, 64, 9]],
      [[0, 68, -42], [18, 48, 12]],
      [[-6, 98, -45], [12, 44, 10]],
      [[7, 122, -46], [10, 42, 8]],
    ];
    for (const [p, s] of towerBlocks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), silMat);
      m.position.set(p[0], p[1], p[2]);
      stackSilhouetteGroup.add(m);
    }
    // Crane boom silhouette sticking out high above
    const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 1.6), silMat);
    craneBoom.position.set(10, 56, -34);
    craneBoom.rotation.z = 0.08;
    stackSilhouetteGroup.add(craneBoom);

    this.root.add(stackSilhouetteGroup);
  }
}
