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

export interface SwayingNeighborhoodPart {
  object: THREE.Object3D;
  axis: 'x' | 'z';
  baseRot: number;
  amp: number;
  speed: number;
  phase: number;
}

export interface NeighborhoodMaterials {
  sidingBlue: THREE.MeshStandardMaterial;
  sidingSage: THREE.MeshStandardMaterial;
  sidingCream: THREE.MeshStandardMaterial;
  sidingOchre: THREE.MeshStandardMaterial;
  roofShingles: THREE.MeshStandardMaterial;
  weatheredBrick: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  sidewalkConcrete: THREE.MeshStandardMaterial;
  weatheredWood: THREE.MeshStandardMaterial;
  whiteTrim: THREE.MeshStandardMaterial;
  poleWood: THREE.MeshStandardMaterial;
  foliageMuted: THREE.MeshStandardMaterial;
  foliageOlive: THREE.MeshStandardMaterial;
  soilDark: THREE.MeshStandardMaterial;
  windowWarmGlow: THREE.MeshStandardMaterial;
  streetlampGlow: THREE.MeshStandardMaterial;
  curtainFabric: THREE.MeshStandardMaterial;
  mailboxBlue: THREE.MeshStandardMaterial;
  toyRed: THREE.MeshStandardMaterial;
  cloudLayer: THREE.MeshStandardMaterial;
  aboveEverythingSilhouette: THREE.MeshStandardMaterial;
}

/**
 * Phase 5C: THE WRONG NEIGHBORHOOD — Fourth Major World Region of UP THE WRONG WAY (y = 282.5m -> 402.5m).
 *
 * Rises seamlessly above THE MACHINE's Ascension Shaft summit (ME15 at [3.0, 282.5, -217.2], North edge z = -221.2).
 * Five connected vertical residential sections:
 *   Section A — THE ARRIVAL           (y = 282.5m -> 300.6m)
 *   Section B — THE EMPTY STREETS     (y = 300.6m -> 325.5m)
 *   Section C — THE HOUSES ABOVE      (y = 325.5m -> 351.8m)
 *   Section D — THE IMPOSSIBLE BLOCK  (y = 351.8m -> 376.7m)
 *   Section E — THE LAST STREET       (y = 376.7m -> 402.5m) + Distant silhouette of ABOVE EVERYTHING
 */
export class TheWrongNeighborhoodBuilder {
  public readonly root = new THREE.Group();
  public readonly summitPos = new THREE.Vector3(0.4, 402.55, -415.6);
  public summitBeaconMesh: THREE.Mesh | null = null;
  public windowGlowMat!: THREE.MeshStandardMaterial;
  public readonly swayingParts: SwayingNeighborhoodPart[] = [];

  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly sharedMats: BottomMaterials;
  private readonly texLoader = new THREE.TextureLoader();
  private mats!: NeighborhoodMaterials;

