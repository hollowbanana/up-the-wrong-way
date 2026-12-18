import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CatchCandidate, CatchSurface } from '../types';

/**
 * Hybrid Surface-Catch System (Single Input: Hold E / RT)
 * - Automatic catches: broad ledges, large metal rails, overhead beams (generous predictable envelope)
 * - Precision catches: narrow beams, small ledges, distant rails (tighter reach + alignment required)
 * - Never catches through solid geometry (verified via Rapier raycast)
 * - No random failures, no magnetic snapping across large distances
 */
export class SurfaceCatchSystem {
  public bestCandidate: CatchCandidate | null = null;
  public readonly indicatorRoot = new THREE.Group();

  private readonly physics: PhysicsWorld;
  private readonly surfaces: CatchSurface[] = [];
  private readonly cooldowns = new Map<string, number>();

  private readonly indicatorRing: THREE.Mesh;
  private readonly indicatorCore: THREE.Mesh;
  private readonly indicatorMat: THREE.MeshStandardMaterial;
  private readonly coreMat: THREE.MeshStandardMaterial;

  private readonly reachCenter = new THREE.Vector3();
  private readonly chestOrigin = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();
  private readonly toPoint = new THREE.Vector3();
  private readonly closest = new THREE.Vector3();
  private readonly facingDir = new THREE.Vector3();
  private readonly rayVec = new THREE.Vector3();
  private pulseTime = 0;

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.indicatorRoot.name = 'CatchReachIndicator';
    this.indicatorRoot.visible = false;

