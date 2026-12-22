import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { CatchKind, SurfaceType } from '../types';
import type { BottomMaterials } from './TheBottomBuilder';
import { createWeatheredSignMesh } from './SignageFactory';

interface CylinderInstance {
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
}

export interface RotatingMachinePart {
  object: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

export interface MachineMaterials {
  charcoalSteel: THREE.MeshStandardMaterial;
  weatheredIron: THREE.MeshStandardMaterial;
  oxidizedCopper: THREE.MeshStandardMaterial;
  catwalkGrate: THREE.MeshStandardMaterial;
  industrialYellow: THREE.MeshStandardMaterial;
  mutedOrange: THREE.MeshStandardMaterial;
  darkConcrete: THREE.MeshStandardMaterial;
  coolBlueGlow: THREE.MeshStandardMaterial;
  warmLampGlow: THREE.MeshStandardMaterial;
  neighborhoodSilhouette: THREE.MeshStandardMaterial;
  streetlampGlow: THREE.MeshStandardMaterial;
}

/**
 * Phase 5B: THE MACHINE — Third Major World Region of UP THE WRONG WAY (y = 156.5m -> 282.5m).
 *
 * Seamlessly connected above THE LAST DEPOSIT (DE8 at [-2.8, 156.5, -143.6], North edge z = -147.4).
 * Five interconnected vertical industrial sections:
 *   Section A — THE INTAKE            (y = 156.5m -> 178.0m)
 *   Section B — THE PROCESSING FLOOR  (y = 178.0m -> 203.0m)
 *   Section C — THE PRESSURE CHAMBERS (y = 203.0m -> 228.5m)
 *   Section D — THE CORE              (y = 228.5m -> 255.0m)
 *   Section E — THE ASCENSION SHAFT   (y = 255.0m -> 282.5m) + Distant silhouette of THE WRONG NEIGHBORHOOD
 */
export class TheMachineBuilder {
  public readonly root = new THREE.Group();
  public readonly summitPos = new THREE.Vector3(3.0, 282.55, -217.2);
  public summitBeaconMesh: THREE.Mesh | null = null;
  public readonly rotatingMachinery: RotatingMachinePart[] = [];
  public coolBlueMat!: THREE.MeshStandardMaterial;

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly sharedMats: BottomMaterials;
  private readonly texLoader = new THREE.TextureLoader();
  private mats!: MachineMaterials;

  private catchIdCounter = 0;
  private readonly steelStruts: CylinderInstance[] = [];
  private readonly copperPipes: CylinderInstance[] = [];
  private readonly cables: CylinderInstance[] = [];
  private readonly ladderRungs: CylinderInstance[] = [];

  constructor(
    physics: PhysicsWorld,
    rendererManager: RendererManager,
    catchSystem: SurfaceCatchSystem,
    sharedMats: BottomMaterials,
  ) {
    this.physics = physics;
    this.rendererManager = rendererManager;
    this.catchSystem = catchSystem;
    this.sharedMats = sharedMats;
    this.root.name = 'THE_MACHINE_REGION_WORLD';
  }

  build(): void {
    this.initMaterials();
    this.buildMegastructureFrame();
    this.buildSectionA_Intake();
    this.buildSectionB_ProcessingFloor();
    this.buildSectionC_PressureChambers();
    this.buildSectionD_TheCore();
    this.buildSectionE_AscensionShaft();
    this.flushInstancedDetails();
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
    const steelTex = this.loadTileTexture('assets/textures/machine_steel_albedo.jpg', 1, 1);
    const copperTex = this.loadTileTexture('assets/textures/oxidized_copper_albedo.jpg', 1, 1);
    const grateTex = this.loadTileTexture('assets/textures/machine_grate_albedo.jpg', 1, 1);
    const rustTex = this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 1, 1);
    const concreteTex = this.loadTileTexture('assets/textures/concrete_albedo.jpg', 1, 1);

