import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CatchCandidate, CatchDiagnostics, CatchSurface, LedgeCategory, SurfaceType } from '../types';

const HAND_SPREAD_STANDARD = 0.205;
const HAND_SPREAD_NARROW = 0.11;
const MIN_STANDING_DEPTH = 0.22;
const STANDING_HEADROOM = 1.72;
const HAND_CAPSULE_LOW_Y = 1.15; // Chest/shoulder height for grabbing bars at jump apex
const HAND_CAPSULE_HIGH_Y = 1.92; // Raised overhead hand reach (matches CharacterAnimator overhead hang drop)
const UP_VEC = new THREE.Vector3(0, 1, 0);
const DOWN_VEC = new THREE.Vector3(0, -1, 0);

/**
 * Universal Surface-Catch & Ledge Detection System
 *
 * 1. Registered Overhead Swing Bars (OVERHEAD_SWING):
 *    Amber (auto) & Blue/Cyan (precision) pendulum bars caught via deliberate fresh Space / A press.
 * 2. Universal Geometry-Based Ledge Detection (LEDGE):
 *    Automatically detects ANY physically valid horizontal/angled ledge in the
 *    Rapier physics world using targeted O(1) raycasts — zero manual tagging required!
 *    - Validates surface orientation (rejects vertical walls & steep roofs)
 *    - Validates left & right hand placement (rejects thin poles & corners without grip)
 *    - Validates line-of-sight (never grabs through walls or solid geometry)
 *    - Classifies standing space & overhead clearance:
 *        * canClimb = true  -> manual hang-to-climb/mantle
 *        * canClimb = false -> persistent hang-only surface (no overhead clipping)
 */
export class SurfaceCatchSystem {
  public bestCandidate: CatchCandidate | null = null;
  public readonly indicatorRoot = new THREE.Group();
  public readonly lastDiagnostics: CatchDiagnostics = {
    nearestLabel: 'NONE',
    nearestKind: 'none',
    nearestInteractionType: 'NONE',
    targetActive: false,
    handToTargetDist: -1,
    eligible: false,
    freshPressDetected: false,
    rejectionReason: 'NO_TARGET',
  };

  private readonly physics: PhysicsWorld;
  private readonly surfaces: CatchSurface[] = [];
  private readonly cooldowns = new Map<string, number>();

  private readonly indicatorRing: THREE.Mesh;
  private readonly indicatorCore: THREE.Mesh;
  private readonly indicatorMat: THREE.MeshStandardMaterial;
  private readonly coreMat: THREE.MeshStandardMaterial;

  // Scratch vectors (zero per-frame heap allocations on hot path)
  private readonly reachCenter = new THREE.Vector3();
  private readonly chestOrigin = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();
  private readonly toPoint = new THREE.Vector3();
  private readonly closest = new THREE.Vector3();
  private readonly losTarget = new THREE.Vector3();
  private readonly facingDir = new THREE.Vector3();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly rayVec = new THREE.Vector3();
  private readonly wallNormal = new THREE.Vector3();
  private readonly inwardDir = new THREE.Vector3();
  private readonly edgeAxis = new THREE.Vector3();
  private readonly edgePoint = new THREE.Vector3();
  private readonly probePt = new THREE.Vector3();
  private readonly velDirXZ = new THREE.Vector3();
  private readonly probeDirs: THREE.Vector3[] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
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

  setReleaseCooldown(surfaceId: string, seconds = 0.34): void {
    this.cooldowns.set(surfaceId, seconds);
  }