    this.indicatorMat = new THREE.MeshStandardMaterial({
      color: '#f2b84b',
      emissive: '#f2a830',
      emissiveIntensity: 1.6,
      roughness: 0.3,
      transparent: true,
      opacity: 0.88,
      depthTest: false,
    });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fff0c2',
      emissiveIntensity: 1.8,
      roughness: 0.2,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });

    this.indicatorRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 10, 24), this.indicatorMat);
    this.indicatorRing.renderOrder = 999;
    this.indicatorCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), this.coreMat);
    this.indicatorCore.renderOrder = 1000;

    this.indicatorRoot.add(this.indicatorRing);
    this.indicatorRoot.add(this.indicatorCore);
  }

  registerSurface(surface: CatchSurface): void {
    this.surfaces.push(surface);
  }

  clearSurfaces(): void {
    this.surfaces.length = 0;
    this.cooldowns.clear();
    this.bestCandidate = null;
    this.indicatorRoot.visible = false;
  }

  setReleaseCooldown(surfaceId: string, seconds = 0.28): void {
    this.cooldowns.set(surfaceId, seconds);
  }

  tickCooldowns(dt: number): void {
    this.pulseTime += dt;
    for (const [id, rem] of this.cooldowns.entries()) {
      const next = rem - dt;
      if (next <= 0) {
        this.cooldowns.delete(id);
      } else {
        this.cooldowns.set(id, next);
      }
    }
  }

  /**
   * Evaluates all registered catchable surfaces and finds the best valid candidate
   * without snapping across large distances or catching through solid geometry.
   */
  evaluate(
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    facingYaw: number,
    grounded: boolean,
    currentlyHanging: boolean,
    cameraPos: THREE.Vector3,
  ): CatchCandidate | null {
    if (currentlyHanging) {
      this.bestCandidate = null;
      this.indicatorRoot.visible = false;
      return null;
    }

    // Reach center is around Jian's raised hands / upper chest
    // Small velocity lookahead (0.05s) when airborne so fast jumps feel responsive without magnetic snapping
    const lookahead = grounded ? 0 : 0.05;
    this.reachCenter.set(
      playerPos.x + playerVel.x * lookahead,
      playerPos.y + 1.62 + playerVel.y * lookahead * 0.5,
      playerPos.z + playerVel.z * lookahead,
    );
    this.chestOrigin.set(playerPos.x, playerPos.y + 1.32, playerPos.z);
    this.facingDir.set(Math.sin(facingYaw), 0, Math.cos(facingYaw)).normalize();

    let best: CatchCandidate | null = null;
    let bestScore = Infinity;

    for (const surf of this.surfaces) {
      if (this.cooldowns.has(surf.id)) continue;

      this.closestPointOnSegment(this.reachCenter, surf.start, surf.end, this.closest);

      // Vertical reachability window relative to Jian's feet
      const relY = this.closest.y - playerPos.y;
      const minY = surf.kind === 'auto' ? 0.95 : 1.18;
      const maxY = surf.kind === 'auto' ? 2.48 : 2.26;
      if (relY < minY || relY > maxY) continue;

      // When grounded, avoid catching low ledges that would interfere with ordinary walking
      if (grounded && relY < 1.55) continue;

      const dist = this.reachCenter.distanceTo(this.closest);
      const maxReach = surf.reachRadius;
      if (dist > maxReach) continue;

      // Horizontal alignment check
      this.toPoint.subVectors(this.closest, this.reachCenter);
      const horizDist = Math.hypot(this.toPoint.x, this.toPoint.z);
      let alignment = 1.0;
      if (horizDist > 0.18) {
        const nx = this.toPoint.x / horizDist;
        const nz = this.toPoint.z / horizDist;
        alignment = nx * this.facingDir.x + nz * this.facingDir.z;
      }

      // Precision surfaces require deliberate positioning & facing alignment
      if (surf.kind === 'precision') {
        if (horizDist > 0.25 && alignment < 0.15) continue;
        // For ledges, ensure Jian is on the front/catchable side of the ledge normal
        if (surf.shape === 'ledge') {
          const sideDot =
            (playerPos.x - this.closest.x) * surf.normal.x +
            (playerPos.z - this.closest.z) * surf.normal.z;
          if (sideDot < -0.15) continue;
        }
      } else if (surf.shape === 'ledge') {
        const sideDot =
          (playerPos.x - this.closest.x) * surf.normal.x +
          (playerPos.z - this.closest.z) * surf.normal.z;
        if (sideDot < -0.25) continue;
      }

      // Line-of-sight check: prevent catching through solid walls or floors
      this.rayVec.subVectors(this.closest, this.chestOrigin);
      const rayLen = this.rayVec.length();
      if (rayLen > 0.15) {
        const hit = this.physics.raycast(
          this.chestOrigin,
          this.rayVec,
          Math.max(0.05, rayLen - 0.12),
          true,
          surf.colliderHandle,
        );
        if (hit) {
          continue;
        }
      }

      // Score favors closer, better-aligned, and auto surfaces slightly over distant ones
      const score = dist - alignment * 0.22 + (surf.kind === 'precision' ? 0.12 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = {
          surface: surf,
          point: this.closest.clone(),
          distance: dist,
          alignment,
        };
      }
    }

    this.bestCandidate = best;

    if (best) {
      this.indicatorRoot.visible = true;
      this.indicatorRoot.position.copy(best.point);
      this.indicatorRoot.lookAt(cameraPos);
      const pulse = 1 + Math.sin(this.pulseTime * 7.5) * 0.12;
      this.indicatorRing.scale.setScalar(pulse);

      if (best.surface.kind === 'auto') {
        this.indicatorMat.color.set('#f2b84b');
        this.indicatorMat.emissive.set('#f2a830');
      } else {
        this.indicatorMat.color.set('#7be0ff');
        this.indicatorMat.emissive.set('#4bc8ff');
      }
    } else {
      this.indicatorRoot.visible = false;
    }

    return best;
  }

  private closestPointOnSegment(
    p: THREE.Vector3,
    a: THREE.Vector3,
    b: THREE.Vector3,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    this.segDir.subVectors(b, a);
    const lenSq = this.segDir.lengthSq();
    if (lenSq < 1e-6) {
      return out.copy(a);
    }
    const t = THREE.MathUtils.clamp(
      ((p.x - a.x) * this.segDir.x + (p.y - a.y) * this.segDir.y + (p.z - a.z) * this.segDir.z) / lenSq,
      0,
      1,
    );
    return out.copy(a).addScaledVector(this.segDir, t);
  }
}
