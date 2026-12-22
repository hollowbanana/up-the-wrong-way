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

export interface TheTopAnimatedPart {
  object: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  mode: 'spin' | 'sway' | 'bob';
  baseVal: number;
  amp: number;
  speed: number;
  phase: number;
}

interface TheTopMaterials {
  sanctumStone: THREE.MeshStandardMaterial;
  sanctumStoneDark: THREE.MeshStandardMaterial;
  sanctumStonePale: THREE.MeshStandardMaterial;
  tarnishedBronze: THREE.MeshStandardMaterial;
  darkBronze: THREE.MeshStandardMaterial;
  goldCrownEmissive: THREE.MeshStandardMaterial;
  softLampEmissive: THREE.MeshStandardMaterial;
  cloudLayer: THREE.MeshStandardMaterial;
  cloudPuff: THREE.MeshStandardMaterial;
  paleBanner: THREE.MeshStandardMaterial;
  reminiscenceWood: THREE.MeshStandardMaterial;
  reminiscenceSteel: THREE.MeshStandardMaterial;
}

/**
 * Phase 6: THE TOP — Sixth and Final Major World Region of UP THE WRONG WAY (y = 552.6m -> 686.0m).
 *
 * Continues seamlessly north from ABOVE EVERYTHING's Last Horizon Overlook
 * (AEE19 at [-3.4, 552.1, -714.8], top = 552.6m, north edge z = -720.1).
 *
 * Five interconnected sections:
 *   Section A — THE THRESHOLD        (y = 553.4m -> 582.8m)
 *   Section B — THE FORGOTTEN SUMMIT (y = 582.8m -> 616.5m)
 *   Section C — THE IMPOSSIBLE ASCENT(y = 616.5m -> 662.0m)
 *   Section D — THE QUIET PLACE      (y = 662.0m -> 671.0m)
 *   Section E — THE TOP              (y = 671.0m -> 686.0m, playable overlook y = 675.0m)
 */
export class TheTopBuilder {
  public readonly root = new THREE.Group();
  public readonly overlookPos = new THREE.Vector3(-3.4, 675.0, -876.0);
  public readonly apexCrownY = 686.0;
  public apexGlowMat!: THREE.MeshStandardMaterial;
  public readonly animatedParts: TheTopAnimatedPart[] = [];

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly sharedMats: BottomMaterials;
  private readonly texLoader = new THREE.TextureLoader();
  private mats!: TheTopMaterials;