    this.mats = {
      charcoalSteel: new THREE.MeshStandardMaterial({
        map: steelTex,
        color: '#6e7884',
        roughness: 0.62,
        metalness: 0.36,
      }),
      weatheredIron: new THREE.MeshStandardMaterial({
        map: rustTex,
        color: '#867e76',
        roughness: 0.72,
        metalness: 0.34,
      }),
      oxidizedCopper: new THREE.MeshStandardMaterial({
        map: copperTex,
        color: '#b58a6c',
        roughness: 0.62,
        metalness: 0.36,
      }),
      catwalkGrate: new THREE.MeshStandardMaterial({
        map: grateTex,
        color: '#7d8792',
        roughness: 0.66,
        metalness: 0.34,
      }),
      industrialYellow: new THREE.MeshStandardMaterial({
        map: steelTex,
        color: '#e0ad3e',
        roughness: 0.58,
        metalness: 0.28,
      }),
      mutedOrange: new THREE.MeshStandardMaterial({
        map: rustTex,
        color: '#cf743d',
        roughness: 0.64,
        metalness: 0.24,
      }),
      darkConcrete: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: '#7f868e',
        roughness: 0.88,
        metalness: 0.06,
      }),
      coolBlueGlow: new THREE.MeshStandardMaterial({
        color: '#7cd2ff',
        emissive: '#2da0f0',
        emissiveIntensity: 1.9,
        roughness: 0.22,
        metalness: 0.22,
      }),
      warmLampGlow: new THREE.MeshStandardMaterial({
        color: '#ffe5ad',
        emissive: '#ffad3b',
        emissiveIntensity: 1.9,
        roughness: 0.2,
      }),
      neighborhoodSilhouette: new THREE.MeshStandardMaterial({
        color: '#323b48',
        roughness: 0.90,
        metalness: 0.08,
      }),
      streetlampGlow: new THREE.MeshStandardMaterial({
        color: '#ffe09c',
        emissive: '#ffb84d',
        emissiveIntensity: 2.2,
        roughness: 0.25,
      }),
    };

    this.coolBlueMat = this.mats.coolBlueGlow;

    for (const m of Object.values(this.mats)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  // ===========================================================================
  // CORE PRIMITIVE & ARCHITECTURAL HELPERS (Strict visual == collision parity)
  // ===========================================================================

  private addBlock(
    pos: [number, number, number],
    size: [number, number, number],
    surface: SurfaceType,
    options?: {
      narrow?: boolean;
      climbable?: boolean;
      catchKind?: CatchKind;
      rotEuler?: [number, number, number];
      label?: string;
      matOverride?: THREE.MeshStandardMaterial;
      castShadow?: boolean;
      collider?: boolean;
    },
  ): { mesh: THREE.Mesh; colliderHandle: number } {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const uvAttr = geo.attributes.uv;
    if (uvAttr) {
      const maxDim = Math.max(size[0], size[1], size[2], 1);
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * (maxDim * 0.22), uvAttr.getY(i) * (maxDim * 0.22));
      }
    }
    const mat = options?.matOverride ?? this.mats.charcoalSteel;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (options?.rotEuler) {
      mesh.rotation.set(options.rotEuler[0], options.rotEuler[1], options.rotEuler[2]);
    }
    mesh.castShadow = options?.castShadow ?? true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    let colliderHandle = -1;
    if (options?.collider !== false) {
      const col = this.physics.createStaticBox(
        { x: pos[0], y: pos[1], z: pos[2] },
        { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
        {
          surface,
          climbable: options?.climbable ?? true,
          narrow: options?.narrow,
          label: options?.label,
          catchKind: options?.catchKind,
        },
        options?.rotEuler
          ? { x: options.rotEuler[0], y: options.rotEuler[1], z: options.rotEuler[2] }
          : undefined,
      );
      colliderHandle = col.handle;
    }
    return { mesh, colliderHandle };
  }

  /**
   * Engineered industrial maintenance platform with under-slung steel ribs,
   * industrial yellow edge stripe (non-colliding), and optional outer suspension rods.
   */
  private addMachineDeck(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    options?: {
      mat?: THREE.MeshStandardMaterial;
      surface?: SurfaceType;
      ceilingY?: number;
      accentBlue?: boolean;
      accentYellow?: boolean;
    },
  ): void {
    const surface = options?.surface ?? 'rusted_steel';
    const mat = options?.mat ?? this.mats.catwalkGrate;
    this.addBlock(pos, size, surface, { label, matOverride: mat });

    // Under-deck engineered I-beam frame
    const underY = pos[1] - size[1] * 0.5 - 0.14;
    const ribA = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] * 0.92, 0.28, 0.3),
      this.mats.charcoalSteel,
    );
    ribA.position.set(pos[0], underY, pos[2] - size[2] * 0.28);
    this.root.add(ribA);

    const ribB = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] * 0.92, 0.28, 0.3),
      this.mats.charcoalSteel,
    );
    ribB.position.set(pos[0], underY, pos[2] + size[2] * 0.28);
    this.root.add(ribB);

    // Subtle cool-blue or industrial-yellow status strip recessed along the underside skirt
    if (options?.accentBlue || options?.accentYellow) {
      const stripMat = options.accentBlue ? this.mats.coolBlueGlow : this.mats.industrialYellow;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(size[0] * 0.72, 0.08, 0.08),
        stripMat,
      );
      strip.position.set(pos[0], pos[1] - size[1] * 0.15, pos[2] + size[2] * 0.5 + 0.03);
      this.root.add(strip);
    }

    // Optional suspension tie-rods anchored outside the walkable top perimeter
    if (options?.ceilingY !== undefined && options.ceilingY > pos[1] + size[1] * 0.5 + 1.2) {
      const hw = size[0] * 0.5 + 0.08;
      const hd = size[2] * 0.5 + 0.08;
      const topY = pos[1] + size[1] * 0.5 - 0.08;
      for (const [ox, oz] of [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ]) {
        this.cables.push({
          start: new THREE.Vector3(pos[0] + ox, topY, pos[2] + oz),
          end: new THREE.Vector3(pos[0] + ox, options.ceilingY, pos[2] + oz),
          radius: 0.034,
        });
      }
    }
  }

  /**
   * Registers an overhead swing bar (Amber = auto, Cyan = precision) with verified parameters.
   */
  private addOverheadBar(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
    label: string,
    ceilingY: number,
  ): void {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const length = dir.length();

    const radius = kind === 'auto' ? 0.085 : 0.055;
    const barGeo = new THREE.CylinderGeometry(radius, radius, length, 14);
    const barMat = kind === 'auto' ? this.sharedMats.autoRail : this.sharedMats.precisionRail;
    const barMesh = new THREE.Mesh(barGeo, barMat);
    barMesh.position.copy(mid);
    barMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    barMesh.castShadow = true;
    barMesh.receiveShadow = true;
    this.root.add(barMesh);

    for (const endPt of [a, b]) {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.5, radius * 1.5, 0.16, 10),
        this.mats.charcoalSteel,
      );
      collar.position.copy(endPt);
      collar.quaternion.copy(barMesh.quaternion);
      this.root.add(collar);

      this.cables.push({
        start: endPt.clone(),
        end: new THREE.Vector3(endPt.x, ceilingY, endPt.z),
        radius: 0.028,
      });
    }

    this.catchSystem.registerSurface({
      id: `mach_bar_${++this.catchIdCounter}`,
      kind,
      interactionType: 'OVERHEAD_SWING',
      shape: 'bar',
      start: a,
      end: b,
      normal: new THREE.Vector3(0, -1, 0),
      surface: 'rusted_steel',
      reachRadius: kind === 'auto' ? 1.24 : 0.96,
      label,
      canClimb: false,
      autoDetected: false,
      ledgeCategory: 'overhead_bar',
    });
  }

  private addLedgeVisualTrim(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
  ): void {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const length = dir.length();
    const radius = kind === 'auto' ? 0.052 : 0.038;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 10),
      kind === 'auto' ? this.sharedMats.autoRail : this.sharedMats.precisionRail,
    );
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.root.add(mesh);
  }

  private addMaintenanceLamp(pos: [number, number, number], yaw = 0, coolBlue = false): void {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.y = yaw;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.055, 2.3, 8),
      this.mats.industrialYellow,
    );
    post.position.y = 1.15;
    g.add(post);
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.24, 0.22),
      this.mats.charcoalSteel,
    );
    hood.position.set(0, 2.34, 0);
    g.add(hood);
    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.14, 0.06),
      coolBlue ? this.mats.coolBlueGlow : this.mats.warmLampGlow,
    );
    bulb.position.set(0, 2.32, 0.1);
    g.add(bulb);
    this.root.add(g);
  }

  private addOverheadBeam(pos: [number, number, number], size: [number, number, number]): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      this.mats.charcoalSteel,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = true;
    this.root.add(m);
  }

  /**
   * Adds a decorative bolted maintenance ladder along a wall/vessel (strictly visual).
   */
  private addVisualLadder(
    x: number,
    yStart: number,
    yEnd: number,
    z: number,
    facingAxis: 'x' | 'z',
  ): void {
    const halfW = 0.24;
    if (facingAxis === 'z') {
      this.steelStruts.push(
        { start: new THREE.Vector3(x - halfW, yStart, z), end: new THREE.Vector3(x - halfW, yEnd, z), radius: 0.025 },
        { start: new THREE.Vector3(x + halfW, yStart, z), end: new THREE.Vector3(x + halfW, yEnd, z), radius: 0.025 },
      );
      for (let y = yStart + 0.35; y < yEnd - 0.2; y += 0.42) {
        this.ladderRungs.push({
          start: new THREE.Vector3(x - halfW, y, z),
          end: new THREE.Vector3(x + halfW, y, z),
          radius: 0.018,
        });
      }
    } else {
      this.steelStruts.push(
        { start: new THREE.Vector3(x, yStart, z - halfW), end: new THREE.Vector3(x, yEnd, z - halfW), radius: 0.025 },
        { start: new THREE.Vector3(x, yStart, z + halfW), end: new THREE.Vector3(x, yEnd, z + halfW), radius: 0.025 },
      );
      for (let y = yStart + 0.35; y < yEnd - 0.2; y += 0.42) {
        this.ladderRungs.push({
          start: new THREE.Vector3(x, y, z - halfW),
          end: new THREE.Vector3(x, y, z + halfW),
          radius: 0.018,
        });
      }
    }
  }

  /**
   * Builds a giant industrial gear / turbine wheel (purely visual, placed outside climb clearance).
   */
  private addRotatingTurbine(
    pos: [number, number, number],
    radius: number,
    teeth: number,
    axis: 'x' | 'y' | 'z',
    speed: number,
    mat: THREE.MeshStandardMaterial,
    glowAccent = false,
  ): THREE.Group {
    const root = new THREE.Group();
    root.position.set(pos[0], pos[1], pos[2]);

    const wheel = new THREE.Group();
    if (axis === 'x') {
      wheel.rotation.y = Math.PI * 0.5;
    } else if (axis === 'y') {
      wheel.rotation.x = Math.PI * 0.5;
    }

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, Math.max(0.42, radius * 0.09), 8, 28),
      mat,
    );
    wheel.add(rim);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.26, radius * 0.26, Math.max(0.9, radius * 0.16), 14),
      this.mats.oxidizedCopper,
    );
    hub.rotation.x = Math.PI * 0.5;
    wheel.add(hub);

    const spokeCount = 4;
    for (let i = 0; i < spokeCount; i++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 1.92, Math.max(0.32, radius * 0.08), Math.max(0.32, radius * 0.08)),
        this.mats.charcoalSteel,
      );
      spoke.rotation.z = (i * Math.PI) / spokeCount;
      wheel.add(spoke);
    }

    for (let t = 0; t < teeth; t++) {
      const ang = (t / teeth) * Math.PI * 2;
      const tooth = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 0.14, radius * 0.22, Math.max(0.45, radius * 0.12)),
        this.mats.weatheredIron,
      );
      tooth.position.set(Math.cos(ang) * (radius + radius * 0.1), Math.sin(ang) * (radius + radius * 0.1), 0);
      tooth.rotation.z = ang + Math.PI * 0.5;
      wheel.add(tooth);
    }

    if (glowAccent) {
      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.62, 0.12, 6, 24),
        this.mats.coolBlueGlow,
      );
      wheel.add(innerRing);
    }

    root.add(wheel);
    this.root.add(root);
    this.rotatingMachinery.push({ object: root, axis, speed });
    return root;
  }

  /**
   * Forgotten maintenance toolbox & oil canister tucked in safe corners for environmental storytelling.
   */
  private addMaintenanceProps(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.y = yaw;
    const toolbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.26, 0.26),
      this.mats.mutedOrange,
    );
    toolbox.position.set(0, 0.13, 0);
    g.add(toolbox);
    const canister = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.38, 10),
      this.mats.industrialYellow,
    );
    canister.position.set(0.42, 0.19, 0.08);
    g.add(canister);
    this.root.add(g);
  }

  // ===========================================================================
  // MEGASTRUCTURE OUTER FRAME: Colossal Perimeter Columns & Background Flywheels
  // ===========================================================================
  private buildMegastructureFrame(): void {
    // 4 enormous perimeter corner towers framing THE MACHINE (strictly outside |x| > 24m)
    const towers: Array<[number, number, number, number]> = [
      [-28, 150, 294, -158],
      [28, 150, 294, -158],
      [-28, 150, 294, -234],
      [28, 150, 294, -234],
    ];
    for (const [tx, yBot, yTop, tz] of towers) {
      const h = yTop - yBot;
      const col = new THREE.Mesh(new THREE.BoxGeometry(3.8, h, 3.8), this.mats.charcoalSteel);
      col.position.set(tx, yBot + h * 0.5, tz);
      this.root.add(col);

      // Horizontal copper expansion bands & cool-blue status beacons every 24m
      for (let y = yBot + 16; y < yTop; y += 24) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.0, 4.5), this.mats.oxidizedCopper);
        band.position.set(tx, y, tz);
        this.root.add(band);

        const marker = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.24, 0.4), this.mats.coolBlueGlow);
        marker.position.set(tx, y + 0.7, tz + (tz < -190 ? 2.1 : -2.1));
        this.root.add(marker);
      }
    }

    // Colossal exterior structural ring trusses at major elevation bands
    for (const y of [178, 203, 228.5, 255, 282]) {
      this.addOverheadBeam([0, y, -158], [58, 1.8, 2.2]);
      this.addOverheadBeam([0, y, -234], [58, 1.8, 2.2]);
      this.addOverheadBeam([-28, y, -196], [2.2, 1.8, 76]);
      this.addOverheadBeam([28, y, -196], [2.2, 1.8, 76]);
    }

    // Colossal distant flywheels visible from both THE DISCARDED (DE8) and inside THE MACHINE
    this.addRotatingTurbine([-22, 184, -156], 8.5, 12, 'z', 0.14, this.mats.charcoalSteel, true);
    this.addRotatingTurbine([22, 194, -156], 9.2, 14, 'z', -0.11, this.mats.weatheredIron, false);
    this.addRotatingTurbine([-26, 224, -196], 11.0, 14, 'x', 0.09, this.mats.oxidizedCopper, true);
    this.addRotatingTurbine([26, 236, -196], 10.5, 14, 'x', -0.12, this.mats.charcoalSteel, false);
  }

  // ===========================================================================
  // SECTION A — THE INTAKE (y = 156.5m -> 178.0m)
  // Seamless transition north from THE LAST DEPOSIT (DE8 at z = -147.4, y = 156.5)
  // ===========================================================================
  private buildSectionA_Intake(): void {
    // Overhead gantry trusses supporting Section A bars & decks
    this.addOverheadBeam([-2.8, 174.5, -166.8], [26, 1.2, 2.2]);
    this.addOverheadBeam([-7.8, 180.5, -176.2], [14, 1.2, 2.2]);
    this.addOverheadBeam([6.3, 185.5, -181.2], [14, 0.9, 1.4]);

    // MA1: Heavy Steel Intake Bridge flush with DE8 North edge (z = -147.4, top = 156.5m)
    this.addMachineDeck([-2.8, 156.25, -151.4], [4.6, 0.5, 8.2], 'Intake Bridge MA1', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });

    // Colossal Industrial Intake Bulkhead Portal at z = -155.5 (huge 9.6m wide x 14m tall opening!)
    // Left & Right heavy slid-open blast doors (strictly outside x = [-7.6 .. +2.0])
    this.addBlock([-11.6, 163.5, -155.5], [7.2, 15.0, 2.2], 'rusted_steel', {
      climbable: false,
      label: 'Intake Bulkhead Door West',
      matOverride: this.mats.charcoalSteel,
    });
    this.addBlock([6.0, 163.5, -155.5], [7.2, 15.0, 2.2], 'rusted_steel', {
      climbable: false,
      label: 'Intake Bulkhead Door East',
      matOverride: this.mats.charcoalSteel,
    });
    // Massive top lintel beam at y = 171.8m (15m above MA1!)
    this.addBlock([-2.8, 171.8, -155.5], [25.6, 2.4, 2.8], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.weatheredIron,
    });
    // Glowing cool-blue intake threshold bars on bulkhead jambs
    for (const jx of [-7.9, 2.3]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 11.0, 0.24), this.mats.coolBlueGlow);
      strip.position.set(jx, 162.5, -154.3);
      this.root.add(strip);
    }

    // MA2: Intake Distribution Deck (top = 158.5m, dy = +2.0m clean step/mantle from MA1)
    this.addMachineDeck([-2.8, 158.25, -159.4], [6.4, 0.5, 5.6], 'Intake Distribution Deck MA2', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-5.8, 158.51, -156.58], [0.2, 158.51, -156.58], 'auto');
    this.addBlock([-2.8, 158.53, -156.9], [6.4, 0.06, 0.36], 'hazard', { climbable: false, collider: false });

    const signMA = createWeatheredSignMesh(
      {
        width: 2.8,
        height: 1.35,
        header: 'REGION 03-A // ELEV +159M',
        title: 'THE INTAKE',
        lines: [
          'INTAKE MANIFOLD 09 — CONTINUOUS OPERATION',
          'LAST INSPECTION: CYCLE 00419 [OVERDUE]',
          'PURPOSE: [REDACTED]',
        ],
        accent: '#4eb8ff',
      },
      this.rendererManager,
    );
    signMA.position.set(-5.7, 159.95, -161.4);
    signMA.rotation.y = 0.52;
    this.root.add(signMA);
    this.addMaintenanceLamp([0.0, 158.5, -161.6], -2.6, false);
    this.addMaintenanceProps([-5.2, 158.5, -158.0], 0.4);

    // MA3: Wide Oxidized Copper Conduit Step (East, top = 160.6m, dy = +2.1m)
    this.addMachineDeck([2.4, 160.35, -162.8], [4.2, 0.5, 4.0], 'Intake Copper Step MA3', {
      mat: this.mats.oxidizedCopper,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([0.28, 160.61, -164.5], [0.28, 160.61, -161.1], 'auto');

    // MA4: Intake Amber Swing Bar heading North (-Z)
    this.addOverheadBar(
      [0.4, 163.9, -166.8],
      [4.4, 163.9, -166.8],
      'auto',
      'Intake Swing Bar MA4',
      174.5,
    );

    // MA5: Turbine Housing Catwalk Deck (top = 164.1m)
    this.addMachineDeck([2.4, 163.85, -172.0], [5.0, 0.5, 5.2], 'Turbine Housing Deck MA5', {
      mat: this.mats.catwalkGrate,
      ceilingY: 178.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([0.1, 164.11, -169.38], [4.7, 164.11, -169.38], 'auto');

    // Giant Recessed Intake Ventilation Turbine on East wall (x = +14.2, safely outside play corridor)
    const housingE = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 3.0, 18, 1, true),
      this.mats.charcoalSteel,
    );
    housingE.rotation.z = Math.PI * 0.5;
    housingE.position.set(14.5, 166.5, -172.0);
    this.root.add(housingE);
    this.addRotatingTurbine([14.2, 166.5, -172.0], 4.6, 8, 'x', 0.65, this.mats.oxidizedCopper, true);

    // Giant Horizontal Copper Intake Pipes running along the North/West intake bay (outside route)
    for (const py of [161.5, 165.0, 168.5]) {
      this.copperPipes.push({
        start: new THREE.Vector3(-18.5, py, -158.0),
        end: new THREE.Vector3(-18.5, py, -184.0),
        radius: 0.72,
      });
    }

    // MA6: Narrow Steel Intake Girder heading West (-X, width 0.48m, flush with MA5 west edge -0.1)
    this.addBlock([-2.6, 163.96, -172.0], [5.2, 0.28, 0.48], 'rusted_steel', {
      narrow: true,
      label: 'Intake Steel Girder MA6',
      matOverride: this.mats.charcoalSteel,
    });

    // MA7: Intake Pressure Manifold Platform (top = 166.3m, dy = +2.2m mantle from MA6)
    this.addMachineDeck([-7.8, 166.05, -172.0], [4.6, 0.5, 4.4], 'Intake Manifold Deck MA7', {
      mat: this.mats.catwalkGrate,
      ceilingY: 180.5,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-5.48, 166.31, -173.9], [-5.48, 166.31, -170.1], 'auto');

    // MA8: Intake Cyan Precision Bar heading North (-Z)
    this.addOverheadBar(
      [-9.6, 169.6, -176.2],
      [-6.0, 169.6, -176.2],
      'precision',
      'Intake Precision Bar MA8',
      180.5,
    );

    // PHASE 8.2 FALL-RECOVERY: Lower industrial support bar beneath MA8
    this.addOverheadBar(
      [-9.4, 165.4, -176.2],
      [-6.2, 165.4, -176.2],
      'auto',
      'Lower Intake Support Bar REC-MA',
      180.5,
    );

    // MA9: Upper Intake Transfer Deck (top = 169.8m)
    this.addMachineDeck([-7.8, 169.55, -181.2], [5.2, 0.5, 4.8], 'Upper Intake Deck MA9', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 184.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-10.1, 169.81, -178.78], [-5.5, 169.81, -178.78], 'auto');
    this.addMaintenanceLamp([-9.8, 169.8, -183.0], 0.7, true);

    // PHASE 8.2 VARIED COMBINATION (replaces repetitive twin bulkhead mantle boxes MA10a/MA10b!):
    // Compact mantle perch MA10a -> Cyan Precision Bar MA10b -> Amber Launch Bar MA11!
    this.addMachineDeck([-2.6, 171.75, -181.2], [3.2, 0.5, 3.0], 'Intake Mantle Perch MA10a', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-4.22, 172.01, -182.5], [-4.22, 172.01, -179.9], 'auto');

    this.addOverheadBar(
      [1.8, 175.4, -182.8],
      [1.8, 175.4, -179.6],
      'precision',
      'Intake Momentum Bar MA10b',
      184.0,
    );

    // MA11: Amber Swing Bar into Processing Floor (+X, clear of MB1 underside)
    this.addOverheadBar(
      [6.0, 177.65, -183.0],
      [6.0, 177.65, -179.4],
      'auto',
      'Processing Entry Bar MA11',
      184.0,
    );

    // MB1: Processing Floor Entry Platform (top = 178.0m)
    this.addMachineDeck([11.4, 177.7, -181.2], [6.2, 0.6, 5.8], 'Processing Floor Entry MB1', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 203.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([8.28, 178.01, -183.8], [8.28, 178.01, -178.6], 'auto');
    this.addBlock([8.6, 178.03, -181.2], [0.38, 0.06, 5.8], 'hazard', { climbable: false, collider: false });
  }

  // ===========================================================================
  // SECTION B — THE PROCESSING FLOOR (y = 178.0m -> 203.0m)
  // Giant generators, mechanical frameworks, catwalks, moving carriage & shortcut
  // ===========================================================================
  private buildSectionB_ProcessingFloor(): void {
    // Overhead steel crane trusses supporting Section B bars & platforms
    this.addOverheadBeam([0, 203.0, -188.0], [44, 1.4, 2.4]);
    this.addOverheadBeam([0, 203.0, -174.4], [44, 1.4, 2.4]);
    this.addOverheadBeam([-10.4, 198.0, -181.2], [3.0, 1.2, 20.0]);
    this.addOverheadBeam([6.2, 204.5, -183.0], [3.2, 1.2, 22.0]);

    // Sector 03-B sign & maintenance lamp on MB1
    const signMB = createWeatheredSignMesh(
      {
        width: 2.7,
        height: 1.3,
        header: 'REGION 03-B // ELEV +178M',
        title: 'THE PROCESSING FLOOR',
        lines: [
          'TURBO-GENERATORS 01–04: OUTPUT NOMINAL',
          'MAINTENANCE SHIFT 04 — NO PERSONNEL LOGGED',
        ],
        accent: '#d9a436',
      },
      this.rendererManager,
    );
    signMB.position.set(13.8, 179.4, -179.2);
    signMB.rotation.y = -0.7;
    this.root.add(signMB);
    this.addMaintenanceLamp([13.8, 178.0, -183.4], -2.3, false);

    // Giant Industrial Generator #1 mounted cleanly beneath MB2 (y = 174.2..179.5m, clear of top!)
    const gen1 = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 6.2, 16),
      this.mats.oxidizedCopper,
    );
    gen1.rotation.z = Math.PI * 0.5;
    gen1.position.set(11.4, 176.8, -188.0);
    this.root.add(gen1);
    const gen1Glow = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.24, 5.4), this.mats.coolBlueGlow);
    gen1Glow.position.set(11.4, 177.2, -188.0);
    this.root.add(gen1Glow);

    // MB2: Generator #1 Upper Maintenance Deck (top = 180.2m, dy = +2.2m from MB1)
    this.addMachineDeck([11.4, 179.95, -188.0], [4.8, 0.5, 5.2], 'Generator 1 Deck MB2', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([9.2, 180.21, -185.38], [13.6, 180.21, -185.38], 'auto');

    // MB3: Narrow Steel Catwalk Beam heading West (-X, width 0.46m, flush with MB2 west edge 9.0)
    this.addBlock([6.0, 180.06, -188.0], [6.0, 0.28, 0.46], 'rusted_steel', {
      narrow: true,
      label: 'Processing Catwalk Beam MB3',
      matOverride: this.mats.charcoalSteel,
    });

    // NOTE: MB4 (M_PROC_CARRIAGE) patrols smoothly from [0.6, 180.8, -188.0] <-> [-5.2, 182.6, -188.0]
    // inside EnvironmentSystem with exact collider/mesh parity!

    // MB5: Central Transformer Deck (top = 183.6m)
    this.addMachineDeck([-10.4, 183.35, -188.0], [5.2, 0.5, 5.0], 'Transformer Deck MB5', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 203.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-7.78, 183.61, -190.2], [-7.78, 183.61, -185.8], 'auto');
    this.addMaintenanceProps([-12.4, 183.6, -189.8], 0.9);

    // Massive flanking Transformer Bank & Spinning Generator Rotor on West flank (x = -19.5, outside corridor)
    const transBank = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 14.0, 12.0),
      this.mats.charcoalSteel,
    );
    transBank.position.set(-19.5, 186.0, -181.2);
    this.root.add(transBank);
    this.addRotatingTurbine([-16.8, 187.5, -181.2], 3.8, 10, 'x', -0.45, this.mats.oxidizedCopper, true);

    // MB6 -> MB7: Dual Overhead Bar Sequence heading South (+Z)
    this.addOverheadBar(
      [-12.4, 186.7, -183.5],
      [-8.4, 186.7, -183.5],
      'auto',
      'Processing Swing Bar MB6',
      198.0,
    );
    this.addOverheadBar(
      [-12.2, 188.4, -179.4],
      [-8.6, 188.4, -179.4],
      'precision',
      'Processing Precision Bar MB7',
      198.0,
    );

    // PHASE 8 FALL-RECOVERY: Lower industrial support bar beneath MB6-MB7 swing gap
    this.addOverheadBar(
      [-12.2, 183.6, -181.5],
      [-8.6, 183.6, -181.5],
      'auto',
      'Lower Processing Recovery Bar REC-MB',
      198.0,
    );

    // MB8: Upper Catwalk Junction (top = 188.6m)
    this.addMachineDeck([-10.4, 188.35, -174.4], [4.6, 0.5, 4.4], 'Upper Catwalk Junction MB8', {
      mat: this.mats.catwalkGrate,
      ceilingY: 203.0,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-12.4, 188.61, -176.62], [-8.4, 188.61, -176.62], 'auto');
    this.addMaintenanceLamp([-12.1, 188.6, -172.8], 0.6, false);

    // MB9: Narrow Steel Balance Beam heading East (+X, width 0.42m, flush with MB8 east edge -8.1)
    this.addBlock([-4.9, 188.46, -174.4], [6.4, 0.28, 0.42], 'rusted_steel', {
      narrow: true,
      label: 'Generator Balance Beam MB9',
      matOverride: this.mats.charcoalSteel,
    });

    // MB10: Generator #2 Crown Platform (top = 190.8m, dy = +2.2m mantle from MB9)
    this.addMachineDeck([0.8, 190.55, -174.4], [4.2, 0.5, 4.2], 'Generator 2 Crown MB10', {
      mat: this.mats.oxidizedCopper,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-1.32, 190.81, -176.2], [-1.32, 190.81, -172.6], 'auto');

    // Generator #2 drum visibly mounted beneath MB10
    const gen2 = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.4, 5.4, 16),
      this.mats.weatheredIron,
    );
    gen2.rotation.x = Math.PI * 0.5;
    gen2.position.set(0.8, 187.4, -174.4);
    this.root.add(gen2);

    // NOTE: MB11 (M_PROC_GRATE) at [6.2, 192.6, -174.4] (top = 192.78m) is a Weight-Reactive
    // Suspended Maintenance Grate inside EnvironmentSystem!

    // MB12 -> MB13: Ascending Precision Bar Pair heading North (-Z)
    this.addOverheadBar(
      [4.2, 196.0, -178.4],
      [8.2, 196.0, -178.4],
      'auto',
      'Processing Ascent Bar MB12',
      204.5,
    );
    this.addOverheadBar(
      [4.4, 197.8, -182.5],
      [8.0, 197.8, -182.5],
      'precision',
      'Processing Precision Bar MB13',
      204.5,
    );

    // MB14: Upper Generator Control Deck (top = 198.0m)
    this.addMachineDeck([6.2, 197.75, -187.6], [4.8, 0.5, 4.6], 'Generator Control Deck MB14', {
      mat: this.mats.catwalkGrate,
      ceilingY: 208.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([4.0, 198.01, -185.28], [8.4, 198.01, -185.28], 'auto');
    this.addMaintenanceLamp([8.0, 198.0, -189.3], -2.4, true);

    // MB15a: Stepped Steel Bulkhead Ledge (top = 200.2m, dy = +2.2m)
    this.addMachineDeck([6.2, 199.95, -193.0], [3.8, 0.5, 3.6], 'Processing Bulkhead Step MB15a', {
      mat: this.mats.oxidizedCopper,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([4.5, 200.21, -191.18], [7.9, 200.21, -191.18], 'auto');

    // MB15b: Amber Swing Bar heading West (-X) into Pressure Chambers
    this.addOverheadBar(
      [2.0, 202.9, -194.8],
      [2.0, 202.9, -191.2],
      'auto',
      'Pressure Entry Bar MB15b',
      212.0,
    );

    // OPTIONAL SHORTCUT B (Fixed Phase 8: Complete ascending Cyan bar sequence from MB5 cleanly reaching MB14!)
    this.addOverheadBar(
      [-6.0, 187.8, -194.2],
      [-6.0, 187.8, -191.0],
      'precision',
      'Processing Shortcut Bar 1',
      203.0,
    );
    this.addMachineDeck([-1.8, 188.0, -192.6], [2.6, 0.4, 2.6], 'Processing Shortcut Pad 1', {
      mat: this.mats.mutedOrange,
      ceilingY: 203.0,
    });
    this.addOverheadBar(
      [2.2, 192.8, -195.8],
      [2.2, 192.8, -192.6],
      'precision',
      'Processing Shortcut Bar 2',
      203.0,
    );
    this.addMachineDeck([6.2, 193.0, -195.4], [2.6, 0.4, 2.6], 'Processing Shortcut Pad 2', {
      mat: this.mats.mutedOrange,
      ceilingY: 203.0,
    });
    this.addOverheadBar(
      [4.6, 197.6, -192.2],
      [7.8, 197.6, -192.2],
      'precision',
      'Processing Shortcut Launch Bar 3',
      204.5,
    );

    // MC1: Pressure Chambers Entry Deck (top = 203.0m)
    this.addMachineDeck([-3.2, 202.7, -193.0], [6.4, 0.6, 5.8], 'Pressure Chambers Entry MC1', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 228.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([0.02, 203.01, -195.6], [0.02, 203.01, -190.4], 'auto');
    this.addBlock([-0.3, 203.03, -193.0], [0.38, 0.06, 5.8], 'hazard', { climbable: false, collider: false });
  }

  // ===========================================================================
  // SECTION C — THE PRESSURE CHAMBERS (y = 203.0m -> 228.5m)
  // Tall cylindrical pressure vessels, vertical pipes, maintenance ladders,
  // piston lift, steam relief vent, and precision bar sequences.
  // ===========================================================================
  private buildSectionC_PressureChambers(): void {
    // Overhead chamber ceiling beams (Phase 8.1: slender I-beams kept clear of MD1 floor & MD4)
    this.addOverheadBeam([-3.0, 227.3, -198.4], [32, 0.6, 0.8]);
    this.addOverheadBeam([-3.0, 235.5, -204.0], [32, 0.6, 0.8]);

    // Four colossal vertical cylindrical Pressure Chambers flanking the canyon (solid non-climbable colliders!)
    const chambers: Array<[number, number, number, number]> = [
      [-18.0, 215.5, -196.0, 3.6],
      [-18.0, 215.5, -206.5, 3.6],
      [12.6, 215.5, -196.0, 3.6],
      [12.6, 215.5, -206.5, 3.6],
    ];
    for (let i = 0; i < chambers.length; i++) {
      const [cx, cy, cz, r] = chambers[i];
      const vessel = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 29.0, 18),
        i % 2 === 0 ? this.mats.oxidizedCopper : this.mats.charcoalSteel,
      );
      vessel.position.set(cx, cy, cz);
      this.root.add(vessel);
      this.physics.createStaticBox(
        { x: cx, y: cy, z: cz },
        { x: r * 0.92, y: 14.5, z: r * 0.92 },
        { surface: 'rusted_steel', climbable: false, label: `Pressure Chamber Tank ${i + 1}` },
      );

      // Bolted steel pressure collar rings + glowing blue gauge sight-glass
      for (const ry of [205.0, 212.5, 220.0, 227.0]) {
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(r + 0.35, r + 0.35, 0.75, 18),
          this.mats.weatheredIron,
        );
        ring.position.set(cx, ry, cz);
        this.root.add(ring);
      }

      const gaugeX = cx < 0 ? cx + r + 0.12 : cx - r - 0.12;
      const gauge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 9.0, 0.35), this.mats.coolBlueGlow);
      gauge.position.set(gaugeX, 216.0, cz);
      this.root.add(gauge);

      // Visual maintenance ladder bolted cleanly on the inner chamber face
      const ladX = cx < 0 ? cx + r + 0.24 : cx - r - 0.24;
      this.addVisualLadder(ladX, 203.5, 226.5, cz + 1.4, 'x');
    }

    // Towering vertical copper & steel manifold pipes rising alongside the chambers
    for (const [px, pz] of [
      [-13.0, -190.8],
      [-13.0, -210.5],
      [8.2, -190.8],
      [8.2, -210.5],
    ]) {
      this.copperPipes.push({
        start: new THREE.Vector3(px, 201.0, pz),
        end: new THREE.Vector3(px, 232.0, pz),
        radius: 0.56,
      });
    }

    // Sector 03-C Sign on MC1
    const signMC = createWeatheredSignMesh(
      {
        width: 2.7,
        height: 1.35,
        header: 'REGION 03-C // ELEV +203M',
        title: 'THE PRESSURE CHAMBERS',
        lines: [
          'VESSELS A1–B2: 14,200 PSI SUSTAINED',
          'AUTOMATED STEAM RELIEF ACTIVE ON MANIFOLD',
        ],
        accent: '#4eb8ff',
      },
      this.rendererManager,
    );
    signMC.position.set(-5.6, 204.4, -190.8);
    signMC.rotation.y = 0.65;
    this.root.add(signMC);
    this.addMaintenanceLamp([-5.4, 203.0, -195.2], 0.9, true);

    // MC2: Chamber Valve Collar Platform (West -X, top = 205.2m, dy = +2.2m)
    this.addMachineDeck([-9.2, 204.95, -193.0], [4.2, 0.5, 4.2], 'Valve Collar Deck MC2', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-7.08, 205.21, -194.8], [-7.08, 205.21, -191.2], 'auto');

    // MC3: Vertical Pipe Collar Ledge Step (North -Z, top = 207.4m, dy = +2.2m)
    this.addMachineDeck([-9.2, 207.15, -198.4], [4.0, 0.5, 4.2], 'Pipe Collar Step MC3', {
      mat: this.mats.oxidizedCopper,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-11.0, 207.41, -196.28], [-7.4, 207.41, -196.28], 'auto');

    // MC4 -> MC5: Vertical Shaft Swing Sequence heading East (+X)
    this.addOverheadBar(
      [-5.1, 210.6, -200.2],
      [-5.1, 210.6, -196.6],
      'auto',
      'Pressure Shaft Bar MC4',
      228.5,
    );
    this.addOverheadBar(
      [-1.0, 212.2, -200.0],
      [-1.0, 212.2, -196.8],
      'precision',
      'Pressure Precision Bar MC5',
      228.5,
    );

    // MC6: East Pressure Chamber Ring Platform (top = 212.4m)
    this.addMachineDeck([4.0, 212.15, -198.4], [4.8, 0.5, 4.6], 'East Chamber Ring MC6', {
      mat: this.mats.catwalkGrate,
      ceilingY: 228.5,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([1.58, 212.41, -200.4], [1.58, 212.41, -196.4], 'auto');
    this.addMaintenanceLamp([5.8, 212.4, -196.6], -2.2, false);

    // NOTE: MC7 (M_PRESSURE_LIFT) cycles vertically between [4.0, 212.6, -204.0] <-> [4.0, 218.2, -204.0]
    // inside EnvironmentSystem with exact collider/mesh parity!

    // PHASE 8.2 ALTERNATIVE ROUTE (MC-ALT): Direct Pressure Bypass skipping slow Piston Lift MC7!
    // From MC6 [4.0, 212.4, -198.4], take a precision jump East -> Cyan bar -> compact copper perch -> MC8!
    this.addMachineDeck([8.4, 214.2, -200.6], [2.2, 0.4, 2.2], 'Pressure Bypass Perch MC-ALT1', {
      mat: this.mats.mutedOrange,
      ceilingY: 228.5,
    });
    this.addLedgeVisualTrim([7.28, 214.41, -201.5], [7.28, 214.41, -199.7], 'precision');
    this.addOverheadBar(
      [6.8, 217.6, -204.2],
      [9.6, 217.6, -204.2],
      'precision',
      'Pressure Bypass Bar MC-ALT2',
      228.5,
    );
    this.addMachineDeck([8.2, 218.2, -208.0], [2.4, 0.4, 2.2], 'Pressure Bypass Landing MC-ALT3', {
      mat: this.mats.mutedOrange,
      ceilingY: 228.5,
    });
    this.addOverheadBar(
      [3.6, 220.4, -209.6],
      [3.6, 220.4, -206.8],
      'precision',
      'Pressure Bypass Vault Bar MC-ALT4',
      228.5,
    );

    // MC8: Upper Pressure Gallery Deck (West -X from top of piston lift, top = 218.8m)
    this.addMachineDeck([-1.2, 218.55, -204.0], [4.8, 0.5, 4.4], 'Upper Pressure Gallery MC8', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 232.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([1.22, 218.81, -205.9], [1.22, 218.81, -202.1], 'auto');

    // MC9: Narrow Pressure Manifold Pipe-Walk heading West (-X, width 0.44m, flush with MC8 west edge -3.6)
    // (Paired with predictable telegraphed steam relief vent M_STEAM_C in EnvironmentSystem!)
    this.addBlock([-6.4, 218.66, -204.0], [5.6, 0.28, 0.44], 'rusted_steel', {
      narrow: true,
      label: 'Pressure Manifold Beam MC9',
      matOverride: this.mats.charcoalSteel,
    });

    // MC10: West Chamber Upper Ledge (top = 221.0m, dy = +2.2m)
    this.addMachineDeck([-11.2, 220.75, -204.0], [4.0, 0.5, 4.2], 'West Chamber Ledge MC10', {
      mat: this.mats.oxidizedCopper,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-9.18, 221.01, -205.8], [-9.18, 221.01, -202.2], 'auto');

    // MC11 -> MC12: High-Tension Dual Swing Sequence heading East (+X)
    this.addOverheadBar(
      [-7.1, 224.2, -205.8],
      [-7.1, 224.2, -202.2],
      'auto',
      'Upper Chamber Bar MC11',
      232.0,
    );
    this.addOverheadBar(
      [-3.0, 226.0, -205.6],
      [-3.0, 226.0, -202.4],
      'precision',
      'Upper Chamber Precision Bar MC12',
      232.0,
    );

    // PHASE 8 FALL-RECOVERY: Lower manifold catch bar beneath MC11-MC12 swing gap
    this.addOverheadBar(
      [-5.0, 220.8, -205.6],
      [-5.0, 220.8, -202.4],
      'precision',
      'Lower Manifold Recovery Bar REC-MC',
      232.0,
    );

    // MC13: Pressure Chamber Crown Ledge (top = 226.2m)
    this.addMachineDeck([1.8, 225.95, -204.0], [4.0, 0.5, 4.0], 'Pressure Crown Ledge MC13', {
      mat: this.mats.catwalkGrate,
      ceilingY: 235.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-0.22, 226.21, -205.7], [-0.22, 226.21, -202.3], 'auto');

    // MD1: THE CORE Entry Overlook (top = 228.5m, dy = +2.3m manual ledge mantle from MC13!)
    this.addMachineDeck([1.8, 228.2, -197.8], [6.4, 0.6, 5.6], 'The Core Entry Overlook MD1', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 255.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-1.1, 228.51, -200.62], [4.7, 228.51, -200.62], 'auto');
    this.addBlock([1.8, 228.53, -200.3], [6.4, 0.06, 0.38], 'hazard', { climbable: false, collider: false });
  }

  // ===========================================================================
  // SECTION D — THE CORE (y = 228.5m -> 255.0m)
  // Massive mechanical chamber surrounding a colossal rotating central core
  // column at [-2.8, y=224..264, -214.0] (strictly clear of perimeter route!)
  // ===========================================================================
  private buildSectionD_TheCore(): void {
    // Overhead Core ceiling gantry ring at y = 260.2m (Phase 8.1: cleanly above ME1 headroom!)
    this.addOverheadBeam([-2.8, 260.2, -204.2], [32, 0.9, 1.0]);
    this.addOverheadBeam([-2.8, 260.2, -225.8], [32, 0.9, 1.0]);
    this.addOverheadBeam([8.0, 260.2, -214.0], [1.0, 0.9, 28]);
    this.addOverheadBeam([-13.0, 260.2, -214.0], [1.0, 0.9, 28]);

    // -------------------------------------------------------------------------
    // CENTERPIECE: COLOSSAL ROTATING CENTRAL INDUSTRIAL CORE
    // Center: [-2.8, y = 222..264, -214.0], max radius = 6.2m
    // Perimeter traversal ring stays at x >= +5.8, x <= -10.8, z >= -202.2, z <= -223.8
    // -> Guaranteed >= 2.4m clearance at all times (zero unpredictable collision!)
    // -------------------------------------------------------------------------
    const coreX = -2.8;
    const coreZ = -214.0;
    const centralSpine = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 46.0, 18),
      this.mats.charcoalSteel,
    );
    centralSpine.position.set(coreX, 244.0, coreZ);
    this.root.add(centralSpine);

    // Glowing cool-blue plasma/inductor core conduit bands
    for (const cy of [231.0, 237.5, 244.0, 250.5, 257.0]) {
      const coil = new THREE.Mesh(
        new THREE.CylinderGeometry(3.05, 3.05, 1.15, 18),
        this.mats.coolBlueGlow,
      );
      coil.position.set(coreX, cy, coreZ);
      this.root.add(coil);
    }

    // 3 Colossal Counter-Rotating Horizontal Core Turbine Rings (radius 5.2m..6.0m)
    this.addRotatingTurbine([coreX, 234.0, coreZ], 5.6, 12, 'y', 0.24, this.mats.oxidizedCopper, true);
    this.addRotatingTurbine([coreX, 243.5, coreZ], 6.0, 14, 'y', -0.19, this.mats.charcoalSteel, false);
    this.addRotatingTurbine([coreX, 252.5, coreZ], 5.4, 12, 'y', 0.28, this.mats.weatheredIron, true);

    // 4 Heavy Diagonal Support Struts anchoring the Core column to the outer chamber walls
    for (const [sx, sz] of [
      [-24, -200],
      [20, -200],
      [-24, -228],
      [20, -228],
    ]) {
      this.steelStruts.push({
        start: new THREE.Vector3(sx, 224.0, sz),
        end: new THREE.Vector3(coreX, 230.0, coreZ),
        radius: 0.42,
      });
      this.steelStruts.push({
        start: new THREE.Vector3(sx, 264.0, sz),
        end: new THREE.Vector3(coreX, 258.0, coreZ),
        radius: 0.42,
      });
    }

    // Sector 03-D Sign & Maintenance Lamp on MD1
    const signMD = createWeatheredSignMesh(
      {
        width: 2.8,
        height: 1.35,
        header: 'REGION 03-D // ELEV +229M',
        title: 'THE CORE',
        lines: [
          'CENTRAL HARMONIC DRIVE — DO NOT HALT',
          'CONTINUOUS RUNTIME: [COUNTER OVERFLOW]',
          'PERIMETER CATWALKS ONLY',
        ],
        accent: '#4eb8ff',
      },
      this.rendererManager,
    );
    signMD.position.set(-0.6, 229.9, -195.6);
    signMD.rotation.y = 0.42;
    this.root.add(signMD);
    this.addMaintenanceLamp([4.2, 228.5, -195.8], -2.6, true);
    this.addMaintenanceProps([-0.5, 228.5, -199.4], 0.3);

    // MD2: Core Perimeter Catwalk (East +X, top = 230.7m, dy = +2.2m)
    this.addMachineDeck([8.0, 230.45, -197.8], [4.0, 0.5, 4.0], 'Core East Catwalk MD2', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([5.98, 230.71, -199.5], [5.98, 230.71, -196.1], 'auto');

    // MD3: Core Narrow Truss Span heading North (-Z, width 0.42m, flush with MD2 north edge -199.8)
    this.addBlock([8.0, 230.56, -203.2], [0.42, 0.28, 6.8], 'rusted_steel', {
      narrow: true,
      label: 'Core East Truss Span MD3',
      matOverride: this.mats.charcoalSteel,
    });

    // MD4: East Core Maintenance Deck (top = 232.9m, dy = +2.2m mantle from MD3)
    this.addMachineDeck([8.0, 232.65, -209.2], [4.4, 0.5, 4.4], 'East Core Deck MD4', {
      mat: this.mats.oxidizedCopper,
      ceilingY: 256.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([6.0, 232.91, -206.98], [10.0, 232.91, -206.98], 'auto');
    this.addMaintenanceLamp([9.7, 232.9, -207.4], -2.1, false);

    // MD5 -> MD6: Core East-to-North Swing Chain (-Z)
    this.addOverheadBar(
      [6.0, 236.1, -213.6],
      [10.0, 236.1, -213.6],
      'auto',
      'Core East Swing Bar MD5',
      256.5,
    );
    this.addOverheadBar(
      [6.2, 237.9, -217.8],
      [9.8, 237.9, -217.8],
      'precision',
      'Core East Precision Bar MD6',
      256.5,
    );

    // PHASE 8.2 FALL-RECOVERY: Lower industrial core girder bar beneath MD5-MD6
    this.addOverheadBar(
      [6.2, 232.8, -215.6],
      [9.8, 232.8, -215.6],
      'precision',
      'Lower Core East Recovery Bar REC-MD2',
      256.5,
    );

    // MD7: North-East Core Balustrade Deck (top = 238.1m)
    this.addMachineDeck([8.0, 237.85, -223.0], [4.6, 0.5, 4.6], 'NE Core Deck MD7', {
      mat: this.mats.catwalkGrate,
      ceilingY: 256.5,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([5.9, 238.11, -220.68], [10.1, 238.11, -220.68], 'auto');

    // NOTE: MD8 (M_CORE_SHUTTLE) shuttles West across the North Core gallery
    // from [2.8, 238.6, -225.8] <-> [-7.8, 241.6, -225.8] inside EnvironmentSystem!

    // MD9: North-West Core Observation Deck (top = 242.4m)
    this.addMachineDeck([-13.0, 242.15, -225.8], [4.6, 0.5, 4.4], 'NW Core Observation Deck MD9', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 256.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-10.68, 242.41, -227.7], [-10.68, 242.41, -223.9], 'auto');
    this.addMaintenanceLamp([-14.7, 242.4, -227.2], 0.8, true);

    // MD10a: West Core Stepped Ledge Mantle (+Z, top = 244.6m, dy = +2.2m)
    this.addMachineDeck([-13.0, 244.35, -220.4], [3.8, 0.5, 3.8], 'West Core Step MD10a', {
      mat: this.mats.oxidizedCopper,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-14.7, 244.61, -222.32], [-11.3, 244.61, -222.32], 'auto');

    // MD11 -> MD12: Core West High-Wire Swing Chain (+Z)
    this.addOverheadBar(
      [-15.0, 247.8, -216.2],
      [-11.0, 247.8, -216.2],
      'auto',
      'Core West Swing Bar MD11',
      256.5,
    );
    this.addOverheadBar(
      [-14.8, 249.6, -212.0],
      [-11.2, 249.6, -212.0],
      'precision',
      'Core West Precision Bar MD12',
      256.5,
    );

    // PHASE 8 FALL-RECOVERY: Lower perimeter support bar beneath MD11-MD12
    this.addOverheadBar(
      [-14.8, 244.6, -214.0],
      [-11.2, 244.6, -214.0],
      'auto',
      'Lower Core Recovery Bar REC-MD',
      256.5,
    );

    // MD13: West Core Upper Switch Deck (top = 249.8m)
    this.addMachineDeck([-13.0, 249.55, -206.8], [4.6, 0.5, 4.6], 'West Core Upper Deck MD13', {
      mat: this.mats.catwalkGrate,
      ceilingY: 256.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-15.0, 249.81, -209.12], [-11.0, 249.81, -209.12], 'auto');

    // NOTE: MD14 (M_CORE_PAD) at [-8.2, 251.7, -204.2] (top = 251.88m) is a Weight-Reactive
    // Suspended Core Pad inside EnvironmentSystem!

    // MD15: Core Exit Precision Bar heading East (+X)
    this.addOverheadBar(
      [-4.8, 254.85, -206.0],
      [-4.8, 254.85, -202.4],
      'precision',
      'Core Exit Precision Bar MD15',
      262.0,
    );

    // OPTIONAL CORE SHORTCUT D (Fixed Phase 8: Complete Core Express from MD4 climbing cleanly to MD13!)
    this.addOverheadBar(
      [4.2, 236.8, -206.0],
      [4.2, 236.8, -202.6],
      'precision',
      'Core Shortcut Bar 1',
      256.5,
    );
    this.addMachineDeck([0.2, 237.2, -204.2], [2.4, 0.4, 2.4], 'Core Shortcut Pad 1', {
      mat: this.mats.mutedOrange,
      ceilingY: 256.5,
    });
    this.addOverheadBar(
      [-3.8, 240.4, -204.0],
      [-3.8, 240.4, -200.6],
      'precision',
      'Core Shortcut Bar 2',
      256.5,
    );
    this.addMachineDeck([-8.2, 242.0, -200.2], [2.6, 0.4, 2.6], 'Core Shortcut Pad 2', {
      mat: this.mats.mutedOrange,
      ceilingY: 256.5,
    });
    this.addMachineDeck([-12.6, 244.3, -200.2], [2.6, 0.4, 2.6], 'Core Shortcut Step 3', {
      mat: this.mats.mutedOrange,
      ceilingY: 256.5,
    });
    this.addOverheadBar(
      [-14.4, 247.5, -202.6],
      [-11.2, 247.5, -202.6],
      'precision',
      'Core Shortcut Launch Bar 3',
      256.5,
    );

    // ME1: Ascension Shaft Base Deck (top = 255.0m)
    this.addMachineDeck([0.6, 254.7, -204.2], [6.4, 0.6, 5.8], 'Ascension Shaft Base ME1', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 288.0,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-2.62, 255.01, -206.8], [-2.62, 255.01, -201.6], 'auto');
    this.addBlock([-2.3, 255.03, -204.2], [0.38, 0.06, 5.8], 'hazard', { climbable: false, collider: false });
  }

  // ===========================================================================
  // SECTION E — THE ASCENSION SHAFT (y = 255.0m -> 282.5m)
  // Towering vertical repeating steel framework, long climbing sequences,
  // precision catches, manual mantling, and dramatic overlook of THE WRONG NEIGHBORHOOD.
  // ===========================================================================
  private buildSectionE_AscensionShaft(): void {
    // Repeating Steel Shaft Framework every 6.5m from y = 256m to y = 289m (strictly perimeter!)
    const shaftMinX = -12.5;
    const shaftMaxX = 15.0;
    const shaftMinZ = -216.0;
    const shaftMaxZ = -191.5;

    // 4 Vertical oxidized-copper shaft corner risers
    for (const [cx, cz] of [
      [shaftMinX, shaftMinZ],
      [shaftMaxX, shaftMinZ],
      [shaftMinX, shaftMaxZ],
      [shaftMaxX, shaftMaxZ],
    ]) {
      this.copperPipes.push({
        start: new THREE.Vector3(cx, 254.0, cz),
        end: new THREE.Vector3(cx, 290.0, cz),
        radius: 0.45,
      });
    }

    // Repeating perimeter steel bays & cool-blue altitude indicators
    for (let y = 261.0; y <= 287.0; y += 6.5) {
      this.addOverheadBeam([1.25, y, shaftMinZ], [shaftMaxX - shaftMinX, 0.65, 0.65]);
      this.addOverheadBeam([1.25, y, shaftMaxZ], [shaftMaxX - shaftMinX, 0.65, 0.65]);
      this.addOverheadBeam([shaftMinX, y, -203.75], [0.65, 0.65, shaftMaxZ - shaftMinZ]);
      this.addOverheadBeam([shaftMaxX, y, -203.75], [0.65, 0.65, shaftMaxZ - shaftMinZ]);

      const marker = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.16), this.mats.coolBlueGlow);
      marker.position.set(1.25, y, shaftMinZ + 0.36);
      this.root.add(marker);
    }

    // Top shaft overhead truss beams at y = 289.5m
    this.addOverheadBeam([9.8, 289.5, -204.0], [3.0, 1.2, 24.0]);
    this.addOverheadBeam([-6.4, 289.5, -204.0], [3.0, 1.2, 24.0]);
    this.addOverheadBeam([1.25, 289.5, -196.8], [24.0, 1.2, 3.0]);

    // Sector 03-E Sign on ME1
    const signME = createWeatheredSignMesh(
      {
        width: 2.7,
        height: 1.35,
        header: 'REGION 03-E // ELEV +255M',
        title: 'THE ASCENSION SHAFT',
        lines: [
          'UPPER EXHAUST CONDUIT — EXIT AT +283M',
          'ANOMALOUS STRUCTURE DETECTED ABOVE SHAFT',
        ],
        accent: '#d9a436',
      },
      this.rendererManager,
    );
    signME.position.set(3.2, 256.4, -202.0);
    signME.rotation.y = -0.6;
    this.root.add(signME);
    this.addMaintenanceLamp([3.0, 255.0, -206.2], -2.2, false);

    // ME2: Shaft Level 1 Stepped Ledge (North -Z, top = 257.2m, dy = +2.2m)
    this.addMachineDeck([0.6, 256.95, -210.2], [4.0, 0.5, 4.0], 'Shaft Level 1 ME2', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-1.2, 257.21, -208.18], [2.4, 257.21, -208.18], 'auto');

    // ME3: Shaft Narrow Cross-Beam heading East (+X, width 0.40m, flush with ME2 east edge 2.6)
    this.addBlock([5.3, 257.06, -210.2], [5.4, 0.28, 0.40], 'rusted_steel', {
      narrow: true,
      label: 'Shaft Cross-Beam ME3',
      matOverride: this.mats.charcoalSteel,
    });

    // ME4: Shaft Level 2 Platform (top = 259.4m, dy = +2.2m mantle from ME3)
    this.addMachineDeck([9.8, 259.15, -210.2], [4.0, 0.5, 4.0], 'Shaft Level 2 ME4', {
      mat: this.mats.oxidizedCopper,
      ceilingY: 289.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([7.78, 259.41, -211.9], [7.78, 259.41, -208.5], 'auto');

    // ME5 -> ME6: Shaft South Swing Pair (+Z)
    this.addOverheadBar(
      [7.8, 262.6, -206.0],
      [11.8, 262.6, -206.0],
      'auto',
      'Ascension Swing Bar ME5',
      289.5,
    );
    this.addOverheadBar(
      [8.0, 264.4, -201.9],
      [11.6, 264.4, -201.9],
      'precision',
      'Ascension Precision Bar ME6',
      289.5,
    );

    // ME7: Shaft Level 3 Platform (top = 264.6m)
    this.addMachineDeck([9.8, 264.35, -196.8], [4.2, 0.5, 4.2], 'Shaft Level 3 ME7', {
      mat: this.mats.catwalkGrate,
      ceilingY: 289.5,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([7.9, 264.61, -198.92], [11.7, 264.61, -198.92], 'auto');
    this.addMaintenanceLamp([11.3, 264.6, -195.1], -1.8, true);

    // ME8: Shaft Level 4 Mantle Step (West -X, top = 266.9m, dy = +2.3m)
    this.addMachineDeck([4.4, 266.65, -196.8], [3.8, 0.5, 3.8], 'Shaft Level 4 ME8', {
      mat: this.mats.oxidizedCopper,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([6.32, 266.91, -198.4], [6.32, 266.91, -195.2], 'auto');

    // NOTE: ME9 (M_ASCENT_LIFT) cycles vertically between [-1.0, 267.1, -196.8] <-> [-1.0, 271.4, -196.8]
    // inside EnvironmentSystem!

    // PHASE 8.2 ALTERNATIVE ROUTE (ME-ALT): Ascension Shaft Fast-Climb skipping ME8 & slow Lift ME9!
    // Runs along the North rim (z = -201.8), well clear of ME8/ME9 (z = -196.8) and ME11 (x = -6.4)
    this.addOverheadBar(
      [4.6, 267.8, -203.2],
      [4.6, 267.8, -200.2],
      'precision',
      'Ascension Bypass Bar ME-ALT1',
      289.5,
    );
    this.addMachineDeck([0.2, 268.6, -201.8], [2.2, 0.4, 2.2], 'Ascension Bypass Perch ME-ALT2', {
      mat: this.mats.mutedOrange,
      ceilingY: 289.5,
    });
    this.addLedgeVisualTrim([1.32, 268.81, -202.7], [1.32, 268.81, -200.9], 'precision');
    this.addOverheadBar(
      [-3.1, 271.8, -203.2],
      [-3.1, 271.8, -200.2],
      'precision',
      'Ascension Bypass Launch Bar ME-ALT3',
      289.5,
    );

    // ME10: Shaft Level 5 Platform (West -X from top of lift, top = 272.0m)
    this.addMachineDeck([-6.4, 271.75, -196.8], [4.2, 0.5, 4.2], 'Shaft Level 5 ME10', {
      mat: this.mats.catwalkGrate,
      ceilingY: 289.5,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-4.28, 272.01, -198.6], [-4.28, 272.01, -195.0], 'auto');

    // ME11 -> ME12: Final Precision Swing Gauntlet heading North (-Z)
    this.addOverheadBar(
      [-8.2, 275.2, -201.0],
      [-4.6, 275.2, -201.0],
      'precision',
      'Final Shaft Precision Bar ME11',
      289.5,
    );
    this.addOverheadBar(
      [-8.4, 277.0, -205.2],
      [-4.4, 277.0, -205.2],
      'auto',
      'Final Shaft Swing Bar ME12',
      289.5,
    );

    // PHASE 8 FALL-RECOVERY: Lower Ascension Shaft catch bar beneath ME11-ME12
    this.addOverheadBar(
      [-8.2, 271.8, -203.0],
      [-4.6, 271.8, -203.0],
      'auto',
      'Lower Shaft Recovery Bar REC-ME',
      289.5,
    );

    // ME13: Final Pre-Summit Deck (top = 277.2m)
    this.addMachineDeck([-6.4, 276.95, -210.4], [4.4, 0.5, 4.4], 'Pre-Summit Deck ME13', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      ceilingY: 289.5,
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-8.3, 277.21, -208.18], [-4.5, 277.21, -208.18], 'auto');

    // PHASE 8.2 COMBINATION (replaces repetitive twin summit mantle boxes ME14a/ME14b!):
    // Narrow steel summit beam ME14a -> running jump to Cyan Precision Vault Bar ME14b -> Summit ME15!
    this.addMachineDeck([-1.6, 279.15, -210.4], [3.2, 0.45, 1.05], 'Summit Narrow Catwalk ME14a', {
      mat: this.mats.catwalkGrate,
      accentYellow: true,
    });
    this.addLedgeVisualTrim([-3.22, 279.38, -210.9], [-3.22, 279.38, -209.9], 'auto');

    this.addOverheadBar(
      [1.2, 282.4, -210.2],
      [4.8, 282.4, -210.2],
      'precision',
      'Summit Precision Vault Bar ME14b',
      289.5,
    );

    // ME15: THE MACHINE SUMMIT OVERLOOK (top = 282.5m, dy = +0.9m easy celebratory step!)
    this.addMachineDeck([3.0, 282.1, -217.2], [9.6, 0.8, 8.0], 'The Machine Summit Overlook ME15', {
      mat: this.mats.darkConcrete,
      surface: 'concrete',
      accentBlue: true,
    });
    this.addLedgeVisualTrim([-1.5, 282.51, -213.18], [7.5, 282.51, -213.18], 'auto');
    this.addBlock([3.0, 282.53, -213.5], [9.6, 0.06, 0.44], 'hazard', { climbable: false, collider: false });

    // Glowing Cool-Blue Summit Beacon at [3.0, 282.5, -220.2]
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.65, 0.55, 14),
      this.mats.charcoalSteel,
    );
    pedestal.position.set(3.0, 282.78, -220.2);
    this.root.add(pedestal);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.32, 1.15, 16),
      this.mats.coolBlueGlow,
    );
    beacon.position.set(3.0, 283.62, -220.2);
    this.root.add(beacon);
    this.summitBeaconMesh = beacon;

    // Industrial Summit Portal framing THE WRONG NEIGHBORHOOD silhouette above
    this.addBlock([-1.2, 285.2, -220.8], [0.55, 5.4, 0.55], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.charcoalSteel,
    });
    this.addBlock([7.2, 285.2, -220.8], [0.55, 5.4, 0.55], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.charcoalSteel,
    });
    this.addBlock([3.0, 288.1, -220.8], [9.0, 0.6, 0.65], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.industrialYellow,
    });

    const summitSign = createWeatheredSignMesh(
      {
        width: 4.0,
        height: 1.6,
        header: 'REGION 03 COMPLETE // ELEV +283M',
        title: 'THE MACHINE SUMMIT',
        lines: [
          'EXHAUST SHAFT CLEARED — CORE STILL RUNNING',
          'NEXT REGION ABOVE: THE WRONG NEIGHBORHOOD',
          'IMPOSSIBLE RESIDENTIAL STRUCTURES DETECTED.',
        ],
        accent: '#4eb8ff',
      },
      this.rendererManager,
    );
    summitSign.position.set(3.0, 287.0, -220.42);
    this.root.add(summitSign);

    this.addMaintenanceLamp([-0.8, 282.5, -214.8], 0.6, true);
    this.addMaintenanceLamp([6.8, 282.5, -214.8], -0.6, true);
  }

  // ===========================================================================
  // DISTANT NON-PLAYABLE SILHOUETTE: THE WRONG NEIGHBORHOOD (y = 315..380m)
  // Visual reveal ONLY — do not build playable Region 04 yet!
  // ===========================================================================
  private buildWrongNeighborhoodSilhouette(): void {
    const group = new THREE.Group();
    group.name = 'THE_WRONG_NEIGHBORHOOD_SILHOUETTE';

    const houses: Array<{
      pos: [number, number, number];
      size: [number, number, number];
      rot: [number, number, number];
      litWindow?: boolean;
    }> = [
      { pos: [3.0, 298, -252], size: [11, 7.5, 9], rot: [0.08, 0.22, -0.14], litWindow: true },
      { pos: [-17.0, 306, -264], size: [12, 8.2, 10], rot: [-0.11, -0.35, 0.19], litWindow: true },
      { pos: [23.0, 308, -260], size: [10, 7.0, 9.5], rot: [0.14, 0.42, -0.22], litWindow: false },
      { pos: [-4.0, 320, -276], size: [14, 9.0, 11], rot: [Math.PI * 0.94, 0.18, 0.09], litWindow: true }, // Upside-down house!
      { pos: [16.0, 328, -280], size: [11, 7.5, 9], rot: [-0.07, -0.25, 0.12], litWindow: true },
    ];

    for (const h of houses) {
      const hg = new THREE.Group();
      hg.position.set(...h.pos);
      hg.rotation.set(...h.rot);

      // House body
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(h.size[0], h.size[1], h.size[2]),
        this.mats.neighborhoodSilhouette,
      );
      hg.add(body);

      // Pitched suburban roof prism
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(h.size[0], h.size[2]) * 0.78, h.size[1] * 0.65, 4),
        this.mats.neighborhoodSilhouette,
      );
      roof.position.y = h.size[1] * 0.5 + h.size[1] * 0.3;
      roof.rotation.y = Math.PI * 0.25;
      hg.add(roof);

      // Floating yard slab underneath
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(h.size[0] * 1.55, 1.4, h.size[2] * 1.55),
        this.mats.neighborhoodSilhouette,
      );
      slab.position.y = -h.size[1] * 0.5 - 0.7;
      hg.add(slab);

      if (h.litWindow) {
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 2.0, 0.4),
          this.mats.streetlampGlow,
        );
        win.position.set(h.size[0] * 0.2, 0.4, h.size[2] * 0.5 + 0.12);
        hg.add(win);
      }

      group.add(hg);
    }

    // Crooked floating suburban cul-de-sac asphalt arc & warm streetlamp glow orbs
    const roadSlab = new THREE.Mesh(
      new THREE.BoxGeometry(44, 1.6, 8.5),
      this.mats.neighborhoodSilhouette,
    );
    roadSlab.position.set(3.0, 292, -246);
    roadSlab.rotation.set(0.06, 0.08, -0.09);
    group.add(roadSlab);

    for (const [lx, ly, lz] of [
      [-10, 297, -246],
      [6, 296, -244],
      [20, 299, -248],
    ]) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), this.mats.streetlampGlow);
      orb.position.set(lx, ly, lz);
      group.add(orb);
    }

    this.root.add(group);
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.steelStruts, this.mats.charcoalSteel, 6, false);
    this.buildInstancedCylinders(this.copperPipes, this.mats.oxidizedCopper, 10, false);
    this.buildInstancedCylinders(this.cables, this.sharedMats.darkSteel, 5, false);
    this.buildInstancedCylinders(this.ladderRungs, this.mats.industrialYellow, 5, false);
  }

  private buildInstancedCylinders(
    items: CylinderInstance[],
    mat: THREE.MeshStandardMaterial,
    radialSegments: number,
    castShadow: boolean,
  ): void {
    if (items.length === 0) return;
    const geo = new THREE.CylinderGeometry(1, 1, 1, radialSegments);
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = true;

    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const matrix = new THREE.Matrix4();

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dir.subVectors(it.end, it.start);
      const len = dir.length();
      if (len < 1e-4) continue;
      mid.addVectors(it.start, it.end).multiplyScalar(0.5);
      quat.setFromUnitVectors(up, dir.divideScalar(len));
      scale.set(it.radius, len, it.radius);
      matrix.compose(mid, quat, scale);
      inst.setMatrixAt(i, matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.root.add(inst);
  }
}
