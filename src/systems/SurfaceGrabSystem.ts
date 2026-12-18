import * as THREE from 'three';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { HandGripState } from '../types';

export class SurfaceGrabSystem {
  public readonly leftHand: HandGripState = {
    gripping: false,
    canGrip: false,
    worldPoint: null,
    surfaceNormal: null,
    surfaceType: 'concrete',
  };

  public readonly rightHand: HandGripState = {
    gripping: false,
    canGrip: false,
    worldPoint: null,
    surfaceNormal: null,
    surfaceType: 'concrete',
  };

  private readonly physics: PhysicsWorld;
  private readonly events: GameEventBus;

  private readonly originL = new THREE.Vector3();
  private readonly originR = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly probeDir = new THREE.Vector3();

  constructor(physics: PhysicsWorld, events: GameEventBus) {
    this.physics = physics;
    this.events = events;
  }

  get anyGripping(): boolean {
    return this.leftHand.gripping || this.rightHand.gripping;
  }

  get bothGripping(): boolean {
    return this.leftHand.gripping && this.rightHand.gripping;
  }

  update(
    playerPos: THREE.Vector3,
    facingYaw: number,
    wantLeftGrip: boolean,
    wantRightGrip: boolean,
    stamina: number,
    dazed: boolean,
  ): void {
    this.forward.set(Math.sin(facingYaw), 0, Math.cos(facingYaw)).normalize();
    this.right.set(Math.cos(facingYaw), 0, -Math.sin(facingYaw)).normalize();

    this.originL
      .copy(playerPos)
      .addScaledVector(this.right, -0.26)
      .add(new THREE.Vector3(0, 1.38, 0));
    this.originR
      .copy(playerPos)
      .addScaledVector(this.right, 0.26)
      .add(new THREE.Vector3(0, 1.38, 0));

    this.updateHand('left', this.leftHand, this.originL, wantLeftGrip, stamina, dazed);
    this.updateHand('right', this.rightHand, this.originR, wantRightGrip, stamina, dazed);
  }

  releaseAll(): void {
    if (this.leftHand.gripping) {
      this.leftHand.gripping = false;
      this.events.emit('player:grip', 'left', false);
    }
    if (this.rightHand.gripping) {
      this.rightHand.gripping = false;
      this.events.emit('player:grip', 'right', false);
    }
  }

  private updateHand(
    side: 'left' | 'right',
    state: HandGripState,
    shoulderOrigin: THREE.Vector3,
    wantGrip: boolean,
    stamina: number,
    dazed: boolean,
  ): void {
    const canHold = !dazed && stamina > 0.04;

    // Probe forward and slightly upward for climbable walls / ledges
    this.probeDir.copy(this.forward).add(new THREE.Vector3(0, 0.22, 0)).normalize();
    let hit = this.physics.raycast(shoulderOrigin, this.probeDir, 1.05, true);
    if (!hit) {
      // Secondary horizontal forward probe
      hit = this.physics.raycast(shoulderOrigin, this.forward, 0.95, true);
    }

    state.canGrip = Boolean(hit && hit.metadata.climbable);

    if (wantGrip && canHold) {
      if (!state.gripping && hit && hit.metadata.climbable) {
        state.gripping = true;
        state.worldPoint = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
        state.surfaceNormal = { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z };
        state.surfaceType = hit.metadata.surface;
        this.events.emit('player:grip', side, true);
      } else if (state.gripping && state.worldPoint) {
        // Release if player drifted too far from anchor (> 1.45m)
        const dist = Math.hypot(
          state.worldPoint.x - shoulderOrigin.x,
          state.worldPoint.y - shoulderOrigin.y,
          state.worldPoint.z - shoulderOrigin.z,
        );
        if (dist > 1.45) {
          state.gripping = false;
          state.worldPoint = null;
          this.events.emit('player:grip', side, false);
        }
      }
    } else if (state.gripping) {
      state.gripping = false;
      state.worldPoint = null;
      this.events.emit('player:grip', side, false);
    } else if (hit && hit.metadata.climbable) {
      state.worldPoint = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
      state.surfaceNormal = { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z };
      state.surfaceType = hit.metadata.surface;
    } else {
      state.worldPoint = null;
      state.surfaceNormal = null;
    }
  }
}