  private catchIdCounter = 0;
  private readonly bronzeStruts: CylinderInstance[] = [];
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
    this.root.name = 'THE_TOP_WORLD';
  }

  build(): void {
    this.initMaterials();
    this.buildStratosphereClouds();
    this.buildSectionA_TheThreshold();
    this.buildSectionB_TheForgottenSummit();
    this.buildSectionC_TheImpossibleAscent();
    this.buildSectionD_TheQuietPlace();
    this.buildSectionE_TheTop();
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
    const stoneTex = this.loadTileTexture('assets/textures/top_sanctum_stone_albedo.jpg', 1, 1);
    const bronzeTex = this.loadTileTexture('assets/textures/top_bronze_metal_albedo.jpg', 1, 1);

    this.mats = {
      sanctumStone: new THREE.MeshStandardMaterial({
        map: stoneTex,
        color: '#dfd8cc',
        roughness: 0.86,
        metalness: 0.04,
      }),
      sanctumStoneDark: new THREE.MeshStandardMaterial({
        map: stoneTex,
        color: '#8f8b84',
        roughness: 0.9,
        metalness: 0.06,
      }),
      sanctumStonePale: new THREE.MeshStandardMaterial({
        map: stoneTex,
        color: '#f0ebe0',
        roughness: 0.82,
        metalness: 0.03,
      }),
      tarnishedBronze: new THREE.MeshStandardMaterial({
        map: bronzeTex,
        color: '#b49463',
        roughness: 0.54,
        metalness: 0.68,
      }),
      darkBronze: new THREE.MeshStandardMaterial({
        map: bronzeTex,
        color: '#5a4e40',
        roughness: 0.66,
        metalness: 0.62,
      }),
      goldCrownEmissive: new THREE.MeshStandardMaterial({
        color: '#fff7e4',
        emissive: '#f5cc7a',
        emissiveIntensity: 1.65,
        roughness: 0.2,
        metalness: 0.15,
      }),
      softLampEmissive: new THREE.MeshStandardMaterial({
        color: '#fff3d6',
        emissive: '#e8b96a',
        emissiveIntensity: 1.4,
        roughness: 0.25,
      }),
      cloudLayer: new THREE.MeshStandardMaterial({
        color: '#f0e6d6',
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      cloudPuff: new THREE.MeshStandardMaterial({
        color: '#f6efe2',
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
      paleBanner: new THREE.MeshStandardMaterial({
        color: '#e8e0cf',
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
      reminiscenceWood: new THREE.MeshStandardMaterial({
        color: '#8a6b4d',
        roughness: 0.88,
        metalness: 0.02,
      }),
      reminiscenceSteel: new THREE.MeshStandardMaterial({
        color: '#6b655f',
        roughness: 0.65,
        metalness: 0.6,
      }),
    };

    this.apexGlowMat = this.mats.goldCrownEmissive;

    for (const m of Object.values(this.mats)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  // ===========================================================================
  // UPPER STRATOSPHERE CLOUD SEA (Below THE TOP, framing the vast altitude)
  // ===========================================================================
  private buildStratosphereClouds(): void {
    const sheets: Array<{ y: number; z: number; rx: number; rz: number; op: number }> = [
      { y: 558, z: -780, rx: 680, rz: 680, op: 0.11 },
      { y: 604, z: -820, rx: 720, rz: 720, op: 0.09 },
      { y: 652, z: -855, rx: 760, rz: 760, op: 0.13 },
    ];
    for (const s of sheets) {
      const mat = this.mats.cloudLayer.clone();
      mat.opacity = s.op;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(s.rx, s.rz), mat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(-3.4, s.y, s.z);
      this.root.add(plane);
    }

    const puffGeo = new THREE.DodecahedronGeometry(1, 1);
    const puffs: Array<[number, number, number, number, number, number]> = [
      [-62, 572, -748, 48, 7, 34],
      [56, 578, -762, 52, 7.5, 36],
      [-74, 612, -792, 56, 8, 38],
      [68, 620, -808, 54, 8, 38],
      [-66, 656, -844, 62, 7.5, 42],
      [62, 658, -856, 64, 7.5, 42],
      [-58, 666, -892, 58, 6.5, 38],
      [54, 667, -896, 58, 6.5, 38],
    ];
    for (const [cx, cy, cz, sx, sy, sz] of puffs) {
      const puff = new THREE.Mesh(puffGeo, this.mats.cloudPuff);
      puff.position.set(cx, cy, cz);
      puff.scale.set(sx, sy, sz);
      this.root.add(puff);
    }
  }

  // ===========================================================================
  // GEOMETRY HELPERS
  // ===========================================================================
  private addPlatformBox(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    surface: SurfaceType,
    mat: THREE.MeshStandardMaterial,
    options?: {
      narrow?: boolean;
      withPedestalColumn?: number;
      withBronzeTrim?: boolean;
      withTrimLedge?: 'north' | 'south' | 'east' | 'west';
      trimKind?: CatchKind;
    },
  ): void {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
    mesh.position.set(...pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    this.physics.createStaticBox(
      { x: pos[0], y: pos[1], z: pos[2] },
      { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      { surface, climbable: true, narrow: options?.narrow, label },
    );

    const topY = pos[1] + size[1] * 0.5;
    if (options?.withTrimLedge) {
      const hw = size[0] * 0.5;
      const hd = size[2] * 0.5;
      const kind = options.trimKind ?? 'auto';
      if (options.withTrimLedge === 'south') {
        this.addLedgeVisualTrim(
          [pos[0] - hw * 0.88, topY + 0.01, pos[2] + hd + 0.02],
          [pos[0] + hw * 0.88, topY + 0.01, pos[2] + hd + 0.02],
          kind,
        );
      } else if (options.withTrimLedge === 'north') {
        this.addLedgeVisualTrim(
          [pos[0] - hw * 0.88, topY + 0.01, pos[2] - hd - 0.02],
          [pos[0] + hw * 0.88, topY + 0.01, pos[2] - hd - 0.02],
          kind,
        );
      } else if (options.withTrimLedge === 'west') {
        this.addLedgeVisualTrim(
          [pos[0] - hw - 0.02, topY + 0.01, pos[2] - hd * 0.88],
          [pos[0] - hw - 0.02, topY + 0.01, pos[2] + hd * 0.88],
          kind,
        );
      } else if (options.withTrimLedge === 'east') {
        this.addLedgeVisualTrim(
          [pos[0] + hw + 0.02, topY + 0.01, pos[2] - hd * 0.88],
          [pos[0] + hw + 0.02, topY + 0.01, pos[2] + hd * 0.88],
          kind,
        );
      }
    }

    if (options?.withBronzeTrim) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(size[0] + 0.1, 0.12, size[2] + 0.1),
        this.mats.tarnishedBronze,
      );
      trim.position.set(pos[0], pos[1] - size[1] * 0.28, pos[2]);
      this.root.add(trim);
    }

    if (options?.withPedestalColumn && options.withPedestalColumn > 0) {
      const colH = options.withPedestalColumn;
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(size[0] * 0.68, colH, size[2] * 0.68),
        this.mats.sanctumStoneDark,
      );
      col.position.set(pos[0], pos[1] - size[1] * 0.5 - colH * 0.5, pos[2]);
      col.receiveShadow = true;
      this.root.add(col);
    }
  }

  private addLedgeVisualTrim(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
  ): void {
    const s = new THREE.Vector3(...start);
    const e = new THREE.Vector3(...end);
    const len = s.distanceTo(e);
    if (len < 0.05) return;
    const mid = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(e, s).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.06, 0.08),
      kind === 'precision' ? this.sharedMats.precisionRail : this.sharedMats.autoRail,
    );
    mesh.position.copy(mid);
    mesh.quaternion.copy(quat);
    this.root.add(mesh);
  }

  /**
   * Registers an overhead swing bar (strictly OVERHEAD_SWING) framed by tarnished bronze
   * architectural gantries above the bar so swing clearance underneath is 100% open.
   */
  private addOverheadBar(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
    label: string,
    frameHeight = 2.6,
  ): void {
    const s = new THREE.Vector3(...start);
    const e = new THREE.Vector3(...end);
    const len = s.distanceTo(e);
    const mid = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(e, s).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    const barMat = kind === 'precision' ? this.sharedMats.precisionRail : this.sharedMats.autoRail;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 10), barMat);
    barMesh.position.copy(mid);
    barMesh.quaternion.copy(quat);
    barMesh.castShadow = true;
    this.root.add(barMesh);

    const topS = new THREE.Vector3(s.x, s.y + frameHeight, s.z);
    const topE = new THREE.Vector3(e.x, e.y + frameHeight, e.z);
    this.bronzeStruts.push({ start: s.clone(), end: topS, radius: 0.05 });
    this.bronzeStruts.push({ start: e.clone(), end: topE, radius: 0.05 });
    this.bronzeStruts.push({ start: topS.clone(), end: topE.clone(), radius: 0.075 });

    for (const pt of [s, e]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), this.mats.darkBronze);
      cap.position.copy(pt);
      this.root.add(cap);
    }

    this.catchSystem.registerSurface({
      id: `TT_BAR_${++this.catchIdCounter}`,
      kind,
      interactionType: 'OVERHEAD_SWING',
      shape: 'bar',
      start: s,
      end: e,
      normal: new THREE.Vector3(0, -1, 0),
      surface: 'rusted_steel',
      reachRadius: kind === 'precision' ? 1.18 : 1.38,
      label,
    });
  }

  /**
   * Monumental fluted stone pylon with inlaid tarnished-bronze architectural collars.
   */
  private addMonumentalPylon(
    pos: [number, number, number],
    width: number,
    height: number,
    withLantern = false,
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);

    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, width),
      this.mats.sanctumStone,
    );
    shaft.position.y = height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    for (const frac of [0.22, 0.58, 0.88]) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.16, 0.22, width + 0.16),
        this.mats.tarnishedBronze,
      );
      band.position.y = height * frac;
      g.add(band);
    }

    if (withLantern) {
      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(width * 0.26, 0),
        this.mats.softLampEmissive,
      );
      lantern.position.y = height + width * 0.4;
      g.add(lantern);
      this.animatedParts.push({
        object: lantern,
        axis: 'y',
        mode: 'spin',
        baseVal: 0,
        amp: 0,
        speed: 0.45,
        phase: pos[0] * 0.2,
      });
    }

    this.root.add(g);
  }

  /**
   * Subtle evidence of previous visitors: stacked stone cairn + weathered lantern or pack.
   */
  private addVisitorCairn(pos: [number, number, number], withLantern = true): void {
    const g = new THREE.Group();
    g.position.set(...pos);

    const radii = [0.34, 0.25, 0.17, 0.11];
    let y = 0;
    for (let i = 0; i < radii.length; i++) {
      const r = radii[i];
      const h = r * 0.58;
      const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.85, r, h, 7),
        i % 2 === 0 ? this.mats.sanctumStoneDark : this.mats.sanctumStone,
      );
      stone.position.set((i % 2 === 0 ? 1 : -1) * 0.02, y + h * 0.5, 0);
      stone.rotation.y = i * 0.9;
      g.add(stone);
      y += h * 0.92;
    }

    if (withLantern) {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 0.08, 8),
        this.mats.darkBronze,
      );
      base.position.set(0.45, 0.04, 0.18);
      g.add(base);

      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.22, 8),
        this.mats.softLampEmissive,
      );
      glass.position.set(0.45, 0.19, 0.18);
      g.add(glass);

      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.13, 0.09, 8),
        this.mats.darkBronze,
      );
      cap.position.set(0.45, 0.34, 0.18);
      g.add(cap);
    }

    this.root.add(g);
  }

  /**
   * Tall gently swaying pale linen banner mounted on a tarnished bronze staff.
   */
  private addQuietBanner(pos: [number, number, number], height = 3.6): void {
    const g = new THREE.Group();
    g.position.set(...pos);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.05, height, 8),
      this.mats.tarnishedBronze,
    );
    pole.position.y = height * 0.5;
    g.add(pole);

    const pivot = new THREE.Group();
    pivot.position.set(0, height - 0.18, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.85), this.mats.paleBanner);
    cloth.position.set(0.32, -0.92, 0);
    pivot.add(cloth);
    g.add(pivot);

    this.animatedParts.push({
      object: pivot,
      axis: 'y',
      mode: 'sway',
      baseVal: 0.12,
      amp: 0.14,
      speed: 1.15,
      phase: pos[0] * 0.3 + pos[2] * 0.1,
    });

    this.root.add(g);
  }

  // ===========================================================================
  // SECTION A — THE THRESHOLD (y = 553.4m -> 582.8m)
  // Monumental passage north of AEE19 ([-3.4, 552.1, -714.8], north edge z = -720.1).
  // ===========================================================================
  private buildSectionA_TheThreshold(): void {
    // TTA1: Threshold Bridgehead (south edge z = -722.0, gap 1.9m from AEE19, dy = +0.8m jump)
    this.addPlatformBox([-3.4, 553.0, -725.4], [9.6, 0.8, 6.8], 'The Threshold Bridgehead TTA1', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 24,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    // Colossal Threshold Gateway Pylons + Overhead Stone Lintel Archway (high clearance = 13m)
    this.addMonumentalPylon([-8.6, 553.4, -727.8], 1.7, 15.5, true);
    this.addMonumentalPylon([1.8, 553.4, -727.8], 1.7, 15.5, true);
    const archLintel = new THREE.Mesh(
      new THREE.BoxGeometry(13.4, 1.35, 2.2),
      this.mats.sanctumStone,
    );
    archLintel.position.set(-3.4, 568.2, -727.8);
    this.root.add(archLintel);
    const archBronzeInlay = new THREE.Mesh(
      new THREE.BoxGeometry(11.8, 0.25, 2.35),
      this.mats.tarnishedBronze,
    );
    archBronzeInlay.position.set(-3.4, 568.2, -727.8);
    this.root.add(archBronzeInlay);

    // Subtle evidence of previous visitors on TTA1
    this.addVisitorCairn([0.2, 553.4, -724.0], true);
    const signA = createWeatheredSignMesh(
      {
        width: 3.3,
        height: 1.5,
        header: 'REGION 06-A // ELEV +553M',
        title: 'THE THRESHOLD',
        lines: [
          'INTENTIONAL MONOLITHIC PASSAGE BEYOND ALL RECORDS',
          'TRACES OF EARLIER CLIMBERS REMAIN ALONG THE CAUSEWAY',
        ],
        accent: '#f0cc82',
      },
      this.rendererManager,
    );
    signA.position.set(-6.9, 554.9, -724.6);
    signA.rotation.y = 0.45;
    this.root.add(signA);

    // TTA2: Ceremonial Stone Step 1 (North -Z, gap 1.6m, top = 555.5m, dy = +2.10m mantle)
    this.addPlatformBox([-3.4, 555.1, -732.6], [4.6, 0.8, 4.0], 'Threshold Step TTA2', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 20,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    // TTA3: Narrow Bronze-Inlaid Spine Ridge (replaces repetitive double-box mantle TTA2->TTA3!)
    this.addPlatformBox([-3.4, 556.3, -737.6], [0.48, 0.4, 5.2], 'Threshold Bronze Spine TTA3', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTA4: Bronze-Inlaid Threshold Terrace (East +X, top = 558.7m, dy = +2.2m mantle from narrow spine!)
    this.addPlatformBox([1.6, 558.3, -738.8], [4.2, 0.8, 4.0], 'Threshold Terrace TTA4', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 18,
      withBronzeTrim: true,
      withTrimLedge: 'west',
    });
    this.addVisitorCairn([3.0, 558.7, -740.0], false);

    // TTA5: Narrow Bronze Causeway Beam heading North (-Z, narrow: true, shifted to align with TTA4/TTA6!)
    this.addPlatformBox([3.8, 558.8, -744.7], [0.48, 0.4, 7.2], 'Threshold Bronze Beam TTA5', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTA6: Monumental Landing Platform (North -Z, top = 561.1m, dy = +2.10m mantle)
    this.addPlatformBox([3.8, 560.7, -750.5], [4.4, 0.8, 4.2], 'Threshold Landing TTA6', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
    });
    this.addQuietBanner([5.6, 561.1, -752.0], 3.4);

    // TTA7 -> TTA8: Twin Overhead Bars heading West (-X) across the Threshold Chasm
    this.addOverheadBar([-1.1, 564.3, -752.3], [-1.1, 564.3, -748.7], 'auto', 'Threshold Span Bar TTA7');
    this.addOverheadBar([-5.3, 566.0, -752.3], [-5.3, 566.0, -748.7], 'precision', 'Threshold Precision Bar TTA8');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower bronze recovery bar beneath TTA7-TTA8
    this.addOverheadBar([-3.2, 561.2, -752.2], [-3.2, 561.2, -748.8], 'auto', 'Lower Threshold Recovery Bar REC-TTA');

    // TTA9: Western Threshold Sanctuary (top = 566.2m)
    this.addPlatformBox([-10.8, 565.8, -750.5], [5.2, 0.8, 4.8], 'Western Threshold Pad TTA9', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 26,
      withBronzeTrim: true,
      withTrimLedge: 'east',
    });
    this.addMonumentalPylon([-12.9, 566.2, -752.4], 1.1, 8.2, true);

    // TTA10: Ascending Monolith Block 1 (North -Z, compact 3.8m, top = 568.3m, dy = +2.10m mantle)
    this.addPlatformBox([-10.8, 567.9, -757.0], [3.8, 0.8, 3.8], 'Threshold Monolith TTA10', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 22,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 COMBINATION (replaces repetitive double-box mantle TTA10->TTA11!):
    // Precision bar vault heading North -> compact bronze plinth -> momentum jump East to TTA12!
    this.addOverheadBar([-12.4, 571.6, -761.0], [-9.2, 571.6, -761.0], 'precision', 'Threshold Vault Bar TTA11-BAR');
    this.addPlatformBox([-8.8, 570.0, -764.6], [2.8, 0.8, 2.8], 'Threshold Bronze Plinth TTA11b', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    // TTA12: Fractured Lintel Momentum Jump East (+X, compact 4.0m, top = 571.4m, dy = +1.0m jump)
    this.addPlatformBox([-3.4, 571.0, -763.0], [4.0, 0.8, 4.0], 'Fractured Lintel TTA12', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 20,
      withBronzeTrim: true,
      withTrimLedge: 'west',
    });

    // TTA13 -> TTA14: Overhead Bars heading North (-Z) toward Forgotten Summit
    this.addOverheadBar([-5.2, 574.6, -767.6], [-1.6, 574.6, -767.6], 'auto', 'Upper Threshold Bar TTA13');
    this.addOverheadBar([-5.2, 576.4, -771.8], [-1.6, 576.4, -771.8], 'precision', 'Summit Gate Bar TTA14');

    // TTA15: Threshold Upper Landing (top = 576.6m)
    this.addPlatformBox([-3.4, 576.2, -777.0], [5.0, 0.8, 4.6], 'Threshold Upper Landing TTA15', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
    });

    // TTA16 -> TTA17: Final Mantle Steps up to Forgotten Summit Plaza (578.7m -> 580.8m)
    this.addPlatformBox([2.4, 578.3, -777.0], [3.8, 0.8, 3.8], 'Threshold Riser TTA16', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 18,
      withTrimLedge: 'west',
    });
    this.addPlatformBox([2.4, 580.4, -771.0], [3.8, 0.8, 3.8], 'Threshold Riser TTA17', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 20,
      withTrimLedge: 'north',
    });

    // Distant flanking colossal architectural ribs framing Section A
    this.addMonumentalPylon([-34, 550, -748], 4.2, 52, false);
    this.addMonumentalPylon([28, 554, -756], 4.2, 56, false);
  }

  // ===========================================================================
  // SECTION B — THE FORGOTTEN SUMMIT (y = 582.8m -> 616.5m)
  // Abandoned high-altitude complex with old observation platforms, weathered
  // climbing infrastructure, signs of previous occupants, and architectural
  // remnants connecting visually to earlier regions.
  // ===========================================================================
  private buildSectionB_TheForgottenSummit(): void {
    // TTB1: Forgotten Summit Plaza (West -X from TTA17, gap 1.2m, top = 582.8m, dy = +2.0m mantle)
    this.addPlatformBox([-5.0, 582.4, -771.0], [8.2, 0.8, 7.6], 'Forgotten Summit Plaza TTB1', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 30,
      withBronzeTrim: true,
      withTrimLedge: 'east',
    });

    const signB = createWeatheredSignMesh(
      {
        width: 3.3,
        height: 1.5,
        header: 'REGION 06-B // ELEV +583M',
        title: 'THE FORGOTTEN SUMMIT',
        lines: [
          'ABANDONED UPPER COMPLEX — OBSERVATION OUTPOST',
          'ARCHITECTURAL REMNANTS MATCH LOWER STACK STRATA',
        ],
        accent: '#f0cc82',
      },
      this.rendererManager,
    );
    signB.position.set(-8.4, 584.2, -771.0);
    signB.rotation.y = 0.65;
    this.root.add(signB);

    // Signs of previous occupants: abandoned survey desk, lantern, stacked crates & tripod
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.78, 0.8), this.mats.reminiscenceWood);
    desk.position.set(-7.2, 583.19, -773.8);
    this.root.add(desk);
    this.addVisitorCairn([-6.0, 582.8, -773.8], true);

    // Architectural remnant echoing THE MACHINE: seized bronze-iron gear mounted on plaza plinth
    const gearRemnant = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.2, 8, 14),
      this.mats.darkBronze,
    );
    gearRemnant.position.set(-8.4, 584.2, -768.0);
    gearRemnant.rotation.y = 0.4;
    this.root.add(gearRemnant);

    // Optional Exploration Alcove West (-X from TTB1): quiet expedition overlook with plaque
    this.addPlatformBox([-12.4, 582.6, -771.0], [4.4, 0.4, 1.4], 'Expedition Bridge TTB_OPT1', 'rusted_steel', this.mats.tarnishedBronze);
    this.addPlatformBox([-17.6, 582.6, -771.0], [5.4, 0.8, 5.2], 'Expedition Alcove TTB_OPT2', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 22,
      withBronzeTrim: true,
    });
    const alcoveSign = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'EXPEDITION LOG // UNDATED',
        title: 'NOTES FROM BELOW',
        lines: [
          'WE FOUND CONCRETE, SCRAP, GEARS, EVEN HOUSES',
          'STACKED LIKE SOMEONE NEVER STOPPED BUILDING UP.',
          'ONLY ONE WAY LEFT TO SEE WHY.',
        ],
        accent: '#e8d29c',
      },
      this.rendererManager,
    );
    alcoveSign.position.set(-19.5, 584.4, -771.0);
    alcoveSign.rotation.y = Math.PI * 0.5;
    this.root.add(alcoveSign);
    this.addVisitorCairn([-18.2, 583.0, -772.8], true);

    // TTB2: Old Observation Platform North (-Z, gap 1.4m, top = 584.9m, dy = +2.10m mantle)
    this.addPlatformBox([-5.0, 584.5, -778.6], [4.4, 0.8, 4.2], 'Old Observation Deck TTB2', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
    });

    // Architectural remnant echoing THE WRONG NEIGHBORHOOD: weathered porch railing on east edge
    const porchRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 3.2), this.mats.reminiscenceWood);
    porchRail.position.set(-2.95, 585.38, -778.6);
    this.root.add(porchRail);

    // TTB3: Weathered Climbing Catwalk North (-Z, narrow: true!)
    this.addPlatformBox([-5.0, 585.1, -784.4], [0.48, 0.4, 7.0], 'Forgotten Catwalk TTB3', 'rusted_steel', this.mats.reminiscenceSteel, {
      narrow: true,
    });

    // TTB4: Complex West Bastion (North -Z, top = 587.4m, dy = +2.10m mantle)
    this.addPlatformBox([-5.0, 587.0, -790.2], [4.8, 0.8, 4.4], 'Complex West Bastion TTB4', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 26,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });
    // Architectural remnant echoing THE BOTTOM: rusted yellow crane girder fragment leaning against pylon
    const girderRemnant = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 5.2, 0.35),
      this.sharedMats.craneYellow,
    );
    girderRemnant.position.set(-6.9, 589.6, -791.6);
    girderRemnant.rotation.z = -0.18;
    this.root.add(girderRemnant);

    // TTB5 is EnvironmentSystem weight-reactive suspended observation slab at [1.4, 588.2, -790.2]
    // Overhead bronze support beam for TTB5 cables
    const ttb5Beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.55, 1.0), this.mats.darkBronze);
    ttb5Beam.position.set(1.4, 599.0, -790.2);
    this.root.add(ttb5Beam);

    // TTB6: Eastern Complex Deck (East +X past TTB5, top = 590.5m, dy = +2.05m mantle)
    this.addPlatformBox([7.8, 590.1, -790.2], [4.8, 0.8, 4.6], 'Eastern Complex Deck TTB6', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 28,
      withTrimLedge: 'west',
    });
    // Architectural remnant echoing THE DISCARDED: corrugated metal wall panel on north edge
    const scrapPanel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 0.16), this.sharedMats.rusted_steel);
    scrapPanel.position.set(7.8, 591.6, -792.35);
    this.root.add(scrapPanel);

    // TTB7: North Complex Balcony (South +Z, compact 3.8m, top = 592.6m, dy = +2.10m mantle)
    this.addPlatformBox([7.8, 592.2, -783.8], [3.8, 0.8, 3.8], 'Complex Balcony TTB7', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 22,
      withTrimLedge: 'north',
    });

    // TTB8 -> TTB9: Twin Overhead Gantry Bars heading West (-X) over the Complex Courtyard
    this.addOverheadBar([3.1, 595.8, -785.6], [3.1, 595.8, -782.0], 'auto', 'Complex Gantry Bar TTB8');
    this.addOverheadBar([-1.1, 597.6, -785.6], [-1.1, 597.6, -782.0], 'precision', 'Complex Precision Bar TTB9');

    // TTB10: Central Observatory Tower (top = 597.8m)
    this.addPlatformBox([-6.6, 597.4, -783.8], [5.2, 0.8, 4.8], 'Central Observatory TTB10', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 28,
      withBronzeTrim: true,
      withTrimLedge: 'east',
    });
    this.addMonumentalPylon([-8.7, 597.8, -785.8], 1.15, 7.6, true);

    // TTB11 is EnvironmentSystem vertical counterweight complex lift at [-6.6, 597.8..604.0, -790.2]
    const liftHeader = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.65, 1.1), this.mats.darkBronze);
    liftHeader.position.set(-6.6, 611.5, -790.2);
    this.root.add(liftHeader);

    // PHASE 8.2 ALTERNATIVE ROUTE (TTB-ALT): West Observatory Precision Bypass skipping slow Counterweight Lift TTB11!
    this.addPlatformBox([-11.6, 599.4, -786.8], [2.4, 0.8, 2.4], 'Observatory Bypass Spire TTB-ALT1', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 20,
      withTrimLedge: 'east',
      trimKind: 'precision',
    });
    this.addOverheadBar([-13.0, 603.2, -790.8], [-10.2, 603.2, -790.8], 'precision', 'Observatory Bypass Bar TTB-ALT2');
    this.addPlatformBox([-11.6, 603.8, -795.0], [2.4, 0.8, 2.4], 'Observatory Bypass Perch TTB-ALT3', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 22,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });

    // TTB12: Upper Complex Terrace (North -Z from lift top 604.22m -> 606.0m, dy = +1.78m mantle)
    this.addPlatformBox([-6.6, 605.6, -796.6], [4.8, 0.8, 4.6], 'Upper Complex Terrace TTB12', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
    });

    // TTB13: Narrow Observation Beam East (+X, narrow: true!)
    this.addPlatformBox([-0.2, 606.2, -796.6], [7.2, 0.4, 0.46], 'Upper Complex Beam TTB13', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTB14: Complex Exit Platform (East +X, compact 4.0m, top = 608.5m, dy = +2.10m mantle)
    this.addPlatformBox([6.0, 608.1, -796.6], [4.0, 0.8, 4.0], 'Complex Exit Deck TTB14', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 26,
      withTrimLedge: 'west',
    });

    // TTB15 -> TTB16: Overhead Swing Pair heading West (-X) and rising toward Ascent Base
    this.addOverheadBar([1.3, 611.3, -798.4], [1.3, 611.3, -794.8], 'auto', 'Ascent Approach Bar TTB15');
    this.addOverheadBar([-2.9, 612.8, -798.4], [-2.9, 612.8, -794.8], 'precision', 'Ascent Gate Bar TTB16');

    // PHASE 8.2 FALL-RECOVERY: Lower observatory support bar beneath TTB15-TTB16
    this.addOverheadBar([-0.8, 608.0, -798.2], [-0.8, 608.0, -795.0], 'auto', 'Lower Observatory Recovery Bar REC-TTB');

    // TTB17: Pre-Ascent Terrace (top = 613.7m)
    this.addPlatformBox([-8.4, 613.3, -796.6], [4.8, 0.8, 4.4], 'Pre-Ascent Terrace TTB17', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 22,
      withTrimLedge: 'east',
    });

    // TTB18: Final Complex Step East (+X, compact 3.8m, top = 615.6m, dy = +1.9m mantle)
    this.addPlatformBox([-3.4, 615.2, -796.6], [3.8, 0.8, 3.8], 'Final Complex Step TTB18', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 18,
      withTrimLedge: 'west',
    });
  }

  // ===========================================================================
  // SECTION C — THE IMPOSSIBLE ASCENT (y = 616.5m -> 662.0m)
  // The final major climbing challenge: weight & momentum control, long swings,
  // precision cyan catches, narrow beams, difficult fair jumps, manual mantles.
  // Every mandatory obstacle is verified physically achievable.
  // ===========================================================================
  private buildSectionC_TheImpossibleAscent(): void {
    // TTC1: Ascent Staging Bastion (North -Z from TTB18, gap 1.5m, top = 616.5m, dy = +0.9m jump)
    this.addPlatformBox([-3.4, 616.1, -804.0], [7.6, 0.8, 6.8], 'Impossible Ascent Base TTC1', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 32,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    const signC = createWeatheredSignMesh(
      {
        width: 3.3,
        height: 1.5,
        header: 'REGION 06-C // ELEV +617M',
        title: 'THE IMPOSSIBLE ASCENT',
        lines: [
          'FINAL VERTICAL GAUNTLET — NO SAFETY NETS',
          'PRECISION CATCHES · NARROW BEAMS · LONG SWINGS',
        ],
        accent: '#5fb6d9',
      },
      this.rendererManager,
    );
    signC.position.set(-6.7, 617.9, -804.0);
    signC.rotation.y = 0.62;
    this.root.add(signC);

    // TTC2: Long Narrow Sky Beam heading North (-Z, 0.44m wide, narrow: true!)
    this.addPlatformBox([-3.4, 616.6, -811.4], [0.44, 0.4, 7.6], 'Ascent Sky Beam TTC2', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTC3: Momentum Leap Pillar (North -Z, compact 3.4m, top = 617.8m, dy = +1.0m jump)
    this.addPlatformBox([-3.4, 617.4, -820.0], [3.4, 0.8, 3.6], 'Momentum Leap Pillar TTC3', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 28,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 ALTERNATIVE ROUTE (TTC-ALT): Stratosphere Express straight North from TTC3 -> TTC11!
    // Bypasses the entire East loop (TTC4..TTC10) through the open sky corridor via precision bars & tiny needles
    this.addOverheadBar([-4.8, 621.2, -824.0], [-2.0, 621.2, -824.0], 'precision', 'Stratosphere Express Bar TTC-ALT1');
    this.addPlatformBox([-3.4, 622.6, -828.0], [2.2, 0.8, 2.2], 'Stratosphere Needle TTC-ALT2', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });
    this.addOverheadBar([-4.8, 626.4, -831.6], [-2.0, 626.4, -831.6], 'precision', 'Stratosphere Express Bar TTC-ALT3');
    this.addPlatformBox([-3.4, 627.5, -834.4], [2.0, 0.6, 1.8], 'Stratosphere Capstone TTC-ALT4', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 24,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });

    // TTC4: Exposed Mantle Pillar 1 (East +X, compact 3.2m, top = 619.9m, dy = +2.10m mantle)
    this.addPlatformBox([2.4, 619.5, -820.0], [3.2, 0.8, 3.2], 'Ascent Pillar TTC4', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 24,
      withTrimLedge: 'west',
    });

    // TTC5: Difficult Fair Momentum Jump East (+X, compact 3.4m, top = 620.6m, dy = +0.7m sprint jump)
    this.addPlatformBox([9.2, 620.2, -820.0], [3.4, 0.8, 3.4], 'Far Sky Pillar TTC5', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 26,
      withTrimLedge: 'west',
    });

    // TTC6 -> TTC7 -> TTC8: 3-Bar Precision Sky Swing Chain heading North (-Z)
    this.addOverheadBar([7.8, 623.4, -824.6], [11.4, 623.4, -824.6], 'precision', 'Ascent Precision Bar TTC6');
    this.addOverheadBar([7.8, 624.8, -828.8], [11.4, 624.8, -828.8], 'auto', 'Ascent Mid-Void Bar TTC7');
    this.addOverheadBar([7.8, 626.3, -833.0], [11.4, 626.3, -833.0], 'precision', 'Ascent High Precision Bar TTC8');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Precision lower catch bar beneath TTC7
    this.addOverheadBar([8.0, 620.8, -828.8], [11.2, 620.8, -828.8], 'precision', 'Lower Ascent Recovery Bar REC-TTC1');

    // TTC9: High Eastern Resting Spire (top = 627.2m)
    this.addPlatformBox([9.6, 626.8, -838.2], [4.6, 0.8, 4.4], 'High Eastern Spire TTC9', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 30,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    // TTC10: Narrow Precision Beam West (-X, 0.42m wide, narrow: true!)
    this.addPlatformBox([3.1, 627.4, -838.2], [7.8, 0.4, 0.42], 'Razor Bronze Beam TTC10', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTC11: Central Ascent Monolith (West -X, compact 3.4m, top = 629.7m, dy = +2.10m mantle)
    this.addPlatformBox([-3.4, 629.3, -838.2], [3.4, 0.8, 3.4], 'Central Ascent Monolith TTC11', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 28,
      withTrimLedge: 'east',
    });

    // PHASE 8.2 COMBINATION (replaces repetitive double vertical mantle TTC12->TTC13!):
    // Razor Bronze Beam West -> Running Jump into Cyan Precision Bar -> Compact Monolith TTC13!
    this.addPlatformBox([-7.2, 629.9, -838.2], [4.6, 0.4, 0.42], 'Ascent Razor Beam TTC12a', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });
    this.addOverheadBar([-11.0, 633.3, -835.4], [-7.8, 633.3, -835.4], 'precision', 'Ascent Precision Vault Bar TTC12-BAR');
    this.addPlatformBox([-9.4, 633.5, -832.2], [3.4, 0.8, 3.4], 'Ascent Mantle Block TTC13', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 26,
      withTrimLedge: 'north',
    });

    // TTC14 is EnvironmentSystem unstable reactive sky slab at [-9.4, 634.7, -826.0]
    const ttc14Beam = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.55, 1.0), this.mats.darkBronze);
    ttc14Beam.position.set(-9.4, 646.0, -826.0);
    this.root.add(ttc14Beam);

    // TTC15: Western Launch Spire (South +Z past TTC14, compact 3.8m, top = 637.0m, dy = +2.08m mantle)
    this.addPlatformBox([-9.4, 636.6, -819.8], [3.8, 0.8, 3.8], 'Western Launch Spire TTC15', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 30,
      withTrimLedge: 'north',
    });

    // TTC16 -> TTC17 -> TTC18: Grand Culmination 3-Bar Precision Swing heading East (+X)
    this.addOverheadBar([-4.8, 639.8, -821.6], [-4.8, 639.8, -818.0], 'precision', 'Grand Swing Bar TTC16');
    this.addOverheadBar([-0.6, 641.3, -821.6], [-0.6, 641.3, -818.0], 'precision', 'Stratosphere Precision Bar TTC17');
    this.addOverheadBar([3.6, 642.8, -821.6], [3.6, 642.8, -818.0], 'auto', 'Apex Swing Bar TTC18');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Compact monolith recovery shelf beneath TTC17
    this.addPlatformBox([-0.6, 637.0, -819.8], [2.4, 0.5, 2.2], 'Lower Gauntlet Recovery Shelf REC-TTC2', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 14,
      withTrimLedge: 'west',
      trimKind: 'precision',
    });

    // TTC19: Upper Gauntlet Anchor (top = 643.7m)
    this.addPlatformBox([9.2, 643.3, -819.8], [4.6, 0.8, 4.4], 'Upper Gauntlet Anchor TTC19', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 28,
      withBronzeTrim: true,
      withTrimLedge: 'west',
    });

    // TTC20: Narrow Steel Traverse North (-Z, 0.44m wide, narrow: true!)
    this.addPlatformBox([9.2, 643.9, -825.8], [0.44, 0.4, 7.0], 'Upper Gauntlet Beam TTC20', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });

    // TTC21: High North Pillar (North -Z, compact 3.4m, top = 646.2m, dy = +2.10m mantle)
    this.addPlatformBox([9.2, 645.8, -831.6], [3.4, 0.8, 3.4], 'High North Pillar TTC21', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 26,
      withTrimLedge: 'south',
    });

    // TTC22 -> TTC23: Final Twin Overhead Precision Bars heading West (-X)
    this.addOverheadBar([4.6, 649.4, -833.4], [4.6, 649.4, -829.8], 'precision', 'Penultimate Bar TTC22');
    this.addOverheadBar([0.4, 651.2, -833.4], [0.4, 651.2, -829.8], 'auto', 'Final Catch Bar TTC23');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Penultimate recovery bar beneath TTC22-TTC23
    this.addOverheadBar([2.5, 646.3, -833.2], [2.5, 646.3, -830.0], 'auto', 'Penultimate Recovery Bar REC-TTC3');

    // TTC24: Penultimate Landing (top = 651.4m)
    this.addPlatformBox([-5.0, 651.0, -831.6], [4.8, 0.8, 4.4], 'Penultimate Landing TTC24', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 26,
      withTrimLedge: 'east',
    });

    // PHASE 8 FINAL EXAMINATION COMBINATION (replaces repetitive 4-box staircase TTC25-TTC28!):
    // Manual mantle -> Precision Bar -> Narrow Bronze Sky-Beam -> Final Precision Bar -> Quiet Threshold!
    this.addPlatformBox([-3.4, 653.1, -837.6], [3.4, 0.8, 3.4], 'Final Exam Monolith TTC25', 'concrete', this.mats.sanctumStone, {
      withPedestalColumn: 22,
      withTrimLedge: 'south',
    });
    this.addOverheadBar([-5.0, 656.95, -841.6], [-1.8, 656.95, -841.6], 'precision', 'Final Exam Bar TTC26');
    this.addPlatformBox([-3.4, 656.9, -846.4], [0.46, 0.4, 4.8], 'Final Exam Sky-Beam TTC26b', 'rusted_steel', this.mats.tarnishedBronze, {
      narrow: true,
    });
    this.addOverheadBar([-5.0, 659.7, -851.2], [-1.8, 659.7, -851.2], 'precision', 'Quiet Gate Precision Bar TTC27');

    // PHASE 8.2 FALL-RECOVERY: Compact final-exam stone recovery ledge beneath TTC26b/TTC27
    this.addPlatformBox([-3.4, 653.8, -848.8], [2.2, 0.5, 2.0], 'Final Exam Recovery Ledge REC-TTC4', 'concrete', this.mats.sanctumStoneDark, {
      withPedestalColumn: 14,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });

    this.addPlatformBox([-3.4, 659.4, -855.8], [4.2, 0.8, 4.2], 'Quiet Threshold Riser TTC28', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 24,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });
  }

  // ===========================================================================
  // SECTION D — THE QUIET PLACE (y = 662.0m -> 671.0m)
  // Unexpectedly peaceful, open-sky sanctuary above the clouds. Zero stressful
  // obstacles — wide sunlit promenade, quiet overlook bench, gentle banners,
  // and 5 silent stone-and-bronze plinths referencing the regions below.
  // ===========================================================================
  private buildSectionD_TheQuietPlace(): void {
    // TTD1: The Quiet Place Terrace (North -Z from TTC28, gap 1.2m, top = 662.0m, dy = +2.20m -> let's make dy = +1.8m gentle mantle/jump)
    // TTC28 top is 659.8m -> TTD1 top = 661.6m (dy = +1.8m, super fair!)
    // Actually let's set TTD1 top = 662.0m with a clean +1.8m step from TTC28 top 660.2m -> wait TTC28 is 659.4 + 0.4 = 659.8m.
    // Let's set TTD1 center y = 661.4, height = 1.2 -> top = 662.0m (dy = +2.2m? No, let's keep dy = +1.85m: TTD1 top = 661.65m? Even cleaner: TTD1 center y = 661.2, height = 1.2 -> top = 661.8m, dy = +2.0m crisp mantle!).
    this.addPlatformBox([-3.4, 661.2, -866.4], [16.0, 1.2, 14.2], 'The Quiet Place Terrace TTD1', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 42,
      withBronzeTrim: true,
      withTrimLedge: 'south',
    });

    // Quiet low stone balustrades along east & west edges (framing the open sky, never obstructing view)
    for (const bx of [-11.1, 4.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 12.6), this.mats.sanctumStone);
      rail.position.set(bx, 662.16, -866.4);
      this.root.add(rail);
      this.addQuietBanner([bx, 662.52, -861.4], 3.8);
      this.addQuietBanner([bx, 662.52, -871.4], 3.8);
    }

    // Peaceful stone bench on the southern overlook facing back down over the entire Stack
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.48, 0.72), this.mats.sanctumStone);
    benchSeat.position.set(1.8, 662.04, -861.0);
    this.root.add(benchSeat);

    const signD = createWeatheredSignMesh(
      {
        width: 3.2,
        height: 1.4,
        header: 'ELEV +662M',
        title: 'THE QUIET PLACE',
        lines: [
          'REST HERE. LOOK BACK AT WHAT YOU CLIMBED.',
          'THE TOP WAITS JUST ABOVE.',
        ],
        accent: '#f5dc9f',
      },
      this.rendererManager,
    );
    signD.position.set(-9.2, 663.3, -862.5);
    signD.rotation.y = 0.42;
    this.root.add(signD);

    // Five silent memorial plinths referencing the 5 regions below (subtle visual storytelling)
    const relicConfigs: Array<{ x: number; mat: THREE.MeshStandardMaterial; shape: 'rebar' | 'scrap' | 'cog' | 'house' | 'peak' }> = [
      { x: -8.6, mat: this.sharedMats.craneYellow, shape: 'rebar' },
      { x: -6.0, mat: this.sharedMats.rusted_steel, shape: 'scrap' },
      { x: -3.4, mat: this.mats.darkBronze, shape: 'cog' },
      { x: -0.8, mat: this.mats.reminiscenceWood, shape: 'house' },
      { x: 1.8, mat: this.mats.sanctumStoneDark, shape: 'peak' },
    ];
    for (const r of relicConfigs) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.92, 0.75), this.mats.sanctumStone);
      plinth.position.set(r.x, 662.26, -869.8);
      this.root.add(plinth);
      let relic: THREE.Mesh;
      if (r.shape === 'rebar') {
        relic = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.14), r.mat);
        relic.rotation.z = 0.22;
      } else if (r.shape === 'scrap') {
        relic = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.1), r.mat);
        relic.rotation.y = 0.35;
      } else if (r.shape === 'cog') {
        relic = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 10), r.mat);
      } else if (r.shape === 'house') {
        relic = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.36, 4), r.mat);
        relic.rotation.y = Math.PI * 0.25;
      } else {
        relic = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 5), r.mat);
      }
      relic.position.set(r.x, 663.02, -869.8);
      this.root.add(relic);
    }

    // Gentle ceremonial stone staircase ascending smoothly from THE QUIET PLACE (661.8m) to THE TOP (671.0m)
    // 14 wide walkable steps (each +0.66m rise, 1.5m deep — effortless, contemplative climb, zero gaps!)
    const stairStartZ = -873.5;
    const stepCount = 14;
    for (let i = 0; i < stepCount; i++) {
      const topY = 661.8 + (i + 1) * (9.2 / stepCount);
      const z = stairStartZ - i * 1.45;
      this.addPlatformBox(
        [-3.4, topY - 0.5, z],
        [7.2, 1.0, 1.65],
        `Quiet Place Stair ${i + 1}`,
        'concrete',
        i % 2 === 0 ? this.mats.sanctumStonePale : this.mats.sanctumStone,
      );
    }
    // Flanking gentle ascending bronze colonnade along the ceremonial stairs
    for (const i of [2, 6, 10, 13]) {
      const topY = 661.8 + (i + 1) * (9.2 / stepCount);
      const z = stairStartZ - i * 1.45;
      this.addMonumentalPylon([-7.6, topY - 0.4, z], 0.72, 4.6, i === 13);
      this.addMonumentalPylon([0.8, topY - 0.4, z], 0.72, 4.6, i === 13);
    }
  }

  // ===========================================================================
  // SECTION E — THE TOP (y = 671.0m -> 686.0m)
  // The ultimate destination: THE RING OF THE STACK — a mysterious, open-sky
  // circular observatory sanctuary crowned by the colossal broken halo ring
  // and central astrolabe overlook plinth.
  // ===========================================================================
  private buildSectionE_TheTop(): void {
    // Stair ends at z = -873.5 - 13 * 1.45 = -892.35, top = 671.0m.
    // Let's center the grand circular sanctuary at [-3.4, 671.0, -906.0] (south edge overlaps stair at -892.0!)
    const cx = -3.4;
    const cz = -906.0;
    const baseTopY = 671.0;

    // Update overlookPos to match the central elevated dais of THE TOP!
    this.overlookPos.set(cx, baseTopY + 2.0, cz);

    // 1. Main Sanctuary Courtyard Deck (wide 28m x 28m collision floor + sculpted octagonal visual ring)
    this.addPlatformBox([cx, baseTopY - 0.7, cz], [26.0, 1.4, 26.0], 'THE TOP Sanctuary Courtyard', 'concrete', this.mats.sanctumStonePale, {
      withPedestalColumn: 48,
      withBronzeTrim: true,
    });

    // Concentric inlaid bronze floor rings representing the 6 layers of THE STACK
    for (const r of [11.5, 9.2, 7.0, 5.0]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.14, r, 48),
        this.mats.tarnishedBronze,
      );
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(cx, baseTopY + 0.03, cz);
      this.root.add(ring);
    }

    // 2. Gentle circular 3-tier central dais rising from 671.0m -> 673.0m (overlookPos y = 673.0m)
    this.addPlatformBox([cx, baseTopY + 0.33, cz], [11.6, 0.66, 11.6], 'THE TOP Dais Tier 1', 'concrete', this.mats.sanctumStone, {
      withBronzeTrim: true,
    });
    this.addPlatformBox([cx, baseTopY + 1.0, cz], [8.8, 0.68, 8.8], 'THE TOP Dais Tier 2', 'concrete', this.mats.sanctumStonePale, {
      withBronzeTrim: true,
    });
    this.addPlatformBox([cx, baseTopY + 1.67, cz], [6.2, 0.66, 6.2], 'THE TOP Central Overlook Dais', 'concrete', this.mats.sanctumStonePale, {
      withBronzeTrim: true,
    });

    // 3. Six monumental perimeter obelisk-pylons around the sanctuary (one for each region of THE STACK)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = cx + Math.cos(angle) * 11.2;
      const pz = cz + Math.sin(angle) * 11.2;
      // Keep the direct southern entrance stair unobstructed
      if (Math.sin(angle) > 0.78 && Math.abs(Math.cos(angle)) < 0.45) continue;
      this.addMonumentalPylon([px, baseTopY, pz], 1.1, 9.6 + (i % 2) * 1.8, true);
    }

    // 4. Environmental storytelling at the center of THE TOP (y = 673.0m):
    // A solitary weathered wooden chair facing south over the entire climbed world,
    // beside an ancient tarnished-bronze astrolabe / sky-viewer plinth.
    const chairGroup = new THREE.Group();
    chairGroup.position.set(cx + 1.45, baseTopY + 2.0, cz + 0.4);
    chairGroup.rotation.y = -0.32; // Facing south-southwest back toward THE STACK
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.58), this.mats.reminiscenceWood);
    seat.position.y = 0.48;
    chairGroup.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 0.08), this.mats.reminiscenceWood);
    back.position.set(0, 0.82, -0.25);
    chairGroup.add(back);
    for (const [lx, lz] of [[-0.25, -0.23], [0.25, -0.23], [-0.25, 0.23], [0.25, 0.23]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.48, 0.07), this.mats.reminiscenceWood);
      leg.position.set(lx, 0.24, lz);
      chairGroup.add(leg);
    }
    this.root.add(chairGroup);

    // Central Astrolabe / Sky-Viewer Pedestal (non-blocking, player walks right up to it!)
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.72, 1.05, 16),
      this.mats.sanctumStone,
    );
    pedBase.position.set(cx, baseTopY + 2.52, cz - 1.15);
    this.root.add(pedBase);

    const astrolabe = new THREE.Group();
    astrolabe.position.set(cx, baseTopY + 3.55, cz - 1.15);
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 8, 28), this.mats.tarnishedBronze);
    astrolabe.add(ringOuter);
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.035, 8, 24), this.mats.tarnishedBronze);
    ringInner.rotation.x = Math.PI * 0.35;
    astrolabe.add(ringInner);
    const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.mats.goldCrownEmissive);
    astrolabe.add(coreGem);
    this.root.add(astrolabe);
    this.animatedParts.push({
      object: astrolabe,
      axis: 'y',
      mode: 'spin',
      baseVal: 0,
      amp: 0,
      speed: 0.35,
      phase: 0,
    });

    // Subtle inscribed plaque on the northern edge of the dais (mysterious, not over-explaining)
    const topSign = createWeatheredSignMesh(
      {
        width: 3.8,
        height: 1.55,
        header: 'THE STACK // APEX +673M',
        title: 'THE TOP',
        lines: [
          'EVERY LAYER BELOW WAS BUILT TO REACH THIS SKY.',
          'NOTHING ELSE REMAINS ABOVE YOU.',
        ],
        accent: '#ffd88a',
      },
      this.rendererManager,
    );
    topSign.position.set(cx - 4.4, baseTopY + 2.4, cz - 4.2);
    topSign.rotation.y = 0.55;
    this.root.add(topSign);

    // 5. Colossal Slow-Rotating Broken Halo Ring suspended overhead (realizing the Above Everything reveal!)
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(19.5, 0.95, 10, 42, Math.PI * 1.52),
      this.mats.sanctumStone,
    );
    haloRing.position.set(cx, baseTopY + 13.5, cz);
    haloRing.rotation.set(Math.PI * 0.44, 0.22, 0.3);
    this.root.add(haloRing);
    this.animatedParts.push({
      object: haloRing,
      axis: 'z',
      mode: 'spin',
      baseVal: 0.3,
      amp: 0,
      speed: 0.045,
      phase: 0,
    });

    const haloBronzeInner = new THREE.Mesh(
      new THREE.TorusGeometry(17.8, 0.28, 8, 36, Math.PI * 1.38),
      this.mats.tarnishedBronze,
    );
    haloBronzeInner.position.set(cx, baseTopY + 13.5, cz);
    haloBronzeInner.rotation.set(Math.PI * 0.44, 0.22, 0.3);
    this.root.add(haloBronzeInner);
    this.animatedParts.push({
      object: haloBronzeInner,
      axis: 'z',
      mode: 'spin',
      baseVal: 0.3,
      amp: 0,
      speed: -0.06,
      phase: 0,
    });

    // 6. Floating Golden-White Apex Crown suspended serenely above the sanctuary at y = 686.0m
    const apexCrown = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.1, 0),
      this.mats.goldCrownEmissive,
    );
    apexCrown.position.set(cx, this.apexCrownY, cz);
    this.root.add(apexCrown);
    this.animatedParts.push({
      object: apexCrown,
      axis: 'y',
      mode: 'spin',
      baseVal: 0,
      amp: 0,
      speed: 0.28,
      phase: 0,
    });
    this.animatedParts.push({
      object: apexCrown,
      axis: 'y',
      mode: 'bob',
      baseVal: this.apexCrownY,
      amp: 0.45,
      speed: 0.85,
      phase: 0,
    });
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.bronzeStruts, this.mats.tarnishedBronze, 6, false);
    this.buildInstancedCylinders(this.cables, this.mats.darkBronze, 5, false);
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
