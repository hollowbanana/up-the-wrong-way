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

export interface DiscardedMaterials {
  containerRed: THREE.MeshStandardMaterial;
  containerOrange: THREE.MeshStandardMaterial;
  containerCream: THREE.MeshStandardMaterial;
  scrapPlate: THREE.MeshStandardMaterial;
  oxidizedSteel: THREE.MeshStandardMaterial;
  rustBrown: THREE.MeshStandardMaterial;
  dirtyConcrete: THREE.MeshStandardMaterial;
  mutedYellow: THREE.MeshStandardMaterial;
  rubberTire: THREE.MeshStandardMaterial;
  windowDark: THREE.MeshStandardMaterial;
  machineDark: THREE.MeshStandardMaterial;
  machineGlow: THREE.MeshStandardMaterial;
}

/**
 * Phase 5A: THE DISCARDED — Second Major World Region of UP THE WRONG WAY (y = 64.1m -> 156.5m).
 *
 * Seamlessly connected above THE FIRST ASCENT Summit Overlook (E7 at [-3.2, 64.1, -48.6]).
 * Five interconnected vertical sections:
 *   Section A — THE ARRIVAL      (y = 64.1m  ->  76.8m)
 *   Section B — THE SCRAP FIELDS (y = 76.8m  ->  95.0m)
 *   Section C — THE HANGING YARD (y = 95.0m  -> 116.2m)
 *   Section D — THE WRECKAGE     (y = 116.2m -> 135.8m)
 *   Section E — THE LAST DEPOSIT (y = 135.8m -> 156.5m) + Distant visual reveal of THE MACHINE
 */
export class TheDiscardedBuilder {
  public readonly root = new THREE.Group();
  public readonly apexPos = new THREE.Vector3(-2.8, 156.55, -143.6);
  public apexBeaconMesh: THREE.Mesh | null = null;
  public readonly machineGears: THREE.Object3D[] = [];

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly sharedMats: BottomMaterials;
  private readonly texLoader = new THREE.TextureLoader();
  private mats!: DiscardedMaterials;

