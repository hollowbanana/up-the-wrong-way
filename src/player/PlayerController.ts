import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameEventBus } from '../events';
import type { InputStateSnapshot } from '../input/InputManager';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { SurfaceGrabSystem } from '../systems/SurfaceGrabSystem';
import type { EnvironmentInteractionSystem } from '../systems/EnvironmentInteractionSystem';
import type { FallRecoverySystem } from '../systems/FallRecoverySystem';
import type { CharacterAnimator } from './CharacterAnimator';
import type { PlayerSnapshot } from '../types';

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public yaw = Math.PI; // Facing -Z toward THE STACK
  public grounded = true;
  public sprinting = false;
  public bracing = false;
  public stamina = 1.0;

  private readonly physics: PhysicsWorld;
  private readonly events: GameEventBus;
  private readonly grabSystem: SurfaceGrabSystem;
  private readonly envSystem: EnvironmentInteractionSystem;
  private readonly fallSystem: FallRecoverySystem;
  private readonly animator: CharacterAnimator;

  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private controller!: RAPIER.KinematicCharacterController;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private footstepAccum = 0;
  private wasBracing = false;
  private wasGrounded = true;

  private readonly camFwd = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly desiredMove = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    events: GameEventBus,
    grabSystem: SurfaceGrabSystem,
    envSystem: EnvironmentInteractionSystem,
    fallSystem: FallRecoverySystem,
    animator: CharacterAnimator,
  ) {
    this.physics = physics;
    this.events = events;
    this.grabSystem = grabSystem;
    this.envSystem = envSystem;
    this.fallSystem = fallSystem;
    this.animator = animator;
  }

  init(spawn: THREE.Vector3): void {
    this.position.copy(spawn);
    const created = this.physics.createPlayerControllerBody(spawn);
    this.body = created.body;
    this.collider = created.collider;
    this.controller = created.controller;
    this.syncVisuals();
  }

  teleportTo(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.body.setNextKinematicTranslation({ x, y: y + 0.88, z });
    this.body.setTranslation({ x, y: y + 0.88, z }, true);
    this.grabSystem.releaseAll();
    this.fallSystem.reset();
    this.syncVisuals();
  }

  step(dt: number, input: InputStateSnapshot, camera: ThirdPersonCamera): void {
    // 1. Update grabbing & surface detection (LMB / RMB / E)
    const wantLeft = input.gripLeftHeld || input.interactHeld;
    const wantRight = input.gripRightHeld || input.interactHeld;
    this.grabSystem.update(
      this.position,
      this.yaw,
      wantLeft,
      wantRight,
      this.stamina,
      this.fallSystem.dazed,
    );
    const isGripping = this.grabSystem.anyGripping;

    // 2. Stamina & Brace (Q)
    const wantBrace = input.braceHeld && this.grounded && !this.fallSystem.dazed && this.stamina > 0.05;
    this.bracing = wantBrace;
    if (this.bracing !== this.wasBracing) {
      this.events.emit('player:brace', this.bracing);
      this.wasBracing = this.bracing;
    }

    if (this.bracing) {
      this.stamina = Math.max(0, this.stamina - dt * 0.28);
    } else if (isGripping) {
      const drain = this.grabSystem.bothGripping ? 0.14 : 0.22;
      this.stamina = Math.max(0, this.stamina - dt * drain);
    } else {
      const regen = this.grounded ? 0.34 : 0.08;
      this.stamina = Math.min(1, this.stamina + dt * regen);
    }

    // 3. Movement direction relative to third-person camera
    camera.getForwardXZ(this.camFwd);
    camera.getRightXZ(this.camRight);
    this.moveDir
      .set(0, 0, 0)
      .addScaledVector(this.camFwd, input.moveZ)
      .addScaledVector(this.camRight, input.moveX);

    const hasMove = this.moveDir.lengthSq() > 0.001;
    if (hasMove) {
      this.moveDir.normalize();
    }

    // 4. Jump buffer & coyote time
    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.14;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.grounded || isGripping) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 5. Horizontal & vertical velocity update
    const surfaceFriction = this.envSystem.getSurfaceFrictionMultiplier();
    this.sprinting =
      input.sprintHeld && hasMove && this.grounded && !this.bracing && !isGripping && !this.fallSystem.dazed;

    if (this.fallSystem.dazed) {
      this.velocity.x *= Math.exp(-8 * dt);
      this.velocity.z *= Math.exp(-8 * dt);
      this.velocity.y -= 22.0 * dt;
    } else if (isGripping) {
      // Climbing grip physics: hold against gravity, allow slow shimmy & pull-up
      const climbSpeed = this.grabSystem.bothGripping ? 2.4 : 1.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this.moveDir.x * climbSpeed, 1 - Math.exp(-10 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this.moveDir.z * climbSpeed, 1 - Math.exp(-10 * dt));
      const verticalInput = input.moveZ > 0.2 ? 2.1 : input.moveZ < -0.2 ? -1.4 : 0;
      this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, verticalInput, 1 - Math.exp(-12 * dt));

      if (this.jumpBufferTimer > 0) {
        // Vault/kick off from grip
        this.grabSystem.releaseAll();
        this.velocity.y = 8.4;
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.events.emit('player:jump');
      }
    } else {
      const targetSpeed = this.bracing ? 1.4 : this.sprinting ? 6.6 : 4.2;
      const targetVx = hasMove ? this.moveDir.x * targetSpeed : 0;
      const targetVz = hasMove ? this.moveDir.z * targetSpeed : 0;

      const accel = this.grounded ? (this.bracing ? 18 : 13 * surfaceFriction) : 3.4;
      const blend = 1 - Math.exp(-accel * dt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, blend);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, blend);

      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !this.bracing) {
        this.velocity.y = 8.2;
        this.grounded = false;
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.events.emit('player:jump');
      }

      this.velocity.y -= 22.0 * dt;
      if (this.velocity.y < -34) {
        this.velocity.y = -34;
      }
    }

    // Rotate character smoothly toward movement direction
    if (hasMove && !this.fallSystem.dazed && !isGripping) {
      const targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * (1 - Math.exp(-12 * dt));
    }

    // 6. Execute Rapier KinematicCharacterController sweep
    const prevVelY = this.velocity.y;
    this.desiredMove.set(this.velocity.x * dt, this.velocity.y * dt, this.velocity.z * dt);
    this.controller.computeColliderMovement(this.collider, {
      x: this.desiredMove.x,
      y: this.desiredMove.y,
      z: this.desiredMove.z,
    });
    const corrected = this.controller.computedMovement();
    const curT = this.body.translation();
    const nextX = curT.x + corrected.x;
    const nextY = curT.y + corrected.y;
    const nextZ = curT.z + corrected.z;
    this.body.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });

    this.grounded = this.controller.computedGrounded();
    this.position.set(nextX, nextY - 0.88, nextZ);

    // Safety floor if player somehow falls off the edge of the Phase 0 concrete slab
    if (this.position.y < -14) {
      this.teleportTo(0, 0.2, 7.5);
      this.fallSystem.triggerHardFall(14);
    }

    // Landing detection & audio
    if (this.grounded && !this.wasGrounded && prevVelY < -2.2) {
      this.events.emit('player:land', Math.abs(prevVelY), this.envSystem.currentSurface);
    }
    if (this.grounded && this.velocity.y < 0) {
      this.velocity.y = -0.5;
    }

    // 7. Update Fall Detection & Recovery
    this.fallSystem.update(
      dt,
      Math.max(0, this.position.y),
      this.grounded,
      isGripping,
      Math.abs(prevVelY),
      input.recoverPressed,
    );

    // 8. Footstep cadence
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && horizSpeed > 0.8 && !this.bracing && !this.fallSystem.dazed) {
      this.footstepAccum += dt * (this.sprinting ? 3.2 : 2.15);
      if (this.footstepAccum >= 1) {
        this.footstepAccum -= 1;
        this.events.emit('player:footstep', this.envSystem.currentSurface);
      }
    } else {
      this.footstepAccum = 0.65;
    }

    // 9. Update environmental interactions
    this.envSystem.update(dt, this.position, input.interactPressed);

    // 10. Update character visuals & procedural animation
    this.animator.update(
      dt,
      horizSpeed,
      this.velocity.y,
      this.grounded,
      this.sprinting,
      this.bracing,
      this.fallSystem.dazed,
      this.fallSystem.recoverTimer > 0,
      this.fallSystem.frustration,
      this.grabSystem.leftHand,
      this.grabSystem.rightHand,
    );

    this.wasGrounded = this.grounded;
    this.syncVisuals();
  }

  updateIdleAnimation(dt: number): void {
    this.animator.update(
      dt,
      0,
      0,
      true,
      false,
      false,
      false,
      false,
      this.fallSystem.frustration,
      this.grabSystem.leftHand,
      this.grabSystem.rightHand,
    );
    this.syncVisuals();
  }

  private syncVisuals(): void {
    this.animator.root.position.copy(this.position);
    this.animator.root.rotation.y = this.yaw;
  }

  getSnapshot(): PlayerSnapshot {
    return {
      x: Math.round(this.position.x * 100) / 100,
      y: Math.round(this.position.y * 100) / 100,
      z: Math.round(this.position.z * 100) / 100,
      vx: Math.round(this.velocity.x * 100) / 100,
      vy: Math.round(this.velocity.y * 100) / 100,
      vz: Math.round(this.velocity.z * 100) / 100,
      yaw: Math.round(this.yaw * 100) / 100,
      grounded: this.grounded,
      sprinting: this.sprinting,
      bracing: this.bracing,
      dazed: this.fallSystem.dazed,
      stamina: Math.round(this.stamina * 100) / 100,
      frustration: Math.round(this.fallSystem.frustration),
      falls: this.fallSystem.totalFalls,
      altitude: Math.max(0, Math.round(this.position.y * 10) / 10),
      peakAltitude: Math.round(this.fallSystem.peakAltitude * 10) / 10,
      surfaceType: this.envSystem.currentSurface,
      animState: this.animator.currentState,
      leftGrip: this.grabSystem.leftHand.gripping,
      rightGrip: this.grabSystem.rightHand.gripping,
    };
  }
}
