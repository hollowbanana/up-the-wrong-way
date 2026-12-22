`import * as THREE from 'three';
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

export interface AboveEverythingAnimatedPart {
  object: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  mode: 'spin' | 'sway';
  baseRot: number;
  amp: number;
  speed: number;
  phase: number;
}

interface AboveEverythingMaterials {
  alpineRock: THREE.MeshStandardMaterial;
  alpineRockDark: THREE.MeshStandardMaterial;
  monolithStone: THREE.MeshStandardMaterial;
  monolithStonePale: THREE.MeshStandardMaterial;
  weatheredMetal: THREE.MeshStandardMaterial;
  darkIron: THREE.MeshStandardMaterial;
  cloudDeck: THREE.MeshStandardMaterial;
  cloudWisp: THREE.MeshStandardMaterial;
  distantPeak: THREE.MeshStandardMaterial;
  theTopSilhouette: THREE.MeshStandardMaterial;
  theTopGoldGlow: THREE.MeshStandardMaterial;
  summitBeaconGlow: THREE.MeshStandardMaterial;
  weatheredFabric: THREE.MeshStandardMaterial;
}

/**
 * Phase 5D: ABOVE EVERYTHING — Fifth Major World Region of UP THE WRONG WAY (y = 402.5m -> 552.6m).
 *
 * Rises seamlessly above THE WRONG NEIGHBORHOOD's Last Street Overlook (WNE16 at [0.4, 402.5, -415.6]).
 * Five connected exposed high-altitude sections:
 *   Section A — THE CLOUDLINE      (y = 402.5m -> 431.2m)
 *   Section B — THE BROKEN PEAKS   (y = 431.2m -> 462.0m)
 *   Section C — THE WIND ALTARS    (y = 462.0m -> 493.1m)
 *   Section D — THE HIGH SILENCE   (y = 493.1m -> 522.8m)
 *   Section E — THE LAST HORIZON   (y = 522.8m -> 552.6m) + Enormous distant reveal of THE TOP (unbuilt)
 */
export class AboveEverythingBuilder {
  public readonly root = new THREE.Group();
  public readonly summitPos = new THREE.Vector3(-3.4, 552.65, -714.8);
  public summitBeaconMesh: THREE.Mesh | null = null;
  public theTopGlowMat!: THREE.MeshStandardMaterial;
  public readonly animatedParts: AboveEverythingAnimatedPart[] = [];

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly sharedMats: BottomMaterials;
  private readonly texLoader = new THREE.TextureLoader();
  private mats!: AboveEverythingMaterials;

  private catchIdCounter = 0;
  private readonly steelStruts: CylinderInstance[] = [];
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
    this.root.name = 'ABOVE_EVERYTHING_WORLD';
  }

  build(): void {
    this.initMaterials();
    this.buildCloudLayersAndDistantPeaks();
    this.buildSectionA_TheCloudline();
    this.buildSectionB_TheBrokenPeaks();
    this.buildSectionC_TheWindAltars();
    this.buildSectionD_TheHighSilence();
    this.buildSectionE_TheLastHorizon();
    // Phase 6: THE TOP is now built as a full playable region in TheTopBuilder.ts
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
    const rockTex = this.loadTileTexture('assets/textures/alpine_rock_albedo.jpg', 1, 1);
    const monolithTex = this.loadTileTexture('assets/textures/monolith_stone_albedo.jpg', 1, 1);
    const metalTex = this.loadTileTexture('assets/textures/weathered_alpine_metal_albedo.jpg', 1, 1);

    this.mats = {
      alpineRock: new THREE.MeshStandardMaterial({
        map: rockTex,
        color: '#9aa7b3',
        roughness: 0.93,
        metalness: 0.04,
      }),
      alpineRockDark: new THREE.MeshStandardMaterial({
        map: rockTex,
        color: '#5a6672',
        roughness: 0.95,
        metalness: 0.05,
      }),
      monolithStone: new THREE.MeshStandardMaterial({
        map: monolithTex,
        color: '#c2cbd2',
        roughness: 0.88,
        metalness: 0.04,
      }),
      monolithStonePale: new THREE.MeshStandardMaterial({
        map: monolithTex,
        color: '#d8dee3',
        roughness: 0.86,
        metalness: 0.03,
      }),
      weatheredMetal: new THREE.MeshStandardMaterial({
        map: metalTex,
        color: '#8f9ba6',
        roughness: 0.64,
        metalness: 0.56,
      }),
      darkIron: new THREE.MeshStandardMaterial({
        color: '#414a54',
        roughness: 0.72,
        metalness: 0.62,
      }),
      cloudDeck: new THREE.MeshStandardMaterial({
        color: '#dce4ed',
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      cloudWisp: new THREE.MeshStandardMaterial({
        color: '#edf2f7',
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
      distantPeak: new THREE.MeshStandardMaterial({
        color: '#738599',
        roughness: 0.96,
        metalness: 0.02,
      }),
      theTopSilhouette: new THREE.MeshStandardMaterial({
        color: '#6d7c8f',
        roughness: 0.92,
        metalness: 0.08,
      }),
      theTopGoldGlow: new THREE.MeshStandardMaterial({
        color: '#fff4da',
        emissive: '#f0c678',
        emissiveIntensity: 1.55,
        roughness: 0.25,
      }),
      summitBeaconGlow: new THREE.MeshStandardMaterial({
        color: '#fff6e2',
        emissive: '#ffd585',
        emissiveIntensity: 1.9,
        roughness: 0.2,
      }),
      weatheredFabric: new THREE.MeshStandardMaterial({
        color: '#c8d1da',
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    };

    this.theTopGlowMat = this.mats.theTopGoldGlow;

    for (const m of Object.values(this.mats)) {
      this.rendererManager.registerManagedMaterial(m);
    }
  }

  // ===========================================================================
  // CLOUD LAYERS & DISTANT MOUNTAIN SILHOUETTES
  // ===========================================================================
  private buildCloudLayersAndDistantPeaks(): void {
    // Enormous multi-tiered cloud sheets swallowing the lower world
    const decks: Array<{ y: number; z: number; rx: number; rz: number; op: number }> = [
      { y: 398, z: -460, rx: 460, rz: 460, op: 0.22 },
      { y: 416, z: -510, rx: 520, rz: 520, op: 0.16 },
      { y: 448, z: -560, rx: 560, rz: 560, op: 0.14 },
      { y: 486, z: -610, rx: 600, rz: 600, op: 0.13 },
      { y: 526, z: -680, rx: 640, rz: 640, op: 0.12 },
    ];
    for (const d of decks) {
      const mat = this.mats.cloudDeck.clone();
      mat.opacity = d.op;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(d.rx, d.rz), mat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(0, d.y, d.z);
      this.root.add(plane);
    }

    // Soft sculpted cloud banks drifting between the rocky formations
    const cloudBanks: Array<[number, number, number, number, number, number]> = [
      [-48, 409, -445, 36, 5.5, 24],
      [52, 414, -462, 40, 6.0, 26],
      [-58, 438, -500, 44, 6.5, 30],
      [60, 446, -520, 46, 7.0, 28],
      [-64, 474, -565, 50, 7.5, 32],
      [66, 480, -580, 48, 7.0, 32],
      [-70, 508, -630, 56, 8.0, 36],
      [72, 514, -645, 54, 8.0, 34],
      [-52, 540, -700, 58, 8.5, 38],
      [56, 544, -715, 58, 8.5, 38],
    ];
    const cloudGeo = new THREE.DodecahedronGeometry(1, 1);
    for (const [cx, cy, cz, sx, sy, sz] of cloudBanks) {
      const puff = new THREE.Mesh(cloudGeo, this.mats.cloudWisp);
      puff.position.set(cx, cy, cz);
      puff.scale.set(sx, sy, sz);
      this.root.add(puff);
    }

    // Distant jagged mountain silhouettes emerging through the cloud sea
    const distantMountains: Array<{ pos: [number, number, number]; r: number; h: number; rotY: number }> = [
      { pos: [-125, 445, -470], r: 44, h: 130, rotY: 0.4 },
      { pos: [130, 452, -490], r: 48, h: 142, rotY: 1.2 },
      { pos: [-145, 478, -555], r: 52, h: 160, rotY: 2.1 },
      { pos: [148, 484, -575], r: 50, h: 155, rotY: 0.7 },
      { pos: [-138, 512, -645], r: 56, h: 175, rotY: 1.8 },
      { pos: [142, 518, -665], r: 54, h: 170, rotY: 2.7 },
      { pos: [-120, 540, -740], r: 48, h: 158, rotY: 0.9 },
      { pos: [122, 544, -755], r: 50, h: 164, rotY: 1.5 },
    ];
    for (const m of distantMountains) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(m.r, m.h, 6), this.mats.distantPeak);
      peak.position.set(...m.pos);
      peak.rotation.y = m.rotY;
      this.root.add(peak);

      // Secondary shoulder ridge
      const shoulder = new THREE.Mesh(
        new THREE.ConeGeometry(m.r * 0.65, m.h * 0.72, 5),
        this.mats.distantPeak,
      );
      shoulder.position.set(m.pos[0] + (m.pos[0] > 0 ? -18 : 18), m.pos[1] - 18, m.pos[2] + 14);
      shoulder.rotation.y = m.rotY + 0.9;
      this.root.add(shoulder);
    }
  }

  // ===========================================================================
  // GEOMETRY HELPERS (Climbable Surfaces, Rock Spires, Overhead Bars, Props)
  // ===========================================================================
  private addPlatformBox(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    surface: SurfaceType,
    mat: THREE.MeshStandardMaterial,
    options?: {
      narrow?: boolean;
      withRockUnderbody?: number;
      withMonolithColumn?: number;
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

    if (options?.withRockUnderbody && options.withRockUnderbody > 0) {
      this.addRockUnderbody(pos[0], pos[1] - size[1] * 0.5, pos[2], Math.max(size[0], size[2]) * 0.62, options.withRockUnderbody);
    }

    if (options?.withMonolithColumn && options.withMonolithColumn > 0) {
      const colH = options.withMonolithColumn;
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(size[0] * 0.72, colH, size[2] * 0.72),
        this.mats.monolithStone,
      );
      col.position.set(pos[0], pos[1] - size[1] * 0.5 - colH * 0.5, pos[2]);
      col.receiveShadow = true;
      this.root.add(col);
    }
  }

  private addRockUnderbody(x: number, topY: number, z: number, radius: number, depth: number): void {
    const crag = new THREE.Mesh(
      new THREE.ConeGeometry(radius, depth, 6),
      this.mats.alpineRockDark,
    );
    crag.rotation.x = Math.PI;
    crag.rotation.y = (x * 0.37 + z * 0.21) % (Math.PI * 2);
    crag.position.set(x, topY - depth * 0.5, z);
    crag.receiveShadow = true;
    this.root.add(crag);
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
   * Registers an overhead swing bar (strictly OVERHEAD_SWING, never a ledge) with
   * weathered alpine steel gantry frame supports so bars feel architecturally grounded.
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

    // Overhead weathered metal truss hangers (above the bar so swing clearance below is 100% open)
    const topS = new THREE.Vector3(s.x, s.y + frameHeight, s.z);
    const topE = new THREE.Vector3(e.x, e.y + frameHeight, e.z);
    this.steelStruts.push({ start: s.clone(), end: topS, radius: 0.05 });
    this.steelStruts.push({ start: e.clone(), end: topE, radius: 0.05 });
    this.steelStruts.push({ start: topS.clone(), end: topE.clone(), radius: 0.075 });

    // End caps
    for (const pt of [s, e]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), this.mats.darkIron);
      cap.position.copy(pt);
      this.root.add(cap);
    }

    const normal = new THREE.Vector3(0, -1, 0);
    this.catchSystem.registerSurface({
      id: `AE_BAR_${++this.catchIdCounter}`,
      kind,
      interactionType: 'OVERHEAD_SWING',
      shape: 'bar',
      start: s,
      end: e,
      normal,
      surface: 'rusted_steel',
      reachRadius: kind === 'precision' ? 1.18 : 1.38,
      label,
    });
  }

  /**
   * Decorative towering rocky spire flanking the route (strictly non-blocking).
   */
  private addDecorativeRockFormation(
    pos: [number, number, number],
    radius: number,
    height: number,
    rotY = 0,
    tiltZ = 0,
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(0, rotY, tiltZ);

    const upper = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 6),
      this.mats.alpineRock,
    );
    upper.position.y = height * 0.25;
    upper.receiveShadow = true;
    g.add(upper);

    const lower = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.85, height * 0.72, 6),
      this.mats.alpineRockDark,
    );
    lower.rotation.x = Math.PI;
    lower.position.y = -height * 0.36;
    g.add(lower);

    this.root.add(g);
  }

  /**
   * Mysterious weathered carved stone monolith / obelisk for environmental storytelling.
   */
  private addStoneMonolithPillar(
    pos: [number, number, number],
    width: number,
    height: number,
    tiltX = 0,
    tiltZ = 0,
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(tiltX, 0, tiltZ);

    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, width),
      this.mats.monolithStone,
    );
    shaft.position.y = height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    // Subtle carved band ring near top
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.14, 0.22, width + 0.14),
      this.mats.monolithStonePale,
    );
    band.position.y = height * 0.82;
    g.add(band);

    this.root.add(g);
  }

  /**
   * Abandoned high-altitude anemometer / wind-vane mast with gently spinning rotor.
   */
  private addAnemometerMast(pos: [number, number, number], height = 3.8): void {
    const g = new THREE.Group();
    g.position.set(...pos);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.08, height, 8),
      this.mats.darkIron,
    );
    pole.position.y = height * 0.5;
    g.add(pole);

    const rotor = new THREE.Group();
    rotor.position.y = height;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.03, 0.03), this.mats.weatheredMetal);
      arm.position.set(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32);
      arm.rotation.y = -a;
      rotor.add(arm);

      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), this.mats.weatheredMetal);
      cup.position.set(Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65);
      rotor.add(cup);
    }
    g.add(rotor);
    this.animatedParts.push({
      object: rotor,
      axis: 'y',
      mode: 'spin',
      baseRot: 0,
      amp: 0,
      speed: 2.4 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
    });

    this.root.add(g);
  }

  /**
   * Broken observation arch / weathered steel survey frame flanking a deck.
   */
  private addBrokenObservationFrame(pos: [number, number, number], width: number, height: number, yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.y = yaw;

    for (const sx of [-width * 0.5, width * 0.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, height, 0.32), this.mats.weatheredMetal);
      col.position.set(sx, height * 0.5, 0);
      g.add(col);
    }
    // Fractured top lintel (tilted slightly as if broken by altitude storms)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.28, 0.36), this.mats.weatheredMetal);
    lintel.position.set(-width * 0.14, height - 0.1, 0);
    lintel.rotation.z = -0.14;
    g.add(lintel);

    this.root.add(g);
  }

  /**
   * Weathered fluttering wind-cloth strip mounted on a grounded stone/metal stake.
   */
  private addWindClothMarker(pos: [number, number, number], height = 2.6): void {
    const g = new THREE.Group();
    g.position.set(...pos);

    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, height, 6), this.mats.darkIron);
    stake.position.y = height * 0.5;
    g.add(stake);

    const clothPivot = new THREE.Group();
    clothPivot.position.set(0, height - 0.12, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.32), this.mats.weatheredFabric);
    cloth.position.set(0.58, -0.12, 0);
    clothPivot.add(cloth);
    g.add(clothPivot);

    this.animatedParts.push({
      object: clothPivot,
      axis: 'y',
      mode: 'sway',
      baseRot: 0.15,
      amp: 0.24,
      speed: 2.8 + Math.random() * 0.8,
      phase: pos[0] * 0.3 + pos[2] * 0.15,
    });

    this.root.add(g);
  }

  // ===========================================================================
  // SECTION A — THE CLOUDLINE (y = 402.5m -> 431.2m)
  // Seamless transition from THE LAST STREET OVERLOOK (WNE16 at [0.4, 402.5, -415.6])
  // Streets disappear beneath clouds into cold stone ledges & weathered survey frames.
  // ===========================================================================
  private buildSectionA_TheCloudline(): void {
    // AEA1: Cloudline Stone Bridgehead (North of WNE16 z = -419.9, gap 2.1m, top = 403.15m, dy = +0.65m)
    this.addPlatformBox([0.4, 402.8, -424.6], [8.6, 0.7, 5.2], 'Cloudline Threshold AEA1', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 14,
      withTrimLedge: 'south',
    });

    const signA = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'REGION 05-A // ELEV +403M',
        title: 'THE CLOUDLINE',
        lines: [
          'RESIDENTIAL ZONE TERMINATED BELOW CLOUD DECK',
          'EXPOSED HIGH-ALTITUDE STONE STRUCTURES AHEAD',
        ],
        accent: '#a9c6de',
      },
      this.rendererManager,
    );
    signA.position.set(-3.4, 404.55, -424.6);
    signA.rotation.y = 0.55;
    this.root.add(signA);
    this.addAnemometerMast([4.0, 403.15, -426.4], 3.4);

    // AEA2: First Alpine Rock Shelf (North -Z, top = 405.25m, dy = +2.10m mantle)
    this.addPlatformBox([0.4, 404.9, -431.4], [5.8, 0.7, 4.6], 'Alpine Rock Shelf AEA2', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 18,
      withTrimLedge: 'south',
    });

    // AEA3: Weathered Steel Survey Platform (East +X, top = 406.35m, dy = +1.10m jump)
    this.addPlatformBox([6.4, 406.0, -434.0], [3.6, 0.7, 3.6], 'Survey Platform AEA3', 'rusted_steel', this.mats.weatheredMetal, {
      withMonolithColumn: 12,
      withTrimLedge: 'west',
    });

    // AEA4: Upper Rock Buttress (East +X, top = 408.45m, dy = +2.10m mantle)
    this.addPlatformBox([11.8, 408.1, -434.0], [3.8, 0.7, 3.8], 'Rock Buttress AEA4', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 22,
      withTrimLedge: 'west',
    });
    this.addWindClothMarker([13.2, 408.45, -432.6], 2.5);

    // AEA5 -> AEA6: Overhead Steel Survey Bars heading North (-Z)
    this.addOverheadBar([10.0, 411.6, -438.6], [13.6, 411.6, -438.6], 'auto', 'Cloudline Survey Bar AEA5');
    this.addOverheadBar([10.0, 413.3, -442.4], [13.6, 413.3, -442.4], 'precision', 'Cloudline Precision Bar AEA6');

    // AEA7: Cloud-Piercing Observation Deck (top = 413.45m)
    this.addPlatformBox([11.8, 413.1, -447.8], [5.0, 0.7, 4.8], 'Observation Deck AEA7', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 20,
      withTrimLedge: 'south',
    });
    this.addBrokenObservationFrame([11.8, 413.45, -449.8], 4.4, 3.2, 0);

    // AEA8: Narrow Weathered Metal Catwalk Beam heading West (-X, narrow: true!)
    this.addPlatformBox([6.1, 413.3, -447.8], [6.4, 0.4, 0.48], 'Cloudline Metal Beam AEA8', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });

    // AEA9: Cold Granite Outcrop (West -X, top = 415.55m, dy = +2.05m mantle)
    this.addPlatformBox([0.6, 415.2, -447.8], [4.2, 0.7, 4.0], 'Granite Outcrop AEA9', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 24,
      withTrimLedge: 'east',
    });

    // AEA10: Fractured Stone Pillar (North -Z, top = 417.65m, dy = +2.10m mantle)
    this.addPlatformBox([0.6, 417.3, -454.2], [3.6, 0.7, 3.6], 'Fractured Stone Pillar AEA10', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 16,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 EXPOSED PRECISION VARIETY (replaces repetitive 4-box stone mantle chain AEA9->AEA12!):
    // Precision survey bar AEA11-BAR spanning the chasm from AEA10 -> compact exposed rock needle AEA11b!
    this.addOverheadBar([-3.0, 420.5, -456.0], [-3.0, 420.5, -452.4], 'precision', 'Broken Bridge Precision Bar AEA11-BAR');
    this.addPlatformBox([-6.4, 419.0, -454.2], [2.8, 0.7, 2.8], 'Exposed Spire Needle AEA11b', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 22,
      withTrimLedge: 'east',
      trimKind: 'precision',
    });
    this.addStoneMonolithPillar([-8.1, 419.35, -455.8], 0.7, 4.0, 0, 0.08);

    // AEA12: Cloudline Monolith Step (North -Z, top = 420.85m, dy = +1.5m crisp jump/mantle)
    this.addPlatformBox([-6.0, 420.5, -460.8], [3.8, 0.7, 3.8], 'Cloudline Monolith Step AEA12', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 25,
      withTrimLedge: 'south',
    });

    // AEA13 -> AEA14: Twin Overhead Bars heading North (-Z)
    this.addOverheadBar([-7.8, 424.0, -465.4], [-4.2, 424.0, -465.4], 'auto', 'Mist Span Bar AEA13');
    this.addOverheadBar([-7.8, 425.7, -469.5], [-4.2, 425.7, -469.5], 'precision', 'Upper Cloudline Bar AEA14');

    // PHASE 8.2 FALL-RECOVERY: Lower mountain ledge beneath AEA13-AEA14 mist span
    this.addPlatformBox([-6.0, 420.2, -467.4], [2.4, 0.5, 2.2], 'Lower Cloudline Recovery Ledge REC-AEA', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 14,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });

    // AEA15: High Cloudline Landing (top = 425.85m)
    this.addPlatformBox([-6.0, 425.5, -474.6], [4.6, 0.7, 4.4], 'High Cloudline Landing AEA15', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 26,
      withTrimLedge: 'south',
    });

    // AEA16: Narrow Granite Spur East (East +X, top = 427.95m, dy = +2.10m mantle, compact & offset)
    this.addPlatformBox([-0.6, 427.6, -473.8], [3.4, 0.7, 3.4], 'Granite Step AEA16', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 24,
      withTrimLedge: 'west',
    });

    // AEA17: Broken Peaks Approach (East +X, diagonal leap, top = 429.95m)
    this.addPlatformBox([4.8, 429.6, -475.2], [3.8, 0.7, 3.8], 'Broken Peaks Approach AEA17', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 28,
      withTrimLedge: 'west',
    });

    // Flanking enormous rocky formations framing Section A
    this.addDecorativeRockFormation([-28, 412, -448], 14, 48, 0.5, 0.04);
    this.addDecorativeRockFormation([32, 420, -462], 16, 56, 1.8, -0.05);
  }

  // ===========================================================================
  // SECTION B — THE BROKEN PEAKS (y = 431.2m -> 462.0m)
  // Enormous separated rocky formations, narrow ridges, rock ledges, overhangs,
  // suspended stone slab (EnvironmentSystem), long jumps & canyon swing chain.
  // ===========================================================================
  private buildSectionB_TheBrokenPeaks(): void {
    // AEB1: Broken Peaks Base Ridge (North -Z from AEA17, top = 431.2m, dy = +1.25m jump)
    this.addPlatformBox([4.8, 430.8, -482.0], [7.4, 0.8, 6.8], 'Broken Peaks Base AEB1', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 34,
      withTrimLedge: 'south',
    });

    const signB = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'REGION 05-B // ELEV +431M',
        title: 'THE BROKEN PEAKS',
        lines: [
          'FRACTURED ALPINE SPIRES — EXTREME EXPOSURE',
          'EXPECT NARROW RIDGES & SUSPENDED FORMATIONS',
        ],
        accent: '#a9c6de',
      },
      this.rendererManager,
    );
    signB.position.set(8.0, 432.6, -482.0);
    signB.rotation.y = -0.62;
    this.root.add(signB);

    // AEB2: Narrow Knife-Edge Stone Ridge heading North (-Z, narrow: true!)
    this.addPlatformBox([4.8, 431.2, -488.6], [0.46, 0.4, 6.4], 'Knife-Edge Ridge AEB2', 'concrete', this.mats.alpineRockDark, {
      narrow: true,
    });

    // AEB3: First Separated Peak Ledge (North -Z, top = 433.5m, dy = +2.10m mantle)
    this.addPlatformBox([4.8, 433.1, -494.6], [4.2, 0.8, 4.0], 'Separated Peak Ledge AEB3', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 36,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 ALTERNATIVE ROUTE (AEB-ALT): Exposed East Cliffside Sky-Line from AEB3 -> AEB12!
    // Skips the long West loop (AEB4..AEB11) via tiny rock needles and two high-exposure Cyan precision bars!
    this.addPlatformBox([8.8, 435.2, -499.0], [2.4, 0.8, 2.4], 'Cliffside Spire Needle AEB-ALT1', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 24,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });
    this.addOverheadBar([7.4, 439.0, -503.0], [10.4, 439.0, -503.0], 'precision', 'Cliffside Sky Bar AEB-ALT2');
    this.addPlatformBox([9.0, 441.2, -506.4], [2.4, 0.8, 2.4], 'Cliffside Spire Needle AEB-ALT3', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 28,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });
    this.addOverheadBar([7.4, 445.2, -509.4], [10.4, 445.2, -509.4], 'precision', 'Cliffside Vault Bar AEB-ALT4');

    // AEB4: Separated Spire West (West -X, compact 3.4m spire, top = 434.5m, dy = +1.0m jump)
    this.addPlatformBox([-2.2, 434.1, -494.6], [3.4, 0.8, 3.4], 'Separated Spire AEB4', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 38,
      withTrimLedge: 'east',
    });

    // AEB5: Western Crag Ledge (West -X, compact 3.4m crag, top = 435.2m, dy = +0.7m long jump)
    this.addPlatformBox([-9.2, 434.8, -494.6], [3.6, 0.8, 3.6], 'Western Crag AEB5', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 40,
      withTrimLedge: 'east',
    });

    // AEB6: Overhang Rock Shelf (North -Z, top = 437.3m, dy = +2.10m mantle)
    this.addPlatformBox([-9.6, 436.9, -501.2], [4.0, 0.8, 4.0], 'Overhang Rock Shelf AEB6', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 34,
      withTrimLedge: 'south',
    });

    // Natural overhead stone arch framing AEB7 (EnvironmentSystem unstable suspended slab at [-9.6, 438.0, -507.6])
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.4, 2.2), this.mats.alpineRockDark);
    archBeam.position.set(-9.6, 449.5, -507.6);
    this.root.add(archBeam);
    this.addDecorativeRockFormation([-18.5, 443, -507.6], 5.5, 28, 0.8, 0.14);
    this.addDecorativeRockFormation([-0.5, 443, -507.6], 5.0, 26, 2.1, -0.14);

    // AEB8: North Peak Buttress (North -Z past suspended slab, top = 440.3m, dy = +2.08m mantle)
    this.addPlatformBox([-9.6, 439.9, -513.8], [4.4, 0.8, 4.2], 'North Peak Buttress AEB8', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 38,
      withTrimLedge: 'south',
    });

    // AEB9 -> AEB10 -> AEB11: Exposed 3-Bar Canyon Swing Chain heading East (+X)
    this.addOverheadBar([-5.0, 443.4, -515.6], [-5.0, 443.4, -512.0], 'auto', 'Chasm Bar AEB9');
    this.addOverheadBar([-0.8, 445.0, -515.6], [-0.8, 445.0, -512.0], 'precision', 'Chasm Precision Bar AEB10');
    this.addOverheadBar([3.4, 446.65, -515.6], [3.4, 446.65, -512.0], 'auto', 'East Peak Bar AEB11');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Compact lower rock shelf beneath AEB10 canyon swing
    this.addPlatformBox([-0.8, 440.0, -513.8], [2.4, 0.5, 2.2], 'Lower Crag Recovery Shelf REC-AEB', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 14,
      withTrimLedge: 'west',
      trimKind: 'precision',
    });

    // AEB12: Eastern Peak Landing (top = 446.8m)
    this.addPlatformBox([9.2, 446.4, -513.8], [5.2, 0.8, 4.8], 'Eastern Peak Landing AEB12', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 42,
      withTrimLedge: 'west',
    });
    this.addAnemometerMast([11.2, 446.8, -515.4], 3.8);

    // AEB13b: Precision Survey Bar replacing repetitive double box-mantle (North -Z from AEB12 -> AEB14!)
    this.addOverheadBar([7.4, 450.2, -519.6], [11.0, 450.2, -519.6], 'precision', 'Spire Vault Bar AEB13b');

    // AEB14: High Peak Spire (North -Z, compact 3.6m landing, top = 451.0m)
    this.addPlatformBox([9.2, 450.6, -526.6], [3.8, 0.8, 3.8], 'High Peak Spire AEB14', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 38,
      withTrimLedge: 'south',
    });

    // AEB15: Narrow Fractured Bridge Beam heading West (-X, narrow: true!)
    this.addPlatformBox([3.4, 451.0, -526.6], [7.2, 0.4, 0.46], 'Fractured Bridge Beam AEB15', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });

    // AEB16: Suspended Stone Pillar (West -X, top = 453.3m, dy = +2.10m mantle)
    this.addPlatformBox([-2.6, 452.9, -526.6], [4.0, 0.8, 4.0], 'Suspended Stone Pillar AEB16', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 32,
      withTrimLedge: 'east',
    });

    // AEB17 -> AEB18: Twin Overhead Bars heading North (-Z)
    this.addOverheadBar([-4.4, 456.5, -531.2], [-0.8, 456.5, -531.2], 'precision', 'Spire Precision Bar AEB17');
    this.addOverheadBar([-4.4, 458.3, -535.4], [-0.8, 458.3, -535.4], 'auto', 'Altar Approach Bar AEB18');

    // AEB19: Altar Approach Shelf (top = 458.5m)
    this.addPlatformBox([-2.6, 458.1, -540.6], [4.4, 0.8, 4.2], 'Altar Approach Shelf AEB19', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 36,
      withTrimLedge: 'south',
    });

    // AEB20: Carved Stone Steps (North -Z, top = 460.6m, dy = +2.10m mantle)
    this.addPlatformBox([-2.6, 460.2, -546.8], [4.2, 0.8, 4.0], 'Carved Stone Steps AEB20', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 20,
      withTrimLedge: 'south',
    });

    // Enormous surrounding rocky spires
    this.addDecorativeRockFormation([-34, 448, -508], 18, 68, 1.1, 0.05);
    this.addDecorativeRockFormation([38, 456, -526], 20, 74, 2.3, -0.04);
  }

  // ===========================================================================
  // SECTION C — THE WIND ALTARS (y = 462.0m -> 493.1m)
  // Abandoned observation structures, weathered platforms, isolated towers,
  // wind-exposed bridges, and predictable crosswind gusts (EnvironmentSystem).
  // ===========================================================================
  private buildSectionC_TheWindAltars(): void {
    // AEC1: First Wind Altar Courtyard (North -Z from AEB20, top = 462.0m, dy = +1.40m jump)
    this.addPlatformBox([-2.6, 461.6, -554.0], [8.2, 0.8, 7.6], 'Wind Altar Courtyard AEC1', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 38,
      withTrimLedge: 'south',
    });

    const signC = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'REGION 05-C // ELEV +462M',
        title: 'THE WIND ALTARS',
        lines: [
          'ABANDONED HIGH-ALTITUDE OBSERVATORIES',
          'PERIODIC CROSSWINDS — WATCH STREAKS & BANNERS',
        ],
        accent: '#a9c6de',
      },
      this.rendererManager,
    );
    signC.position.set(-6.0, 463.4, -554.0);
    signC.rotation.y = 0.65;
    this.root.add(signC);

    // Carved stone altar obelisks & wind-cloth markers
    this.addStoneMonolithPillar([-5.8, 462.0, -557.0], 0.85, 5.4, 0, 0.04);
    this.addStoneMonolithPillar([0.8, 462.0, -557.0], 0.85, 4.6, 0, -0.05);
    this.addWindClothMarker([1.2, 462.0, -551.2], 2.8);

    // AEC2: Wind-Exposed Bridge East (+X, narrow: true!)
    this.addPlatformBox([5.2, 462.0, -554.0], [7.4, 0.4, 0.85], 'Wind-Exposed Bridge AEC2', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });
    this.addWindClothMarker([5.2, 462.2, -554.5], 2.4);

    // AEC3: Eastern Observation Tower Base (East +X, top = 464.2m, dy = +2.0m mantle)
    this.addPlatformBox([11.8, 463.8, -554.0], [4.8, 0.8, 4.8], 'Observation Tower Base AEC3', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 28,
      withTrimLedge: 'west',
    });
    this.addBrokenObservationFrame([13.8, 464.2, -554.0], 4.2, 4.2, Math.PI * 0.5);

    // PHASE 8.2 COMBINATION (breaks repetitive 3-box straight mantle AEC3->AEC5!):
    // Narrow wind-exposed steel beam -> running jump into Cyan Precision Survey Bar AEC4-BAR -> AEC5!
    this.addPlatformBox([11.8, 464.3, -558.4], [0.44, 0.4, 4.2], 'Wind Tower Beam AEC4a', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });
    this.addOverheadBar([10.0, 467.8, -562.4], [13.6, 467.8, -562.4], 'precision', 'Wind Tower Precision Bar AEC4-BAR');

    // AEC5: Observation Tower Upper Deck (North -Z, compact 4.0m, top = 468.4m)
    this.addPlatformBox([11.8, 468.0, -566.6], [4.0, 0.8, 4.0], 'Observation Tower Upper AEC5', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 26,
      withTrimLedge: 'south',
    });
    this.addAnemometerMast([13.4, 468.4, -568.0], 4.2);

    // AEC6 -> AEC7: Overhead Metal Frame Bars heading West (-X) between towers
    this.addOverheadBar([7.2, 471.6, -568.4], [7.2, 471.6, -564.8], 'auto', 'Altar Span Bar AEC6');
    this.addOverheadBar([3.0, 473.3, -568.4], [3.0, 473.3, -564.8], 'precision', 'Wind Altar Precision Bar AEC7');

    // PHASE 8.2 FALL-RECOVERY: Lower altar steel support bar beneath AEC6-AEC7 crosswind span
    this.addOverheadBar([5.1, 468.0, -568.2], [5.1, 468.0, -565.0], 'auto', 'Lower Altar Recovery Bar REC-AEC');

    // AEC8: Central Wind Altar Platform (top = 473.5m)
    this.addPlatformBox([-2.6, 473.1, -566.6], [5.4, 0.8, 5.2], 'Central Wind Altar AEC8', 'concrete', this.mats.monolithStonePale, {
      withMonolithColumn: 30,
      withTrimLedge: 'east',
    });
    this.addStoneMonolithPillar([-2.6, 473.5, -568.8], 1.1, 6.2, -0.05, 0);
    this.addWindClothMarker([-4.9, 473.5, -564.4], 2.8);

    // AEC9 is the EnvironmentSystem moving vertical stone lift at [-9.2, 473.5..478.2, -566.6]
    // Overhead stone gantry frame for AEC9 lift cables
    const liftGantry = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.7, 1.2), this.mats.weatheredMetal);
    liftGantry.position.set(-9.2, 485.0, -566.6);
    this.root.add(liftGantry);

    // AEC10: Western Wind Spire (North/South step from lift top 478.42m -> 480.2m, dy = +1.78m mantle!)
    this.addPlatformBox([-9.2, 479.8, -560.2], [4.4, 0.8, 4.2], 'Western Wind Spire AEC10', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 32,
      withTrimLedge: 'north',
    });

    // AEC11: Wind-Exposed Narrow Metal Bridge South (+Z, narrow: true!)
    this.addPlatformBox([-9.2, 480.3, -553.6], [0.48, 0.4, 6.8], 'Wind-Exposed Bridge AEC11', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });
    this.addWindClothMarker([-9.6, 480.5, -553.6], 2.5);

    // AEC12: Broken Observatory Deck (South +Z, top = 482.6m, dy = +2.10m mantle)
    this.addPlatformBox([-9.2, 482.2, -547.8], [4.4, 0.8, 4.2], 'Broken Observatory AEC12', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 30,
      withTrimLedge: 'north',
    });
    this.addBrokenObservationFrame([-9.2, 482.6, -546.0], 4.0, 3.6, 0);

    // AEC13: Suspended Monolith Slab (East +X, compact 3.4m, top = 483.8m, dy = +1.2m jump)
    this.addPlatformBox([-2.6, 483.4, -547.8], [3.6, 0.8, 3.6], 'Suspended Monolith AEC13', 'concrete', this.mats.monolithStonePale, {
      withMonolithColumn: 16,
      withTrimLedge: 'west',
    });

    // AEC14 -> AEC15: Twin Overhead Bars heading North (-Z) over the Central Altar Void
    this.addOverheadBar([-4.4, 487.0, -552.4], [-0.8, 487.0, -552.4], 'auto', 'High Altar Bar AEC14');
    this.addOverheadBar([-4.4, 488.8, -556.5], [-0.8, 488.8, -556.5], 'precision', 'Altar Capstone Bar AEC15');

    // AEC16: Upper Altar Capstone (top = 489.0m)
    this.addPlatformBox([-2.6, 488.6, -561.8], [4.4, 0.8, 4.2], 'Upper Altar Capstone AEC16', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 12,
      withTrimLedge: 'south',
    });

    // AEC17: Altar Exit Ledge (North -Z, top = 491.1m, dy = +2.10m mantle)
    this.addPlatformBox([-2.6, 490.7, -568.2], [4.2, 0.8, 4.0], 'Altar Exit Ledge AEC17', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 28,
      withTrimLedge: 'south',
    });

    // Isolated mysterious background observation towers emerging from the clouds
    this.addStoneMonolithPillar([-36, 462, -562], 5.5, 42, 0.03, -0.02);
    this.addStoneMonolithPillar([40, 466, -574], 6.0, 46, -0.02, 0.04);
  }

  // ===========================================================================
  // SECTION D — THE HIGH SILENCE (y = 493.1m -> 522.8m)
  // Sparse, intimidating, lonely verticality: large empty sky spaces, narrow
  // surfaces, difficult fair jumps, long exposed swings & resting platforms.
  // ===========================================================================
  private buildSectionD_TheHighSilence(): void {
    // AED1: High Silence Threshold (North -Z from AEC17, top = 493.1m, dy = +2.0m mantle)
    this.addPlatformBox([-2.6, 492.7, -575.4], [7.8, 0.8, 7.0], 'High Silence Threshold AED1', 'concrete', this.mats.monolithStonePale, {
      withMonolithColumn: 24,
      withTrimLedge: 'south',
    });

    const signD = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'REGION 05-D // ELEV +493M',
        title: 'THE HIGH SILENCE',
        lines: [
          'UPPER ATMOSPHERIC VOID — MINIMAL FOOTHOLDS',
          'NO FURTHER WIND STATIONS BEYOND THIS POINT',
        ],
        accent: '#cad8e6',
      },
      this.rendererManager,
    );
    signD.position.set(-5.8, 494.5, -575.4);
    signD.rotation.y = 0.6;
    this.root.add(signD);

    // AED2: Long Solitary Narrow Stone Spine heading North (-Z, narrow: true!)
    this.addPlatformBox([-2.6, 493.1, -583.4], [0.44, 0.4, 7.6], 'Solitary Stone Spine AED2', 'concrete', this.mats.monolithStone, {
      narrow: true,
    });

    // AED3: First Isolated Resting Platform (North -Z, compact 3.4m, top = 494.5m, dy = +1.2m jump)
    this.addPlatformBox([-2.6, 494.1, -592.0], [3.6, 0.8, 3.6], 'Isolated Resting Platform AED3', 'concrete', this.mats.monolithStonePale, {
      withRockUnderbody: 26,
      withTrimLedge: 'south',
    });

    // AED4: Distant Floating Stone Slab East (East +X, compact 3.4m, top = 495.2m, dy = +0.7m momentum jump)
    this.addPlatformBox([4.4, 494.8, -592.0], [3.4, 0.8, 3.4], 'Floating Stone Slab AED4', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 20,
      withTrimLedge: 'west',
    });

    // AED5 -> AED6 -> AED7: Long Exposed 3-Bar Sky Swing heading North (-Z)
    this.addOverheadBar([3.0, 498.3, -596.6], [6.6, 498.3, -596.6], 'precision', 'Silence Precision Bar AED5');
    this.addOverheadBar([3.0, 499.9, -600.8], [6.6, 499.9, -600.8], 'auto', 'Mid-Void Swing Bar AED6');
    this.addOverheadBar([3.0, 501.5, -605.0], [6.6, 501.5, -605.0], 'precision', 'High Void Precision Bar AED7');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Precision lower catch bar beneath AED6 sky swing
    this.addOverheadBar([3.2, 495.4, -600.8], [6.4, 495.4, -600.8], 'precision', 'Lower Silence Recovery Bar REC-AED');

    // AED8: Solitary Resting Platform (top = 501.7m) with stark stone bench overlooking the Stack below
    this.addPlatformBox([4.8, 501.3, -610.4], [5.0, 0.8, 4.8], 'Solitary Overlook AED8', 'concrete', this.mats.monolithStonePale, {
      withMonolithColumn: 22,
      withTrimLedge: 'south',
    });
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.45, 0.58), this.mats.monolithStone);
    bench.position.set(6.2, 501.92, -612.0);
    this.root.add(bench);

    // PHASE 8.2 ALTERNATIVE ROUTE (AED-ALT): High Silence East Void Line from AED8 -> AED14!
    // Bypasses the West stone-pillar loop (AED9..AED13) via tiny exposed rock needles & Cyan bar!
    this.addPlatformBox([9.0, 503.4, -614.2], [2.4, 0.8, 2.4], 'Void Line Spire AED-ALT1', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 24,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });
    this.addOverheadBar([7.5, 507.2, -618.0], [10.5, 507.2, -618.0], 'precision', 'Void Line Precision Bar AED-ALT2');
    this.addPlatformBox([9.0, 509.0, -622.6], [2.4, 0.8, 2.4], 'Void Line Spire AED-ALT3', 'concrete', this.mats.alpineRockDark, {
      withRockUnderbody: 28,
      withTrimLedge: 'south',
      trimKind: 'precision',
    });

    // AED9: Narrow Monolith Step West (West -X, compact 3.4m, top = 503.8m, dy = +2.10m mantle)
    this.addPlatformBox([-1.0, 503.4, -610.4], [3.4, 0.8, 3.4], 'Monolith Step AED9', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 18,
      withTrimLedge: 'east',
    });

    // AED10: Western Sky Island (West -X, compact 3.4m, top = 504.7m, dy = +0.9m long jump)
    this.addPlatformBox([-8.0, 504.3, -610.4], [3.4, 0.8, 3.4], 'Western Sky Island AED10', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 28,
      withTrimLedge: 'east',
    });

    // AED11: High Stone Pillar (North -Z, compact 3.4m, top = 506.8m, dy = +2.10m mantle)
    this.addPlatformBox([-8.4, 506.4, -616.6], [3.4, 0.8, 3.4], 'High Stone Pillar AED11', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 20,
      withTrimLedge: 'south',
    });

    // AED12: Second Sky Pillar (North -Z, compact 3.4m, top = 508.9m, dy = +2.10m mantle)
    this.addPlatformBox([-8.4, 508.5, -622.6], [3.6, 0.8, 3.6], 'Second Sky Pillar AED12', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 22,
      withTrimLedge: 'south',
    });

    // AED13: Ultra-Clean Narrow Steel Beam heading East (+X, narrow: true!)
    this.addPlatformBox([-2.0, 509.1, -622.6], [7.2, 0.4, 0.44], 'High Silence Steel Beam AED13', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });

    // AED14: Quiet Stone Landing (East +X, top = 511.4m, dy = +2.10m mantle)
    this.addPlatformBox([4.4, 511.0, -622.6], [4.2, 0.8, 4.2], 'Quiet Stone Landing AED14', 'concrete', this.mats.monolithStonePale, {
      withRockUnderbody: 24,
      withTrimLedge: 'west',
    });

    // AED15 -> AED16: Exposed Overhead Swing Pair heading North (-Z)
    this.addOverheadBar([2.6, 514.6, -627.4], [6.2, 514.6, -627.4], 'precision', 'Silence Approach Bar AED15');
    this.addOverheadBar([2.6, 516.4, -631.6], [6.2, 516.4, -631.6], 'auto', 'Horizon Swing Bar AED16');

    // AED17: Isolated Overlook Platform (top = 516.6m)
    this.addPlatformBox([4.4, 516.2, -636.8], [4.6, 0.8, 4.4], 'Isolated Overlook AED17', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 28,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 EXPOSED PRECISION (replaces repetitive 3-box straight staircase AED17->AED19!):
    // Precision sky bar AED18-BAR launching from AED17 directly onto compact capstone AED19!
    this.addOverheadBar([2.6, 520.2, -642.8], [6.2, 520.2, -642.8], 'precision', 'High Silence Vault Bar AED18-BAR');

    // AED19: Compact Sky Capstone (North -Z, top = 520.8m)
    this.addPlatformBox([4.4, 520.4, -649.0], [3.6, 0.8, 3.6], 'Ascending Stone Block AED19', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 20,
      withTrimLedge: 'south',
    });
  }

  // ===========================================================================
  // SECTION E — THE LAST HORIZON (y = 522.8m -> 552.6m)
  // Culmination of every movement mechanic: momentum jumps, precision catches,
  // long swings, manual ledge mantles, narrow platforms, ending with THE TOP reveal.
  // ===========================================================================
  private buildSectionE_TheLastHorizon(): void {
    // AEE1: Last Horizon Staging Terrace (North -Z from AED19, top = 522.8m, dy = +2.0m mantle)
    this.addPlatformBox([4.4, 522.4, -656.0], [7.8, 0.8, 7.0], 'Last Horizon Terrace AEE1', 'concrete', this.mats.monolithStonePale, {
      withRockUnderbody: 34,
      withTrimLedge: 'south',
    });

    const signE = createWeatheredSignMesh(
      {
        width: 3.1,
        height: 1.45,
        header: 'REGION 05-E // ELEV +523M',
        title: 'THE LAST HORIZON',
        lines: [
          'FINAL EXPOSED ASCENT ABOVE THE CLOUD SEA',
          'ALL STRUCTURES TERMINATE AT OVERLOOK +553M',
        ],
        accent: '#f0d59c',
      },
      this.rendererManager,
    );
    signE.position.set(7.6, 524.2, -656.0);
    signE.rotation.y = -0.6;
    this.root.add(signE);

    // AEE2: Momentum Jump West (West -X, compact 3.4m, top = 523.9m, dy = +1.10m jump)
    this.addPlatformBox([-3.8, 523.5, -656.0], [3.4, 0.8, 3.4], 'Horizon Leap Stone AEE2', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 26,
      withTrimLedge: 'east',
    });

    // AEE3: Exposed Stone Spire (North -Z, compact 3.4m, top = 526.0m, dy = +2.10m mantle)
    this.addPlatformBox([-4.2, 525.6, -662.2], [3.6, 0.8, 3.6], 'Exposed Stone Spire AEE3', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 22,
      withTrimLedge: 'south',
    });

    // AEE4: Narrow Horizon Beam heading North (-Z, narrow: true!)
    this.addPlatformBox([-4.2, 526.0, -668.4], [0.44, 0.4, 6.6], 'Narrow Horizon Beam AEE4', 'rusted_steel', this.mats.weatheredMetal, {
      narrow: true,
    });

    // AEE5: High Anchor Deck (North -Z, top = 528.3m, dy = +2.10m mantle)
    this.addPlatformBox([-4.2, 527.9, -674.2], [4.0, 0.8, 4.0], 'High Anchor Deck AEE5', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 30,
      withTrimLedge: 'south',
    });

    // AEE6 -> AEE7 -> AEE8: Grand Culmination 3-Bar Precision Swing heading East (+X)
    this.addOverheadBar([0.5, 531.4, -676.0], [0.5, 531.4, -672.4], 'precision', 'Horizon Precision Bar AEE6');
    this.addOverheadBar([4.7, 533.0, -676.0], [4.7, 533.0, -672.4], 'auto', 'Skyline Apex Bar AEE7');
    this.addOverheadBar([8.9, 534.7, -676.0], [8.9, 534.7, -672.4], 'precision', 'Final Precision Bar AEE8');

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower horizon recovery bar beneath AEE7 grand swing
    this.addOverheadBar([4.7, 528.4, -676.0], [4.7, 528.4, -672.4], 'auto', 'Lower Horizon Recovery Bar REC-AEE');

    // AEE9: Horizon Buttress Landing (top = 534.9m)
    this.addPlatformBox([14.6, 534.5, -674.2], [5.0, 0.8, 4.8], 'Horizon Buttress AEE9', 'concrete', this.mats.monolithStonePale, {
      withRockUnderbody: 36,
      withTrimLedge: 'west',
    });

    // AEE10 -> AEE11 -> AEE12: Staggered Exposed Monolith Ascent (AEE11 offset south for mid-air turn!)
    this.addPlatformBox([14.6, 536.6, -680.4], [3.6, 0.8, 3.6], 'Horizon Mantle Step AEE10', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 18,
      withTrimLedge: 'south',
    });
    this.addPlatformBox([9.2, 538.7, -679.2], [3.0, 0.8, 3.0], 'Horizon Staggered Monolith AEE11', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 20,
      withTrimLedge: 'east',
    });
    this.addPlatformBox([3.8, 540.8, -680.4], [3.6, 0.8, 3.6], 'Horizon Mantle Step AEE12', 'concrete', this.mats.monolithStone, {
      withMonolithColumn: 22,
      withTrimLedge: 'east',
    });

    // AEE13: Final Sky Pillar (West -X, compact 3.4m, top = 541.9m, dy = +0.7m momentum jump)
    this.addPlatformBox([-3.0, 541.5, -680.4], [3.4, 0.8, 3.4], 'Final Sky Pillar AEE13', 'concrete', this.mats.alpineRock, {
      withRockUnderbody: 32,
      withTrimLedge: 'east',
    });

    // AEE14 -> AEE15: Final Twin Precision Overhead Bars heading North (-Z)
    this.addOverheadBar([-5.2, 545.1, -685.0], [-1.6, 545.1, -685.0], 'precision', 'Last Horizon Bar AEE14');
    this.addOverheadBar([-5.2, 546.9, -689.2], [-1.6, 546.9, -689.2], 'auto', 'Summit Approach Bar AEE15');

    // AEE16: Pre-Summit Stone Step (top = 547.1m)
    this.addPlatformBox([-3.4, 546.7, -694.4], [4.6, 0.8, 4.4], 'Pre-Summit Step AEE16', 'concrete', this.mats.monolithStone, {
      withRockUnderbody: 30,
      withTrimLedge: 'south',
    });

    // PHASE 8.2 EXPOSED FINALE (replaces repetitive 4-box straight staircase AEE16->AEE19!):
    // Narrow razor stone ridge AEE17a -> running jump into Cyan Precision Bar AEE17-BAR -> AEE18!
    this.addPlatformBox([-3.4, 547.2, -698.6], [0.42, 0.4, 4.2], 'Horizon Razor Ridge AEE17a', 'concrete', this.mats.alpineRockDark, {
      narrow: true,
    });
    this.addOverheadBar([-5.0, 550.8, -702.6], [-1.8, 550.8, -702.6], 'precision', 'Horizon Summit Bar AEE17-BAR');

    // AEE18: Final Mantle Threshold (North -Z, compact 3.8m, top = 551.3m)
    this.addPlatformBox([-3.4, 550.9, -706.6], [3.8, 0.8, 3.8], 'Final Threshold AEE18', 'concrete', this.mats.monolithStonePale, {
      withMonolithColumn: 24,
      withTrimLedge: 'south',
    });

    // AEE19: THE LAST HORIZON OVERLOOK — Region 05 Summit (top = 552.6m, dy = +1.30m final jump!)
    this.addPlatformBox([-3.4, 552.1, -714.8], [13.0, 1.0, 10.6], 'The Last Horizon Overlook AEE19', 'concrete', this.mats.monolithStonePale, {
      withRockUnderbody: 46,
      withTrimLedge: 'south',
    });

    // Framing ancient monolith pillars flanking the view of THE TOP
    this.addStoneMonolithPillar([-9.0, 552.6, -719.2], 1.15, 7.2, 0, 0.03);
    this.addStoneMonolithPillar([2.2, 552.6, -719.2], 1.15, 7.2, 0, -0.03);
    this.addAnemometerMast([-8.8, 552.6, -711.4], 3.6);
    this.addWindClothMarker([2.0, 552.6, -711.4], 3.0);

    // Summit Beacon Pedestal (warm sunlight-gold beacon)
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.68, 0.55, 16),
      this.mats.monolithStone,
    );
    pedestal.position.set(-3.4, 552.88, -718.6);
    this.root.add(pedestal);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.30, 1.25, 16),
      this.mats.summitBeaconGlow,
    );
    beacon.position.set(-3.4, 553.78, -718.6);
    this.root.add(beacon);
    this.summitBeaconMesh = beacon;

    const summitSign = createWeatheredSignMesh(
      {
        width: 4.2,
        height: 1.7,
        header: 'REGION 05 COMPLETE // ELEV +553M',
        title: 'THE LAST HORIZON',
        lines: [
          'END OF ABOVE EVERYTHING',
          'BEYOND THIS POINT: THE TOP',
          'NO FURTHER SURVEY RECORDS EXIST.',
        ],
        accent: '#ffd585',
      },
      this.rendererManager,
    );
    summitSign.position.set(-6.4, 554.2, -718.0);
    summitSign.rotation.y = 0.28;
    this.root.add(summitSign);
  }

  // ===========================================================================
  // ENORMOUS DISTANT NON-PLAYABLE REVEAL: THE TOP (unbuilt)
  // Towering, surreal, awe-inspiring silhouette emerging far above the clouds
  // directly North of THE LAST HORIZON OVERLOOK.
  // ===========================================================================
  private buildTheTopRevealSilhouette(): void {
    const group = new THREE.Group();
    group.name = 'THE_TOP_DISTANT_REVEAL';
    const cx = -3.4;
    const cz = -828.0;

    // 1. Colossal terraced monolithic base emerging from upper cloud sea
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(36, 48, 34, 8), this.mats.theTopSilhouette);
    tier1.position.set(cx, 578, cz);
    group.add(tier1);

    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(24, 34, 38, 8), this.mats.theTopSilhouette);
    tier2.position.set(cx, 612, cz);
    group.add(tier2);

    // 2. Vast central needle / citadel spire piercing into the stratosphere
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(6, 19, 96, 8), this.mats.theTopSilhouette);
    spire.position.set(cx, 676, cz);
    group.add(spire);

    // 3. Flanking monolithic buttress towers
    for (const [ox, oz, h] of [
      [-34, 14, 78],
      [34, 14, 82],
      [-24, -18, 92],
      [26, -16, 88],
    ]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(9.5, h, 9.5), this.mats.theTopSilhouette);
      tower.position.set(cx + ox, 592 + h * 0.5, cz + oz);
      group.add(tower);
    }

    // 4. Surreal broken halo ring suspended around the upper crown of THE TOP
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(32, 1.8, 8, 28, Math.PI * 1.45),
      this.mats.theTopSilhouette,
    );
    haloRing.position.set(cx, 692, cz);
    haloRing.rotation.set(Math.PI * 0.44, 0.25, 0.35);
    group.add(haloRing);

    // 5. Distant golden-white unreachable beacon / sunlight crown at the apex of THE TOP
    const apexCrown = new THREE.Mesh(new THREE.OctahedronGeometry(5.5, 0), this.mats.theTopGoldGlow);
    apexCrown.position.set(cx, 732, cz);
    group.add(apexCrown);
    this.animatedParts.push({
      object: apexCrown,
      axis: 'y',
      mode: 'spin',
      baseRot: 0,
      amp: 0,
      speed: 0.22,
      phase: 0,
    });

    // Cloud collar encircling the base of THE TOP
    const collarGeo = new THREE.DodecahedronGeometry(1, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(collarGeo, this.mats.cloudWisp);
      puff.position.set(cx + Math.cos(a) * 44, 570 + (i % 2) * 8, cz + Math.sin(a) * 32);
      puff.scale.set(28, 7, 22);
      group.add(puff);
    }

    this.root.add(group);
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.steelStruts, this.mats.weatheredMetal, 6, false);
    this.buildInstancedCylinders(this.cables, this.mats.darkIron, 5, false);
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