  private catchIdCounter = 0;
  private readonly steelStruts: CylinderInstance[] = [];
  private readonly rustStruts: CylinderInstance[] = [];
  private readonly chains: CylinderInstance[] = [];
  private readonly cables: CylinderInstance[] = [];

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
    this.root.name = 'THE_DISCARDED_REGION_WORLD';
  }

  build(): void {
    this.initMaterials();
    this.buildStructuralSkeleton();
    this.buildSectionA_Arrival();
    this.buildSectionB_ScrapFields();
    this.buildSectionC_HangingYard();
    this.buildSectionD_Wreckage();
    this.buildSectionE_LastDeposit();
    this.buildDistantJunkyardVista();
    // Phase 5B: TheMachineBuilder now builds the full playable megastructure directly north of DE8.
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
    const containerTex = this.loadTileTexture('assets/textures/corrugated_container_albedo.jpg', 2, 1);
    const scrapTex = this.loadTileTexture('assets/textures/scrap_metal_albedo.jpg', 1, 1);
    const rustTex = this.loadTileTexture('assets/textures/rusted_steel_albedo.jpg', 1, 1);
    const concreteTex = this.loadTileTexture('assets/textures/concrete_albedo.jpg', 1, 1);

    this.mats = {
      containerRed: new THREE.MeshStandardMaterial({
        map: containerTex,
        color: '#9b4838',
        roughness: 0.74,
        metalness: 0.42,
      }),
      containerOrange: new THREE.MeshStandardMaterial({
        map: containerTex,
        color: '#b96934',
        roughness: 0.76,
        metalness: 0.38,
      }),
      containerCream: new THREE.MeshStandardMaterial({
        map: containerTex,
        color: '#cfc4ae',
        roughness: 0.80,
        metalness: 0.25,
      }),
      scrapPlate: new THREE.MeshStandardMaterial({
        map: scrapTex,
        color: '#9a9186',
        roughness: 0.68,
        metalness: 0.52,
      }),
      oxidizedSteel: new THREE.MeshStandardMaterial({
        map: rustTex,
        color: '#464341',
        roughness: 0.66,
        metalness: 0.66,
      }),
      rustBrown: new THREE.MeshStandardMaterial({
        map: rustTex,
        color: '#7d4b31',
        roughness: 0.78,
        metalness: 0.48,
      }),
      dirtyConcrete: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: '#9c978e',
        roughness: 0.90,
        metalness: 0.06,
      }),
      mutedYellow: new THREE.MeshStandardMaterial({
        map: scrapTex,
        color: '#c29c48',
        roughness: 0.68,
        metalness: 0.36,
      }),
      rubberTire: new THREE.MeshStandardMaterial({
        color: '#252424',
        roughness: 0.92,
        metalness: 0.05,
      }),
      windowDark: new THREE.MeshStandardMaterial({
        color: '#1b2024',
        roughness: 0.32,
        metalness: 0.45,
      }),
      machineDark: new THREE.MeshStandardMaterial({
        color: '#25272b',
        roughness: 0.85,
        metalness: 0.42,
      }),
      machineGlow: new THREE.MeshStandardMaterial({
        color: '#ff9642',
        emissive: '#e85d1a',
        emissiveIntensity: 1.75,
        roughness: 0.25,
      }),
    };

    for (const m of Object.values(this.mats)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  // ===========================================================================
  // CORE PRIMITIVE HELPERS (Strict visual == collision parity)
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
    const mat = options?.matOverride ?? this.sharedMats[surface];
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
   * Builds a realistic suspended shipping container with steel corner castings,
   * bottom cradle beams, and overhead suspension chains (never blocking the roof!).
   */
  private addShippingContainer(
    pos: [number, number, number],
    size: [number, number, number],
    mat: THREE.MeshStandardMaterial,
    label: string,
    ceilingY?: number,
  ): void {
    this.addBlock(pos, size, 'rusted_steel', {
      label,
      matOverride: mat,
    });

    const hw = size[0] * 0.5;
    const hh = size[1] * 0.5;
    const hd = size[2] * 0.5;

    // Under-slung dark steel support cradle rails beneath container floor
    for (const ox of [-hw * 0.72, hw * 0.72]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.28, size[2] + 0.3),
        this.mats.oxidizedSteel,
      );
      rail.position.set(pos[0] + ox, pos[1] - hh - 0.14, pos[2]);
      rail.castShadow = true;
      this.root.add(rail);
    }

    // Corner casting collars (inset slightly so they never catch feet on top)
    for (const [cx, cz] of [
      [-hw + 0.14, -hd + 0.14],
      [hw - 0.14, -hd + 0.14],
      [hw - 0.14, hd - 0.14],
      [-hw + 0.14, hd - 0.14],
    ]) {
      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, size[1] - 0.08, 0.32),
        this.mats.oxidizedSteel,
      );
      collar.position.set(pos[0] + cx, pos[1], pos[2] + cz);
      this.root.add(collar);

      if (ceilingY !== undefined && ceilingY > pos[1] + hh + 1.0) {
        // Attach suspension chains slightly outside the roof perimeter so roof stays 100% clear
        const outX = cx < 0 ? -hw - 0.08 : hw + 0.08;
        const outZ = cz < 0 ? -hd - 0.08 : hd + 0.08;
        this.chains.push({
          start: new THREE.Vector3(pos[0] + outX, pos[1] + hh - 0.12, pos[2] + outZ),
          end: new THREE.Vector3(pos[0] + outX, ceilingY, pos[2] + outZ),
          radius: 0.042,
        });
      }
    }
  }

  /**
   * Adds a suspended industrial steel platform with perimeter trim and 4 outer suspension chains.
   */
  private addSuspendedDeck(
    pos: [number, number, number],
    size: [number, number, number],
    mat: THREE.MeshStandardMaterial,
    ceilingY: number,
    label: string,
    surface: SurfaceType = 'rusted_steel',
  ): void {
    this.addBlock(pos, size, surface, { label, matOverride: mat });

    // Under-deck structural I-beam crossbars
    const underY = pos[1] - size[1] * 0.5 - 0.12;
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] * 0.94, 0.24, 0.28),
      this.mats.oxidizedSteel,
    );
    beam.position.set(pos[0], underY, pos[2]);
    this.root.add(beam);

    // Corner suspension chains anchored outside the walkable top deck edges
    const hw = size[0] * 0.5 + 0.06;
    const hd = size[2] * 0.5 + 0.06;
    const anchorY = pos[1] + size[1] * 0.5 - 0.08;
    for (const [ox, oz] of [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ]) {
      this.chains.push({
        start: new THREE.Vector3(pos[0] + ox, anchorY, pos[2] + oz),
        end: new THREE.Vector3(pos[0] + ox, ceilingY, pos[2] + oz),
        radius: 0.036,
      });
    }
  }

  /**
   * Registers an overhead swing bar (Amber = auto, Cyan = precision) with exact verified Phase 2.1/3 parameters.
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
        new THREE.CylinderGeometry(radius * 1.48, radius * 1.48, 0.14, 10),
        this.mats.oxidizedSteel,
      );
      collar.position.copy(endPt);
      collar.quaternion.copy(barMesh.quaternion);
      this.root.add(collar);

      this.cables.push({
        start: endPt.clone(),
        end: new THREE.Vector3(endPt.x, ceilingY, endPt.z),
        radius: 0.026,
      });
    }

    this.catchSystem.registerSurface({
      id: `disc_bar_${++this.catchIdCounter}`,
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

  private addWorkLight(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.y = yaw;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.2, 8), this.mats.mutedYellow);
    pole.position.y = 1.1;
    g.add(pole);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.18), this.mats.oxidizedSteel);
    housing.position.set(0, 2.22, 0);
    g.add(housing);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.04), this.sharedMats.workLightEmissive);
    lamp.position.set(0, 2.22, 0.09);
    g.add(lamp);
    this.root.add(g);
  }

  /**
   * Builds a horizontal overhead gantry truss girder supporting suspended cables/chains cleanly.
   */
  private addOverheadTruss(pos: [number, number, number], size: [number, number, number]): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      this.mats.oxidizedSteel,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = true;
    this.root.add(m);
  }

  // ===========================================================================
  // STRUCTURAL SKELETON: Massive Perimeter Pylons & Overhead Suspension Gantries
  // ===========================================================================
  private buildStructuralSkeleton(): void {
    // 4 enormous oxidized-steel corner pylons framing the entire junkyard void (well outside climb routes)
    const pylons: Array<[number, number, number, number]> = [
      [-32, 35, 176, -66],
      [34, 35, 176, -72],
      [-30, 50, 180, -118],
      [32, 50, 180, -114],
    ];
    for (const [px, yBot, yTop, pz] of pylons) {
      const h = yTop - yBot;
      const core = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 3.2), this.mats.oxidizedSteel);
      core.position.set(px, yBot + h * 0.5, pz);
      this.root.add(core);
      // Horizontal steel bands every 18m
      for (let y = yBot + 14; y < yTop; y += 18) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.8, 4.0), this.mats.rustBrown);
        band.position.set(px, y, pz);
        this.root.add(band);
      }
    }

    // High-altitude mega-gantry crossbeams at y = 124m (Hanging Yard crane bridge) and y = 165m (Last Deposit roof)
    this.addOverheadTruss([1, 124.5, -70.6], [68, 1.8, 2.6]);
    this.addOverheadTruss([1, 124.5, -86.8], [68, 1.8, 2.6]);
    this.addOverheadTruss([-13.4, 128.5, -94.0], [1.4, 1.2, 22.0]);
    this.addOverheadTruss([0, 165.0, -118.0], [66, 2.2, 3.0]);
    this.addOverheadTruss([0, 165.0, -135.0], [66, 2.2, 3.0]);

    // Diagonal tension cables bracing the mega-gantries to the pylons
    this.cables.push(
      { start: new THREE.Vector3(-32, 152, -66), end: new THREE.Vector3(-8, 124.5, -70.6), radius: 0.08 },
      { start: new THREE.Vector3(34, 152, -72), end: new THREE.Vector3(10, 124.5, -70.6), radius: 0.08 },
      { start: new THREE.Vector3(-30, 174, -118), end: new THREE.Vector3(-6, 165.0, -118.0), radius: 0.08 },
      { start: new THREE.Vector3(32, 174, -114), end: new THREE.Vector3(8, 165.0, -118.0), radius: 0.08 },
    );
  }

  // ===========================================================================
  // SECTION A — THE ARRIVAL (y = 64.1m -> 76.8m)
  // Seamless transition out of THE FIRST ASCENT Summit Overlook (E7)
  // ===========================================================================
  private buildSectionA_Arrival(): void {
    // Overhead salvage truss supporting Section A suspended elements
    this.addOverheadTruss([-3.2, 80.0, -68.0], [16, 1.1, 24]);
    this.addOverheadTruss([10.0, 87.5, -75.8], [18, 0.9, 2.2]);

    // DA1: Suspended Scrap Steel Entry Catwalk flush with E7 North edge (z = -52.0, y = 64.1)
    this.addSuspendedDeck(
      [-3.2, 63.96, -54.2],
      [3.4, 0.28, 4.6],
      this.mats.scrapPlate,
      80.0,
      'Arrival Scrap Catwalk DA1',
    );

    // DA2: First Salvaged Shipping Container (Weathered Industrial Red, top = 65.7m, dy = +1.6m)
    this.addShippingContainer(
      [-3.2, 64.3, -61.2],
      [4.6, 2.8, 6.2],
      this.mats.containerRed,
      'Arrival Container DA2',
      80.0,
    );
    this.addLedgeVisualTrim([-5.3, 65.71, -58.08], [-1.1, 65.71, -58.08], 'auto');

    // Sector 02-A sign on DA2 side corner (clear of climb line)
    const signDA = createWeatheredSignMesh(
      {
        width: 2.5,
        height: 1.25,
        header: 'REGION 02-A // ELEV +66M',
        title: 'THE ARRIVAL',
        lines: ['SALVAGE DROP CORRIDOR', 'SUSPENDED MASS UNSTABLE'],
        accent: '#d9783e',
      },
      this.rendererManager,
    );
    signDA.position.set(-5.3, 67.1, -62.8);
    signDA.rotation.y = 0.55;
    this.root.add(signDA);
    this.addWorkLight([-1.2, 65.7, -63.6], -2.6);

    // DA3: Narrower Salvaged Girder Deck (top = 67.82m, staggered slightly east for angled leap from DA2)
    this.addSuspendedDeck(
      [-2.2, 67.6, -66.8],
      [2.6, 0.45, 3.0],
      this.mats.scrapPlate,
      80.0,
      'Arrival Salvage Girder DA3',
    );
    this.addLedgeVisualTrim([-3.4, 67.83, -65.28], [-1.0, 67.83, -65.28], 'auto');

    // DA4: Arrival Amber Overhead Swing Bar (y = 71.0m, requires slight west directional release onto DA5)
    this.addOverheadBar(
      [-4.8, 71.0, -70.4],
      [-0.8, 71.0, -70.4],
      'auto',
      'Arrival Swing Bar DA4',
      80.0,
    );

    // DA5: Rusted Orange Shipping Container (top = 71.2m)
    this.addShippingContainer(
      [-3.2, 69.8, -75.8],
      [5.0, 2.8, 6.4],
      this.mats.containerOrange,
      'Orange Salvage Container DA5',
      80.0,
    );
    this.addLedgeVisualTrim([-5.5, 71.21, -72.58], [-0.9, 71.21, -72.58], 'auto');

    // Storytelling prop tucked cleanly in back-west corner of DA5: abandoned leather suitcase & crate
    const suitcase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.44), this.mats.rustBrown);
    suitcase.position.set(-5.1, 71.32, -78.1);
    suitcase.rotation.y = 0.42;
    this.root.add(suitcase);

    // DA6: Narrow Salvaged Steel Girder heading East (+X, width 0.46m, flush with DA5 east edge -0.7)
    this.addBlock([1.8, 71.06, -75.8], [5.0, 0.28, 0.46], 'rusted_steel', {
      narrow: true,
      label: 'Arrival Steel Girder DA6',
      matOverride: this.mats.oxidizedSteel,
    });
    this.cables.push(
      { start: new THREE.Vector3(1.8, 71.2, -75.8), end: new THREE.Vector3(1.8, 84.5, -75.8), radius: 0.024 },
    );

    // DA7: Arrival Watch Platform (top = 73.35m, dy = +2.15m ledge mantle from DA6)
    this.addSuspendedDeck(
      [6.6, 73.1, -75.8],
      [4.2, 0.5, 4.0],
      this.mats.scrapPlate,
      84.5,
      'Arrival Watch Deck DA7',
    );
    this.addLedgeVisualTrim([4.48, 73.36, -77.5], [4.48, 73.36, -74.1], 'auto');

    // DA8: Arrival Cyan Precision Bar heading East (+X)
    this.addOverheadBar(
      [10.7, 76.6, -77.3],
      [10.7, 76.6, -74.3],
      'precision',
      'Arrival Precision Bar DA8',
      84.5,
    );

    // PHASE 8.2 FALL-RECOVERY: Lower rusted shipping-container edge beneath DA8 precision jump
    // Allows a skilled player who mistimes DA8 to catch the lower container lip instead of plummeting to THE BOTTOM!
    this.addShippingContainer(
      [10.7, 71.0, -75.8],
      [2.4, 2.2, 2.4],
      this.mats.rustBrown,
      'Lower Arrival Recovery Container REC-DA',
      84.5,
    );
    this.addLedgeVisualTrim([9.48, 72.11, -76.8], [9.48, 72.11, -74.8], 'precision');
    this.addLedgeVisualTrim([11.92, 72.11, -76.8], [11.92, 72.11, -74.8], 'precision');

    // DA9 / DB1: Scrap Fields Entry Deck (top = 76.8m)
    this.addSuspendedDeck(
      [15.8, 76.5, -75.8],
      [5.6, 0.6, 5.2],
      this.mats.dirtyConcrete,
      98.0,
      'Scrap Fields Entry Deck DB1',
      'concrete',
    );
    this.addLedgeVisualTrim([12.98, 76.81, -78.1], [12.98, 76.81, -73.5], 'auto');
    this.addBlock([13.2, 76.83, -75.8], [0.38, 0.06, 5.2], 'hazard', { climbable: false, collider: false });
  }

  // ===========================================================================
  // SECTION B — THE SCRAP FIELDS (y = 76.8m -> 95.0m)
  // Organized vertical shipping container stacks, walkways, bars & optional shortcut
  // ===========================================================================
  private buildSectionB_ScrapFields(): void {
    // Overhead steel trusses supporting Section B
    this.addOverheadTruss([15.8, 98.0, -83.0], [8.0, 1.2, 24.0]);
    this.addOverheadTruss([2.0, 98.0, -90.0], [34.0, 1.2, 6.0]);
    this.addOverheadTruss([-11.8, 102.0, -80.0], [8.0, 1.2, 26.0]);

    // Sector 02-B weathered sign on DB1
    const signDB = createWeatheredSignMesh(
      {
        width: 2.4,
        height: 1.2,
        header: 'REGION 02-B // ELEV +77M',
        title: 'THE SCRAP FIELDS',
        lines: ['MANIFEST: UNKNOWN ORIGIN', 'CONTAINERS STACKED OVER VOID'],
        accent: '#d9783e',
      },
      this.rendererManager,
    );
    signDB.position.set(18.0, 78.2, -74.0);
    signDB.rotation.y = -0.65;
    this.root.add(signDB);
    this.addWorkLight([18.0, 76.8, -77.6], -2.2);

    // DB2: Faded Cream Shipping Container (top = 78.6m, dy = +1.8m jump/mantle from DB1)
    this.addShippingContainer(
      [15.8, 77.2, -83.4],
      [4.2, 2.8, 5.8],
      this.mats.containerCream,
      'Cream Container DB2',
      98.0,
    );
    this.addLedgeVisualTrim([13.9, 78.61, -80.48], [17.7, 78.61, -80.48], 'auto');

    // DB3: Rusted Red Shipping Container — staggered west & higher (top = 81.2m, dy = +2.6m diagonal ledge catch from DB2)
    this.addShippingContainer(
      [14.8, 79.8, -89.8],
      [3.8, 2.8, 5.0],
      this.mats.containerRed,
      'Red Container DB3',
      98.0,
    );
    this.addLedgeVisualTrim([13.1, 81.21, -87.28], [16.5, 81.21, -87.28], 'auto');

    // DB4: Narrow Scrap Steel Walkway heading West (-X, width 0.42m, flush with DB3 west edge 12.9)
    this.addBlock([10.5, 81.06, -90.0], [4.8, 0.28, 0.42], 'rusted_steel', {
      narrow: true,
      label: 'Scrap Walkway DB4',
      matOverride: this.mats.oxidizedSteel,
    });

    // NOTE: DB5 at [5.8, 82.6, -90.0] (size [3.4, 0.36, 3.4], top = 82.78m) is built as an
    // interactive Weight-Reactive Suspended Scrap Platform inside EnvironmentSystem!

    // DB6 -> DB7: Scrap Fields Swing Pair heading West (-X, clear of DB8 underside)
    this.addOverheadBar(
      [1.9, 85.7, -91.8],
      [1.9, 85.7, -88.2],
      'auto',
      'Scrap Fields Bar DB6',
      98.0,
    );
    this.addOverheadBar(
      [-1.9, 87.1, -91.5],
      [-1.9, 87.1, -88.5],
      'precision',
      'Scrap Precision Bar DB7',
      98.0,
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower suspended container lip beneath DB6-DB7 swing gap
    // Reachable during a missed DB7 swing; deliberate ledge catch or landing lets Jian leap back to DB5!
    this.addShippingContainer(
      [0.2, 81.5, -90.0],
      [2.6, 2.2, 2.4],
      this.mats.rustBrown,
      'Lower Recovery Container Lip REC-DB',
      98.0,
    );
    this.addLedgeVisualTrim([-1.12, 82.61, -91.0], [-1.12, 82.61, -89.0], 'auto');
    this.addLedgeVisualTrim([1.52, 82.61, -91.0], [1.52, 82.61, -89.0], 'auto');

    // DB8: Salvaged Steel Sorting Deck (top = 87.25m)
    this.addSuspendedDeck(
      [-6.8, 87.0, -90.0],
      [4.6, 0.5, 4.0],
      this.mats.scrapPlate,
      98.0,
      'Scrap Sorting Deck DB8',
    );
    this.addLedgeVisualTrim([-4.48, 87.26, -91.7], [-4.48, 87.26, -88.3], 'auto');

    // DB9: Oxidized Steel Container Step (top = 89.4m, dy = +2.15m mantle from DB8)
    this.addShippingContainer(
      [-11.8, 88.0, -90.0],
      [3.4, 2.8, 4.0],
      this.mats.oxidizedSteel,
      'Oxidized Container DB9',
      102.0,
    );
    this.addLedgeVisualTrim([-10.08, 89.41, -91.7], [-10.08, 89.41, -88.3], 'auto');

    // DB10: Narrow Catwalk heading South (+Z, width 0.40m, flush with DB9 south edge -88.0)
    this.addBlock([-11.8, 89.26, -85.3], [0.40, 0.28, 5.4], 'rusted_steel', {
      narrow: true,
      label: 'Scrap Catwalk DB10',
      matOverride: this.mats.oxidizedSteel,
    });

    // PHASE 8.2 COMBINATION (replaces repetitive catwalk->flat deck->bar rhythm!):
    // Narrow Catwalk DB10 -> Running Jump into Cyan Precision Bar DB11b -> Amber Launch Bar DB12!
    this.addOverheadBar(
      [-13.4, 92.5, -79.8],
      [-10.2, 92.5, -79.8],
      'precision',
      'Scrap Precision Vault Bar DB11b',
      102.0,
    );

    // DB12: Scrap Exit Amber Bar heading South (+Z)
    this.addOverheadBar(
      [-13.8, 94.8, -75.8],
      [-9.8, 94.8, -75.8],
      'auto',
      'Hanging Yard Entry Bar DB12',
      102.0,
    );

    // DB13 / DC1: Hanging Yard Staging Deck (top = 95.0m)
    this.addSuspendedDeck(
      [-11.8, 94.7, -70.6],
      [6.0, 0.6, 5.8],
      this.mats.dirtyConcrete,
      124.5,
      'Hanging Yard Entry Deck DC1',
      'concrete',
    );
    this.addLedgeVisualTrim([-14.5, 95.01, -73.52], [-9.1, 95.01, -73.52], 'auto');
    this.addBlock([-11.8, 95.03, -73.2], [6.0, 0.06, 0.38], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT B (Fixed Phase 8: From DB2 heading West via two Cyan bars + pads cleanly reaching DB8!)
    this.addOverheadBar(
      [11.4, 81.4, -85.0],
      [11.4, 81.4, -82.0],
      'precision',
      'Scrap Shortcut Bar 1',
      98.0,
    );
    this.addSuspendedDeck(
      [7.0, 82.5, -83.5],
      [2.6, 0.4, 2.6],
      this.mats.containerOrange,
      98.0,
      'Scrap Shortcut Pad 1',
    );
    this.addOverheadBar(
      [2.6, 85.4, -86.2],
      [2.6, 85.4, -83.2],
      'precision',
      'Scrap Shortcut Bar 2',
      98.0,
    );
    this.addSuspendedDeck(
      [-2.2, 86.5, -85.0],
      [2.6, 0.4, 2.6],
      this.mats.containerOrange,
      98.0,
      'Scrap Shortcut Pad 2',
    );
  }

  // ===========================================================================
  // SECTION C — THE HANGING YARD (y = 95.0m -> 116.2m)
  // Major suspended traversal arena: long swing chains, patrol crane cradle, chains
  // ===========================================================================
  private buildSectionC_HangingYard(): void {
    // Sector 02-C sign & work light on DC1
    const signDC = createWeatheredSignMesh(
      {
        width: 2.5,
        height: 1.25,
        header: 'REGION 02-C // ELEV +95M',
        title: 'THE HANGING YARD',
        lines: ['OVERHEAD GANTRY SUSPENSION', 'MIND THE SWING ARCS'],
        accent: '#e5a93c',
      },
      this.rendererManager,
    );
    signDC.position.set(-14.2, 96.4, -68.4);
    signDC.rotation.y = 0.72;
    this.root.add(signDC);
    this.addWorkLight([-14.0, 95.0, -72.8], 0.85);

    // Era-mismatched storytelling prop on DC1 back-south corner: salvaged highway sign
    const highwaySign = createWeatheredSignMesh(
      {
        width: 2.0,
        height: 0.95,
        header: 'INTERSTATE // EXIT 44',
        title: 'NORTHBOUND ONLY',
        lines: ['NEXT SERVICES: 14 MILES'],
        accent: '#59a66b',
      },
      this.rendererManager,
    );
    highwaySign.position.set(-10.2, 95.9, -68.0);
    highwaySign.rotation.set(0.08, -0.35, -0.14);
    this.root.add(highwaySign);

    // PHASE 8.2 DIRECTIONAL SWING CHAIN: Lateral Z-stagger requires controlled midair steering between bars!
    this.addOverheadBar(
      [-6.6, 97.7, -72.6],
      [-6.6, 97.7, -68.6],
      'auto',
      'Hanging Yard Bar DC2-A',
      124.5,
    );
    this.addOverheadBar(
      [-2.6, 99.3, -73.6],
      [-2.6, 99.3, -70.4],
      'precision',
      'Hanging Yard Precision Bar DC2-B',
      124.5,
    );
    this.addOverheadBar(
      [1.4, 100.7, -71.8],
      [1.4, 100.7, -68.0],
      'auto',
      'Hanging Yard Bar DC2-C',
      124.5,
    );

    // DC3: Large Suspended Salvage Barge Platform (top = 100.88m)
    this.addSuspendedDeck(
      [6.6, 100.6, -70.6],
      [5.4, 0.55, 4.8],
      this.mats.scrapPlate,
      124.5,
      'Suspended Salvage Barge DC3',
    );
    this.addLedgeVisualTrim([3.88, 100.89, -72.7], [3.88, 100.89, -68.5], 'auto');
    this.addWorkLight([8.8, 100.88, -68.6], -2.4);

    // NOTE: DC4 Suspended Patrol Transfer Platform ([6.6, 101.2, -75.4] <-> [6.6, 105.0, -81.8])
    // is built inside EnvironmentSystem so Jian rides smoothly up and North to DC5!

    // PHASE 8.2 ALTERNATIVE ROUTE (DC-ALT): High-Wire East Bypass skipping the slow DC4 patrol cradle!
    // Narrow suspended scrap girder -> Precision Bar -> Compact container perch -> Precision leap onto DC5!
    this.addBlock([11.2, 101.0, -73.8], [0.44, 0.28, 4.2], 'rusted_steel', {
      narrow: true,
      label: 'Hanging Yard Bypass Girder DC-ALT1',
      matOverride: this.mats.oxidizedSteel,
    });
    this.cables.push(
      { start: new THREE.Vector3(11.2, 101.14, -75.6), end: new THREE.Vector3(11.2, 124.5, -75.6), radius: 0.022 },
    );
    this.addOverheadBar(
      [9.6, 104.2, -79.2],
      [12.8, 104.2, -79.2],
      'precision',
      'Hanging Yard Bypass Bar DC-ALT2',
      124.5,
    );
    this.addSuspendedDeck(
      [11.2, 104.3, -84.2],
      [2.4, 0.4, 2.4],
      this.mats.containerOrange,
      124.5,
      'Hanging Yard Bypass Perch DC-ALT3',
    );
    this.addLedgeVisualTrim([10.0, 104.51, -82.98], [12.4, 104.51, -82.98], 'precision');

    // DC5: High Suspended Lifting Cradle (top = 105.65m)
    this.addSuspendedDeck(
      [6.6, 105.4, -86.8],
      [4.0, 0.5, 3.6],
      this.mats.mutedYellow,
      124.5,
      'Suspended Lifting Cradle DC5',
    );
    this.addLedgeVisualTrim([4.8, 105.66, -84.98], [8.4, 105.66, -84.98], 'auto');

    // DC6: High 3-Bar Ascending Swing Chain heading West (-X)
    this.addOverheadBar(
      [2.0, 108.4, -88.7],
      [2.0, 108.4, -84.9],
      'auto',
      'Lifting Yard Bar DC6-A',
      124.5,
    );
    this.addOverheadBar(
      [-2.0, 109.7, -88.3],
      [-2.0, 109.7, -85.3],
      'precision',
      'Lifting Precision Bar DC6-B',
      124.5,
    );
    this.addOverheadBar(
      [-5.8, 111.3, -88.3],
      [-5.8, 111.3, -85.3],
      'precision',
      'Lifting Precision Bar DC6-C',
      124.5,
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower hanging salvage bar beneath DC6-B/DC6-C
    this.addOverheadBar(
      [-3.8, 106.2, -88.4],
      [-3.8, 106.2, -85.2],
      'auto',
      'Lower Salvage Recovery Bar REC-DC',
      124.5,
    );

    // DC7: Suspended Steel Crane Basket (top = 111.45m)
    this.addSuspendedDeck(
      [-10.4, 111.2, -86.8],
      [4.0, 0.5, 3.8],
      this.mats.scrapPlate,
      124.5,
      'Suspended Crane Basket DC7',
    );
    this.addLedgeVisualTrim([-8.38, 111.46, -88.5], [-8.38, 111.46, -85.1], 'auto');

    // DC8: High Gap Swing Pair heading North (-Z) into The Wreckage
    this.addOverheadBar(
      [-12.4, 114.2, -91.2],
      [-8.4, 114.2, -91.2],
      'auto',
      'Wreckage Approach Bar DC8-A',
      124.5,
    );
    this.addOverheadBar(
      [-12.0, 116.0, -95.0],
      [-8.8, 116.0, -95.0],
      'precision',
      'Wreckage Precision Bar DC8-B',
      124.5,
    );

    // PHASE 8.2 FALL-RECOVERY: Lower hanging container lip beneath DC8-A/DC8-B high gap
    this.addShippingContainer(
      [-10.4, 109.7, -93.2],
      [2.6, 2.2, 2.4],
      this.mats.rustBrown,
      'Lower Wreckage Recovery Container REC-DC2',
      124.5,
    );
    this.addLedgeVisualTrim([-11.6, 110.81, -91.98], [-9.2, 110.81, -91.98], 'precision');

    // DC9 / DD1: Wreckage Entry Platform (top = 116.2m)
    this.addSuspendedDeck(
      [-10.4, 115.9, -99.8],
      [6.2, 0.6, 5.2],
      this.mats.dirtyConcrete,
      144.0,
      'Wreckage Entry Platform DD1',
      'concrete',
    );
    this.addLedgeVisualTrim([-13.2, 116.21, -97.18], [-7.6, 116.21, -97.18], 'auto');
    this.addBlock([-10.4, 116.23, -97.5], [6.2, 0.06, 0.38], 'hazard', { climbable: false, collider: false });

    // Decorative hanging chains flanking the Hanging Yard chasm (strictly outside all walkways & swing arcs)
    for (const [cx, cz, botY] of [
      [-17.5, -76.0, 88.0],
      [-18.2, -82.5, 92.0],
      [14.5, -76.5, 91.0],
      [15.2, -84.0, 96.0],
      [0.0, -78.5, 94.0],
    ]) {
      this.chains.push({
        start: new THREE.Vector3(cx, botY, cz),
        end: new THREE.Vector3(cx, 124.5, cz),
        radius: 0.055,
      });
    }
  }

  // ===========================================================================
  // SECTION D — THE WRECKAGE (y = 116.2m -> 135.8m)
  // Salvaged bus hull, overturned haul-truck bed, broken turbine housing, shortcut
  // ===========================================================================
  private buildSectionD_Wreckage(): void {
    // Overhead steel trusses supporting Section D
    this.addOverheadTruss([0.0, 144.0, -99.8], [34.0, 1.4, 6.0]);
    this.addOverheadTruss([4.0, 144.0, -88.0], [26.0, 1.4, 14.0]);

    // Sector 02-D sign on DD1
    const signDD = createWeatheredSignMesh(
      {
        width: 2.5,
        height: 1.25,
        header: 'REGION 02-D // ELEV +116M',
        title: 'THE WRECKAGE',
        lines: ['HEAVY VEHICLE & TURBINE SCRAP', 'PRECISION CATCHES AHEAD'],
        accent: '#d9783e',
      },
      this.rendererManager,
    );
    signDD.position.set(-12.8, 117.6, -101.8);
    signDD.rotation.y = 0.55;
    this.root.add(signDD);
    this.addWorkLight([-12.8, 116.2, -97.8], 0.9);

    // DD2: Abandoned Salvaged Bus Hull (Walkable flat roof at y = 117.6m, dy = +1.4m from DD1)
    this.buildSalvagedBusHull([-2.2, 116.4, -99.8], 144.0);
    this.addLedgeVisualTrim([-6.02, 117.61, -101.0], [-6.02, 117.61, -98.6], 'auto');

    // DD3: Broken Frame Narrow Girder heading East (+X, width 0.38m, flush with DD2 east edge 1.6)
    this.addBlock([4.0, 117.46, -99.8], [4.8, 0.28, 0.38], 'rusted_steel', {
      narrow: true,
      label: 'Wreckage Frame Girder DD3',
      matOverride: this.mats.oxidizedSteel,
    });

    // DD4: Overturned Industrial Haul-Truck Bed (top = 119.75m, dy = +2.15m mantle from DD3)
    this.buildHaulTruckWreck([9.2, 118.8, -99.8], 144.0);
    this.addLedgeVisualTrim([6.78, 119.76, -101.6], [6.78, 119.76, -98.0], 'auto');

    // DD5: Wreckage Precision Bar 1 heading South (+Z)
    this.addOverheadBar(
      [7.7, 123.1, -95.5],
      [10.7, 123.1, -95.5],
      'precision',
      'Wreckage Precision Bar DD5',
      144.0,
    );

    // DD6: Broken Industrial Turbine Housing with flat steel maintenance deck on top (top = 123.25m)
    this.buildBrokenTurbine([9.2, 123.0, -90.8], 144.0);
    this.addLedgeVisualTrim([7.2, 123.26, -93.22], [11.2, 123.26, -93.22], 'auto');

    // NOTE: DD7 at [9.2, 125.0, -85.2] (size [2.6, 0.3, 4.4], top = 125.15m) is built as an
    // interactive Weight-Reactive Broken Truss Bridge inside EnvironmentSystem!

    // DD8: Wreckage Twin Swing Bars heading West (-X)
    this.addOverheadBar(
      [5.6, 128.2, -86.6],
      [5.6, 128.2, -83.8],
      'precision',
      'Wreckage Precision Bar DD8-A',
      144.0,
    );
    this.addOverheadBar(
      [1.8, 129.6, -87.0],
      [1.8, 129.6, -83.4],
      'auto',
      'Wreckage Swing Bar DD8-B',
      144.0,
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Precision lower catch bar beneath DD8-A/DD8-B
    this.addOverheadBar(
      [3.7, 124.5, -86.6],
      [3.7, 124.5, -83.8],
      'precision',
      'Lower Wreckage Recovery Bar REC-DD',
      144.0,
    );

    // DD9: Suspended Broken Crane Cab Deck (top = 129.75m)
    this.addSuspendedDeck(
      [-2.8, 129.5, -85.2],
      [4.4, 0.5, 4.0],
      this.mats.mutedYellow,
      144.0,
      'Broken Crane Cab Deck DD9',
    );
    this.addLedgeVisualTrim([-0.58, 129.76, -86.9], [-0.58, 129.76, -83.5], 'auto');
    this.addWorkLight([-4.5, 129.75, -83.6], 2.2);

    // DD10: Narrow Broken Frame Beam heading North (-Z, width 0.36m, flush with DD9 north edge -87.2)
    this.addBlock([-2.8, 129.62, -89.9], [0.36, 0.26, 5.4], 'rusted_steel', {
      narrow: true,
      label: 'Wreckage Spine Beam DD10',
      matOverride: this.mats.oxidizedSteel,
    });

    // DD11: Salvaged Excavator Boom Ledge (top = 132.0m, dy = +2.25m mantle from DD10)
    this.addSuspendedDeck(
      [-2.8, 131.75, -95.4],
      [3.4, 0.5, 3.2],
      this.mats.containerOrange,
      144.0,
      'Excavator Boom Ledge DD11',
    );
    this.addLedgeVisualTrim([-4.3, 132.01, -93.78], [-1.3, 132.01, -93.78], 'auto');

    // DD12: Wreckage Vault Precision Bar heading North (-Z) to Section E (clear of DE1 underside)
    this.addOverheadBar(
      [-4.4, 135.4, -99.2],
      [-1.2, 135.4, -99.2],
      'precision',
      'Last Deposit Vault Bar DD12',
      165.0,
    );

    // DD13 / DE1: Last Deposit Staging Deck (top = 135.8m)
    this.addSuspendedDeck(
      [-2.8, 135.5, -104.2],
      [6.4, 0.6, 5.4],
      this.mats.dirtyConcrete,
      165.0,
      'Last Deposit Staging Deck DE1',
      'concrete',
    );
    this.addLedgeVisualTrim([-5.8, 135.81, -101.48], [0.2, 135.81, -101.48], 'auto');
    this.addBlock([-2.8, 135.83, -101.8], [6.4, 0.06, 0.38], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT D (Phase 8.1: Bar 2 rotated along Z at x=-7.6, 2.6m west of DD9 so it never sits under DD9!)
    this.addBlock([-5.8, 120.8, -96.2], [2.2, 0.35, 2.2], 'rusted_steel', {
      catchKind: 'precision',
      label: 'Wreckage Shortcut Pad 1',
      matOverride: this.mats.rustBrown,
    });
    this.addOverheadBar(
      [-7.2, 124.2, -92.6],
      [-4.4, 124.2, -92.6],
      'precision',
      'Wreckage Shortcut Bar 1',
      144.0,
    );
    this.addBlock([-5.8, 124.6, -88.8], [2.4, 0.35, 2.4], 'rusted_steel', {
      catchKind: 'precision',
      label: 'Wreckage Shortcut Pad 2',
      matOverride: this.mats.rustBrown,
    });
    this.addOverheadBar(
      [-7.6, 129.4, -86.6],
      [-7.6, 129.4, -83.8],
      'precision',
      'Wreckage Shortcut Bar 2',
      144.0,
    );
  }

  private buildSalvagedBusHull(pos: [number, number, number], ceilingY: number): void {
    // Walkable roof & bus body block (size [7.6, 2.4, 2.8], top at pos.y + 1.2)
    this.addBlock(pos, [7.6, 2.4, 2.8], 'rusted_steel', {
      label: 'Salvaged Bus Roof DD2',
      matOverride: this.mats.containerCream,
    });

    // Weathered industrial red belt stripe along both sides (non-colliding visual detail)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(7.66, 0.42, 2.86), this.mats.containerRed);
    stripe.position.set(pos[0], pos[1] - 0.15, pos[2]);
    this.root.add(stripe);

    // Dark recessed window band on both sides
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.72, 2.88), this.mats.windowDark);
    winBand.position.set(pos[0] - 0.1, pos[1] + 0.45, pos[2]);
    this.root.add(winBand);

    // Four rubber tires beneath the bus chassis
    for (const wx of [-2.4, 2.3]) {
      for (const wz of [-1.25, 1.25]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.55, 0.32, 12),
          this.mats.rubberTire,
        );
        wheel.rotation.x = Math.PI * 0.5;
        wheel.position.set(pos[0] + wx, pos[1] - 1.35, pos[2] + wz);
        this.root.add(wheel);
      }
    }

    // Steel cradle girders supporting the bus underneath + outer suspension chains
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.3, 3.2), this.mats.oxidizedSteel);
    cradle.position.set(pos[0], pos[1] - 1.85, pos[2]);
    this.root.add(cradle);
    for (const [ox, oz] of [
      [-3.9, -1.52],
      [3.9, -1.52],
      [3.9, 1.52],
      [-3.9, 1.52],
    ]) {
      this.chains.push({
        start: new THREE.Vector3(pos[0] + ox, pos[1] - 1.85, pos[2] + oz),
        end: new THREE.Vector3(pos[0] + ox, ceilingY, pos[2] + oz),
        radius: 0.045,
      });
    }
  }

  private buildHaulTruckWreck(pos: [number, number, number], ceilingY: number): void {
    // Main flat walkable overturned dump-bed (size [4.8, 1.9, 4.2], top = pos.y + 0.95)
    this.addBlock(pos, [4.8, 1.9, 4.2], 'rusted_steel', {
      label: 'Overturned Haul-Truck DD4',
      matOverride: this.mats.mutedYellow,
    });

    // Huge industrial rubber tires & axle underneath
    for (const wx of [-1.6, 1.6]) {
      for (const wz of [-1.85, 1.85]) {
        const tire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 0.95, 0.58, 14),
          this.mats.rubberTire,
        );
        tire.rotation.x = Math.PI * 0.5;
        tire.position.set(pos[0] + wx, pos[1] - 1.25, pos[2] + wz);
        this.root.add(tire);
      }
    }

    // Suspension chains outside perimeter
    for (const [ox, oz] of [
      [-2.5, -2.2],
      [2.5, -2.2],
      [2.5, 2.2],
      [-2.5, 2.2],
    ]) {
      this.chains.push({
        start: new THREE.Vector3(pos[0] + ox, pos[1] + 0.8, pos[2] + oz),
        end: new THREE.Vector3(pos[0] + ox, ceilingY, pos[2] + oz),
        radius: 0.045,
      });
    }
  }

  private buildBrokenTurbine(pos: [number, number, number], ceilingY: number): void {
    // Walkable steel maintenance catwalk bolted across top of broken turbine drum (top = pos.y + 0.25)
    this.addSuspendedDeck(
      pos,
      [4.4, 0.5, 4.8],
      this.mats.scrapPlate,
      ceilingY,
      'Broken Turbine Deck DD6',
    );

    // Massive rusted cylindrical turbine drum beneath the maintenance deck
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.1, 4.4, 16),
      this.mats.rustBrown,
    );
    drum.rotation.x = Math.PI * 0.5;
    drum.position.set(pos[0], pos[1] - 2.35, pos[2]);
    drum.castShadow = true;
    this.root.add(drum);

    // Ribbed steel flange rings around the turbine drum
    for (const fz of [-1.6, 0, 1.6]) {
      const flange = new THREE.Mesh(
        new THREE.CylinderGeometry(2.35, 2.35, 0.26, 16),
        this.mats.oxidizedSteel,
      );
      flange.rotation.x = Math.PI * 0.5;
      flange.position.set(pos[0], pos[1] - 2.35, pos[2] + fz);
      this.root.add(flange);
    }
  }

  // ===========================================================================
  // SECTION E — THE LAST DEPOSIT (y = 135.8m -> 156.5m)
  // Concluding ascent combining jumps, swings, precision catches, ledge mantling,
  // and ending at the Apex Overlook with a dramatic reveal of THE MACHINE above.
  // ===========================================================================
  private buildSectionE_LastDeposit(): void {
    // Sector 02-E sign & era-mismatched vintage streetlamp on DE1
    const signDE = createWeatheredSignMesh(
      {
        width: 2.5,
        height: 1.25,
        header: 'REGION 02-E // ELEV +136M',
        title: 'THE LAST DEPOSIT',
        lines: ['UPPER JUNKYARD BOUNDARY', 'APPROACHING INDUSTRIAL CORE'],
        accent: '#f2b84b',
      },
      this.rendererManager,
    );
    signDE.position.set(-5.4, 137.2, -106.2);
    signDE.rotation.y = 0.62;
    this.root.add(signDE);

    // Era-mismatched old wrought-iron streetlamp bolted to DE1 east corner
    const lampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.09, 3.4, 8),
      this.mats.oxidizedSteel,
    );
    lampPost.position.set(-0.2, 137.5, -106.2);
    this.root.add(lampPost);
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.44, 0.32),
      this.sharedMats.workLightEmissive,
    );
    lantern.position.set(-0.2, 139.35, -106.2);
    this.root.add(lantern);

    // DE2: Suspended Faded Cream Shipping Container (top = 137.7m, dy = +1.9m jump/mantle)
    this.addShippingContainer(
      [-2.8, 136.4, -111.6],
      [4.0, 2.6, 5.0],
      this.mats.containerCream,
      'Last Deposit Container DE2',
      165.0,
    );
    this.addLedgeVisualTrim([-4.6, 137.71, -109.08], [-1.0, 137.71, -109.08], 'auto');

    // DE3: Final 3-Bar Mixed Overhead Swing Gauntlet heading North (-Z)
    this.addOverheadBar(
      [-4.8, 140.5, -116.2],
      [-0.8, 140.5, -116.2],
      'auto',
      'Last Deposit Bar DE3-A',
      165.0,
    );
    this.addOverheadBar(
      [-4.4, 141.9, -120.0],
      [-1.2, 141.9, -120.0],
      'precision',
      'Last Deposit Precision Bar DE3-B',
      165.0,
    );
    this.addOverheadBar(
      [-4.8, 143.7, -123.8],
      [-0.8, 143.7, -123.8],
      'auto',
      'Last Deposit Bar DE3-C',
      165.0,
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower suspended scrap plate beneath DE3-B/DE3-C
    this.addSuspendedDeck(
      [-2.8, 137.4, -120.0],
      [2.6, 0.4, 2.4],
      this.mats.rustBrown,
      165.0,
      'Lower Deposit Recovery Plate REC-DE',
    );
    this.addLedgeVisualTrim([-4.0, 137.61, -118.78], [-1.6, 137.61, -118.78], 'auto');

    // DE4: Suspended Salvage Crane Deck (top = 143.85m)
    this.addSuspendedDeck(
      [-2.8, 143.6, -128.4],
      [4.8, 0.5, 4.4],
      this.mats.scrapPlate,
      165.0,
      'Salvage Crane Deck DE4',
    );
    this.addLedgeVisualTrim([-4.9, 143.86, -126.18], [-0.7, 143.86, -126.18], 'auto');

    // PHASE 8.2 ALTERNATIVE ROUTE (DE-ALT): West Scrap-Dive Express from DE4 -> DE7-D!
    // Bypasses DE5/DE6/DE7-A/B/C via compact salvage perches & precision cyan bar over the west void
    this.addSuspendedDeck(
      [-7.8, 145.6, -128.4],
      [2.2, 0.4, 2.2],
      this.mats.containerOrange,
      165.0,
      'Deposit Shortcut Perch DE-ALT1',
    );
    this.addLedgeVisualTrim([-6.68, 145.81, -129.3], [-6.68, 145.81, -127.5], 'precision');
    this.addOverheadBar(
      [-9.3, 149.1, -131.8],
      [-6.3, 149.1, -131.8],
      'precision',
      'Deposit Shortcut Bar DE-ALT2',
      165.0,
    );
    this.addSuspendedDeck(
      [-9.6, 150.7, -134.8],
      [2.2, 0.4, 2.2],
      this.mats.containerOrange,
      165.0,
      'Deposit Shortcut Perch DE-ALT3',
    );
    this.addLedgeVisualTrim([-10.6, 150.91, -133.68], [-8.6, 150.91, -133.68], 'precision');

    // DE5: High-Altitude Narrow Steel Sky-Beam heading East (+X, width 0.36m, flush with DE4 east edge -0.4)
    this.addBlock([2.1, 143.71, -128.4], [5.0, 0.28, 0.36], 'rusted_steel', {
      narrow: true,
      label: 'Last Deposit Sky-Beam DE5',
      matOverride: this.mats.oxidizedSteel,
    });

    // NOTE: DE6 at [7.4, 145.8, -128.4] (size [3.8, 0.4, 3.8], top = 146.0m) is built as an
    // interactive Weight-Reactive Final Salvage Pad inside EnvironmentSystem!

    // DE7-A: High Ledge Platform heading North (-Z, top = 148.35m, dy = +2.35m manual ledge mantle!)
    this.addSuspendedDeck(
      [7.4, 148.1, -133.4],
      [3.2, 0.5, 3.2],
      this.mats.containerRed,
      165.0,
      'Deposit Upper Ledge DE7-A',
    );
    this.addLedgeVisualTrim([6.0, 148.36, -131.78], [8.8, 148.36, -131.78], 'auto');

    // DE7-B -> DE7-C: Final Precision-to-Amber Launch Pair heading West (-X)
    this.addOverheadBar(
      [3.3, 151.1, -135.0],
      [3.3, 151.1, -131.8],
      'precision',
      'Apex Precision Bar DE7-B',
      165.0,
    );
    this.addOverheadBar(
      [-0.5, 152.9, -135.4],
      [-0.5, 152.9, -131.4],
      'auto',
      'Apex Launch Bar DE7-C',
      165.0,
    );

    // DE7-D: Suspended Stepped Landing (top = 153.05m)
    this.addSuspendedDeck(
      [-5.2, 152.8, -133.4],
      [3.8, 0.5, 3.6],
      this.mats.scrapPlate,
      165.0,
      'Apex Approach Deck DE7-D',
    );
    this.addLedgeVisualTrim([-3.28, 153.06, -134.9], [-3.28, 153.06, -131.9], 'auto');

    // DE7-E: Final Manual Ledge-Mantle Step (top = 155.35m, dy = +2.3m from DE7-D)
    // Supported cleanly by cantilevered steel girders bolted to DE8 (zero chains in Apex camera sightline!)
    this.addBlock([-2.8, 155.1, -137.8], [4.6, 0.5, 3.2], 'concrete', {
      label: 'Apex Final Ledge DE7-E',
      matOverride: this.mats.dirtyConcrete,
    });
    for (const gx of [-4.6, -1.0]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 4.4), this.mats.oxidizedSteel);
      girder.position.set(gx, 154.68, -139.2);
      this.root.add(girder);
    }
    this.addLedgeVisualTrim([-4.9, 155.36, -136.18], [-0.7, 155.36, -136.18], 'auto');

    // DE8: THE LAST DEPOSIT — APEX OVERLOOK & REGION 02->03 TRANSITION (top = 156.5m)
    this.addSuspendedDeck(
      [-2.8, 156.1, -143.6],
      [9.0, 0.8, 7.6],
      this.mats.dirtyConcrete,
      165.0,
      'The Last Deposit Apex Overlook',
      'concrete',
    );
    this.addLedgeVisualTrim([-7.0, 156.51, -139.78], [1.4, 156.51, -139.78], 'auto');
    this.addBlock([-2.8, 156.53, -140.1], [9.0, 0.06, 0.44], 'hazard', { climbable: false, collider: false });

    // Glowing Amber Apex Beacon at [-2.8, 156.5, -146.4]
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.55, 12),
      this.mats.oxidizedSteel,
    );
    pedestal.position.set(-2.8, 156.78, -146.4);
    this.root.add(pedestal);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.30, 1.05, 14),
      this.sharedMats.beaconEmissive,
    );
    beacon.position.set(-2.8, 157.55, -146.4);
    this.root.add(beacon);
    this.apexBeaconMesh = beacon;

    // Transition Archway framing THE MACHINE rising in the mist directly North
    this.addBlock([-6.6, 159.0, -147.0], [0.5, 5.0, 0.5], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.oxidizedSteel,
    });
    this.addBlock([1.0, 159.0, -147.0], [0.5, 5.0, 0.5], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.oxidizedSteel,
    });
    this.addBlock([-2.8, 161.75, -147.0], [8.2, 0.55, 0.6], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.mutedYellow,
    });

    const apexSign = createWeatheredSignMesh(
      {
        width: 3.8,
        height: 1.55,
        header: 'REGION 02 COMPLETE // ELEV +157M',
        title: 'THE LAST DEPOSIT',
        lines: [
          'END OF THE DISCARDED — SUSPENDED JUNKYARD',
          'NEXT REGION ABOVE: THE MACHINE',
          'THE STACK RISES INTO THE ENGINE CORE.',
        ],
        accent: '#ff9642',
      },
      this.rendererManager,
    );
    apexSign.position.set(-2.8, 160.8, -146.65);
    this.root.add(apexSign);

    this.addWorkLight([-6.4, 156.5, -141.2], 0.65);
    this.addWorkLight([0.8, 156.5, -141.2], -0.65);
  }

  // ===========================================================================
  // DISTANT JUNKYARD VISTA (Surreal suspended scale, strictly outside play corridor)
  // ===========================================================================
  private buildDistantJunkyardVista(): void {
    const vistaGroup = new THREE.Group();
    vistaGroup.name = 'THE_DISCARDED_DISTANT_VISTA';

    // Distant suspended containers, broken bridge spans, and architectural fragments
    // All positioned cleanly outside |x| > 24m so zero interference with play routes or camera!
    const distantContainers: Array<{
      pos: [number, number, number];
      size: [number, number, number];
      rot: [number, number, number];
      mat: THREE.MeshStandardMaterial;
      ceilY: number;
    }> = [
      { pos: [-28, 76, -84], size: [4.5, 2.9, 9.5], rot: [0.06, 0.32, -0.09], mat: this.mats.containerRed, ceilY: 124.5 },
      { pos: [29, 84, -88], size: [4.5, 2.9, 9.5], rot: [-0.08, -0.25, 0.07], mat: this.mats.containerOrange, ceilY: 124.5 },
      { pos: [-34, 102, -96], size: [5.0, 3.0, 10.5], rot: [0.04, 0.18, 0.12], mat: this.mats.containerCream, ceilY: 165.0 },
      { pos: [30, 110, -104], size: [4.8, 3.0, 9.8], rot: [-0.05, -0.4, -0.08], mat: this.mats.containerRed, ceilY: 165.0 },
      { pos: [-26, 134, -124], size: [5.2, 3.2, 11.0], rot: [0.1, 0.28, -0.06], mat: this.mats.containerOrange, ceilY: 165.0 },
      { pos: [28, 142, -132], size: [5.0, 3.0, 10.0], rot: [-0.07, -0.22, 0.11], mat: this.mats.containerCream, ceilY: 165.0 },
    ];

    for (const c of distantContainers) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...c.size), c.mat);
      m.position.set(...c.pos);
      m.rotation.set(...c.rot);
      vistaGroup.add(m);
      this.chains.push(
        {
          start: new THREE.Vector3(c.pos[0], c.pos[1] + c.size[1] * 0.5, c.pos[2] - 2.8),
          end: new THREE.Vector3(c.pos[0], c.ceilY, c.pos[2] - 2.8),
          radius: 0.055,
        },
        {
          start: new THREE.Vector3(c.pos[0], c.pos[1] + c.size[1] * 0.5, c.pos[2] + 2.8),
          end: new THREE.Vector3(c.pos[0], c.ceilY, c.pos[2] + 2.8),
          radius: 0.055,
        },
      );
    }

    // Surreal suspended concrete architectural arch fragment hanging impossibly on the West flank
    const archGroup = new THREE.Group();
    archGroup.position.set(-34, 118, -78);
    archGroup.rotation.set(0.05, 0.45, -0.08);
    const colL = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12, 1.8), this.mats.dirtyConcrete);
    colL.position.set(-3.6, 0, 0);
    const colR = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12, 1.8), this.mats.dirtyConcrete);
    colR.position.set(3.6, 0, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.2, 2.2), this.mats.dirtyConcrete);
    lintel.position.set(0, 6.2, 0);
    archGroup.add(colL, colR, lintel);
    vistaGroup.add(archGroup);

    // Broken lattice crane boom jutting out of the East scrap mass
    const brokenBoom = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 1.6), this.mats.mutedYellow);
    brokenBoom.position.set(38, 126, -90);
    brokenBoom.rotation.set(0, -0.35, 0.24);
    vistaGroup.add(brokenBoom);

    this.root.add(vistaGroup);
  }

  // ===========================================================================
  // MONUMENTAL VISUAL REVEAL: THE MACHINE (Silhouette / Landmark Only, NOT Playable)
  // Towering directly above THE LAST DEPOSIT (z = -176..-220, y = 165m -> 350m)
  // ===========================================================================
  private buildTheMachineReveal(): void {
    const machineGroup = new THREE.Group();
    machineGroup.name = 'THE_MACHINE_DISTANT_REVEAL';

    // Colossal vertical industrial monoliths & boiler housings rising into the upper sky
    const monoliths: Array<[[number, number, number], [number, number, number]]> = [
      [[-3, 215, -196], [46, 108, 28]],
      [[-36, 232, -206], [24, 138, 24]],
      [[30, 240, -204], [26, 146, 24]],
      [[-3, 302, -214], [38, 118, 26]],
      // Massive diagonal buttresses anchoring the engine core
      [[-24, 174, -184], [6, 36, 6]],
      [[18, 174, -184], [6, 36, 6]],
    ];
    for (const [p, s] of monoliths) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), this.mats.machineDark);
      m.position.set(p[0], p[1], p[2]);
      machineGroup.add(m);
    }

    // Colossal industrial flywheel / gear silhouettes slowly rotating high in the haze
    const gearSpecs: Array<{ pos: [number, number, number]; radius: number; teeth: number }> = [
      { pos: [-15, 186, -176], radius: 12.0, teeth: 12 },
      { pos: [11, 198, -177], radius: 14.5, teeth: 14 },
      { pos: [-2, 228, -184], radius: 17.5, teeth: 16 },
    ];
    for (const g of gearSpecs) {
      const gearRoot = new THREE.Group();
      gearRoot.position.set(...g.pos);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(g.radius, 1.5, 8, 24),
        this.mats.oxidizedSteel,
      );
      gearRoot.add(ring);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(g.radius * 0.28, g.radius * 0.28, 3.0, 12),
        this.mats.rustBrown,
      );
      hub.rotation.x = Math.PI * 0.5;
      gearRoot.add(hub);

      // 4 structural spokes + outer gear teeth
      for (let s = 0; s < 4; s++) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(g.radius * 1.9, 1.4, 1.4),
          this.mats.machineDark,
        );
        spoke.rotation.z = (s * Math.PI) / 4;
        gearRoot.add(spoke);
      }
      for (let t = 0; t < g.teeth; t++) {
        const ang = (t / g.teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.0, 2.2), this.mats.oxidizedSteel);
        tooth.position.set(Math.cos(ang) * (g.radius + 1.6), Math.sin(ang) * (g.radius + 1.6), 0);
        tooth.rotation.z = ang + Math.PI * 0.5;
        gearRoot.add(tooth);
      }

      machineGroup.add(gearRoot);
      this.machineGears.push(gearRoot);
    }

    // Warm industrial furnace / aviation warning glow slits high on THE MACHINE
    for (const [gx, gy, gz, gw, gh] of [
      [-15, 186, -174, 3.8, 0.9],
      [11, 198, -175, 4.4, 0.9],
      [-3, 218, -180, 8.5, 1.1],
      [-32, 255, -193, 2.4, 2.4],
      [28, 262, -191, 2.4, 2.4],
    ]) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 0.6), this.mats.machineGlow);
      slit.position.set(gx, gy, gz);
      machineGroup.add(slit);
    }

    this.root.add(machineGroup);
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.steelStruts, this.mats.oxidizedSteel, 6, false);
    this.buildInstancedCylinders(this.rustStruts, this.mats.rustBrown, 6, false);
    this.buildInstancedCylinders(this.chains, this.mats.oxidizedSteel, 6, false);
    this.buildInstancedCylinders(this.cables, this.sharedMats.darkSteel, 5, false);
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