  isOnCooldown(surfaceId: string): boolean {
    return this.cooldowns.has(surfaceId);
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
   * Evaluates BOTH registered overhead swing bars AND universally detected ledges
   * from world geometry, returning the highest-priority valid candidate.
   */
  evaluate(
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    facingYaw: number,
    grounded: boolean,
    currentlyHanging: boolean,
    cameraPos: THREE.Vector3,
  ): CatchCandidate | null {
    // Reset per-frame diagnostics
    this.lastDiagnostics.nearestLabel = 'NONE';
    this.lastDiagnostics.nearestKind = 'none';
    this.lastDiagnostics.nearestInteractionType = 'NONE';
    this.lastDiagnostics.targetActive = false;
    this.lastDiagnostics.handToTargetDist = -1;
    this.lastDiagnostics.eligible = false;
    this.lastDiagnostics.freshPressDetected = false;
    this.lastDiagnostics.rejectionReason = 'NO_TARGET';

    if (currentlyHanging) {
      this.bestCandidate = null;
      this.indicatorRoot.visible = false;
      this.lastDiagnostics.rejectionReason = 'ALREADY_INTERACTING';
      return null;
    }

    // Ledge reach reference (used by universal ledge detector)
    const lookahead = grounded ? 0 : 0.04;
    this.reachCenter.set(
      playerPos.x + playerVel.x * lookahead,
      playerPos.y + 1.62 + playerVel.y * lookahead * 0.5,
      playerPos.z + playerVel.z * lookahead,
    );
    this.chestOrigin.set(playerPos.x, playerPos.y + 1.32, playerPos.z);
    this.facingDir.set(Math.sin(facingYaw), 0, Math.cos(facingYaw)).normalize();

    let best: CatchCandidate | null = null;
    let bestScore = Infinity;

    // Track nearest rejected bar (within 3.5m) for F3 diagnostics
    let nearestRejDist = 3.5;
    let nearestRejLabel = 'NONE';
    let nearestRejKind: 'none' | 'auto' | 'precision' = 'none';
    let nearestRejType: 'NONE' | 'OVERHEAD_SWING' | 'LEDGE' = 'NONE';
    let nearestRejReason = 'NO_TARGET';

    const recordRejection = (surf: CatchSurface, handDist: number, reason: string): void => {
      if (handDist < nearestRejDist) {
        nearestRejDist = handDist;
        nearestRejLabel = surf.label;
        nearestRejKind = surf.kind;
        nearestRejType = surf.interactionType;
        nearestRejReason = reason;
      }
    };

    // 1. Evaluate registered overhead swing bars (OVERHEAD_SWING)
    // Uses Jian's exact upper-body hand-reach capsule [y + 1.15 .. y + 1.92] with ZERO overshoot lookahead
    // so bars at chest/head height at jump apex and bars overhead at full arm stretch are evaluated consistently.
    const handLowY = playerPos.y + HAND_CAPSULE_LOW_Y;
    const handHighY = playerPos.y + HAND_CAPSULE_HIGH_Y;
    const barQueryPoint = this.probePt;

    for (const surf of this.surfaces) {
      // Query closest point along the visible bar segment [start, end]
      barQueryPoint.set(playerPos.x, (handLowY + handHighY) * 0.5, playerPos.z);
      this.closestPointOnSegment(barQueryPoint, surf.start, surf.end, this.closest);

      // Compute hand-to-bar distance from Jian's upper-body hand-reach vertical capsule
      const clampedHandY = THREE.MathUtils.clamp(this.closest.y, handLowY, handHighY);
      const dx = this.closest.x - playerPos.x;
      const dy = this.closest.y - clampedHandY;
      const dz = this.closest.z - playerPos.z;
      const horizDist = Math.hypot(dx, dz);
      const handDist = Math.hypot(horizDist, dy);

      if (this.cooldowns.has(surf.id)) {
        recordRejection(surf, handDist, 'COOLDOWN');
        continue;
      }

      const relY = this.closest.y - playerPos.y;
      const isLedge = surf.interactionType === 'LEDGE';
      const minY = isLedge
        ? surf.kind === 'auto'
          ? 0.90
          : 1.08
        : surf.kind === 'auto'
          ? 0.65
          : 0.72;
      const maxY = surf.kind === 'auto' ? 2.55 : 2.42;

      if (relY < minY) {
        recordRejection(surf, handDist, `HEIGHT_LOW (${relY.toFixed(2)}m < ${minY.toFixed(2)}m)`);
        continue;
      }
      if (relY > maxY) {
        recordRejection(surf, handDist, `HEIGHT_HIGH (${relY.toFixed(2)}m > ${maxY.toFixed(2)}m)`);
        continue;
      }
      if (grounded && relY < 1.55) {
        recordRejection(surf, handDist, 'GROUNDED');
        continue;
      }

      if (handDist > surf.reachRadius) {
        recordRejection(
          surf,
          handDist,
          `OUT_OF_RANGE (${handDist.toFixed(2)}m > ${surf.reachRadius.toFixed(2)}m)`,
        );
        continue;
      }

      let alignment = 1.0;
      let velToward = 0;
      if (horizDist > 0.12) {
        const nx = dx / horizDist;
        const nz = dz / horizDist;
        alignment = nx * this.facingDir.x + nz * this.facingDir.z;
        velToward = playerVel.x * nx + playerVel.z * nz;
      }

      // Precision bars remain skill-based (tighter reachRadius + alignment when reaching horizontally),
      // while allowing overhead catches when Jian is directly beneath/at the bar (horizDist <= 0.48m).
      if (surf.kind === 'precision') {
        if (horizDist > 0.48 && alignment < -0.15 && velToward < 0.35) {
          recordRejection(surf, handDist, `ALIGNMENT (${alignment.toFixed(2)})`);
          continue;
        }
        if (playerVel.y < -14.5) {
          recordRejection(surf, handDist, `FALL_TOO_FAST (vy ${playerVel.y.toFixed(1)})`);
          continue;
        }
      } else {
        if (horizDist > 0.52 && alignment < -0.25 && velToward < 0.2) {
          recordRejection(surf, handDist, `ALIGNMENT (${alignment.toFixed(2)})`);
          continue;
        }
      }
      if (horizDist > 0.55 && velToward < -2.8) {
        recordRejection(surf, handDist, `MOVING_AWAY (${velToward.toFixed(1)}m/s)`);
        continue;
      }

      // Line-of-sight check: prevent catching through solid walls/blocks,
      // while clamping target slightly inward from bar end posts so posts never cause false occlusion.
      this.segDir.subVectors(surf.end, surf.start);
      const segLen = this.segDir.length();
      if (segLen > 0.4) {
        const tRaw =
          ((this.closest.x - surf.start.x) * this.segDir.x +
            (this.closest.y - surf.start.y) * this.segDir.y +
            (this.closest.z - surf.start.z) * this.segDir.z) /
          (segLen * segLen);
        const marginT = Math.min(0.25, 0.16 / segLen);
        const tClamped = THREE.MathUtils.clamp(tRaw, marginT, 1 - marginT);
        this.losTarget.copy(surf.start).addScaledVector(this.segDir, tClamped);
      } else {
        this.losTarget.copy(this.closest);
      }

      this.rayVec.subVectors(this.losTarget, this.chestOrigin);
      const rayLen = this.rayVec.length();
      if (rayLen > 0.22) {
        const hit = this.physics.raycast(
          this.chestOrigin,
          this.rayVec,
          Math.max(0.05, rayLen - 0.16),
          true,
          surf.colliderHandle,
        );
        if (hit) {
          recordRejection(surf, handDist, 'LOS_BLOCKED');
          continue;
        }
      }

      const score = handDist - alignment * 0.18 + (surf.kind === 'precision' ? 0.06 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = {
          surface: surf,
          point: this.closest.clone(),
          distance: handDist,
          alignment,
        };
      }
    }

    // 2. Universal geometry-based ledge detection (works on ANY valid solid edge!)
    const universalLedge = this.detectUniversalLedge(playerPos, playerVel, grounded);
    if (universalLedge) {
      const ledgeScore =
        universalLedge.distance -
        universalLedge.alignment * 0.24 +
        (universalLedge.surface.kind === 'precision' ? 0.1 : 0);
      if (ledgeScore < bestScore) {
        bestScore = ledgeScore;
        best = universalLedge;
      }
    }

    this.bestCandidate = best;

    if (best) {
      this.lastDiagnostics.nearestLabel = best.surface.label;
      this.lastDiagnostics.nearestKind = best.surface.kind;
      this.lastDiagnostics.nearestInteractionType = best.surface.interactionType;
      this.lastDiagnostics.targetActive = true;
      this.lastDiagnostics.handToTargetDist = Math.round(best.distance * 100) / 100;
      this.lastDiagnostics.eligible = !grounded;
      this.lastDiagnostics.rejectionReason = grounded ? 'GROUNDED' : 'AWAITING_FRESH_PRESS';

      this.indicatorRoot.visible = true;
      this.indicatorRoot.position.copy(best.point);
      this.indicatorRoot.lookAt(cameraPos);
      const pulse = 1 + Math.sin(this.pulseTime * 7.5) * 0.12;
      this.indicatorRing.scale.setScalar(pulse);

      if (best.surface.interactionType === 'LEDGE' && best.surface.canClimb === false) {
        // Distinct cool-cyan tint for hang-only surfaces (insufficient top space / obstructed)
        this.indicatorMat.color.set('#7be0ff');
        this.indicatorMat.emissive.set('#4bc8ff');
      } else if (best.surface.kind === 'auto') {
        this.indicatorMat.color.set('#f2b84b');
        this.indicatorMat.emissive.set('#f2a830');
      } else {
        this.indicatorMat.color.set('#7be0ff');
        this.indicatorMat.emissive.set('#4bc8ff');
      }
    } else {
      if (nearestRejLabel !== 'NONE') {
        this.lastDiagnostics.nearestLabel = nearestRejLabel;
        this.lastDiagnostics.nearestKind = nearestRejKind;
        this.lastDiagnostics.nearestInteractionType = nearestRejType;
        this.lastDiagnostics.handToTargetDist = Math.round(nearestRejDist * 100) / 100;
        this.lastDiagnostics.rejectionReason = nearestRejReason;
      }
      this.indicatorRoot.visible = false;
    }

    return best;
  }

  /**
   * Universal O(1) geometry-driven ledge detector using targeted Rapier raycasts.
   * Automatically discovers horizontal platform edges, metal railings, concrete ledges,
   * wooden platforms, pipes/beams, narrow platforms, and irregular/angled edges.
   */
  private detectUniversalLedge(
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    grounded: boolean,
  ): CatchCandidate | null {
    // Build 3-4 horizontal probe directions: facing, ±26° fan, plus velocity direction if distinct
    const fwdX = this.facingDir.x;
    const fwdZ = this.facingDir.z;
    const cosA = Math.cos(0.45); // ~26 deg
    const sinA = Math.sin(0.45);

    this.probeDirs[0].set(fwdX, 0, fwdZ);
    this.probeDirs[1].set(fwdX * cosA - fwdZ * sinA, 0, fwdX * sinA + fwdZ * cosA);
    this.probeDirs[2].set(fwdX * cosA + fwdZ * sinA, 0, -fwdX * sinA + fwdZ * cosA);

    let dirCount = 3;
    const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
    if (horizSpeed > 0.65) {
      this.velDirXZ.set(playerVel.x / horizSpeed, 0, playerVel.z / horizSpeed);
      if (this.velDirXZ.dot(this.facingDir) < 0.92) {
        this.probeDirs[3].copy(this.velDirXZ);
        dirCount = 4;
      }
    }

    // Physical horizontal reach (capped so no magnetic snapping across large gaps)
    const velBonus = grounded ? 0 : Math.min(0.18, horizSpeed * 0.032);
    const maxWallDist = 0.88 + velBonus;
    const probeHeights = grounded ? [1.78, 1.54] : [1.88, 1.58, 1.28, 1.0, 0.72];

    let bestCandidate: CatchCandidate | null = null;
    let bestScore = Infinity;

    for (let dIdx = 0; dIdx < dirCount; dIdx++) {
      const dir = this.probeDirs[dIdx];

      for (let hIdx = 0; hIdx < probeHeights.length; hIdx++) {
        this.rayOrigin.set(playerPos.x, playerPos.y + probeHeights[hIdx], playerPos.z);
        const wallHit = this.physics.raycast(this.rayOrigin, dir, maxWallDist, true);
        if (!wallHit) continue;

        // Ignore non-climbable floor slabs and non-vertical faces (slopes/floors)
        if (wallHit.metadata.climbable === false) continue;
        if (Math.abs(wallHit.normal.y) > 0.48) continue;

        this.wallNormal.set(wallHit.normal.x, 0, wallHit.normal.z);
        if (this.wallNormal.lengthSq() < 1e-4) continue;
        this.wallNormal.normalize();
        this.inwardDir.copy(this.wallNormal).negate();

        // Ensure player is on the outside/front face of the wall
        const sideDot =
          (playerPos.x - wallHit.point.x) * this.wallNormal.x +
          (playerPos.z - wallHit.point.z) * this.wallNormal.z;
        if (sideDot < 0.08) continue;

        // Probe downward just past the wall face to locate the top edge
        const probeTopY = Math.min(playerPos.y + 2.42, wallHit.point.y + 1.12);
        const probeMinY = Math.max(playerPos.y + (grounded ? 1.52 : 0.55), wallHit.point.y - 0.18);
        const probeSpan = probeTopY - probeMinY;
        if (probeSpan < 0.08) continue;

        this.probePt.set(
          wallHit.point.x + this.inwardDir.x * 0.10,
          probeTopY,
          wallHit.point.z + this.inwardDir.z * 0.10,
        );
        const topHit = this.physics.raycast(this.probePt, DOWN_VEC, probeSpan, true);
        if (!topHit) continue;

        // Reject if downward ray started inside solid geometry (continuous tall vertical wall!)
        if (topHit.distance <= 0.035) continue;

        // Top surface must be horizontal or gently sloped enough to support hands
        if (topHit.normal.y < 0.68) continue;

        const edgeY = topHit.point.y;
        const relY = edgeY - playerPos.y;
        if (grounded && relY < 1.55) continue;
        if (!grounded && (relY < 0.88 || relY > 2.38)) continue;

        // Stable per-edge cooldown key (collider + quantized face normal & height)
        const faceId = `auto_ledge_${topHit.colliderHandle}_${Math.round(this.wallNormal.x * 2)}_${Math.round(this.wallNormal.z * 2)}_${Math.round(edgeY * 2)}`;
        if (this.cooldowns.has(faceId)) continue;

        // Compute exact edge point & horizontal tangent axis along the ledge
        this.edgePoint.set(wallHit.point.x, edgeY, wallHit.point.z);
        this.edgeAxis.set(-this.wallNormal.z, 0, this.wallNormal.x).normalize();

        // Validate left & right hand placement on the edge (rejects thin vertical poles/invalid edges)
        const handCheck = this.validateHandPlacement(
          this.edgePoint,
          this.edgeAxis,
          this.inwardDir,
        );
        if (!handCheck.valid) continue;

        // Line-of-sight from Jian's chest to just in front of the ledge lip (never grab through walls!)
        this.probePt.set(
          this.edgePoint.x + this.wallNormal.x * 0.14,
          this.edgePoint.y - 0.04,
          this.edgePoint.z + this.wallNormal.z * 0.14,
        );
        this.rayVec.subVectors(this.probePt, this.chestOrigin);
        const losLen = this.rayVec.length();
        if (losLen > 0.14) {
          const losHit = this.physics.raycast(
            this.chestOrigin,
            this.rayVec,
            Math.max(0.05, losLen - 0.08),
            true,
            wallHit.colliderHandle,
          );
          if (losHit && losHit.colliderHandle !== topHit.colliderHandle) {
            continue;
          }
        }

        // Evaluate standing space & overhead clearance above the ledge (Hanging vs. Climbable!)
        const climbCheck = this.evaluateTopClearance(
          this.edgePoint,
          this.edgeAxis,
          this.inwardDir,
          this.wallNormal,
        );

        // Determine whether this ledge is broad auto (amber) or narrow precision (cyan)
        const ledgeKind =
          topHit.metadata.catchKind ??
          (handCheck.narrowGrip || topHit.metadata.narrow || climbCheck.topDepth < 0.40
            ? 'precision'
            : 'auto');

        // Compute distance & alignment for candidate ranking (tighter envelope for precision ledges)
        const dist = this.reachCenter.distanceTo(this.edgePoint);
        const maxReachDist = ledgeKind === 'precision' ? 0.90 : 1.24;
        if (dist > maxReachDist) continue;

        this.toPoint.subVectors(this.edgePoint, this.reachCenter);
        const horizDist = Math.hypot(this.toPoint.x, this.toPoint.z);
        const alignment =
          horizDist > 0.1
            ? (this.toPoint.x * fwdX + this.toPoint.z * fwdZ) / horizDist
            : 1.0;

        // Require reasonable facing or inward momentum; never grab while moving clearly away from the ledge
        const velToward =
          horizSpeed > 0.4
            ? (playerVel.x * this.inwardDir.x + playerVel.z * this.inwardDir.z) / horizSpeed
            : 0;
        const rawVelToward = playerVel.x * this.inwardDir.x + playerVel.z * this.inwardDir.z;
        if (horizDist > 0.35 && rawVelToward < -1.8) continue;

        if (ledgeKind === 'precision') {
          if (horizDist > 0.18 && alignment < 0.22) continue;
          if (playerVel.y < -12.0) continue;
        } else {
          if (alignment < -0.1 && velToward < 0.2) continue;
        }

        const score = dist - alignment * 0.25 + (dIdx === 0 ? -0.05 : 0);
        if (score < bestScore) {
          bestScore = score;
          const surfaceType = topHit.metadata.surface;
          const { category, label } = this.classifyLedge(
            surfaceType,
            topHit.metadata.narrow,
            climbCheck.canClimb,
            climbCheck.topDepth,
            this.wallNormal,
            topHit.metadata.label,
          );

          // Construct a local segment spanning the verified hand width along the ledge
          const halfSpan = Math.max(handCheck.halfSpan, 0.32);
          const segStart = this.edgePoint.clone().addScaledVector(this.edgeAxis, -halfSpan);
          const segEnd = this.edgePoint.clone().addScaledVector(this.edgeAxis, halfSpan);

          const synthSurface: CatchSurface = {
            id: faceId,
            kind: ledgeKind,
            interactionType: 'LEDGE',
            shape: 'ledge',
            start: segStart,
            end: segEnd,
            normal: this.wallNormal.clone(),
            surface: surfaceType,
            reachRadius: maxReachDist,
            label,
            colliderHandle: topHit.colliderHandle,
            canClimb: climbCheck.canClimb,
            topDepth: climbCheck.topDepth,
            autoDetected: true,
            ledgeCategory: category,
          };

          bestCandidate = {
            surface: synthSurface,
            point: this.edgePoint.clone(),
            distance: dist,
            alignment,
          };
        }
      }
    }

    return bestCandidate;
  }

  /**
   * Verifies both left and right hands have solid top support on the ledge edge.
   * Shifts slightly away from corners if one hand overhangs; supports narrow beams
   * down to ~0.24m width while rejecting thin vertical posts (<0.20m).
   */
  private validateHandPlacement(
    edgePt: THREE.Vector3,
    axis: THREE.Vector3,
    inward: THREE.Vector3,
  ): { valid: boolean; halfSpan: number; narrowGrip: boolean } {
    const checkSide = (center: THREE.Vector3, offset: number): boolean => {
      this.probePt.set(
        center.x + axis.x * offset + inward.x * 0.08,
        center.y + 0.14,
        center.z + axis.z * offset + inward.z * 0.08,
      );
      const hit = this.physics.raycast(this.probePt, DOWN_VEC, 0.28, true);
      return Boolean(hit && hit.normal.y >= 0.65 && Math.abs(hit.point.y - center.y) <= 0.12);
    };

    const leftOk = checkSide(edgePt, HAND_SPREAD_STANDARD);
    const rightOk = checkSide(edgePt, -HAND_SPREAD_STANDARD);

    if (leftOk && rightOk) {
      return { valid: true, halfSpan: 0.48, narrowGrip: false };
    }

    // Near a corner: shift center inward along edge axis toward the supported side
    if (leftOk !== rightOk) {
      const shiftDir = leftOk ? 1 : -1;
      edgePt.addScaledVector(axis, shiftDir * 0.14);
      if (checkSide(edgePt, HAND_SPREAD_STANDARD) && checkSide(edgePt, -HAND_SPREAD_STANDARD)) {
        return { valid: true, halfSpan: 0.34, narrowGrip: false };
      }
      // Undo shift if standard spread still didn't fit
      edgePt.addScaledVector(axis, -shiftDir * 0.14);
    }

    // Narrow beam / railing end-on check (e.g. 0.28m-0.36m steel beam)
    if (checkSide(edgePt, HAND_SPREAD_NARROW) && checkSide(edgePt, -HAND_SPREAD_NARROW)) {
      return { valid: true, halfSpan: 0.24, narrowGrip: true };
    }

    return { valid: false, halfSpan: 0, narrowGrip: false };
  }

  /**
   * Measures standable depth above the ledge and checks overhead headroom.
   * Returns `canClimb = true` ONLY when there is both sufficient footing depth
   * AND unobstructed vertical space for Jian to stand up cleanly.
   */
  private evaluateTopClearance(
    edgePt: THREE.Vector3,
    axis: THREE.Vector3,
    inward: THREE.Vector3,
    outward: THREE.Vector3,
  ): { canClimb: boolean; topDepth: number } {
    // 1. Measure standable top surface depth inward from the edge
    const probeTopAt = (distInward: number): boolean => {
      this.probePt.set(
        edgePt.x + inward.x * distInward,
        edgePt.y + 0.24,
        edgePt.z + inward.z * distInward,
      );
      const hit = this.physics.raycast(this.probePt, DOWN_VEC, 0.40, true);
      return Boolean(hit && hit.normal.y >= 0.68 && Math.abs(hit.point.y - edgePt.y) <= 0.15);
    };

    let topDepth = 0;
    if (probeTopAt(0.46)) {
      topDepth = 0.56;
    } else if (probeTopAt(0.32)) {
      topDepth = 0.36;
    } else if (probeTopAt(MIN_STANDING_DEPTH)) {
      topDepth = 0.26;
    }

    // Thin rail / pipe / lip without standable footing -> HANGING SURFACE
    if (topDepth < MIN_STANDING_DEPTH) {
      return { canClimb: false, topDepth: 0 };
    }

    // 2. Check overhead clearance above the standing destination (center + left/right shoulders)
    const standInward = Math.min(0.40, topDepth * 0.68);
    const lateralOffsets = [0, 0.18, -0.18];
    for (const lat of lateralOffsets) {
      this.probePt.set(
        edgePt.x + inward.x * standInward + axis.x * lat,
        edgePt.y + 0.10,
        edgePt.z + inward.z * standInward + axis.z * lat,
      );
      const ceilHit = this.physics.raycast(this.probePt, UP_VEC, STANDING_HEADROOM, true);
      if (ceilHit) {
        return { canClimb: false, topDepth };
      }
    }

    // 3. Check clearance directly over the ledge lip so Jian's torso doesn't clip an overhang
    this.probePt.set(
      edgePt.x + outward.x * 0.18,
      edgePt.y + 0.10,
      edgePt.z + outward.z * 0.18,
    );
    const lipCeilHit = this.physics.raycast(this.probePt, UP_VEC, 1.38, true);
    if (lipCeilHit) {
      return { canClimb: false, topDepth };
    }

    return { canClimb: true, topDepth };
  }

  private classifyLedge(
    surface: SurfaceType,
    narrow: boolean | undefined,
    canClimb: boolean,
    topDepth: number,
    wallNormal: THREE.Vector3,
    existingLabel?: string,
  ): { category: LedgeCategory; label: string } {
    if (!canClimb && topDepth < MIN_STANDING_DEPTH) {
      return {
        category: 'metal_railing',
        label: existingLabel || 'Hanging Edge / Rail',
      };
    }
    if (!canClimb) {
      return {
        category: 'obstructed_ledge',
        label: 'Hanging Ledge (Obstructed)',
      };
    }
    if (narrow || topDepth < 0.40) {
      return {
        category: 'narrow_platform',
        label: existingLabel || 'Narrow Platform Ledge',
      };
    }
    const isAngled = Math.abs(wallNormal.x) > 0.18 && Math.abs(wallNormal.z) > 0.18;
    if (isAngled) {
      return {
        category: 'irregular_edge',
        label: existingLabel || 'Angled Edge',
      };
    }
    if (surface === 'shingles') {
      return {
        category: 'wooden_platform',
        label: existingLabel || 'Rooftop Shingle Ledge',
      };
    }
    if (surface === 'wood') {
      return {
        category: 'wooden_platform',
        label: existingLabel || 'Wooden Platform Ledge',
      };
    }
    if (surface === 'rusted_steel') {
      return {
        category: 'pipe_beam',
        label: existingLabel || 'Steel Beam Ledge',
      };
    }
    return {
      category: 'concrete_ledge',
      label: existingLabel || 'Concrete Ledge',
    };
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