  private catchIdCounter = 0;
  private readonly powerLines: CylinderInstance[] = [];
  private readonly woodPosts: CylinderInstance[] = [];
  private readonly metalPoles: CylinderInstance[] = [];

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
    this.root.name = 'THE_WRONG_NEIGHBORHOOD_WORLD';
  }

  build(): void {
    this.initMaterials();
    this.buildCloudLayers();
    this.buildSectionA_Arrival();
    this.buildSectionB_EmptyStreets();
    this.buildSectionC_HousesAbove();
    this.buildSectionD_ImpossibleBlock();
    this.buildSectionE_LastStreet();
    // Phase 5D: Real ABOVE EVERYTHING region now rises directly above WNE16 (placeholder silhouette retired)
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
    const sidingTex = this.loadTileTexture('assets/textures/suburban_siding_albedo.jpg', 1, 1);
    const shingleTex = this.loadTileTexture('assets/textures/roof_shingles_albedo.jpg', 1, 1);
    const brickTex = this.loadTileTexture('assets/textures/weathered_brick_albedo.jpg', 1, 1);
    const asphaltTex = this.loadTileTexture('assets/textures/asphalt_road_albedo.jpg', 1, 1);
    const concreteTex = this.loadTileTexture('assets/textures/concrete_albedo.jpg', 1, 1);
    const woodTex = this.loadTileTexture('assets/textures/wood_plank_albedo.jpg', 1, 1);

    this.mats = {
      sidingBlue: new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: '#8da3b3',
        roughness: 0.86,
        metalness: 0.03,
      }),
      sidingSage: new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: '#96a89a',
        roughness: 0.86,
        metalness: 0.03,
      }),
      sidingCream: new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: '#cfc9bc',
        roughness: 0.88,
        metalness: 0.02,
      }),
      sidingOchre: new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: '#c2a98d',
        roughness: 0.86,
        metalness: 0.03,
      }),
      roofShingles: new THREE.MeshStandardMaterial({
        map: shingleTex,
        color: '#6b6f75',
        roughness: 0.92,
        metalness: 0.04,
      }),
      weatheredBrick: new THREE.MeshStandardMaterial({
        map: brickTex,
        color: '#9f7264',
        roughness: 0.89,
        metalness: 0.04,
      }),
      asphaltRoad: new THREE.MeshStandardMaterial({
        map: asphaltTex,
        color: '#6e7278',
        roughness: 0.94,
        metalness: 0.03,
      }),
      sidewalkConcrete: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: '#c8c6be',
        roughness: 0.90,
        metalness: 0.02,
      }),
      weatheredWood: new THREE.MeshStandardMaterial({
        map: woodTex,
        color: '#9e8870',
        roughness: 0.88,
        metalness: 0.02,
      }),
      whiteTrim: new THREE.MeshStandardMaterial({
        color: '#d8d4ca',
        roughness: 0.82,
        metalness: 0.03,
      }),
      poleWood: new THREE.MeshStandardMaterial({
        map: woodTex,
        color: '#6d5b49',
        roughness: 0.91,
        metalness: 0.02,
      }),
      foliageMuted: new THREE.MeshStandardMaterial({
        color: '#5f765c',
        roughness: 0.92,
        metalness: 0.02,
      }),
      foliageOlive: new THREE.MeshStandardMaterial({
        color: '#738262',
        roughness: 0.92,
        metalness: 0.02,
      }),
      soilDark: new THREE.MeshStandardMaterial({
        color: '#584e43',
        roughness: 0.96,
        metalness: 0.01,
      }),
      windowWarmGlow: new THREE.MeshStandardMaterial({
        color: '#fff1c8',
        emissive: '#f5b95b',
        emissiveIntensity: 1.55,
        roughness: 0.25,
        metalness: 0.05,
      }),
      streetlampGlow: new THREE.MeshStandardMaterial({
        color: '#fff3d1',
        emissive: '#ffc466',
        emissiveIntensity: 2.0,
        roughness: 0.2,
      }),
      curtainFabric: new THREE.MeshStandardMaterial({
        color: '#e5dfd2',
        roughness: 0.94,
        metalness: 0.0,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      }),
      mailboxBlue: new THREE.MeshStandardMaterial({
        color: '#4e6c82',
        roughness: 0.65,
        metalness: 0.35,
      }),
      toyRed: new THREE.MeshStandardMaterial({
        color: '#a84f44',
        roughness: 0.62,
        metalness: 0.18,
      }),
      cloudLayer: new THREE.MeshStandardMaterial({
        color: '#dde3eb',
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      aboveEverythingSilhouette: new THREE.MeshStandardMaterial({
        color: '#4b5a6e',
        roughness: 0.92,
        metalness: 0.06,
      }),
    };

    this.windowGlowMat = this.mats.windowWarmGlow;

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
        uvAttr.setXY(i, uvAttr.getX(i) * (maxDim * 0.24), uvAttr.getY(i) * (maxDim * 0.24));
      }
    }
    const mat = options?.matOverride ?? this.mats.sidewalkConcrete;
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
   * Playable suspended road or sidewalk slab with thick earth/concrete under-slab
   * and optional faded road markings.
   */
  private addRoadSlab(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    options?: {
      isAsphalt?: boolean;
      curbSide?: 'west' | 'east' | 'north' | 'south';
      centerDashAxis?: 'x' | 'z';
      crosswalkZ?: number;
    },
  ): void {
    const mat = options?.isAsphalt ? this.mats.asphaltRoad : this.mats.sidewalkConcrete;
    this.addBlock(pos, size, 'concrete', { label, matOverride: mat });

    // Under-slab structural earth/concrete thickness (non-climbable decorative)
    const under = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] * 0.92, 0.55, size[2] * 0.92),
      this.mats.soilDark,
    );
    under.position.set(pos[0], pos[1] - size[1] * 0.5 - 0.275, pos[2]);
    this.root.add(under);

    const topY = pos[1] + size[1] * 0.5 + 0.015;
    if (options?.centerDashAxis === 'z') {
      for (let dz = -size[2] * 0.35; dz <= size[2] * 0.35; dz += 2.2) {
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.02, 1.15),
          this.sharedMats.autoRail,
        );
        dash.position.set(pos[0], topY, pos[2] + dz);
        this.root.add(dash);
      }
    } else if (options?.centerDashAxis === 'x') {
      for (let dx = -size[0] * 0.35; dx <= size[0] * 0.35; dx += 2.2) {
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.02, 0.16),
          this.sharedMats.autoRail,
        );
        dash.position.set(pos[0] + dx, topY, pos[2]);
        this.root.add(dash);
      }
    }

    if (options?.crosswalkZ !== undefined) {
      for (let dx = -size[0] * 0.36; dx <= size[0] * 0.36; dx += 1.05) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.02, 1.8),
          this.mats.whiteTrim,
        );
        stripe.position.set(pos[0] + dx, topY, options.crosswalkZ);
        this.root.add(stripe);
      }
    }
  }

  /**
   * Playable rooftop deck with weathered asphalt shingles, white fascia eave trim,
   * and an architectural house body beneath it (strictly non-climbable below the roof ledge).
   */
  private addRooftopDeck(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    options?: {
      sidingMat?: THREE.MeshStandardMaterial;
      houseHeight?: number;
      litWindowFace?: 'south' | 'north' | 'east' | 'west';
      chimneyCorner?: [number, number];
      lowerTiltZ?: number;
    },
  ): void {
    // Playable shingle rooftop slab (climbable ledge!)
    this.addBlock(pos, size, 'shingles', {
      label,
      matOverride: this.mats.roofShingles,
    });

    // Crisp white wooden eave fascia trim around roof rim (visual only)
    const eaveY = pos[1] - size[1] * 0.25;
    const fasciaN = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] + 0.14, 0.18, 0.08),
      this.mats.whiteTrim,
    );
    fasciaN.position.set(pos[0], eaveY, pos[2] - size[2] * 0.5 - 0.02);
    this.root.add(fasciaN);
    const fasciaS = fasciaN.clone();
    fasciaS.position.z = pos[2] + size[2] * 0.5 + 0.02;
    this.root.add(fasciaS);

    // Suspended house body below the playable rooftop (decorative, non-climbable so walls never cause unwanted catches!)
    const h = options?.houseHeight ?? 4.6;
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(pos[0], pos[1] - size[1] * 0.5 - h * 0.5, pos[2]);
    if (options?.lowerTiltZ) {
      bodyGroup.rotation.z = options.lowerTiltZ;
    }

    const bw = size[0] * 0.90;
    const bd = size[2] * 0.90;
    const siding = options?.sidingMat ?? this.mats.sidingBlue;
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, h, bd), siding);
    body.castShadow = true;
    body.receiveShadow = true;
    bodyGroup.add(body);

    // Foundation beam underneath the floating house
    const found = new THREE.Mesh(
      new THREE.BoxGeometry(bw + 0.28, 0.45, bd + 0.28),
      this.mats.sidewalkConcrete,
    );
    found.position.y = -h * 0.5 - 0.22;
    bodyGroup.add(found);

    // Warm lit residential window + swaying curtain on chosen face
    const face = options?.litWindowFace ?? 'south';
    this.attachLitWindow(bodyGroup, bw, bd, face, 0.35);

    this.root.add(bodyGroup);

    // Optional decorative brick chimney on a safe outer corner of the roof (solid collider, non-climbable)
    if (options?.chimneyCorner) {
      const [cx, cz] = options.chimneyCorner;
      const chimX = pos[0] + cx;
      const chimY = pos[1] + size[1] * 0.5 + 0.77;
      const chimZ = pos[2] + cz;
      const chim = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 1.55, 0.95),
        this.mats.weatheredBrick,
      );
      chim.position.set(chimX, chimY, chimZ);
      chim.castShadow = true;
      this.root.add(chim);
      this.physics.createStaticBox(
        { x: chimX, y: chimY, z: chimZ },
        { x: 0.475, y: 0.775, z: 0.475 },
        { surface: 'concrete', climbable: false, label: 'Brick Chimney' },
      );
    }
  }

  /**
   * Playable wooden porch or balcony deck with subtle white balustrade accent on non-route edge.
   */
  private addPorchDeck(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
    surface: SurfaceType = 'wood',
  ): void {
    const mat = surface === 'wood' ? this.mats.weatheredWood : this.mats.sidewalkConcrete;
    this.addBlock(pos, size, surface, { label, matOverride: mat });

    // Wooden joists underneath (visual grounding)
    const joist = new THREE.Mesh(
      new THREE.BoxGeometry(size[0] * 0.92, 0.22, size[2] * 0.92),
      this.mats.poleWood,
    );
    joist.position.set(pos[0], pos[1] - size[1] * 0.5 - 0.11, pos[2]);
    this.root.add(joist);
  }

  /**
   * Narrow wooden backyard fence walk (width ~0.42–0.44m, narrow: true).
   * Top cap rail is the playable narrow surface; vertical picket planks hang underneath visually.
   */
  private addNarrowFenceWalk(
    pos: [number, number, number],
    size: [number, number, number],
    label: string,
  ): void {
    this.addBlock(pos, size, 'wood', {
      narrow: true,
      label,
      matOverride: this.mats.weatheredWood,
    });

    // Hanging weathered wooden fence panel visually underneath the walkable top rail
    const isAlongX = size[0] >= size[2];
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(
        isAlongX ? size[0] - 0.12 : 0.12,
        1.55,
        isAlongX ? 0.12 : size[2] - 0.12,
      ),
      this.mats.weatheredWood,
    );
    panel.position.set(pos[0], pos[1] - size[1] * 0.5 - 0.78, pos[2]);
    panel.castShadow = true;
    panel.receiveShadow = true;
    this.root.add(panel);

    // End posts
    const halfSpan = (isAlongX ? size[0] : size[2]) * 0.45;
    for (const s of [-1, 1]) {
      const px = pos[0] + (isAlongX ? s * halfSpan : 0);
      const pz = pos[2] + (isAlongX ? 0 : s * halfSpan);
      this.woodPosts.push({
        start: new THREE.Vector3(px, pos[1] - 1.8, pz),
        end: new THREE.Vector3(px, pos[1] + 0.05, pz),
        radius: 0.085,
      });
    }
  }

  /**
   * Subtle high-contrast ledge edge trim matching the established amber/cyan visual language.
   */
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
    const mat = kind === 'precision' ? this.sharedMats.precisionRail : this.sharedMats.autoRail;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, len), mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.root.add(mesh);
  }

  /**
   * Deliberate overhead swing bar (OVERHEAD_SWING) — styled as either a streetlight arm
   * or a wooden telephone pole cross-arm / overhead power-line swing bar.
   * Zero auto-catch; requires deliberate Space / A press.
   */
  private addOverheadBar(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
    label: string,
    style: 'streetlight' | 'powerline' = 'streetlight',
  ): void {
    const s = new THREE.Vector3(...start);
    const e = new THREE.Vector3(...end);
    const len = s.distanceTo(e);
    const mid = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(e, s).normalize();

    const mat = kind === 'precision' ? this.sharedMats.precisionRail : this.sharedMats.autoRail;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, len, 12), mat);
    barMesh.position.copy(mid);
    barMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    barMesh.castShadow = true;
    this.root.add(barMesh);

    if (style === 'streetlight') {
      // Tall weathered streetlight pole at one end (outside the swing corridor!)
      const poleEnd = s.clone().addScaledVector(dir, -0.35);
      this.metalPoles.push({
        start: new THREE.Vector3(poleEnd.x, poleEnd.y - 5.2, poleEnd.z),
        end: new THREE.Vector3(poleEnd.x, poleEnd.y + 1.4, poleEnd.z),
        radius: 0.09,
      });
      // Small warm lamp housing above the far tip (high enough to never clip Jian's head)
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.mats.streetlampGlow);
      lamp.position.set(poleEnd.x, poleEnd.y + 1.45, poleEnd.z);
      this.root.add(lamp);
    } else {
      // Flanking tall wooden utility poles with insulators & draped overhead power wires
      for (const anchor of [
        s.clone().addScaledVector(dir, -0.45),
        e.clone().addScaledVector(dir, 0.45),
      ]) {
        this.woodPosts.push({
          start: new THREE.Vector3(anchor.x, anchor.y - 5.4, anchor.z),
          end: new THREE.Vector3(anchor.x, anchor.y + 2.6, anchor.z),
          radius: 0.11,
        });
        const insulator = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.09, 0.18, 8),
          this.mats.whiteTrim,
        );
        insulator.position.set(anchor.x, anchor.y + 2.35, anchor.z);
        this.root.add(insulator);
      }
      // Overhead wire slung cleanly 2.35m above the bar
      this.powerLines.push({
        start: new THREE.Vector3(s.x, s.y + 2.35, s.z),
        end: new THREE.Vector3(e.x, e.y + 2.35, e.z),
        radius: 0.022,
      });
    }

    this.catchIdCounter += 1;
    this.catchSystem.registerSurface({
      id: `WN_BAR_${this.catchIdCounter}`,
      kind,
      interactionType: 'OVERHEAD_SWING',
      shape: 'bar',
      start: s,
      end: e,
      normal: new THREE.Vector3(0, 1, 0),
      surface: 'rusted_steel',
      reachRadius: kind === 'precision' ? 1.26 : 1.42,
      label,
    });
  }

  // ===========================================================================
  // RESIDENTIAL STORYTELLING & SURREAL PROPS (Decorative — never auto-catchable)
  // ===========================================================================

  private attachLitWindow(
    parent: THREE.Group,
    bw: number,
    bd: number,
    face: 'south' | 'north' | 'east' | 'west',
    yOffset: number,
  ): void {
    const winGroup = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.75, 0.14), this.mats.whiteTrim);
    winGroup.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.52, 0.16), this.mats.windowWarmGlow);
    winGroup.add(pane);
    // Window cross muntins
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.54, 0.19), this.mats.whiteTrim);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.06, 0.19), this.mats.whiteTrim);
    winGroup.add(barV, barH);

    // Subtle wind-swaying translucent curtain hanging inside/outside the upper window edge
    const curtainPivot = new THREE.Group();
    curtainPivot.position.set(0.32, 0.72, 0.12);
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.35), this.mats.curtainFabric);
    curtain.position.y = -0.68;
    curtainPivot.add(curtain);
    winGroup.add(curtainPivot);
    this.swayingParts.push({
      object: curtainPivot,
      axis: 'x',
      baseRot: 0.08,
      amp: 0.14,
      speed: 1.55 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
    });

    if (face === 'south') {
      winGroup.position.set(0, yOffset, bd * 0.5 + 0.05);
    } else if (face === 'north') {
      winGroup.position.set(0, yOffset, -bd * 0.5 - 0.05);
      winGroup.rotation.y = Math.PI;
    } else if (face === 'east') {
      winGroup.position.set(bw * 0.5 + 0.05, yOffset, 0);
      winGroup.rotation.y = Math.PI * 0.5;
    } else {
      winGroup.position.set(-bw * 0.5 - 0.05, yOffset, 0);
      winGroup.rotation.y = -Math.PI * 0.5;
    }
    parent.add(winGroup);
  }

  /**
   * Complete decorative suburban house (can be upright, tilted, sideways, or upside-down!).
   * Placed strictly outside mandatory climb routes (`collider: false` for distant/framing houses).
   */
  private addDecorativeHouse(
    pos: [number, number, number],
    size: [number, number, number],
    rotEuler: [number, number, number],
    sidingMat: THREE.MeshStandardMaterial,
    options?: { litFace?: 'south' | 'north' | 'east' | 'west'; withLawn?: boolean },
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(...rotEuler);

    const [w, h, d] = size;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sidingMat);
    body.castShadow = false;
    body.receiveShadow = true;
    g.add(body);

    // Pitched roof pyramid
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.76, h * 0.58, 4),
      this.mats.roofShingles,
    );
    roof.position.y = h * 0.5 + h * 0.29;
    roof.rotation.y = Math.PI * 0.25;
    g.add(roof);

    // Brick chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.95), this.mats.weatheredBrick);
    chim.position.set(w * 0.28, h * 0.5 + h * 0.28, -d * 0.2);
    g.add(chim);

    // Front door & warm glowing windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.14), this.mats.weatheredWood);
    door.position.set(-w * 0.22, -h * 0.5 + 1.15, d * 0.5 + 0.04);
    g.add(door);

    this.attachLitWindow(g, w, d, options?.litFace ?? 'south', 0.45);
    if (w >= 7.0) {
      this.attachLitWindow(g, w, d, 'east', 0.35);
    }

    if (options?.withLawn) {
      const lawn = new THREE.Mesh(
        new THREE.BoxGeometry(w * 1.38, 0.55, d * 1.38),
        this.mats.foliageMuted,
      );
      lawn.position.y = -h * 0.5 - 0.28;
      g.add(lawn);
      const earth = new THREE.Mesh(
        new THREE.BoxGeometry(w * 1.24, 1.1, d * 1.24),
        this.mats.soilDark,
      );
      earth.position.y = -h * 0.5 - 1.05;
      g.add(earth);
    }

    this.root.add(g);
  }

  /**
   * Weathered brick walk-up apartment building facade (framing prop).
   */
  private addDecorativeApartment(
    pos: [number, number, number],
    size: [number, number, number],
    rotEuler: [number, number, number],
    litFace: 'south' | 'north' | 'east' | 'west' = 'south',
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(...rotEuler);
    const [w, h, d] = size;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.weatheredBrick);
    body.receiveShadow = true;
    g.add(body);

    // Concrete roof parapet cornice
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.48, d + 0.45),
      this.mats.sidewalkConcrete,
    );
    cornice.position.y = h * 0.5 + 0.24;
    g.add(cornice);

    // Grid of warm lit & darkened windows across stories
    const floors = Math.max(2, Math.floor(h / 3.4));
    for (let f = 0; f < floors; f++) {
      const wy = -h * 0.5 + 2.1 + f * 3.1;
      if (f % 2 === 0) {
        this.attachLitWindow(g, w, d, litFace, wy);
      }
    }

    this.root.add(g);
  }

  /**
   * Suspended suburban tree rising from a floating earth-and-grass root chunk,
   * with subtle wind sway in its canopy!
   */
  private addSuspendedTree(
    pos: [number, number, number],
    scale = 1.0,
    rotEuler: [number, number, number] = [0, 0, 0],
  ): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(...rotEuler);
    g.scale.setScalar(scale);

    // Floating grass + earth chunk
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.1, 0.35, 9),
      this.mats.foliageOlive,
    );
    grass.position.y = -0.15;
    g.add(grass);
    const dirt = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.4, 8), this.mats.soilDark);
    dirt.rotation.x = Math.PI;
    dirt.position.y = -1.0;
    g.add(dirt);

    // Trunk
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7),
      this.mats.poleWood,
    );
    trunk.position.y = 1.55;
    g.add(trunk);

    // Gently swaying leafy canopy cluster
    const canopyPivot = new THREE.Group();
    canopyPivot.position.y = 3.0;
    const puffs: Array<[number, number, number, number, THREE.MeshStandardMaterial]> = [
      [0, 0.7, 0, 1.55, this.mats.foliageMuted],
      [-0.95, 0.25, 0.45, 1.15, this.mats.foliageOlive],
      [0.9, 0.35, -0.35, 1.2, this.mats.foliageMuted],
      [0.1, 1.45, 0.2, 1.05, this.mats.foliageOlive],
    ];
    for (const [px, py, pz, r, mat] of puffs) {
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
      leaf.position.set(px, py, pz);
      canopyPivot.add(leaf);
    }
    g.add(canopyPivot);
    this.swayingParts.push({
      object: canopyPivot,
      axis: 'z',
      baseRot: 0,
      amp: 0.045,
      speed: 1.1 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
    });

    this.root.add(g);
  }

  private addStreetlightProp(pos: [number, number, number], armYaw = 0): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.y = armYaw;

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.11, 5.2, 8),
      this.sharedMats.darkSteel,
    );
    pole.position.y = 2.6;
    g.add(pole);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.08, 0.08),
      this.sharedMats.darkSteel,
    );
    arm.position.set(0.68, 5.1, 0);
    g.add(arm);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), this.mats.streetlampGlow);
    globe.position.set(1.32, 4.92, 0);
    g.add(globe);

    this.root.add(g);
  }

  private addMailboxProp(pos: [number, number, number], yaw = 0, crookedZ = 0.05): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(0, yaw, crookedZ);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.15, 0.11), this.mats.weatheredWood);
    post.position.y = 0.58;
    g.add(post);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.52), this.mats.mailboxBlue);
    box.position.y = 1.24;
    g.add(box);

    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.06), this.mats.toyRed);
    flag.position.set(0.15, 1.28, 0.08);
    g.add(flag);

    this.root.add(g);
  }

  private addAbandonedBicycle(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(0, yaw, 0.24); // Leaning slightly as if left behind

    const wheelGeo = new THREE.TorusGeometry(0.32, 0.04, 6, 14);
    const w1 = new THREE.Mesh(wheelGeo, this.sharedMats.darkSteel);
    w1.position.set(-0.48, 0.34, 0);
    const w2 = w1.clone();
    w2.position.set(0.48, 0.34, 0);
    g.add(w1, w2);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.06), this.mats.toyRed);
    frame.position.set(0, 0.58, 0);
    frame.rotation.z = 0.12;
    g.add(frame);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.44), this.sharedMats.darkSteel);
    handle.position.set(0.42, 0.78, 0);
    g.add(handle);

    this.root.add(g);
  }

  private addForgottenToyWagon(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.y = yaw;

    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.46), this.mats.toyRed);
    tub.position.y = 0.26;
    g.add(tub);

    const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10);
    for (const [wx, wz] of [
      [-0.26, -0.25],
      [0.26, -0.25],
      [-0.26, 0.25],
      [0.26, 0.25],
    ]) {
      const w = new THREE.Mesh(wheelGeo, this.sharedMats.darkSteel);
      w.rotation.x = Math.PI * 0.5;
      w.position.set(wx, 0.11, wz);
      g.add(w);
    }

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.04), this.sharedMats.darkSteel);
    handle.position.set(0.56, 0.32, 0);
    handle.rotation.z = 0.35;
    g.add(handle);

    this.root.add(g);
  }

  private addYardBench(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.y = yaw;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.52), this.mats.weatheredWood);
    seat.position.y = 0.48;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 0.08), this.mats.weatheredWood);
    back.position.set(0, 0.76, -0.24);
    back.rotation.x = -0.15;
    g.add(back);
    for (const lx of [-0.68, 0.68]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.48), this.sharedMats.darkSteel);
      leg.position.set(lx, 0.24, 0);
      g.add(leg);
    }

    this.root.add(g);
  }

  private addTelephonePolePairWithLines(
    p1: [number, number, number],
    p2: [number, number, number],
    height = 8.2,
  ): void {
    for (const p of [p1, p2]) {
      this.woodPosts.push({
        start: new THREE.Vector3(p[0], p[1], p[2]),
        end: new THREE.Vector3(p[0], p[1] + height, p[2]),
        radius: 0.13,
      });
      // Crossbar
      this.woodPosts.push({
        start: new THREE.Vector3(p[0] - 1.1, p[1] + height - 0.5, p[2]),
        end: new THREE.Vector3(p[0] + 1.1, p[1] + height - 0.5, p[2]),
        radius: 0.075,
      });
    }
    // Two draped catenary power wires approximated with 3 segments
    for (const offset of [-0.85, 0.85]) {
      const a = new THREE.Vector3(p1[0] + offset, p1[1] + height - 0.48, p1[2]);
      const b = new THREE.Vector3(p2[0] + offset, p2[1] + height - 0.48, p2[2]);
      const m1 = a.clone().lerp(b, 0.33);
      const m2 = a.clone().lerp(b, 0.67);
      m1.y -= 0.75;
      m2.y -= 0.75;
      this.powerLines.push({ start: a, end: m1, radius: 0.022 });
      this.powerLines.push({ start: m1, end: m2, radius: 0.022 });
      this.powerLines.push({ start: m2, end: b, radius: 0.022 });
    }
  }

  // ===========================================================================
  // ATMOSPHERIC CLOUD LAYERS (Pale sky & surreal height perception)
  // ===========================================================================
  private buildCloudLayers(): void {
    const cloudConfigs: Array<{ pos: [number, number, number]; size: [number, number] }> = [
      { pos: [-45, 280, -255], size: [65, 48] },
      { pos: [52, 294, -278], size: [72, 54] },
      { pos: [-54, 322, -310], size: [80, 60] },
      { pos: [58, 348, -342], size: [84, 58] },
      { pos: [-50, 375, -385], size: [90, 62] },
      { pos: [48, 396, -418], size: [96, 68] },
    ];
    for (const c of cloudConfigs) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(c.size[0], c.size[1]),
        this.mats.cloudLayer,
      );
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.set(...c.pos);
      this.root.add(mesh);
    }
  }

  // ===========================================================================
  // SECTION A — THE ARRIVAL (y = 282.5m -> 300.6m)
  // Transition from THE ASCENSION SHAFT onto an impossible suburban street
  // ===========================================================================
  private buildSectionA_Arrival(): void {
    // WNA1: Arrival Sidewalk Bridge flush with ME15 North edge (z = -221.2, top = 283.35m, stops cleanly south of WNA2)
    this.addRoadSlab([3.0, 283.1, -224.9], [5.2, 0.5, 7.8], 'Arrival Sidewalk Bridge WNA1', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([0.6, 283.36, -221.02], [5.4, 283.36, -221.02], 'auto');

    // WNA2: Suspended Cul-de-Sac Street Deck — "MAPLE STREET" (top = 284.7m, dy = +1.35m)
    this.addRoadSlab([3.0, 284.4, -234.0], [11.0, 0.6, 10.0], 'Maple Street Deck WNA2', {
      isAsphalt: true,
      centerDashAxis: 'z',
      crosswalkZ: -230.2,
    });
    this.addLedgeVisualTrim([-2.2, 284.71, -228.98], [8.2, 284.71, -228.98], 'auto');

    // Storytelling on Maple Street: Street sign, mailbox, streetlight, abandoned bike, distant house
    const signA = createWeatheredSignMesh(
      {
        width: 2.8,
        height: 1.35,
        header: 'REGION 04-A // ELEV +285M',
        title: 'THE ARRIVAL',
        lines: [
          'MAPLE STREET — NO THROUGH TRAFFIC',
          'ALL UTILITIES ACTIVE · RESIDENTS: [VACANT]',
          'WATCH THE CURB.',
        ],
        accent: '#78b4cf',
      },
      this.rendererManager,
    );
    signA.position.set(7.4, 286.1, -232.0);
    signA.rotation.y = -0.58;
    this.root.add(signA);

    this.addMailboxProp([7.8, 284.7, -236.2], -Math.PI * 0.5, 0.07);
    this.addStreetlightProp([7.9, 284.7, -238.2], Math.PI);
    this.addAbandonedBicycle([6.9, 284.7, -230.8], 0.4);
    this.addSuspendedTree([14.4, 283.5, -235.5], 1.15);

    // Framing Suburban House across the street (East, strictly outside play corridor)
    this.addDecorativeHouse([20.6, 288.2, -234.0], [8.0, 6.2, 7.6], [0, -Math.PI * 0.5, 0.04], this.mats.sidingCream, {
      litFace: 'south',
      withLawn: true,
    });

    // WNA3: House A1 Front Porch Deck (West -X, top = 286.7m, dy = +2.0m mantle, clear of WNA2 edge)
    this.addPorchDeck([-4.8, 286.45, -234.0], [4.4, 0.5, 5.4], 'House A1 Porch WNA3', 'wood');
    this.addLedgeVisualTrim([-2.58, 286.71, -236.4], [-2.58, 286.71, -231.6], 'auto');
    // House A1 body sits West of WNA3 (x = -11.4) with solid non-climbable collision so players cannot clip inside!
    this.addDecorativeHouse([-11.4, 288.5, -234.0], [7.2, 6.0, 7.4], [0, Math.PI * 0.5, 0], this.mats.sidingBlue, {
      litFace: 'south',
      withLawn: false,
    });
    this.physics.createStaticBox(
      { x: -11.4, y: 288.5, z: -234.0 },
      { x: 3.7, y: 3.0, z: 3.6 },
      { surface: 'wood', climbable: false, label: 'House A1 Wall' },
    );

    // WNA4: Garage Shingle Roof Step (North -Z, top = 288.9m, dy = +2.2m mantle)
    this.addRooftopDeck([-4.2, 288.65, -240.0], [5.4, 0.5, 5.4], 'Garage Roof WNA4', {
      sidingMat: this.mats.sidingBlue,
      houseHeight: 4.5,
      litWindowFace: 'east',
      chimneyCorner: [-2.1, -2.0],
    });
    this.addLedgeVisualTrim([-6.6, 288.91, -237.28], [-1.8, 288.91, -237.28], 'auto');

    // WNA5: Streetlight Arm Swing Bar (Amber auto, heading North -Z, cleanly above WNA6 underside)
    this.addOverheadBar(
      [-6.0, 292.3, -244.8],
      [-2.4, 292.3, -244.8],
      'auto',
      'Maple Streetlight Bar WNA5',
      'streetlight',
    );

    // WNA6: Floating Sidewalk Corner (top = 292.6m)
    this.addRoadSlab([-4.2, 292.3, -250.2], [5.6, 0.6, 5.4], 'Floating Sidewalk Corner WNA6', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([-6.7, 292.61, -247.48], [-1.7, 292.61, -247.48], 'auto');
    this.addYardBench([-5.9, 292.6, -251.9], 0.35);
    this.addForgottenToyWagon([-2.2, 292.6, -252.0], -0.45);
    this.addSuspendedTree([-12.4, 291.4, -250.8], 1.05);

    // WNA7: Narrow Backyard Wooden Fence Walk (East +X, width 0.44m)
    this.addNarrowFenceWalk([1.3, 292.5, -250.2], [5.4, 0.32, 0.44], 'Backyard Fence WNA7');

    // WNA8: House A2 Porch Landing (East +X, top = 294.7m, dy = +2.04m mantle)
    this.addPorchDeck([6.8, 294.45, -250.2], [5.6, 0.5, 5.4], 'House A2 Porch WNA8', 'wood');
    this.addLedgeVisualTrim([3.98, 294.71, -252.6], [3.98, 294.71, -247.8], 'auto');
    this.addMailboxProp([8.9, 294.7, -248.0], -0.3, -0.06);

    // WNA9: House A2 Shingle Roof Deck (North -Z, offset slightly east for angled rooftop leap, top = 296.9m)
    this.addRooftopDeck([7.6, 296.65, -256.2], [4.6, 0.5, 4.6], 'House A2 Roof WNA9', {
      sidingMat: this.mats.sidingSage,
      houseHeight: 4.8,
      litWindowFace: 'west',
      chimneyCorner: [1.7, -1.7],
    });
    this.addLedgeVisualTrim([5.5, 296.91, -253.88], [9.7, 296.91, -253.88], 'auto');

    // WNA10: Telephone Pole Precision Cross-Arm Bar (Cyan precision, heading North -Z, clear of WNB1 underside)
    this.addOverheadBar(
      [5.0, 300.35, -260.1],
      [8.6, 300.35, -260.1],
      'precision',
      'Utility Cross-Arm Bar WNA10',
      'powerline',
    );

    // PHASE 8.2 FALL-RECOVERY: Lower residential balcony beneath WNA10 utility cross-arm
    this.addPorchDeck([6.8, 295.4, -260.2], [2.6, 0.36, 2.2], 'Lower Maple Recovery Balcony REC-WNA', 'wood');
    this.addLedgeVisualTrim([5.5, 295.59, -259.08], [8.1, 295.59, -259.08], 'auto');

    // Power lines running atmospherically along Section A east flank
    this.addTelephonePolePairWithLines([14.2, 284.7, -238.0], [14.2, 296.0, -258.0], 8.6);
  }

  // ===========================================================================
  // SECTION B — THE EMPTY STREETS (y = 300.6m -> 325.5m)
  // Roof-to-roof jumps, balconies, streetlight bars, telephone poles, narrow fences
  // ===========================================================================
  private buildSectionB_EmptyStreets(): void {
    // WNB1: Empty Street Intersection (top = 300.6m)
    this.addRoadSlab([6.8, 300.3, -266.2], [8.6, 0.6, 7.6], 'Elm Avenue Intersection WNB1', {
      isAsphalt: true,
      centerDashAxis: 'x',
      crosswalkZ: -263.4,
    });
    this.addLedgeVisualTrim([3.0, 300.61, -262.38], [10.6, 300.61, -262.38], 'auto');

    const signB = createWeatheredSignMesh(
      {
        width: 2.7,
        height: 1.3,
        header: 'REGION 04-B // ELEV +301M',
        title: 'THE EMPTY STREETS',
        lines: [
          'ELM AVENUE · DEAD END',
          'STREETLIGHTS SCHEDULED: ALWAYS ON',
        ],
        accent: '#e0ad3e',
      },
      this.rendererManager,
    );
    signB.position.set(10.2, 302.0, -268.6);
    signB.rotation.y = -0.75;
    this.root.add(signB);
    this.addStreetlightProp([10.1, 300.6, -263.6], Math.PI * 0.75);

    // WNB2: Suspended Road Fragment West (-X, gap 2.3m, top = 301.48m)
    this.addRoadSlab([-0.8, 301.2, -266.2], [4.4, 0.55, 4.6], 'Suspended Road Fragment WNB2', {
      isAsphalt: true,
      centerDashAxis: 'x',
    });
    this.addLedgeVisualTrim([1.42, 301.49, -268.2], [1.42, 301.49, -264.2], 'auto');
    this.addMailboxProp([-2.5, 301.48, -267.9], 0.2, 0.08);

    // WNB3: Suburban House B1 Rooftop (West -X, top = 303.5m, dy = +2.02m mantle)
    this.addRooftopDeck([-7.4, 303.25, -266.2], [5.2, 0.5, 5.0], 'House B1 Rooftop WNB3', {
      sidingMat: this.mats.sidingOchre,
      houseHeight: 5.0,
      litWindowFace: 'east',
      chimneyCorner: [-2.0, 1.8],
    });
    this.addLedgeVisualTrim([-4.78, 303.51, -268.4], [-4.78, 303.51, -264.0], 'auto');

    // WNB4: House B2 Rooftop (Roof-to-Roof Jump North -Z, gap 2.6m, top = 304.5m, dy = +1.0m)
    this.addRooftopDeck([-7.4, 304.25, -274.2], [5.0, 0.5, 5.2], 'House B2 Rooftop WNB4', {
      sidingMat: this.mats.sidingBlue,
      houseHeight: 5.2,
      litWindowFace: 'south',
      chimneyCorner: [-1.9, -1.9],
    });
    this.addLedgeVisualTrim([-9.6, 304.51, -271.58], [-5.2, 304.51, -271.58], 'auto');

    // PHASE 8 ALTERNATE NEIGHBORHOOD PATH: High-wire telephone pole shortcut North from WNB4 toward WNB12!
    this.addOverheadBar(
      [-9.0, 307.9, -278.2],
      [-5.8, 307.9, -278.2],
      'precision',
      'Utility Line Shortcut Bar WNB-ALT1',
      'powerline',
    );
    this.addPorchDeck([-7.4, 308.0, -281.6], [2.4, 0.36, 2.4], 'Telephone Transformer Platform WNB-ALT2', 'wood');
    this.addOverheadBar(
      [-9.0, 311.8, -284.6],
      [-5.8, 311.8, -284.6],
      'precision',
      'Utility Line Shortcut Bar WNB-ALT3',
      'powerline',
    );

    // WNB5: Streetlight Arm Swing Bar (Amber auto, heading East +X, clear of WNB6 underside)
    this.addOverheadBar(
      [-2.6, 307.9, -276.0],
      [-2.6, 307.9, -272.4],
      'auto',
      'Elm Streetlight Bar WNB5',
      'streetlight',
    );

    // WNB6: Apartment Balcony Deck (top = 308.2m)
    this.addPorchDeck([2.6, 307.95, -274.2], [5.0, 0.5, 4.8], 'Apartment Balcony WNB6', 'concrete');
    this.addLedgeVisualTrim([0.08, 308.21, -276.3], [0.08, 308.21, -272.1], 'auto');
    // Phase 8.1: Narrowed Brick Apartment depth (4.2m, Z in [-281.6..-277.4]) so WNB10/WNB11 at Z=-282.6 have 1.0m clean clearance!
    this.addDecorativeApartment([1.2, 312.5, -279.5], [8.6, 11.2, 4.2], [0, 0, 0], 'south');
    this.physics.createStaticBox(
      { x: 1.2, y: 312.5, z: -279.5 },
      { x: 4.3, y: 5.6, z: 2.1 },
      { surface: 'concrete', climbable: false, label: 'Brick Apartment Facade' },
    );

    // WNB7: Apartment Upper Balcony Step (East +X, top = 310.4m, dy = +2.2m mantle)
    this.addPorchDeck([8.2, 310.15, -274.2], [4.2, 0.5, 4.2], 'Apartment Upper Balcony WNB7', 'concrete');
    this.addLedgeVisualTrim([6.08, 310.41, -276.0], [6.08, 310.41, -272.4], 'auto');

    // WNB8: Narrow Wooden Picket Fence Beam (North -Z, width 0.42m, 100% clear of apartment!)
    this.addNarrowFenceWalk([8.2, 310.3, -279.2], [0.42, 0.34, 5.8], 'Narrow Fence Walk WNB8');

    // WNB9: Suspended Curb & Bus-Stop Slab (North -Z, top = 312.53m, dy = +2.06m mantle)
    this.addRoadSlab([8.2, 312.25, -284.4], [5.2, 0.55, 4.8], 'Suspended Bus-Stop Slab WNB9', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([5.9, 312.54, -281.98], [10.5, 312.54, -281.98], 'auto');
    this.addYardBench([9.8, 312.53, -285.8], -Math.PI * 0.5);
    this.addForgottenToyWagon([9.7, 312.53, -283.1], 0.6);

    // WNB10 -> WNB11: Twin Telephone Pole Swing Bars heading West (-X, clear of Brick Apartment & WNB12 underside)
    this.addOverheadBar(
      [3.3, 315.7, -286.2],
      [3.3, 315.7, -282.6],
      'auto',
      'Telephone Pole Bar WNB10',
      'powerline',
    );
    this.addOverheadBar(
      [-0.9, 317.5, -286.2],
      [-0.9, 317.5, -282.6],
      'precision',
      'Power-Line Precision Bar WNB11',
      'powerline',
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower suspended wooden balcony beneath WNB10-WNB11
    this.addPorchDeck([1.2, 312.1, -284.4], [2.6, 0.36, 2.2], 'Lower Balcony Recovery Ledge REC-WNB', 'wood');
    this.addLedgeVisualTrim([-0.12, 312.29, -285.4], [-0.12, 312.29, -283.4], 'auto');
    this.addLedgeVisualTrim([2.52, 312.29, -285.4], [2.52, 312.29, -283.4], 'auto');

    // WNB12: Suspended Elm Avenue Overpass Deck (top = 317.7m)
    this.addRoadSlab([-6.4, 317.4, -284.4], [5.4, 0.6, 5.4], 'Elm Overpass Deck WNB12', {
      isAsphalt: true,
      centerDashAxis: 'z',
    });
    this.addLedgeVisualTrim([-3.68, 317.71, -286.8], [-3.68, 317.71, -282.0], 'auto');
    this.addStreetlightProp([-8.5, 317.7, -286.4], 0.2);

    // NOTE: WNB13 (WN_CREAK_PORCH) is a weight-reactive creaking suspended wooden porch
    // built in EnvironmentSystem at [-6.4, 319.5, -291.2] (size 4.0 x 0.36 x 4.2)!

    // WNB14: House B3 Upper Roof Deck (North -Z, top = 321.8m, dy = +2.12m mantle from WNB13)
    this.addRooftopDeck([-6.4, 321.55, -297.6], [5.2, 0.5, 5.0], 'House B3 Upper Roof WNB14', {
      sidingMat: this.mats.sidingCream,
      houseHeight: 5.0,
      litWindowFace: 'east',
      chimneyCorner: [-2.0, -1.8],
    });
    this.addLedgeVisualTrim([-8.7, 321.81, -295.08], [-4.1, 321.81, -295.08], 'auto');

    // WNB15: Streetlight Swing Bar heading East (+X) into Section C (clear of WNC1 underside)
    this.addOverheadBar(
      [-1.9, 325.25, -299.4],
      [-1.9, 325.25, -295.8],
      'auto',
      'Oak Terrace Streetlight Bar WNB15',
      'streetlight',
    );

    // Framing surreal houses along Section B West flank (pushed clear of climb corridor)
    this.addDecorativeHouse([-21.5, 311.0, -278.0], [8.2, 6.4, 7.6], [0.06, 0.3, -0.08], this.mats.sidingSage, {
      litFace: 'east',
      withLawn: true,
    });
    this.addSuspendedTree([-16.8, 320.5, -293.0], 1.2);
    this.addTelephonePolePairWithLines([-13.5, 304.0, -268.0], [-13.5, 318.0, -290.0], 8.4);
  }

  // ===========================================================================
  // SECTION C — THE HOUSES ABOVE (y = 325.5m -> 351.8m)
  // Vertically interconnected houses: porches, balconies, roofs, chimneys & shortcut
  // ===========================================================================
  private buildSectionC_HousesAbove(): void {
    // WNC1: Clustered Houses Courtyard (top = 325.5m)
    this.addRoadSlab([4.2, 325.2, -297.6], [7.6, 0.6, 6.8], 'Oak Terrace Courtyard WNC1', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([0.38, 325.51, -300.6], [0.38, 325.51, -294.6], 'auto');

    const signC = createWeatheredSignMesh(
      {
        width: 2.7,
        height: 1.3,
        header: 'REGION 04-C // ELEV +326M',
        title: 'THE HOUSES ABOVE',
        lines: [
          'OAK TERRACE · STACKED LOTS 12–19',
          'OPTIONAL PRECISION SHORTCUT DIRECTLY NORTH',
        ],
        accent: '#5fb6d9',
      },
      this.rendererManager,
    );
    signC.position.set(7.2, 326.9, -295.2);
    signC.rotation.y = -0.65;
    this.root.add(signC);
    this.addAbandonedBicycle([6.8, 325.5, -299.6], -0.8);

    // WNC2: House C1 Porch Landing (North -Z, top = 327.7m, dy = +2.2m mantle)
    this.addPorchDeck([4.2, 327.45, -304.2], [4.8, 0.5, 4.4], 'House C1 Porch WNC2', 'wood');
    this.addLedgeVisualTrim([2.0, 327.71, -301.98], [6.4, 327.71, -301.98], 'auto');

    // OPTIONAL PRECISION SHORTCUT (Phase 8.1: shifted west clear of WNC4 & raised to clear WNC7 underside!)
    this.addOverheadBar(
      [1.4, 331.0, -308.8],
      [5.0, 331.0, -308.8],
      'precision',
      'Shortcut Clothesline Bar WNC-SC1',
      'powerline',
    );
    this.addOverheadBar(
      [1.0, 334.9, -312.4],
      [4.6, 334.9, -312.4],
      'precision',
      'Shortcut Eave Bar WNC-SC2',
      'powerline',
    );

    // MAIN ROUTE:
    // WNC3: House C1 Second-Floor Balcony (East +X, top = 329.9m, dy = +2.2m mantle)
    this.addPorchDeck([9.6, 329.65, -304.2], [3.8, 0.5, 3.8], 'House C1 Balcony WNC3', 'wood');
    this.addLedgeVisualTrim([7.68, 329.91, -305.9], [7.68, 329.91, -302.5], 'auto');
    this.addDecorativeHouse([16.5, 332.5, -304.2], [7.6, 6.2, 7.2], [0, -Math.PI * 0.5, 0], this.mats.sidingCream, {
      litFace: 'south',
    });
    this.physics.createStaticBox(
      { x: 16.5, y: 332.5, z: -304.2 },
      { x: 3.6, y: 3.1, z: 3.8 },
      { surface: 'wood', climbable: false, label: 'House C1 Wall' },
    );

    // PHASE 8.2 ARCHITECTURAL VARIETY (breaks repetitive 4-box mantle staircase WNC2->WNC5!):
    // Streetlight swing bar WNC4-BAR launching from WNC3 Balcony directly onto compact Brick Chimney WNC5!
    this.addOverheadBar(
      [7.8, 333.0, -309.4],
      [11.4, 333.0, -309.4],
      'auto',
      'House C1 Streetlight Bar WNC4-BAR',
      'streetlight',
    );

    // WNC5: Brick Chimney Step (North -Z, compact 3.0x3.0 landing, top = 334.05m)
    this.addBlock([9.6, 333.75, -315.4], [3.0, 0.6, 3.0], 'concrete', {
      label: 'Brick Chimney Stack WNC5',
      matOverride: this.mats.weatheredBrick,
    });
    this.addLedgeVisualTrim([8.2, 334.06, -313.88], [11.0, 334.06, -313.88], 'auto');
    // Chimney flue shaft extending downwards (solid collider so falling players cannot clip through masonry!)
    this.addBlock([9.6, 330.2, -315.4], [2.8, 6.5, 2.6], 'concrete', {
      climbable: false,
      label: 'Brick Chimney Flue Shaft',
      matOverride: this.mats.weatheredBrick,
    });

    // WNC6: Narrow Wooden Roof Eave Beam (West -X, width 0.42m, flush with WNC5)
    this.addNarrowFenceWalk([6.2, 333.9, -316.6], [3.8, 0.3, 0.42], 'Roof Eave Beam WNC6');

    // WNC7: House C2 Sunroom Roof (West -X, top = 335.4m, dy = +1.35m step/jump)
    this.addRooftopDeck([2.2, 335.15, -317.8], [5.2, 0.5, 4.8], 'House C2 Sunroom Roof WNC7', {
      sidingMat: this.mats.sidingSage,
      houseHeight: 4.8,
      litWindowFace: 'south',
      chimneyCorner: [1.9, -1.7],
    });
    this.addLedgeVisualTrim([4.82, 335.41, -319.8], [4.82, 335.41, -315.8], 'auto');
    this.addLedgeVisualTrim([-0.1, 335.41, -315.38], [4.5, 335.41, -315.38], 'precision');

    // WNC8: House C2 -> C3 Streetlight Swing Bar (Amber auto, heading West -X, clear of WNC9 underside)
    this.addOverheadBar(
      [-2.5, 338.85, -319.6],
      [-2.5, 338.85, -316.0],
      'auto',
      'Oak Streetlight Bar WNC8',
      'streetlight',
    );

    // WNC9: House C3 Wrap-Around Porch (top = 339.1m)
    this.addPorchDeck([-7.8, 338.85, -317.8], [5.2, 0.5, 5.0], 'House C3 Porch WNC9', 'wood');
    this.addLedgeVisualTrim([-5.18, 339.11, -320.0], [-5.18, 339.11, -315.6], 'auto');
    // Architectural inconsistency: mailbox mounted sideways on the porch corner!
    this.addMailboxProp([-9.9, 339.1, -315.8], 0.4, Math.PI * 0.45);
    this.addYardBench([-9.5, 339.1, -319.0], Math.PI * 0.5);

    // WNC10: Apartment Brick Ledge Step 1 (North -Z, compact 3.8x3.8m, top = 341.3m, dy = +2.2m mantle)
    this.addPorchDeck([-7.8, 341.05, -323.8], [3.8, 0.5, 3.8], 'Apartment Ledge WNC10', 'concrete');
    this.addLedgeVisualTrim([-9.5, 341.31, -321.88], [-6.1, 341.31, -321.88], 'auto');
    // Framing brick apartment to the West of WNC10 (strictly outside climb corridor)
    this.addDecorativeApartment([-14.6, 343.0, -323.8], [7.2, 12.0, 9.0], [0, 0, 0], 'east');

    // WNC11: Apartment Brick Ledge Step 2 (East +X, staggered south by 0.9m for angled balcony jump, top = 343.5m)
    this.addPorchDeck([-2.4, 343.25, -322.9], [3.8, 0.5, 3.8], 'Apartment Upper Ledge WNC11', 'concrete');
    this.addLedgeVisualTrim([-4.32, 343.51, -324.6], [-4.32, 343.51, -321.2], 'auto');

    // NOTE: WNC12 (WN_CREAK_BALCONY) is a weight-reactive creaking wooden balcony bridge
    // built in EnvironmentSystem at [3.2, 344.3, -323.8] (size 4.4 x 0.34 x 3.6)!

    // WNC13: House C4 Rooftop Terrace (East +X, top = 346.6m, dy = +2.13m mantle from WNC12)
    this.addRooftopDeck([9.2, 346.35, -323.8], [5.0, 0.5, 5.0], 'House C4 Rooftop WNC13', {
      sidingMat: this.mats.sidingOchre,
      houseHeight: 5.2,
      litWindowFace: 'south',
      chimneyCorner: [1.9, 1.9],
    });
    this.addLedgeVisualTrim([6.68, 346.61, -326.0], [6.68, 346.61, -321.6], 'auto');

    // WNC14 -> WNC15: Twin Power-Line Swing Bars heading North (-Z) into Section D (clear of WND1 underside)
    this.addOverheadBar(
      [7.4, 349.8, -328.1],
      [11.0, 349.8, -328.1],
      'auto',
      'Oak Power-Line Bar WNC14',
      'powerline',
    );
    this.addOverheadBar(
      [7.4, 351.65, -332.0],
      [11.0, 351.65, -332.0],
      'precision',
      'Impossible Entry Bar WNC15',
      'powerline',
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower power-line catch bar beneath WNC14-WNC15
    this.addOverheadBar(
      [7.6, 346.2, -330.5],
      [10.8, 346.2, -330.5],
      'auto',
      'Lower Clothesline Recovery Bar REC-WNC',
      'powerline',
    );

    this.addSuspendedTree([17.8, 334.5, -318.0], 1.15);
  }

  // ===========================================================================
  // SECTION D — THE IMPOSSIBLE BLOCK (y = 351.8m -> 376.7m)
  // VISUAL CENTERPIECE: Upside-down houses, sideways apartments, tilted streets,
  // horizontal trees — with 100% level, readable, physically fair traversal!
  // ===========================================================================
  private buildSectionD_ImpossibleBlock(): void {
    // --- SURREAL IMPOSSIBLE CENTERPIECE LANDMARKS (Strictly outside climb routes) ---
    // 1. Giant Upside-Down Suburban House hanging serenely over the West plaza!
    this.addDecorativeHouse([-15.8, 369.0, -349.0], [9.4, 7.0, 8.6], [0.04, 0.25, Math.PI], this.mats.sidingBlue, {
      litFace: 'south',
      withLawn: true,
    });
    // 2. Sideways 90-degree Brick Apartment on the East flank with a horizontal tree growing out!
    this.addDecorativeApartment([21.5, 364.5, -354.0], [8.5, 13.0, 7.6], [0, -0.18, Math.PI * 0.5], 'west');
    this.addSuspendedTree([15.4, 365.0, -354.0], 1.1, [0, 0, Math.PI * 0.5]);
    // 3. Steeply tilted floating suburban cul-de-sac street fragment on far West
    const tiltedRoad = new THREE.Mesh(
      new THREE.BoxGeometry(16.0, 0.8, 6.2),
      this.mats.asphaltRoad,
    );
    tiltedRoad.position.set(-19.5, 357.5, -333.0);
    tiltedRoad.rotation.set(0.18, 0.35, -0.42);
    this.root.add(tiltedRoad);
    // 4. Upside-down floating maple tree & tilted house high on the Northeast sky
    this.addSuspendedTree([17.5, 376.5, -339.0], 1.25, [0.1, 0, Math.PI]);
    this.addDecorativeHouse([19.2, 374.0, -369.0], [8.0, 6.2, 7.4], [-0.22, -0.45, 0.38], this.mats.sidingSage, {
      litFace: 'west',
      withLawn: true,
    });

    // --- PLAYABLE FAIR ROUTE THROUGH THE IMPOSSIBLE BLOCK ---
    // WND1: Impossible Block Plaza (top = 351.8m)
    this.addRoadSlab([9.2, 351.5, -338.0], [8.0, 0.6, 7.2], 'Impossible Block Plaza WND1', {
      isAsphalt: true,
      crosswalkZ: -335.2,
    });
    this.addLedgeVisualTrim([5.5, 351.81, -334.38], [12.9, 351.81, -334.38], 'auto');

    const signD = createWeatheredSignMesh(
      {
        width: 2.8,
        height: 1.35,
        header: 'REGION 04-D // ELEV +352M',
        title: 'THE IMPOSSIBLE BLOCK',
        lines: [
          'CEDAR CIRCLE — GRAVITY REFERENCE: LOCAL',
          'MIND THE INVERTED EAVES.',
        ],
        accent: '#e0ad3e',
      },
      this.rendererManager,
    );
    signD.position.set(12.2, 353.2, -340.5);
    signD.rotation.y = -0.82;
    this.root.add(signD);
    this.addStreetlightProp([12.5, 351.8, -334.6], Math.PI);

    // WND2: Inverted-House Foundation Deck (West -X, top = 353.9m, dy = +2.1m mantle)
    this.addPorchDeck([2.4, 353.65, -338.0], [5.2, 0.5, 5.2], 'Inverted Foundation Deck WND2', 'concrete');
    this.addLedgeVisualTrim([5.02, 353.91, -340.3], [5.02, 353.91, -335.7], 'auto');
    // Upside-down shingle roof hanging surrealistically beneath WND2!
    const invRoof = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 3.2, 4),
      this.mats.roofShingles,
    );
    invRoof.position.set(2.4, 351.8, -338.0);
    invRoof.rotation.set(Math.PI, Math.PI * 0.25, 0);
    this.root.add(invRoof);

    // WND3: Floating Sidewalk Slab (West -X, gap 2.4m, top = 354.78m, dy = +0.88m jump)
    this.addRoadSlab([-5.2, 354.5, -338.0], [5.2, 0.55, 5.0], 'Floating Sidewalk WND3', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([-2.58, 354.79, -340.2], [-2.58, 354.79, -335.8], 'auto');
    this.addMailboxProp([-7.2, 354.78, -336.0], 0.5, -0.12);

    // WND4: Tilted-House Level Roof Terrace (North -Z, top = 357.0m, dy = +2.22m mantle)
    this.addRooftopDeck([-5.2, 356.75, -344.2], [5.4, 0.5, 5.2], 'Tilted-House Terrace WND4', {
      sidingMat: this.mats.sidingCream,
      houseHeight: 5.0,
      litWindowFace: 'east',
      lowerTiltZ: 0.22, // Lower house is surreally canted while playable roof is 100% level!
    });
    this.addLedgeVisualTrim([-7.6, 357.01, -341.58], [-2.8, 357.01, -341.58], 'auto');

    // PHASE 8.2 ALTERNATIVE ROUTE (WND-ALT): Inverted-Eave Rooftop Express from WND4 -> WND8!
    // Skips WND5->WND6->WND7 via a high-risk precision clothesline bar + narrow floating porch + precision bar!
    this.addOverheadBar(
      [0.4, 360.2, -346.0],
      [0.4, 360.2, -342.4],
      'precision',
      'Inverted Eave Shortcut Bar WND-ALT1',
      'powerline',
    );
    this.addPorchDeck([5.6, 360.3, -345.0], [2.4, 0.36, 2.4], 'Suspended Eave Perch WND-ALT2', 'wood');
    this.addLedgeVisualTrim([4.38, 360.49, -346.0], [4.38, 360.49, -344.0], 'precision');
    this.addOverheadBar(
      [4.2, 363.4, -349.0],
      [7.4, 363.4, -349.0],
      'precision',
      'Courtyard Vault Shortcut Bar WND-ALT3',
      'powerline',
    );

    // WND5: Streetlight Arm Swing Bar (Amber auto, heading North -Z, clear of WND6 underside)
    this.addOverheadBar(
      [-7.0, 360.45, -348.8],
      [-3.4, 360.45, -348.8],
      'auto',
      'Cedar Streetlight Bar WND5',
      'streetlight',
    );

    // WND6: Sideways-Apartment Balcony Platform (top = 360.7m)
    this.addPorchDeck([-5.2, 360.45, -354.2], [5.4, 0.5, 5.2], 'Sideways Balcony WND6', 'concrete');
    this.addLedgeVisualTrim([-7.6, 360.71, -351.58], [-2.8, 360.71, -351.58], 'auto');

    // WND7: Narrow Wooden Fence Span (East +X, width 0.44m)
    this.addNarrowFenceWalk([0.2, 360.6, -354.2], [5.4, 0.32, 0.44], 'Impossible Fence Span WND7');

    // WND8: Suspended Courtyard Island with Tree (East +X, top = 362.93m, dy = +2.17m mantle)
    this.addRoadSlab([5.8, 362.65, -354.2], [5.8, 0.55, 5.6], 'Suspended Courtyard Island WND8', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([2.88, 362.94, -356.7], [2.88, 362.94, -351.7], 'auto');
    this.addSuspendedTree([12.6, 361.4, -354.2], 0.95);
    this.addYardBench([7.7, 362.93, -352.4], -Math.PI * 0.5);

    // NOTE: WND9 (WN_DRIFT_SIDEWALK) is a slow, gentle vertical patrol sidewalk slab
    // built in EnvironmentSystem: [5.8, 364.8, -360.8] <-> [5.8, 368.4, -360.8] (size 4.0 x 0.4 x 4.0)!

    // WND10: Upper Inverted-Roof Deck (North -Z from top of WND9, top = 369.3m)
    this.addRooftopDeck([5.8, 369.05, -366.8], [5.4, 0.5, 5.2], 'Upper Impossible Roof WND10', {
      sidingMat: this.mats.sidingBlue,
      houseHeight: 4.8,
      litWindowFace: 'west',
      lowerTiltZ: -0.18,
    });
    this.addLedgeVisualTrim([3.3, 369.31, -364.18], [8.3, 369.31, -364.18], 'auto');

    // WND11: House D3 Porch Step (West -X, top = 371.5m, dy = +2.2m mantle)
    this.addPorchDeck([0.0, 371.25, -366.8], [4.8, 0.5, 4.8], 'House D3 Porch WND11', 'wood');
    this.addLedgeVisualTrim([2.42, 371.51, -368.9], [2.42, 371.51, -364.7], 'auto');

    // WND12 -> WND13: Twin Overhead Power-Line Bars heading West (-X) into Section E (clear of WNE1 underside)
    this.addOverheadBar(
      [-4.2, 374.7, -368.6],
      [-4.2, 374.7, -365.0],
      'precision',
      'Cedar Power-Line Precision Bar WND12',
      'powerline',
    );
    this.addOverheadBar(
      [-8.0, 376.55, -368.6],
      [-8.0, 376.55, -365.0],
      'auto',
      'Last Street Entry Bar WND13',
      'powerline',
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Precision suspended recovery balcony beneath WND12-WND13
    this.addPorchDeck([-6.4, 371.1, -366.8], [2.6, 0.36, 2.2], 'Inverted Eave Recovery Balcony REC-WND', 'wood');
    this.addLedgeVisualTrim([-5.08, 371.29, -367.8], [-5.08, 371.29, -365.8], 'precision');
    this.addLedgeVisualTrim([-7.72, 371.29, -367.8], [-7.72, 371.29, -365.8], 'precision');
  }

  // ===========================================================================
  // SECTION E — THE LAST STREET (y = 376.7m -> 402.5m)
  // Long rooftop jumps, narrow fences, power-line traversal, manual mantles,
  // ending at a dramatic overlook revealing ABOVE EVERYTHING's distant silhouette.
  // ===========================================================================
  private buildSectionE_LastStreet(): void {
    // WNE1: The Last Street Threshold (top = 376.7m)
    this.addRoadSlab([-14.2, 376.4, -366.8], [7.6, 0.6, 7.2], 'Skyline Lane Threshold WNE1', {
      isAsphalt: true,
      centerDashAxis: 'z',
    });
    this.addLedgeVisualTrim([-10.38, 376.71, -370.0], [-10.38, 376.71, -363.6], 'auto');

    const signE = createWeatheredSignMesh(
      {
        width: 2.8,
        height: 1.35,
        header: 'REGION 04-E // ELEV +377M',
        title: 'THE LAST STREET',
        lines: [
          'SKYLINE LANE — END OF SUBURB',
          'NO FURTHER RESIDENTIAL STRUCTURES RECORDED',
        ],
        accent: '#78b4cf',
      },
      this.rendererManager,
    );
    signE.position.set(-17.2, 378.1, -364.6);
    signE.rotation.y = 0.62;
    this.root.add(signE);
    this.addStreetlightProp([-17.2, 376.7, -369.4], 0.3);

    // WNE2: High Suburban Rooftop 1 (North -Z, top = 378.9m, dy = +2.2m mantle)
    this.addRooftopDeck([-14.2, 378.65, -374.4], [5.2, 0.5, 5.0], 'Skyline Rooftop WNE2', {
      sidingMat: this.mats.sidingSage,
      houseHeight: 5.0,
      litWindowFace: 'east',
      chimneyCorner: [-2.0, -1.8],
    });
    this.addLedgeVisualTrim([-16.5, 378.91, -371.88], [-11.9, 378.91, -371.88], 'auto');

    // PHASE 8.2 ALTERNATIVE ROUTE (WNE-ALT): Skyline Sidewalk Express from WNE2 -> WNE5!
    // Skips WNE3 and narrow fence WNE4 via a precision power-line bar + narrow floating porch
    this.addOverheadBar(
      [-8.8, 381.8, -377.0],
      [-8.8, 381.8, -373.8],
      'precision',
      'Skyline Shortcut Bar WNE-ALT1',
      'powerline',
    );
    this.addPorchDeck([-4.2, 381.0, -376.4], [2.4, 0.36, 2.4], 'Skyline Shortcut Porch WNE-ALT2', 'wood');
    this.addLedgeVisualTrim([-5.42, 381.19, -377.4], [-5.42, 381.19, -375.4], 'precision');

    // WNE3: Long Rooftop Jump to House E2 (North -Z, gap 2.9m, top = 379.8m, dy = +0.9m)
    this.addRooftopDeck([-14.2, 379.55, -382.6], [5.0, 0.5, 5.0], 'House E2 Rooftop WNE3', {
      sidingMat: this.mats.sidingOchre,
      houseHeight: 5.2,
      litWindowFace: 'south',
      chimneyCorner: [-1.9, 1.9],
    });
    this.addLedgeVisualTrim([-16.4, 379.81, -380.08], [-12.0, 379.81, -380.08], 'auto');

    // WNE4: Narrow Backyard Fence Walk (East +X, width 0.40m)
    this.addNarrowFenceWalk([-8.8, 379.7, -382.6], [5.8, 0.32, 0.40], 'Skyline Fence Walk WNE4');

    // WNE5: House E3 Rooftop Deck (East +X, top = 382.0m, dy = +2.14m mantle)
    this.addRooftopDeck([-3.2, 381.75, -382.6], [4.8, 0.5, 4.8], 'House E3 Rooftop WNE5', {
      sidingMat: this.mats.sidingBlue,
      houseHeight: 5.0,
      litWindowFace: 'south',
      chimneyCorner: [1.8, -1.8],
    });
    this.addLedgeVisualTrim([-5.62, 382.01, -384.7], [-5.62, 382.01, -380.5], 'auto');

    // WNE6 -> WNE7: Overhead Power-Line Traversal Pair heading East (+X, clear of WNE8 underside)
    this.addOverheadBar(
      [1.5, 385.2, -384.4],
      [1.5, 385.2, -380.8],
      'auto',
      'Skyline Power-Line Bar WNE6',
      'powerline',
    );
    this.addOverheadBar(
      [5.6, 387.0, -384.4],
      [5.6, 387.0, -380.8],
      'precision',
      'High-Tension Precision Bar WNE7',
      'powerline',
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower streetlight arm beneath WNE6-WNE7
    this.addOverheadBar(
      [3.5, 381.8, -384.4],
      [3.5, 381.8, -380.8],
      'auto',
      'Lower Streetlight Recovery Bar REC-WNE',
      'streetlight',
    );

    // WNE8: Final Apartment Rooftop Deck (top = 387.18m)
    this.addPorchDeck([11.2, 386.9, -382.6], [5.4, 0.55, 5.2], 'Final Apartment Roof WNE8', 'concrete');
    this.addLedgeVisualTrim([8.48, 387.19, -384.9], [8.48, 387.19, -380.3], 'auto');
    // Apartment brick shaft descending underneath WNE8 (solid non-climbable collider!)
    this.addBlock([11.2, 381.6, -382.6], [5.0, 10.0, 4.8], 'concrete', {
      climbable: false,
      label: 'Apartment Brick Shaft',
      matOverride: this.mats.weatheredBrick,
    });
    this.addYardBench([13.0, 387.18, -381.0], -Math.PI * 0.5);

    // WNE9: Compact Brick Parapet Step (North -Z, 3.8x3.8m, top = 389.4m, dy = +2.22m mantle)
    this.addPorchDeck([11.2, 389.15, -388.4], [3.8, 0.5, 3.8], 'Brick Parapet Step WNE9', 'concrete');
    this.addLedgeVisualTrim([9.4, 389.41, -386.48], [13.0, 389.41, -386.48], 'auto');

    // PHASE 8.2 ARCHITECTURAL VARIETY (breaks repetitive 3-box mantle chain WNE9->WNE11!):
    // Unusual elevation change: narrow sideways porch awning beam WNE10 -> sprint-jump up to WNE11 roof!
    this.addNarrowFenceWalk([6.2, 391.35, -388.8], [5.2, 0.34, 0.50], 'Cantilevered Awning Beam WNE10');

    // WNE11: Final House Shingle Roof (West -X, top = 393.8m, dy = +2.28m mantle from narrow awning!)
    this.addRooftopDeck([0.4, 393.55, -388.4], [4.6, 0.5, 4.6], 'Final House Roof WNE11', {
      sidingMat: this.mats.sidingCream,
      houseHeight: 5.2,
      litWindowFace: 'south',
      chimneyCorner: [-1.7, 1.7],
    });
    this.addLedgeVisualTrim([2.72, 393.81, -390.4], [2.72, 393.81, -386.4], 'auto');

    // WNE12 -> WNE13: Final Precision Streetlight & Power-Line Gauntlet heading North (-Z, clear of WNE14 underside)
    this.addOverheadBar(
      [-1.4, 397.0, -393.0],
      [2.2, 397.0, -393.0],
      'precision',
      'Final Precision Power Bar WNE12',
      'powerline',
    );
    this.addOverheadBar(
      [-1.4, 398.8, -397.1],
      [2.2, 398.8, -397.1],
      'auto',
      'Final Streetlight Bar WNE13',
      'streetlight',
    );

    // PHASE 8.2 FALL-RECOVERY: Lower suspended residential porch beneath WNE12-WNE13
    this.addPorchDeck([0.4, 393.5, -395.2], [2.6, 0.36, 2.2], 'Lower Skyline Recovery Balcony REC-WNE2', 'wood');
    this.addLedgeVisualTrim([-0.9, 393.69, -394.08], [1.7, 393.69, -394.08], 'precision');

    // WNE14: Pre-Overlook Sidewalk Step (top = 398.98m)
    this.addRoadSlab([0.4, 398.7, -402.6], [5.6, 0.55, 5.2], 'Pre-Overlook Sidewalk WNE14', {
      isAsphalt: false,
    });
    this.addLedgeVisualTrim([-2.1, 398.99, -399.98], [2.9, 398.99, -399.98], 'auto');

    // WNE15: Final Porch Mantle Step (North -Z, top = 401.15m, dy = +2.17m mantle)
    this.addPorchDeck([0.4, 400.9, -408.2], [5.0, 0.5, 4.8], 'Final Porch Step WNE15', 'wood');
    this.addLedgeVisualTrim([-1.8, 401.16, -405.78], [2.6, 401.16, -405.78], 'auto');

    // WNE16: THE LAST STREET OVERLOOK — Region 04 Summit (top = 402.5m, dy = +1.35m step!)
    this.addRoadSlab([0.4, 402.1, -415.6], [11.0, 0.8, 8.6], 'The Last Street Overlook WNE16', {
      isAsphalt: true,
      crosswalkZ: -412.2,
    });
    this.addLedgeVisualTrim([-4.8, 402.51, -411.28], [5.6, 402.51, -411.28], 'auto');

    // Quiet, poetic overlook storytelling: warm streetlamp, bench facing ABOVE EVERYTHING, mailbox, beacon
    this.addStreetlightProp([-4.2, 402.5, -418.8], 0.35);
    this.addStreetlightProp([5.0, 402.5, -418.8], Math.PI - 0.35);
    this.addYardBench([-2.6, 402.5, -418.4], Math.PI);
    this.addMailboxProp([4.6, 402.5, -414.2], -Math.PI * 0.5, 0.08);
    this.addSuspendedTree([11.8, 401.4, -417.0], 1.15);

    // Warm Amber Residential Overlook Beacon at [0.4, 402.5, -419.1]
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.5, 14),
      this.mats.sidewalkConcrete,
    );
    pedestal.position.set(0.4, 402.75, -419.1);
    this.root.add(pedestal);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 1.1, 16),
      this.mats.streetlampGlow,
    );
    beacon.position.set(0.4, 403.55, -419.1);
    this.root.add(beacon);
    this.summitBeaconMesh = beacon;

    const overlookSign = createWeatheredSignMesh(
      {
        width: 4.1,
        height: 1.65,
        header: 'REGION 04 COMPLETE // ELEV +403M',
        title: 'THE LAST STREET OVERLOOK',
        lines: [
          'END OF THE WRONG NEIGHBORHOOD',
          'NEXT REGION ABOVE: ABOVE EVERYTHING',
          'ALPINE MONOLITHS DETECTED BEYOND THE CLOUDS.',
        ],
        accent: '#ffc466',
      },
      this.rendererManager,
    );
    overlookSign.position.set(0.4, 404.8, -419.4);
    this.root.add(overlookSign);

    // Subtle flanking power poles framing the last street
    this.addTelephonePolePairWithLines([-8.5, 394.0, -392.0], [9.5, 398.0, -404.0], 8.0);
  }

  // ===========================================================================
  // DISTANT NON-PLAYABLE SILHOUETTE: ABOVE EVERYTHING (y = 435..525m)
  // Visual reveal ONLY — do NOT build playable Region 05 yet!
  // ===========================================================================
  private buildAboveEverythingSilhouette(): void {
    const group = new THREE.Group();
    group.name = 'ABOVE_EVERYTHING_SILHOUETTE';

    const peaks: Array<{ pos: [number, number, number]; radius: number; height: number; rotY: number }> = [
      { pos: [0.4, 458, -478], radius: 22, height: 68, rotY: 0.4 },
      { pos: [-34, 446, -492], radius: 19, height: 58, rotY: 1.1 },
      { pos: [36, 452, -488], radius: 20, height: 64, rotY: 2.2 },
      { pos: [-16, 482, -512], radius: 15, height: 76, rotY: 0.8 },
      { pos: [20, 488, -516], radius: 16, height: 82, rotY: 1.9 },
    ];

    for (const p of peaks) {
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(p.radius, p.height, 6),
        this.mats.aboveEverythingSilhouette,
      );
      spire.position.set(...p.pos);
      spire.rotation.y = p.rotY;
      group.add(spire);

      // Floating jagged underside crag
      const under = new THREE.Mesh(
        new THREE.ConeGeometry(p.radius * 0.72, p.height * 0.42, 6),
        this.mats.aboveEverythingSilhouette,
      );
      under.position.set(p.pos[0], p.pos[1] - p.height * 0.5 - p.height * 0.21, p.pos[2]);
      under.rotation.set(Math.PI, p.rotY, 0);
      group.add(under);
    }

    // Broken ruined sky-bridge arch silhouette high in the clouds
    const archSpan = new THREE.Mesh(
      new THREE.BoxGeometry(52, 3.2, 6.0),
      this.mats.aboveEverythingSilhouette,
    );
    archSpan.position.set(0.4, 446, -468);
    archSpan.rotation.z = 0.08;
    group.add(archSpan);

    this.root.add(group);
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.powerLines, this.sharedMats.darkSteel, 5, false);
    this.buildInstancedCylinders(this.woodPosts, this.mats.poleWood, 7, false);
    this.buildInstancedCylinders(this.metalPoles, this.sharedMats.darkSteel, 7, false);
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
