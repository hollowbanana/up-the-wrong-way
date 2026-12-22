import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RendererManager } from '../rendering/RendererManager';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { CatchKind, SurfaceType } from '../types';
import { createWeatheredSignMesh } from './SignageFactory';

export interface BottomMaterials {
  groundConcrete: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  rusted_steel: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  autoRail: THREE.MeshStandardMaterial;
  precisionRail: THREE.MeshStandardMaterial;
  craneYellow: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  tarpOrange: THREE.MeshStandardMaterial;
  workLightEmissive: THREE.MeshStandardMaterial;
  beaconEmissive: THREE.MeshStandardMaterial;
  silhouetteMat: THREE.MeshStandardMaterial;
}

interface CylinderInstance {
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
}

/**
 * Builds the complete Phase 3 playable region: THE BOTTOM (y = 0m -> 64.1m).
 * Five interconnected vertical sections:
 *   A — THE FOUNDATION     (y = 0.0m  -> 7.2m)
 *   B — THE SCAFFOLDING    (y = 7.2m  -> 19.9m)
 *   C — THE CRANE YARD     (y = 19.9m -> 35.6m)
 *   D — THE CONCRETE SPINE (y = 35.6m -> 50.4m)
 *   E — THE FIRST ASCENT   (y = 50.4m -> 64.1m) + Distant reveal of THE DISCARDED & THE STACK
 */
export class TheBottomBuilder {
  private readonly root: THREE.Group;
  private readonly physics: PhysicsWorld;
  private readonly rendererManager: RendererManager;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly mats: BottomMaterials;

  private catchIdCounter = 0;
  private readonly steelStruts: CylinderInstance[] = [];
  private readonly yellowStruts: CylinderInstance[] = [];
  private readonly cables: CylinderInstance[] = [];
  private readonly rebarStubs: CylinderInstance[] = [];

  public readonly summitPos = new THREE.Vector3(-3.2, 64.15, -48.6);
  public beaconMesh: THREE.Mesh | null = null;

  constructor(
    root: THREE.Group,
    physics: PhysicsWorld,
    rendererManager: RendererManager,
    catchSystem: SurfaceCatchSystem,
    mats: BottomMaterials,
  ) {
    this.root = root;
    this.physics = physics;
    this.rendererManager = rendererManager;
    this.catchSystem = catchSystem;
    this.mats = mats;
  }

  build(): void {
    this.buildSectionA_Foundation();
    this.buildSectionB_Scaffolding();
    this.buildSectionC_CraneYard();
    this.buildSectionD_ConcreteSpine();
    this.buildSectionE_FirstAscent();
    this.buildDistantStackReveal();
    this.flushInstancedDetails();
  }

  // ===========================================================================
  // CORE PRIMITIVE HELPERS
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
        uvAttr.setXY(i, uvAttr.getX(i) * (maxDim * 0.25), uvAttr.getY(i) * (maxDim * 0.25));
      }
    }
    const mat = options?.matOverride ?? this.mats[surface];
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
   * Adds an overhead horizontal swing bar (Amber = auto, Cyan = precision)
   * with either vertical support posts down to a deck or hanging steel cables up to a crane/beam.
   */
  private addOverheadBar(
    start: [number, number, number],
    end: [number, number, number],
    kind: CatchKind,
    label: string,
    support: { mode: 'posts'; floorY: number } | { mode: 'cables'; ceilingY: number } | { mode: 'none' },
  ): void {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const length = dir.length();

    const radius = kind === 'auto' ? 0.085 : 0.055;
    const barGeo = new THREE.CylinderGeometry(radius, radius, length, 14);
    const barMat = kind === 'auto' ? this.mats.autoRail : this.mats.precisionRail;
    const barMesh = new THREE.Mesh(barGeo, barMat);
    barMesh.position.copy(mid);
    barMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    barMesh.castShadow = true;
    barMesh.receiveShadow = true;
    this.root.add(barMesh);

    // End collars for industrial realism
    const collarMat = this.mats.darkSteel;
    for (const endPt of [a, b]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.45, radius * 1.45, 0.14, 10), collarMat);
      collar.position.copy(endPt);
      collar.quaternion.copy(barMesh.quaternion);
      this.root.add(collar);
    }

    if (support.mode === 'posts') {
      for (const endPt of [a, b]) {
        const postH = Math.max(0.4, endPt.y - support.floorY);
        this.addBlock(
          [endPt.x, support.floorY + postH * 0.5, endPt.z],
          [0.16, postH, 0.16],
          'rusted_steel',
          { climbable: false, matOverride: this.mats.darkSteel },
        );
      }
    } else if (support.mode === 'cables') {
      for (const endPt of [a, b]) {
        this.cables.push({
          start: endPt.clone(),
          end: new THREE.Vector3(endPt.x, support.ceilingY, endPt.z),
          radius: 0.024,
        });
      }
    }

    // Preserve exact verified Phase 2.1 catch registration parameters
    this.catchSystem.registerSurface({
      id: `bar_${++this.catchIdCounter}`,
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

  /**
   * Adds a subtle painted visual edge rail along a climbable ledge lip.
   * Ledge detection itself remains 100% universal geometry-based.
   */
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
      kind === 'auto' ? this.mats.autoRail : this.mats.precisionRail,
    );
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.root.add(mesh);
  }

  private addWorkLight(pos: [number, number, number], yaw = 0): void {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.y = yaw;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.2, 8), this.mats.craneYellow);
    pole.position.y = 1.1;
    g.add(pole);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.18), this.mats.darkSteel);
    housing.position.set(0, 2.22, 0);
    g.add(housing);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.04), this.mats.workLightEmissive);
    lamp.position.set(0, 2.22, 0.09);
    g.add(lamp);
    this.root.add(g);
  }

  private addRebarCluster(x: number, y: number, z: number, count = 4, height = 0.85): void {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + 0.4;
      const rx = x + Math.cos(ang) * 0.16;
      const rz = z + Math.sin(ang) * 0.16;
      const h = height * (0.75 + ((i * 37) % 10) * 0.05);
      this.rebarStubs.push({
        start: new THREE.Vector3(rx, y, rz),
        end: new THREE.Vector3(rx + Math.cos(ang) * 0.04, y + h, rz + Math.sin(ang) * 0.04),
        radius: 0.018,
      });
    }
  }

  private addScaffoldBayFrame(cx: number, yBottom: number, yTop: number, cz: number, w: number, d: number): void {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const corners: [number, number][] = [
      [cx - hw, cz - hd],
      [cx + hw, cz - hd],
      [cx + hw, cz + hd],
      [cx - hw, cz + hd],
    ];
    for (const [x, z] of corners) {
      this.steelStruts.push({
        start: new THREE.Vector3(x, yBottom, z),
        end: new THREE.Vector3(x, yTop, z),
        radius: 0.05,
      });
    }
    // Cross-braces on back/sides (never obstructing climb paths)
    const levels = Math.max(1, Math.round((yTop - yBottom) / 3.4));
    const step = (yTop - yBottom) / levels;
    for (let i = 0; i < levels; i++) {
      const y0 = yBottom + i * step;
      const y1 = y0 + step;
      // Back (-Z) X-brace
      this.steelStruts.push({
        start: new THREE.Vector3(cx - hw, y0, cz - hd),
        end: new THREE.Vector3(cx + hw, y1, cz - hd),
        radius: 0.028,
      });
      this.steelStruts.push({
        start: new THREE.Vector3(cx + hw, y0, cz - hd),
        end: new THREE.Vector3(cx - hw, y1, cz - hd),
        radius: 0.028,
      });
    }
  }

  // ===========================================================================
  // SECTION A — THE FOUNDATION (y = 0.0m -> 7.2m)
  // ===========================================================================
  private buildSectionA_Foundation(): void {
    // Expansive construction yard foundation slab (96m x 110m, top at y = 0)
    // Covers the entire footprint of Sections A-E so any fall lands back on the construction site!
    const groundGeo = new THREE.BoxGeometry(96, 2, 110);
    const groundMesh = new THREE.Mesh(groundGeo, this.mats.groundConcrete);
    groundMesh.position.set(0, -1, -12);
    groundMesh.receiveShadow = true;
    this.root.add(groundMesh);
    this.physics.createStaticBox(
      { x: 0, y: -1, z: -12 },
      { x: 48, y: 1, z: 55 },
      { surface: 'concrete', climbable: false },
    );

    // Spawn staging pad (y = 0, keeps sightline completely unobstructed)
    this.addBlock([0, 0.02, 22.0], [4.2, 0.04, 4.2], 'hazard', { climbable: false });
    for (const zMark of [18.5, 15.5]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.02, 0.22), this.mats.hazard);
      strip.position.set(0, 0.015, zMark);
      strip.receiveShadow = true;
      this.root.add(strip);
    }

    // Primary Route A1 -> A2a/A2b -> A3: Varied momentum foundation intro (replaces repetitive 3-block staircase)
    this.addBlock([0, 0.4, 12.6], [4.4, 0.8, 2.4], 'concrete', { label: 'Foundation Slab A1' });
    // Staggered wooden plank bridge into offset pier A2 (teaches directional running jump early)
    this.addBlock([-1.1, 1.05, 8.6], [1.4, 0.3, 2.8], 'wood', { label: 'Foundation Plank Footing A2' });
    this.addLedgeVisualTrim([-1.8, 1.21, 10.02], [-0.4, 1.21, 10.02], 'auto');
    // Optional fast precision side-block on East for sprint-jumpers
    this.addBlock([2.1, 1.0, 8.2], [1.5, 2.0, 1.6], 'concrete', {
      catchKind: 'precision',
      label: 'Foundation Precision Pier A2-East',
    });
    this.addBlock([0, 1.3, 2.8], [4.4, 2.6, 2.8], 'concrete', { label: 'Foundation Loading Deck A3' });
    this.addBlock([0, 2.63, 4.05], [4.4, 0.06, 0.3], 'hazard', { climbable: false, collider: false });

    // A4: First concrete ledge climb (y = 4.7m, dy = +2.1m from A3)
    this.addBlock([-4.5, 2.35, -1.2], [4.0, 4.7, 3.0], 'concrete', { label: 'Foundation Wall Ledge A4' });
    this.addLedgeVisualTrim([-6.3, 4.71, 0.32], [-2.7, 4.71, 0.32], 'auto');

    // Bridge beam from A4 to A5 (narrow steel beam intro, 0.44m wide, flush between A4 and A5)
    this.addBlock([-7.25, 4.58, -1.2], [1.5, 0.24, 0.44], 'rusted_steel', {
      narrow: true,
      label: 'Foundation Tie Beam',
    });

    // A5: Takeoff pier for first overhead bar (y = 4.7m)
    this.addBlock([-9.6, 2.35, -1.2], [3.2, 4.7, 2.8], 'concrete', { label: 'West Foundation Pier A5' });

    // A6: Intro Amber Overhead Swing Bar (y = 7.2m)
    this.addOverheadBar(
      [-11.3, 7.2, -5.0],
      [-7.9, 7.2, -5.0],
      'auto',
      'Foundation Swing Bar A6',
      { mode: 'posts', floorY: 0 },
    );

    // A7 / B1: Section B Entry Deck (y = 7.2m)
    this.addBlock([-9.6, 3.6, -9.8], [5.6, 7.2, 4.4], 'concrete', { label: 'Scaffolding Base Deck' });
    this.addLedgeVisualTrim([-12.2, 7.21, -7.58], [-7.0, 7.21, -7.58], 'auto');
    this.addBlock([-9.6, 7.23, -7.8], [5.6, 0.06, 0.35], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT A (East side of A3: fast angled slab + skip bar straight to B3/B4!)
    this.addBlock([4.2, 2.1, -1.0], [2.8, 4.2, 2.4], 'concrete', { label: 'East Foundation Shortcut' });
    this.addLedgeVisualTrim([2.9, 4.21, 0.22], [5.5, 4.21, 0.22], 'precision');
    this.addOverheadBar(
      [2.6, 6.75, -5.2],
      [5.8, 6.75, -5.2],
      'precision',
      'Foundation Shortcut Bar',
      { mode: 'posts', floorY: 0 },
    );
    // Catch landing connecting Shortcut A into Section B (clear of both Shortcut Bar swing arc and Beam B4 headroom)
    this.addBlock([4.2, 3.6, -8.1], [2.2, 7.2, 2.0], 'concrete', { label: 'Shortcut Landing Pier' });

    // ENVIRONMENTAL STORYTELLING PROPS IN SECTION A (non-obstructing, non-climbable)
    // 1. Architectural Blueprint & Site Notice Board near spawn left
    const blueprint = createWeatheredSignMesh(
      {
        width: 3.4,
        height: 2.1,
        header: 'THE STACK // SITE 01 — CONSTRUCTION SUSPENDED',
        title: 'THE BOTTOM — FOUNDATION',
        lines: [
          'ELEVATION PLAN: REV. 19 (DISCONTINUED)',
          'UPPER SECTORS EXCEED SURVEYED LIMITS.',
          'ALL CREWS EVACUATED — DO NOT ASCEND.',
          'AMBER RAILS: STANDARD  |  CYAN: PRECISION',
        ],
        blueprint: true,
      },
      this.rendererManager,
    );
    blueprint.position.set(-5.8, 1.9, 16.2);
    blueprint.rotation.y = 0.58;
    this.root.add(blueprint);
    this.addBlock([-7.0, 0.95, 16.9], [0.14, 1.9, 0.14], 'rusted_steel', { climbable: false, matOverride: this.mats.darkSteel });
    this.addBlock([-4.6, 0.95, 15.5], [0.14, 1.9, 0.14], 'rusted_steel', { climbable: false, matOverride: this.mats.darkSteel });

    // 2. Abandoned Shipping / Tool Container (East side of yard)
    this.addBlock([12.5, 1.4, 15.5], [2.8, 2.8, 6.4], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.tarpOrange,
    });
    // 3. Stacked Timber & Steel Supplies (West yard, clear of West Shear Wall)
    this.addBlock([-13.5, 0.55, 12.2], [3.6, 1.1, 1.8], 'wood', { climbable: false });
    this.addBlock([-12.4, 0.35, 9.6], [3.6, 0.7, 1.2], 'rusted_steel', { climbable: false });

    // 4. Concrete Jersey Barriers framing the entry corridor
    for (const [bx, bz] of [
      [-6.2, 12.0],
      [6.2, 12.0],
      [7.4, 5.2],
      [-14.2, 3.0],
    ]) {
      this.addBlock([bx, 0.5, bz], [0.7, 1.0, 2.8], 'concrete', { climbable: false });
    }

    // 5. Unfinished perimeter concrete columns with exposed rebar stubs
    for (const [cx, cy, cz] of [
      [-18.0, 5.5, 14.0],
      [18.0, 6.5, 9.0],
      [19.5, 8.0, -4.0],
      [-19.5, 7.0, -4.0],
    ]) {
      this.addBlock([cx, cy * 0.5, cz], [1.6, cy, 1.6], 'concrete', { climbable: false });
      this.addRebarCluster(cx, cy, cz, 5, 1.1);
    }

    // 6. Portable construction work lights illuminating the opening route
    this.addWorkLight([-3.4, 0, 16.2], 0.55);
    this.addWorkLight([3.4, 0, 10.2], -0.65);
    this.addWorkLight([-11.6, 7.2, -11.4], 0.45);
  }

  // ===========================================================================
  // SECTION B — THE SCAFFOLDING (y = 7.2m -> 19.9m)
  // ===========================================================================
  private buildSectionB_Scaffolding(): void {
    // Structural tubular scaffolding frames beneath the bays (capped flush below each deck, zero walkway intrusion)
    this.addScaffoldBayFrame(0.2, 0, 8.2, -9.8, 3.8, 3.2);
    this.addScaffoldBayFrame(9.4, 0, 9.9, -9.8, 3.8, 3.6);
    this.addScaffoldBayFrame(9.4, 0, 14.6, -21.2, 4.6, 3.4);
    this.addScaffoldBayFrame(0.0, 0, 17.06, -21.2, 4.2, 1.35);
    this.addScaffoldBayFrame(-9.6, 0, 19.3, -21.2, 6.0, 5.4);

    // Sector B weathered sign on B1
    const signB = createWeatheredSignMesh(
      {
        width: 2.2,
        height: 1.1,
        header: 'SECTOR 01-B',
        title: 'THE SCAFFOLDING',
        lines: ['LOAD RATING: UNVERIFIED', 'WATCH NARROW BEAMS'],
      },
      this.rendererManager,
    );
    signB.position.set(-12.2, 8.6, -11.6);
    signB.rotation.y = 0.65;
    this.root.add(signB);

    // B2a -> B2b: Staggered uneven wooden scaffold planks heading East (+X) from B1 (-6.8) to B3 (-1.7)
    this.addBlock([-5.45, 7.08, -9.8], [2.7, 0.24, 1.25], 'wood', { label: 'Scaffold Plank B2a' });
    this.addBlock([-2.75, 7.72, -9.5], [1.9, 0.24, 1.15], 'wood', { label: 'Raised Scaffold Plank B2b' });

    // B3: Steel-Framed Wood Deck (y = 8.6m, dy = +0.76m step/jump from B2b)
    this.addBlock([0.2, 8.4, -9.8], [3.6, 0.4, 3.0], 'wood', { label: 'Scaffold Mid Deck B3' });
    this.addLedgeVisualTrim([-1.62, 8.61, -11.1], [-1.62, 8.61, -8.5], 'auto');

    // B4: Narrow Steel I-Beam heading East (+X, width 0.38m, top at y = 8.6m)
    this.addBlock([4.8, 8.48, -9.8], [5.6, 0.24, 0.38], 'rusted_steel', {
      narrow: true,
      label: 'Scaffold Steel Beam B4',
    });

    // B5: East Scaffold Landing (y = 10.4m, dy = +1.8m ledge-mantle from B4 end)
    this.addBlock([9.4, 10.15, -9.8], [3.8, 0.5, 3.6], 'concrete', { label: 'East Scaffold Deck B5' });
    this.addLedgeVisualTrim([7.48, 10.41, -11.3], [7.48, 10.41, -8.3], 'auto');

    // B6 -> B7: Two chained Amber Overhead Swing Bars heading North (-Z, clear of B8 underside)
    this.addOverheadBar(
      [7.6, 13.4, -13.8],
      [11.2, 13.4, -13.8],
      'auto',
      'Scaffold Swing Bar B6',
      { mode: 'posts', floorY: 0 },
    );
    this.addOverheadBar(
      [7.6, 14.8, -17.3],
      [11.2, 14.8, -17.3],
      'auto',
      'Scaffold Swing Bar B7',
      { mode: 'posts', floorY: 0 },
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower scaffolding bar below B6-B7 fall trajectory
    // Deliberate fresh catch lets a falling player swing back onto B5 instead of plummeting to y = 0!
    this.addOverheadBar(
      [7.8, 9.6, -15.6],
      [11.0, 9.6, -15.6],
      'auto',
      'Lower Scaffold Recovery Bar REC-B',
      { mode: 'posts', floorY: 0 },
    );

    // B8: Mid-Scaffold Wood Deck (y = 15.0m, +Z ledge at z = -19.5, 2.2m past B7)
    this.addBlock([9.4, 14.8, -21.2], [4.2, 0.4, 3.2], 'wood', { label: 'Upper East Scaffold B8' });
    this.addLedgeVisualTrim([7.5, 15.01, -19.58], [11.3, 15.01, -19.58], 'auto');
    this.addWorkLight([11.2, 15.0, -22.4], -0.7);

    // B9: First Cyan Precision Overhead Bar heading West (-X)
    this.addOverheadBar(
      [4.4, 17.5, -22.6],
      [4.4, 17.5, -19.8],
      'precision',
      'Scaffold Precision Bar B9',
      { mode: 'posts', floorY: 0 },
    );

    // B10: Narrow Steel Catwalk (y = 17.34m, tightened to 1.05m for demanding B9 release)
    this.addBlock([0.0, 17.2, -21.2], [4.2, 0.28, 1.05], 'rusted_steel', {
      label: 'Upper Scaffold Catwalk B10',
    });
    this.addLedgeVisualTrim([2.12, 17.35, -21.65], [2.12, 17.35, -20.75], 'auto');

    // B11: Amber Bar into Section C Crane Base (clear of C1/C2 undersides)
    this.addOverheadBar(
      [-4.4, 20.4, -22.8],
      [-4.4, 20.4, -19.6],
      'auto',
      'Crane Approach Bar B11',
      { mode: 'posts', floorY: 0 },
    );

    // B12 / C1: Crane Base Deck (y = 19.9m)
    this.addBlock([-9.6, 19.6, -21.2], [6.0, 0.6, 5.4], 'concrete', { label: 'Crane Base Deck C1' });
    this.addLedgeVisualTrim([-6.58, 19.91, -23.6], [-6.58, 19.91, -18.8], 'auto');
    this.addBlock([-6.8, 19.93, -21.2], [0.35, 0.06, 5.4], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT B (From B3 [0.2, 8.6, -9.8] via takeoff crate + cyan bar + mid-platform + upper bar -> B10!)
    this.addBlock([0.2, 9.3, -10.9], [1.8, 1.4, 1.0], 'wood', {
      label: 'Scaffold Shortcut Takeoff Crate',
    });
    this.addOverheadBar(
      [-1.5, 13.35, -13.2],
      [1.3, 13.35, -13.2],
      'precision',
      'Scaffold Shortcut Precision Bar',
      { mode: 'posts', floorY: 0 },
    );
    this.addBlock([0.2, 13.45, -16.2], [2.4, 0.3, 1.6], 'rusted_steel', {
      label: 'Scaffold Shortcut Mid-Platform',
    });
    this.addOverheadBar(
      [-1.2, 17.0, -18.4],
      [1.6, 17.0, -18.4],
      'precision',
      'Scaffold Shortcut Upper Bar',
      { mode: 'posts', floorY: 0 },
    );

    // Decorative weathered orange safety tarps hanging off the back (-Z) of the scaffolding
    for (const [tx, ty, tz, tw, th] of [
      [-9.6, 13.5, -24.0, 4.6, 3.2],
      [9.4, 11.2, -23.0, 3.8, 2.8],
      [0.2, 5.2, -11.5, 3.2, 2.6],
    ]) {
      const tarp = new THREE.Mesh(new THREE.BoxGeometry(tw, th, 0.05), this.mats.tarpOrange);
      tarp.position.set(tx, ty, tz);
      tarp.receiveShadow = true;
      this.root.add(tarp);
    }
  }

  // ===========================================================================
  // SECTION C — THE CRANE YARD (y = 19.9m -> 35.6m)
  // ===========================================================================
  private buildSectionC_CraneYard(): void {
    // TOWER CRANE 1 (West Crane at x = -14.2, z = -15.6, mast 0..37m, boom spanning East +X at y = 35.5m)
    this.buildTowerCrane(-14.2, -15.6, 0, 36.5, 29.0, 0);

    // TOWER CRANE 2 (East Crane at x = 13.6, z = 5.4, mast 0..42m, boom spanning West -X at y = 40.5m)
    this.buildTowerCrane(13.6, 5.4, 0, 41.5, 27.0, Math.PI);

    // Sector C sign on C1
    const signC = createWeatheredSignMesh(
      {
        width: 2.3,
        height: 1.15,
        header: 'SECTOR 01-C // ELEV +20M',
        title: 'THE CRANE YARD',
        lines: ['SUSPENDED LOADS UNSTABLE', 'HIGH WIND EXPOSURE'],
      },
      this.rendererManager,
    );
    signC.position.set(-12.0, 21.3, -23.4);
    signC.rotation.y = 0.55;
    this.root.add(signC);
    this.addWorkLight([-11.8, 19.9, -19.2], 0.9);

    // C2: First Suspended Wood-and-Steel Construction Platform (y = 20.78m, suspended from Crane 1 boom at y = 35.5m)
    this.addSuspendedPlatform([-4.2, 20.6, -15.6], [3.2, 0.36, 3.0], 'wood', 35.5, 'Suspended Platform C2');

    // C3 -> C4: Long Crane Canyon Swing Chain (Amber -> Cyan Precision, hung by steel cables from Crane 1 boom)
    this.addOverheadBar(
      [-0.2, 23.4, -17.3],
      [-0.2, 23.4, -13.9],
      'auto',
      'Hanging Crane Beam C3',
      { mode: 'cables', ceilingY: 35.5 },
    );
    this.addOverheadBar(
      [3.8, 24.7, -17.0],
      [3.8, 24.7, -14.2],
      'precision',
      'Hanging Precision Beam C4',
      { mode: 'cables', ceilingY: 35.5 },
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower suspended steel recovery deck beneath C3-C4 canyon
    this.addSuspendedPlatform([2.0, 20.3, -15.6], [2.4, 0.36, 1.8], 'rusted_steel', 35.5, 'Lower Crane Recovery Deck REC-C');
    this.addLedgeVisualTrim([0.78, 20.49, -16.4], [0.78, 20.49, -14.8], 'auto');
    this.addLedgeVisualTrim([3.22, 20.49, -16.4], [3.22, 20.49, -14.8], 'auto');

    // C5: Suspended Concrete Slab Deck (y = 24.42m)
    this.addSuspendedPlatform([8.2, 24.2, -15.6], [3.6, 0.45, 3.4], 'concrete', 35.5, 'Suspended Slab C5');
    this.addLedgeVisualTrim([6.38, 24.43, -17.0], [6.38, 24.43, -14.2], 'auto');

    // C6: Narrow Suspended Steel I-Beam heading South (+Z, width 0.42m, flush with C5 and clear of C7 overhang)
    this.addBlock([8.2, 24.29, -11.1], [0.42, 0.28, 5.4], 'rusted_steel', {
      narrow: true,
      label: 'Suspended I-Beam C6',
    });
    this.cables.push(
      { start: new THREE.Vector3(8.2, 24.4, -12.6), end: new THREE.Vector3(8.2, 35.5, -12.6), radius: 0.024 },
      { start: new THREE.Vector3(8.2, 24.4, -9.2), end: new THREE.Vector3(8.2, 40.5, -9.2), radius: 0.024 },
    );

    // C7: Crane 2 Mid-Platform (y = 26.45m, dy = +2.0m ledge-mantle from C6)
    this.addSuspendedPlatform([8.2, 26.2, -6.4], [4.2, 0.5, 3.4], 'rusted_steel', 40.5, 'Crane Mid-Deck C7');
    this.addLedgeVisualTrim([6.4, 26.46, -8.12], [10.0, 26.46, -8.12], 'auto');

    // PHASE 8.2 COMBINATION (replaces repetitive 2-bar chain C8->C9!):
    // Swing release from C8 onto narrow suspended steel girder C8b -> immediate running jump to Precision Bar C9!
    this.addOverheadBar(
      [6.2, 29.1, -2.8],
      [10.2, 29.1, -2.8],
      'auto',
      'Crane Jib Bar C8',
      { mode: 'cables', ceilingY: 40.5 },
    );
    this.addBlock([8.2, 28.45, -0.4], [0.46, 0.28, 2.4], 'rusted_steel', {
      narrow: true,
      label: 'Mid-Air Crane Girder C8b',
    });
    this.cables.push(
      { start: new THREE.Vector3(8.2, 28.59, -1.2), end: new THREE.Vector3(8.2, 40.5, -1.2), radius: 0.022 },
      { start: new THREE.Vector3(8.2, 28.59, 0.4), end: new THREE.Vector3(8.2, 40.5, 0.4), radius: 0.022 },
    );
    this.addOverheadBar(
      [6.6, 31.1, 1.6],
      [9.8, 31.1, 1.6],
      'precision',
      'Crane Precision Bar C9',
      { mode: 'cables', ceilingY: 40.5 },
    );

    // C10: Crane 2 Operator Platform (y = 31.05m)
    this.addBlock([8.2, 30.8, 5.4], [4.4, 0.5, 3.8], 'rusted_steel', { label: 'Crane Operator Deck C10' });
    this.addLedgeVisualTrim([6.2, 31.06, 3.48], [10.2, 31.06, 3.48], 'auto');
    this.addWorkLight([10.0, 31.05, 6.8], -2.4);

    // C11: Narrow Crane Boom Catwalk crossing West (-X) over the open yard (flush with C10)
    this.addBlock([3.1, 30.91, 5.4], [5.8, 0.28, 0.44], 'rusted_steel', {
      narrow: true,
      label: 'Crane Boom Catwalk C11',
    });
    this.cables.push(
      { start: new THREE.Vector3(3.2, 31.05, 5.4), end: new THREE.Vector3(3.2, 40.5, 5.4), radius: 0.025 },
      { start: new THREE.Vector3(0.6, 31.05, 5.4), end: new THREE.Vector3(0.6, 40.5, 5.4), radius: 0.025 },
    );

    // C12 -> C13: Dramatic Final Crane Swing across to the Concrete Spine
    this.addOverheadBar(
      [-2.2, 33.8, 3.6],
      [-2.2, 33.8, 7.2],
      'auto',
      'Abyss Swing Bar C12',
      { mode: 'cables', ceilingY: 40.5 },
    );
    this.addOverheadBar(
      [-6.0, 35.5, 4.0],
      [-6.0, 35.5, 6.8],
      'precision',
      'Spine Entry Precision Bar C13',
      { mode: 'cables', ceilingY: 40.5 },
    );

    // PHASE 8.2 FALL-RECOVERY: Lower crane support bar beneath C12-C13 abyss swing
    // Deliberate fresh Space/A catch saves a missed C13 swing from a 35m plummet!
    this.addOverheadBar(
      [-4.1, 30.8, 3.8],
      [-4.1, 30.8, 7.0],
      'precision',
      'Lower Abyss Recovery Bar REC-C2',
      { mode: 'cables', ceilingY: 40.5 },
    );

    // C14 / D1: Section D Entry Deck — Concrete Spine Base (y = 35.6m)
    this.addBlock([-10.8, 35.3, 5.4], [5.2, 0.6, 4.8], 'concrete', { label: 'Concrete Spine Entry D1' });
    this.addLedgeVisualTrim([-8.18, 35.61, 3.2], [-8.18, 35.61, 7.6], 'auto');
    this.addBlock([-8.4, 35.63, 5.4], [0.35, 0.06, 4.8], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT C (East side of C5: precision bar + counterweight slab + exit spur to C8!)
    this.addOverheadBar(
      [10.8, 27.1, -11.8],
      [13.4, 27.1, -11.8],
      'precision',
      'Crane Counterweight Shortcut Bar',
      { mode: 'cables', ceilingY: 40.5 },
    );
    this.addSuspendedPlatform([12.1, 27.7, -7.6], [2.4, 0.45, 2.4], 'concrete', 40.5, 'Counterweight Shortcut Slab');
    this.addBlock([11.0, 27.78, -5.2], [0.44, 0.28, 2.4], 'rusted_steel', {
      narrow: true,
      label: 'Counterweight Shortcut Spur',
    });
  }

  private addSuspendedPlatform(
    pos: [number, number, number],
    size: [number, number, number],
    surface: SurfaceType,
    ceilingY: number,
    label: string,
  ): void {
    this.addBlock(pos, size, surface, { label });
    const hw = size[0] * 0.46;
    const hd = size[2] * 0.46;
    const topY = pos[1] + size[1] * 0.5;
    for (const [ox, oz] of [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ]) {
      this.cables.push({
        start: new THREE.Vector3(pos[0] + ox, topY, pos[2] + oz),
        end: new THREE.Vector3(pos[0] + ox, ceilingY, pos[2] + oz),
        radius: 0.022,
      });
    }
  }

  private buildTowerCrane(
    x: number,
    z: number,
    baseY: number,
    topY: number,
    boomLength: number,
    yaw: number,
  ): void {
    const mastW = 1.9;
    const hw = mastW * 0.5;

    // Concrete crane footing block (non-climbable)
    this.addBlock([x, baseY + 1.1, z], [3.6, 2.2, 3.6], 'concrete', { climbable: false });

    // 4 vertical corner chords of the yellow lattice mast
    const corners: [number, number][] = [
      [x - hw, z - hw],
      [x + hw, z - hw],
      [x + hw, z + hw],
      [x - hw, z + hw],
    ];
    for (const [cx, cz] of corners) {
      this.yellowStruts.push({
        start: new THREE.Vector3(cx, baseY + 2.0, cz),
        end: new THREE.Vector3(cx, topY + 3.2, cz),
        radius: 0.09,
      });
    }

    // Horizontal & diagonal lattice bracing every 3.5m
    const bays = Math.floor((topY - baseY - 2) / 3.5);
    for (let i = 0; i < bays; i++) {
      const y0 = baseY + 2.0 + i * 3.5;
      const y1 = y0 + 3.5;
      for (let c = 0; c < 4; c++) {
        const [x0, z0] = corners[c];
        const [x1, z1] = corners[(c + 1) % 4];
        this.yellowStruts.push({
          start: new THREE.Vector3(x0, y0, z0),
          end: new THREE.Vector3(x1, y0, z1),
          radius: 0.045,
        });
        this.yellowStruts.push({
          start: new THREE.Vector3(x0, y0, z0),
          end: new THREE.Vector3(x1, y1, z1),
          radius: 0.036,
        });
      }
    }

    // Operator cab & slewing unit near top (purely visual, high & offset from play path)
    const dirX = Math.cos(yaw);
    const dirZ = -Math.sin(yaw);
    const boomY = topY - 1.0;

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 2.2), this.mats.craneYellow);
    cab.position.set(x + dirX * 1.4, boomY - 1.5, z + dirZ * 1.4);
    cab.castShadow = true;
    this.root.add(cab);

    // Long horizontal jib boom (non-colliding high overhead landmark)
    const boomMidX = x + dirX * (boomLength * 0.5 - 3.5);
    const boomMidZ = z + dirZ * (boomLength * 0.5 - 3.5);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(boomLength + 7, 1.15, 1.35), this.mats.craneYellow);
    boom.position.set(boomMidX, boomY, boomMidZ);
    boom.rotation.y = yaw;
    boom.castShadow = true;
    this.root.add(boom);

    // Counterweight concrete blocks behind the mast
    const cw = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 2.2), this.mats.concrete);
    cw.position.set(x - dirX * 6.2, boomY + 0.2, z - dirZ * 6.2);
    cw.rotation.y = yaw;
    this.root.add(cw);

    // Top pendant cables from crane apex to jib tip & counterweight
    const apex = new THREE.Vector3(x, topY + 3.2, z);
    this.cables.push(
      {
        start: apex,
        end: new THREE.Vector3(x + dirX * (boomLength - 4), boomY + 0.5, z + dirZ * (boomLength - 4)),
        radius: 0.035,
      },
      {
        start: apex,
        end: new THREE.Vector3(x - dirX * 6.4, boomY + 0.8, z - dirZ * 6.4),
        radius: 0.035,
      },
    );
  }

  // ===========================================================================
  // SECTION D — THE CONCRETE SPINE (y = 35.6m -> 50.4m)
  // ===========================================================================
  private buildSectionD_ConcreteSpine(): void {
    // Towering unfinished concrete core shear walls (West & North backing, climbable: false so
    // players never accidentally catch the giant background wall instead of intended ledges).
    // 1) West Shear Wall: backs D1-D4 cleanly (X in [-15.8, -13.4], Z in [-12.2, +7.6]), clear of Tower Crane 1.
    this.addBlock([-14.6, 28.0, -2.3], [2.4, 56.0, 19.8], 'concrete', { climbable: false });
    // 2) North Concrete Spine Wall: elevated core slab (Y in [28.0, 62.0], X in [-13.4, +4.0], Z in [-12.4, -10.4])
    //    spanning from the West Shear Wall to the East Spine Pier, creating a 15.8m-wide structural portal
    //    underneath so Section B (B6, Shortcut B), Section C (C2-C6), and Section D (D9-D10) remain 100% clear!
    this.addBlock([-4.7, 45.0, -11.4], [17.4, 34.0, 2.0], 'concrete', { climbable: false });
    //    East Spine Pier supporting the North Concrete Spine Wall down to the foundation slab
    //    (X in [2.4, 4.0], Y in [0, 28.0], Z in [-12.4, -10.6] — clear of B4, Shortcut B, B6, C5, C6, and D9).
    this.addBlock([3.2, 14.0, -11.5], [1.6, 28.0, 1.8], 'concrete', { climbable: false });

    this.addRebarCluster(-14.6, 56.0, 4.0, 6, 1.8);
    this.addRebarCluster(-14.6, 56.0, -8.0, 6, 1.8);
    this.addRebarCluster(-6.0, 62.0, -11.4, 6, 2.0);
    this.addRebarCluster(2.0, 62.0, -11.4, 6, 2.0);

    // Impossible architectural storytelling details embedded in the shear wall (high/offset, non-blocking):
    // 1) A concrete staircase jutting out of the wall leading straight into solid poured concrete!
    for (let s = 0; s < 5; s++) {
      this.addBlock([-13.0, 44.0 + s * 0.45, 2.2 - s * 0.55], [0.85, 0.35, 0.6], 'concrete', {
        climbable: false,
        collider: false,
      });
    }
    // 2) An unfinished cantilevered concrete slab jutting out high on the upper North Spine flank (non-blocking)
    this.addBlock([1.8, 55.5, -11.4], [3.6, 0.5, 2.2], 'concrete', { climbable: false, collider: false });

    // Sector D weathered warning sign
    const signD = createWeatheredSignMesh(
      {
        width: 2.4,
        height: 1.2,
        header: 'SECTOR 01-D // ELEV +36M',
        title: 'THE CONCRETE SPINE',
        lines: ['STRUCTURAL ANOMALY LOGGED', 'UPPER FLOORS DO NOT MATCH PLAN'],
      },
      this.rendererManager,
    );
    signD.position.set(-13.3, 37.1, 5.4);
    signD.rotation.y = Math.PI * 0.5;
    this.root.add(signD);
    this.addWorkLight([-12.2, 35.6, 7.5], 0.35);

    // D2: Concrete Shear-Wall Ledge 1 (y = 38.05m, dy = +2.45m from D1 — jump + ledge hang + manual mantle!)
    this.addBlock([-10.8, 37.8, 0.4], [3.4, 0.5, 2.4], 'concrete', { label: 'Spine Ledge D2' });
    this.addLedgeVisualTrim([-12.3, 38.06, 1.62], [-9.3, 38.06, 1.62], 'auto');

    // D3: Exposed Structural Steel I-Beam jutting North (-Z, narrow 0.36m, flush with D2 and 0.30m clear of D4)
    this.addBlock([-10.8, 37.92, -3.35], [0.36, 0.26, 5.1], 'rusted_steel', {
      narrow: true,
      label: 'Exposed Spine Beam D3',
    });

    // D4: Concrete Ledge 2 (y = 40.7m, dy = +2.65m jump-to-ledge from D3 end!)
    this.addBlock([-10.8, 40.4, -7.6], [3.6, 0.6, 2.8], 'concrete', { label: 'Spine Ledge D4' });
    this.addLedgeVisualTrim([-12.4, 40.71, -6.18], [-9.2, 40.71, -6.18], 'auto');

    // D5 -> D6: Spine Canyon Swing Sequence heading East (+X, Precision Cyan -> Auto Amber)
    this.addOverheadBar(
      [-6.8, 43.2, -9.0],
      [-6.8, 43.2, -6.2],
      'precision',
      'Spine Precision Bar D5',
      { mode: 'cables', ceilingY: 54.0 },
    );
    this.addOverheadBar(
      [-2.8, 44.6, -9.0],
      [-2.8, 44.6, -5.4],
      'auto',
      'Spine Momentum Bar D6',
      { mode: 'cables', ceilingY: 54.0 },
    );
    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower precision rebar catch beneath D5-D6
    this.addOverheadBar(
      [-4.8, 39.6, -9.0],
      [-4.8, 39.6, -6.2],
      'precision',
      'Lower Spine Recovery Bar REC-D',
      { mode: 'cables', ceilingY: 54.0 },
    );
    // Overhead steel crane-beam bracket supporting D5 & D6 cables
    this.addBlock([-4.8, 54.2, -7.6], [9.5, 0.5, 4.4], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });

    // D7: Narrow Concrete Cantilever Slab (y = 44.85m)
    this.addBlock([1.8, 44.6, -7.6], [3.4, 0.5, 1.9], 'concrete', { label: 'Spine Cantilever D7' });
    this.addLedgeVisualTrim([0.08, 44.86, -8.4], [0.08, 44.86, -6.8], 'auto');

    // D8: Upper Spine Step Ledge (y = 47.05m, dy = +2.2m manual ledge-mantle!)
    this.addBlock([6.2, 46.8, -7.6], [2.8, 0.5, 2.3], 'concrete', { label: 'Upper Spine Ledge D8' });
    this.addLedgeVisualTrim([4.78, 47.06, -8.6], [4.78, 47.06, -6.6], 'auto');
    this.addWorkLight([7.2, 47.05, -6.7], -2.4);

    // D9: Narrow Exposed Steel Beam heading North (-Z, width 0.34m, flush with D8 and unobstructed)
    this.addBlock([6.2, 46.92, -11.3], [0.34, 0.26, 5.1], 'rusted_steel', {
      narrow: true,
      label: 'Upper Spine Beam D9',
    });

    // D10: Cyan Precision Vault Bar heading North (-Z) to Section E
    this.addOverheadBar(
      [4.7, 50.2, -15.5],
      [7.7, 50.2, -15.5],
      'precision',
      'Spine Vault Precision Bar D10',
      { mode: 'cables', ceilingY: 58.0 },
    );
    this.addBlock([6.2, 58.2, -15.8], [4.2, 0.45, 0.8], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });

    // D11 / E1: Section E Entry Deck — Upper Spine Overlook (y = 50.4m, +Z ledge at z = -17.9)
    this.addBlock([6.2, 50.1, -20.2], [5.8, 0.6, 4.6], 'concrete', { label: 'First Ascent Overlook E1' });
    this.addLedgeVisualTrim([3.5, 50.41, -17.88], [8.9, 50.41, -17.88], 'auto');
    this.addBlock([6.2, 50.43, -18.1], [5.8, 0.06, 0.35], 'hazard', { climbable: false, collider: false });

    // OPTIONAL SHORTCUT D (From D2 [-10.8, 38.05, 0.4], two precision steel ledges climbing straight up to D5!)
    this.addBlock([-7.8, 40.15, -0.4], [1.9, 0.3, 1.8], 'rusted_steel', {
      catchKind: 'precision',
      label: 'Spine Shortcut Ledge 1',
    });
    this.addBlock([-7.8, 42.35, -3.4], [1.9, 0.3, 1.8], 'rusted_steel', {
      catchKind: 'precision',
      label: 'Spine Shortcut Ledge 2',
    });
  }

  // ===========================================================================
  // SECTION E — THE FIRST ASCENT (y = 50.4m -> 64.1m)
  // ===========================================================================
  private buildSectionE_FirstAscent(): void {
    // Sector E sign on E1
    const signE = createWeatheredSignMesh(
      {
        width: 2.5,
        height: 1.2,
        header: 'SECTOR 01-E // ELEV +50M',
        title: 'THE FIRST ASCENT',
        lines: ['BREAKING CONSTRUCTION CANOPY', 'FINAL CLIMB TO LEVEL 02 TRANSIT'],
      },
      this.rendererManager,
    );
    signE.position.set(8.6, 51.8, -21.8);
    signE.rotation.y = -0.7;
    this.root.add(signE);
    this.addWorkLight([8.5, 50.4, -18.5], -2.2);

    // E2: Exposed High-Altitude Sky-Beam crossing West (-X) above the entire construction site (flush with E1)
    this.addBlock([0.95, 50.26, -20.2], [4.7, 0.28, 0.40], 'rusted_steel', {
      narrow: true,
      label: 'High Sky-Beam E2',
    });

    // E3: Ascent Pier 1 (y = 52.1m, dy = +1.7m jump/mantle from E2)
    this.addBlock([-3.2, 51.8, -20.2], [3.6, 0.6, 3.4], 'concrete', { label: 'Ascent Pier E3' });
    this.addLedgeVisualTrim([-1.38, 52.11, -21.7], [-1.38, 52.11, -18.7], 'auto');
    // Structural steel support tower for E3 positioned North of Section B (Z in [-27.5, -24.9])
    // with cantilevered steel girders supporting E3 cleanly without passing through B10/B11!
    this.addScaffoldBayFrame(-3.2, 0, 51.5, -26.2, 2.6, 2.6);
    this.addBlock([-4.2, 51.35, -23.2], [0.28, 0.3, 6.2], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });
    this.addBlock([-2.2, 51.35, -23.2], [0.28, 0.3, 6.2], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });
    // Structural steel support column rising cleanly beneath E5 (capped flush at E5 underside)
    this.addScaffoldBayFrame(-3.2, 0, 57.7, -35.6, 4.4, 3.6);

    // E4: Dramatic 3-Bar Vertical Ascent Chain heading North (-Z)
    // Overhead steel gantry frame holding the 3 ascent bars high above the yard
    this.addBlock([-3.2, 65.5, -28.0], [5.6, 0.6, 12.0], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });
    this.addOverheadBar(
      [-5.2, 54.7, -24.2],
      [-1.2, 54.7, -24.2],
      'auto',
      'Ascent Bar E4-A',
      { mode: 'cables', ceilingY: 65.5 },
    );
    this.addOverheadBar(
      [-4.8, 56.4, -28.0],
      [-1.6, 56.4, -28.0],
      'precision',
      'Ascent Precision Bar E4-B',
      { mode: 'cables', ceilingY: 65.5 },
    );
    this.addOverheadBar(
      [-5.2, 58.1, -31.4],
      [-1.2, 58.1, -31.4],
      'auto',
      'Ascent Bar E4-C',
      { mode: 'cables', ceilingY: 65.5 },
    );

    // PHASE 8 FALL-RECOVERY ("CATCH YOURSELF"): Lower ascent recovery bar beneath E4-B/E4-C
    this.addOverheadBar(
      [-5.0, 52.8, -28.0],
      [-1.4, 52.8, -28.0],
      'auto',
      'Lower Ascent Recovery Bar REC-E',
      { mode: 'cables', ceilingY: 65.5 },
    );

    // PHASE 8.2 OPTIONAL SHORTCUT E (East High-Momentum Express from E3 -> E5, bypassing E4-A/B/C!)
    // Compact steel perch + 2 Cyan precision bars for skilled momentum-chainers
    this.addBlock([1.6, 53.65, -24.0], [2.2, 0.35, 2.2], 'rusted_steel', {
      catchKind: 'precision',
      label: 'Ascent Shortcut Perch E-ALT1',
      matOverride: this.mats.darkSteel,
    });
    this.addOverheadBar(
      [0.1, 56.8, -28.0],
      [3.1, 56.8, -28.0],
      'precision',
      'Ascent Shortcut Bar E-ALT2',
      { mode: 'cables', ceilingY: 65.5 },
    );
    this.addOverheadBar(
      [-0.2, 58.6, -31.8],
      [2.8, 58.6, -31.8],
      'precision',
      'Ascent Shortcut Launch Bar E-ALT3',
      { mode: 'cables', ceilingY: 65.5 },
    );

    // E5: Ascent Staging Ledge (y = 58.3m, +Z ledge at z = -33.7, 1.9m past E4c)
    this.addBlock([-3.2, 58.0, -35.6], [4.8, 0.6, 3.8], 'concrete', { label: 'Ascent Staging Deck E5' });
    this.addLedgeVisualTrim([-5.4, 58.31, -33.68], [-1.0, 58.31, -33.68], 'auto');

    // E6a: High Concrete Step Ledge (y = 60.8m, dy = +2.5m manual ledge-mantle)
    this.addBlock([-3.2, 60.5, -39.6], [3.4, 0.6, 2.4], 'concrete', { label: 'Ascent Upper Ledge E6' });
    this.addLedgeVisualTrim([-4.7, 60.81, -38.38], [-1.7, 60.81, -38.38], 'auto');

    // E6b: Final Amber Bar launching to the Summit Overlook (suspended by cables from Summit Gantry Arm)
    this.addOverheadBar(
      [-5.2, 63.9, -43.0],
      [-1.2, 63.9, -43.0],
      'auto',
      'Final Ascent Bar E6-B',
      { mode: 'cables', ceilingY: 69.0 },
    );
    this.addBlock([-3.2, 69.0, -47.4], [5.2, 0.45, 8.8], 'rusted_steel', {
      climbable: false,
      collider: false,
      matOverride: this.mats.darkSteel,
    });

    // E7: THE FIRST ASCENT — SUMMIT OVERLOOK & TRANSITION TO THE DISCARDED (y = 64.1m)
    this.addBlock([-3.2, 63.7, -48.6], [7.8, 0.8, 6.8], 'concrete', { label: 'First Ascent Summit Overlook' });
    this.addLedgeVisualTrim([-6.9, 64.11, -45.18], [0.5, 64.11, -45.18], 'auto');
    this.addBlock([-3.2, 64.13, -45.4], [7.8, 0.06, 0.42], 'hazard', { climbable: false, collider: false });

    // Support piers anchoring the Summit Overlook into the structure below (capped flush at y = 63.3m)
    this.addBlock([-6.6, 31.65, -50.8], [1.4, 63.3, 1.4], 'concrete', { climbable: false });
    this.addBlock([0.2, 31.65, -50.8], [1.4, 63.3, 1.4], 'concrete', { climbable: false });

    // Glowing Industrial Amber Beacon at the Summit Overlook
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.5, 12), this.mats.darkSteel);
    pedestal.position.set(this.summitPos.x, 64.35, -50.8);
    this.root.add(pedestal);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.95, 14), this.mats.beaconEmissive);
    beacon.position.set(this.summitPos.x, 65.05, -50.8);
    this.root.add(beacon);
    this.beaconMesh = beacon;

    // Transition Archway & Region Boundary Plaque looking up toward THE DISCARDED (flush-capped at lintel)
    this.addBlock([-6.4, 66.425, -51.6], [0.45, 4.65, 0.45], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.darkSteel,
    });
    this.addBlock([0.0, 66.425, -51.6], [0.45, 4.65, 0.45], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.darkSteel,
    });
    this.addBlock([-3.2, 69.0, -51.6], [6.8, 0.5, 0.55], 'rusted_steel', {
      climbable: false,
      matOverride: this.mats.craneYellow,
    });

    const summitSign = createWeatheredSignMesh(
      {
        width: 3.4,
        height: 1.5,
        header: 'REGION 01 COMPLETE // ELEV +64M',
        title: 'THE FIRST ASCENT',
        lines: [
          'END OF THE BOTTOM — CONSTRUCTION BASE',
          'NEXT REGION ABOVE: THE DISCARDED',
          'THE STACK CONTINUES BEYOND MEASURE.',
        ],
        accent: '#f2b84b',
      },
      this.rendererManager,
    );
    summitSign.position.set(-3.2, 68.1, -51.25);
    this.root.add(summitSign);

    this.addWorkLight([-6.4, 64.1, -46.2], 0.6);
    this.addWorkLight([0.0, 64.1, -46.2], -0.6);
  }

  // ===========================================================================
  // DISTANT SURROUNDING BASIN SHAFTS (THE DISCARDED & THE MACHINE built in TheDiscardedBuilder)
  // ===========================================================================
  private buildDistantStackReveal(): void {
    const group = new THREE.Group();
    group.name = 'THE_BOTTOM_DISTANT_SHAFTS';
    const sil = this.mats.silhouetteMat;

    // Distant surrounding abandoned construction shafts framing the lower basin
    const basinShafts: Array<[[number, number, number], [number, number, number]]> = [
      [[-58, 36, -42], [16, 72, 16]],
      [[56, 44, -38], [18, 88, 18]],
      [[-52, 24, 16], [14, 48, 14]],
      [[54, 28, 20], [16, 56, 16]],
    ];
    for (const [p, s] of basinShafts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), sil);
      m.position.set(p[0], p[1], p[2]);
      group.add(m);
    }

    this.root.add(group);
  }

  // ===========================================================================
  // INSTANCED GEOMETRY BATCHING (Keeps draw calls low across all presets)
  // ===========================================================================
  private flushInstancedDetails(): void {
    this.buildInstancedCylinders(this.steelStruts, this.mats.darkSteel, 6, false);
    this.buildInstancedCylinders(this.yellowStruts, this.mats.craneYellow, 6, true);
    this.buildInstancedCylinders(this.cables, this.mats.darkSteel, 5, false);
    this.buildInstancedCylinders(this.rebarStubs, this.mats.rusted_steel, 5, false);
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
