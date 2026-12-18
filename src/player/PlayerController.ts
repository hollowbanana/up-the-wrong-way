import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameEventBus } from '../events';
import type { InputStateSnapshot } from '../input/InputManager';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { CharacterAnimator } from './CharacterAnimator';
import type {
  CatchSurface,
  InputDeviceType,
  MovementState,
  PlayerSnapshot,
  SurfaceType,
} from '../types';

const GRAVITY = 22.0;
const HANG_ARM_LENGTH = 1.68; // Distance from catch anchor to Jian's feet
const CAPSULE_CENTER_OFFSET = 0.86;

export class PlayerController {
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public yaw = Math.PI; // Facing -Z toward the test environment
  public state: MovementState = 'IDLE';
  public grounded = true;
  public sprinting = false;
  public narrowSurface = false;
  public surfaceType: SurfaceType = 'concrete';
  public falls = 0;
  public peakAltitude = 0;

  private readonly physics: PhysicsWorld;
  private readonly events: GameEventBus;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly animator: CharacterAnimator;

  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private controller!: RAPIER.KinematicCharacterController;

  // Timers & state trackers
  private stateTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private footstepAccum = 0;
  private wasGrounded = true;
  private airbornePeakY = 0;
  private landingImpact = 0;
  private slipDir = 0;
  private slipCooldown = 0;
  private activeDevice: InputDeviceType = 'keyboard';

  // Weight & momentum lean tracking
  private leanForward = 0;
  private leanSide = 0;
  private weightShiftForward = 0;
  private weightShiftSide = 0;
  private prevHorizVel = new THREE.Vector3();
  private scuffCooldown = 0;

  // Hanging / Swinging pendulum state
  private activeCatch: CatchSurface | null = null;
  private readonly catchAnchor = new THREE.Vector3();
  private readonly swingAxis = new THREE.Vector3(1, 0, 0); // Axis along the bar/ledge
  private readonly swingPlaneForward = new THREE.Vector3(0, 0, -1); // Perpendicular swing direction
  private swingAngle = 0; // Radians from vertical down (0 = straight down)
  private swingAngularVel = 0; // rad/s
  private swingLateralVel = 0; // Along-bar slide velocity
  private prevSwingSign = 0;

  // Scratch vectors
  private readonly camFwd = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly downDir = new THREE.Vector3(0, -1, 0);
  private readonly probeOrigin = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();
  private readonly tempVec = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    events: GameEventBus,
    catchSystem: SurfaceCatchSystem,
    animator: CharacterAnimator,
  ) {
    this.physics = physics;
    this.events = events;
    this.catchSystem = catchSystem;
    this.animator = animator;
  }

  init(spawn: THREE.Vector3): void {
    this.position.copy(spawn);
    this.airbornePeakY = spawn.y;
    const created = this.physics.createPlayerControllerBody(spawn);
    this.body = created.body;
    this.collider = created.collider;
    this.controller = created.controller;
    this.syncVisuals();
  }

  teleportTo(x: number, y: number, z: number, facingYaw = Math.PI): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.prevHorizVel.set(0, 0, 0);
    this.yaw = facingYaw;
    this.activeCatch = null;
    this.swingAngle = 0;
    this.swingAngularVel = 0;
    this.swingLateralVel = 0;
    this.stateTimer = 0;
    this.airbornePeakY = y;
    this.grounded = true;
    this.wasGrounded = true;
    this.setState('IDLE');
    this.body.setNextKinematicTranslation({ x, y: y + CAPSULE_CENTER_OFFSET, z });
    this.body.setTranslation({ x, y: y + CAPSULE_CENTER_OFFSET, z }, true);
    this.syncVisuals();
  }

  private setState(next: MovementState): void {
    if (this.state !== next) {
      const prev = this.state;
      this.state = next;
      this.events.emit('player:state_changed', next, prev);
    }
  }

  step(dt: number, input: InputStateSnapshot, camera: ThirdPersonCamera): void {
    this.activeDevice = input.activeDevice;
    this.catchSystem.tickCooldowns(dt);
    this.slipCooldown = Math.max(0, this.slipCooldown - dt);
    this.scuffCooldown = Math.max(0, this.scuffCooldown - dt);

    // Camera-relative horizontal directional input (weight shift / movement)
    camera.getForwardXZ(this.camFwd);
    camera.getRightXZ(this.camRight);
    this.moveDir
      .set(0, 0, 0)
      .addScaledVector(this.camFwd, input.moveZ)
      .addScaledVector(this.camRight, input.moveX);

    const inputMag = Math.min(1, this.moveDir.length());
    const hasMove = inputMag > 0.04;
    if (hasMove) {
      this.moveDir.normalize();
    }

    // Jump buffer & coyote time
    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.14;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const isHangingState =
      this.state === 'CATCHING' || this.state === 'HANGING' || this.state === 'SWINGING';

    // Evaluate reachable catchable surfaces when not currently hanging or recovering
    const candidate =
      this.state === 'RECOVERING'
        ? null
        : this.catchSystem.evaluate(
            this.position,
            this.velocity,
            this.yaw,
            this.grounded,
            isHangingState,
            camera.getPosition(),
          );

    // Trigger catch if holding catch input (E / RT) and a valid surface is within reach
    if (!isHangingState && this.state !== 'RECOVERING' && input.catchHeld && candidate) {
      // Allow catching while airborne, jumping, or reaching up to an overhead bar while grounded
      const isOverheadReach = candidate.point.y - this.position.y >= 1.65;
      if (!this.grounded || isOverheadReach) {
        this.enterCatch(candidate.surface, candidate.point);
      }
    }

    // Dispatch to hanging/swinging physics OR ground/airborne physics
    if (this.activeCatch) {
      this.stepHangingAndSwinging(dt, input, hasMove, inputMag);
    } else {
      this.stepGroundAndAirborne(dt, input, hasMove, inputMag, camera);
    }

    // Track peak altitude
    const alt = Math.max(0, this.position.y);
    if (alt > this.peakAltitude) {
      this.peakAltitude = alt;
    }

    // Update procedural character animation & physical reactions
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.animator.update(dt, {
      state: this.state,
      horizSpeed,
      velY: this.velocity.y,
      grounded: this.grounded,
      leanForward: this.leanForward,
      leanSide: this.leanSide,
      weightShiftForward: this.weightShiftForward,
      weightShiftSide: this.weightShiftSide,
      swingAngle: this.swingAngle,
      swingAngularVel: this.swingAngularVel,
      nearCatchable: Boolean(this.catchSystem.bestCandidate),
      narrowSurface: this.narrowSurface,
      landingImpact: this.landingImpact,
      slipDir: this.slipDir,
      stateTimer: this.stateTimer,
    });

    this.syncVisuals();
  }

  private enterCatch(surface: CatchSurface, point: THREE.Vector3): void {
    this.activeCatch = surface;
    this.catchAnchor.copy(point);
    this.grounded = false;
    this.wasGrounded = false;
    this.sprinting = false;
    this.coyoteTimer = 0;

    // Determine bar/ledge axis and perpendicular swing forward direction
    this.segDir.subVectors(surface.end, surface.start);
    if (this.segDir.lengthSq() > 1e-5) {
      this.swingAxis.copy(this.segDir).normalize();
    } else {
      this.swingAxis.set(1, 0, 0);
    }

    // Swing plane forward is horizontal perpendicular to the bar axis
    this.swingPlaneForward.set(-this.swingAxis.z, 0, this.swingAxis.x).normalize();

    // Align swingPlaneForward to roughly match Jian's current facing/approach direction
    const approachX = Math.abs(this.velocity.x) + Math.abs(this.velocity.z) > 0.8 ? this.velocity.x : Math.sin(this.yaw);
    const approachZ = Math.abs(this.velocity.x) + Math.abs(this.velocity.z) > 0.8 ? this.velocity.z : Math.cos(this.yaw);
    if (approachX * this.swingPlaneForward.x + approachZ * this.swingPlaneForward.z < 0) {
      this.swingPlaneForward.negate();
    }

    // Face along the swing direction (or toward the ledge face for ledges)
    if (surface.shape === 'ledge') {
      this.yaw = Math.atan2(-surface.normal.x, -surface.normal.z);
    } else {
      this.yaw = Math.atan2(this.swingPlaneForward.x, this.swingPlaneForward.z);
    }

    // Project Jian's current position offset & incoming velocity onto the pendulum so momentum is preserved!
    const offsetX = this.position.x - point.x;
    const offsetZ = this.position.z - point.z;
    const horizAlongSwing = offsetX * this.swingPlaneForward.x + offsetZ * this.swingPlaneForward.z;
    this.swingAngle = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(horizAlongSwing / HANG_ARM_LENGTH, -0.85, 0.85)),
      -0.95,
      0.95,
    );

    // Convert linear velocity into pendulum angular velocity: omega = (v · tangent) / L
    const cosA = Math.cos(this.swingAngle);
    const sinA = Math.sin(this.swingAngle);
    // Tangent vector in swing plane for increasing swingAngle:
    // pos = anchor + swingPlaneForward * (L * sinA) - up * (L * cosA)
    // d(pos)/dA = swingPlaneForward * (L * cosA) + up * (L * sinA)
    const tangX = this.swingPlaneForward.x * cosA;
    const tangY = sinA;
    const tangZ = this.swingPlaneForward.z * cosA;
    const vTang = this.velocity.x * tangX + this.velocity.y * tangY + this.velocity.z * tangZ;
    this.swingAngularVel = THREE.MathUtils.clamp((vTang / HANG_ARM_LENGTH) * 0.92, -4.4, 4.4);
    this.swingLateralVel =
      (this.velocity.x * this.swingAxis.x + this.velocity.z * this.swingAxis.z) * 0.45;
    this.prevSwingSign = Math.sign(this.swingAngularVel);

    this.stateTimer = 0.16;
    this.setState('CATCHING');
    this.events.emit('player:catch', surface.surface, surface.kind);
  }

  private stepHangingAndSwinging(
    dt: number,
    input: InputStateSnapshot,
    hasMove: boolean,
    inputMag: number,
  ): void {
    const surface = this.activeCatch!;

    // Release when catch input is released
    if (!input.catchHeld) {
      this.releaseFromCatch(false);
      return;
    }

    // Jumping while holding a ledge gives a crisp vault/kick-off; on a bar it releases with a small kick
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = 0;
      this.releaseFromCatch(true);
      return;
    }

    // Project directional input onto swing plane (pumping) and bar axis (lateral shift)
    const pumpInput = hasMove
      ? (this.moveDir.x * this.swingPlaneForward.x + this.moveDir.z * this.swingPlaneForward.z) * inputMag
      : 0;
    const lateralInput = hasMove
      ? (this.moveDir.x * this.swingAxis.x + this.moveDir.z * this.swingAxis.z) * inputMag
      : 0;

    this.weightShiftForward = THREE.MathUtils.lerp(this.weightShiftForward, pumpInput, 1 - Math.exp(-10 * dt));
    this.weightShiftSide = THREE.MathUtils.lerp(this.weightShiftSide, lateralInput, 1 - Math.exp(-10 * dt));

    // Natural gravity-driven pendulum equation: alpha = -(g / L) * sin(theta) + pumpTorque - damping
    const effectiveL = HANG_ARM_LENGTH * 0.85; // COM is slightly above feet
    const gravityAccel = -(GRAVITY / effectiveL) * Math.sin(this.swingAngle);

    // Weight-shift pumping torque:
    // Shifting weight in the direction of swing builds momentum smoothly;
    // opposing direction brakes/reverses naturally without instant snap!
    let pumpTorque = 0;
    if (Math.abs(pumpInput) > 0.08) {
      const sameDir = Math.sign(pumpInput) === Math.sign(this.swingAngularVel) || Math.abs(this.swingAngularVel) < 0.35;
      const basePump = surface.shape === 'bar' ? 7.8 : 5.4;
      // Extra resonant boost when shifting weight near the bottom of the arc
      const resonance = 0.65 + 0.55 * Math.cos(this.swingAngle);
      pumpTorque = pumpInput * basePump * resonance * (sameDir ? 1.0 : 0.72);
    }

    const damping = -this.swingAngularVel * (surface.shape === 'bar' ? 0.36 : 0.75);
    const angularAccel = gravityAccel + pumpTorque + damping;

    this.swingAngularVel += angularAccel * dt;
    this.swingAngularVel = THREE.MathUtils.clamp(this.swingAngularVel, -4.8, 4.8);
    this.swingAngle += this.swingAngularVel * dt;

    // For ledges, constrain swing so Jian doesn't swing inside the wall behind the ledge
    const maxAngle = surface.shape === 'bar' ? 1.32 : 0.78;
    if (this.swingAngle > maxAngle) {
      this.swingAngle = maxAngle;
      if (this.swingAngularVel > 0) this.swingAngularVel *= -0.25;
    } else if (this.swingAngle < -maxAngle) {
      this.swingAngle = -maxAngle;
      if (this.swingAngularVel < 0) this.swingAngularVel *= -0.25;
    }

    // Subtle lateral weight-shift slide along the bar/ledge segment
    this.swingLateralVel = THREE.MathUtils.lerp(
      this.swingLateralVel,
      lateralInput * 1.45,
      1 - Math.exp(-6 * dt),
    );
    if (Math.abs(this.swingLateralVel) > 0.01) {
      this.tempVec.copy(this.catchAnchor).addScaledVector(this.swingAxis, this.swingLateralVel * dt);
      // Clamp anchor along the catchable segment [start, end]
      this.segDir.subVectors(surface.end, surface.start);
      const segLenSq = this.segDir.lengthSq();
      if (segLenSq > 1e-5) {
        const t = THREE.MathUtils.clamp(
          this.tempVec.clone().sub(surface.start).dot(this.segDir) / segLenSq,
          0.03,
          0.97,
        );
        this.catchAnchor.copy(surface.start).addScaledVector(this.segDir, t);
      }
    }

    // Compute world position of Jian's feet from pendulum anchor & angle
    const sinA = Math.sin(this.swingAngle);
    const cosA = Math.cos(this.swingAngle);
    const targetX = this.catchAnchor.x + this.swingPlaneForward.x * (HANG_ARM_LENGTH * sinA);
    const targetY = this.catchAnchor.y - HANG_ARM_LENGTH * cosA;
    const targetZ = this.catchAnchor.z + this.swingPlaneForward.z * (HANG_ARM_LENGTH * sinA);

    // Tangential linear velocity (preserved faithfully when releasing!)
    const speedTang = this.swingAngularVel * HANG_ARM_LENGTH;
    this.velocity.set(
      this.swingPlaneForward.x * cosA * speedTang + this.swingAxis.x * this.swingLateralVel,
      sinA * speedTang,
      this.swingPlaneForward.z * cosA * speedTang + this.swingAxis.z * this.swingLateralVel,
    );

    // Move through Rapier character controller so Jian never penetrates solid geometry while swinging
    const curT = this.body.translation();
    const desiredDx = targetX - curT.x;
    const desiredDy = targetY + CAPSULE_CENTER_OFFSET - curT.y;
    const desiredDz = targetZ - curT.z;
    this.controller.computeColliderMovement(this.collider, { x: desiredDx, y: desiredDy, z: desiredDz });
    const corrected = this.controller.computedMovement();
    const nextX = curT.x + corrected.x;
    const nextY = curT.y + corrected.y;
    const nextZ = curT.z + corrected.z;
    this.body.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });
    this.position.set(nextX, nextY - CAPSULE_CENTER_OFFSET, nextZ);

    // Subtle swing whoosh audio at fast bottom-arc crossings
    const curSign = Math.sign(this.swingAngularVel);
    if (Math.abs(this.swingAngle) < 0.25 && Math.abs(this.swingAngularVel) > 2.2) {
      this.events.emit('player:swing_whoosh', Math.min(1, Math.abs(this.swingAngularVel) / 4.2));
    }
    if (curSign !== 0 && curSign !== this.prevSwingSign && Math.abs(this.swingAngle) > 0.45) {
      this.events.emit('player:cloth_rustle', 0.6);
    }
    this.prevSwingSign = curSign;

    // Transition CATCHING -> HANGING / SWINGING
    const swingEnergy = Math.abs(this.swingAngle) + Math.abs(this.swingAngularVel) * 0.28;
    if (this.state === 'CATCHING') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.setState(swingEnergy > 0.22 ? 'SWINGING' : 'HANGING');
      }
    } else {
      this.setState(swingEnergy > 0.22 ? 'SWINGING' : 'HANGING');
    }

    this.airbornePeakY = this.position.y;
  }

  private releaseFromCatch(withJumpKick: boolean): void {
    const surface = this.activeCatch;
    if (surface) {
      this.catchSystem.setReleaseCooldown(surface.id, 0.3);
    }
    this.activeCatch = null;

    // Preserve pendulum tangential velocity; add natural upward release lift if swinging forward/upward
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (withJumpKick) {
      // Ledge vault or deliberate kick-off
      this.velocity.y = Math.max(this.velocity.y + 4.8, surface?.shape === 'ledge' ? 7.6 : 6.4);
      if (surface?.shape === 'ledge') {
        this.velocity.x += -surface.normal.x * 2.2;
        this.velocity.z += -surface.normal.z * 2.2;
      }
    } else {
      // Pure momentum release: preserve tangential velocity cleanly, with a subtle natural release pop when swinging upward
      if (this.velocity.y > 0.4) {
        this.velocity.y = Math.min(10.5, this.velocity.y * 1.15 + 1.2);
      } else if (horizSpeed > 2.2) {
        this.velocity.y = Math.max(this.velocity.y, 1.8);
      }
    }

    this.swingAngle = 0;
    this.swingAngularVel = 0;
    this.swingLateralVel = 0;
    this.weightShiftForward = 0;
    this.weightShiftSide = 0;

    this.stateTimer = 0.14;
    this.setState('RELEASING');
    this.events.emit('player:release', this.velocity.length());
  }

  private stepGroundAndAirborne(
    dt: number,
    input: InputStateSnapshot,
    hasMove: boolean,
    inputMag: number,
    camera: ThirdPersonCamera,
  ): void {
    // 1. Probe ground material & narrow-surface width under Jian's feet
    this.probeGroundSupport();

    // 2. Coyote time
    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 3. Determine sprinting
    const canMove = this.state !== 'RECOVERING';
    this.sprinting = canMove && input.sprintHeld && hasMove && this.grounded && this.state !== 'SLIPPING';

    // 4. Weight-assisted velocity update
    this.prevHorizVel.set(this.velocity.x, 0, this.velocity.z);

    if (this.state === 'RECOVERING') {
      // Decelerate smoothly during brief fall recovery
      this.velocity.x *= Math.exp(-9 * dt);
      this.velocity.z *= Math.exp(-9 * dt);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.events.emit('player:recover');
        this.events.emit('status:banner', null);
        this.setState('IDLE');
      }
    } else if (this.grounded) {
      // Surface friction affects acceleration & turning authority
      const friction =
        this.surfaceType === 'rusted_steel' ? 0.78 : this.surfaceType === 'wood' ? 0.92 : 1.0;

      // Natural speed progression: Walk (2.8) -> Run (4.8) -> Sprint (6.8)
      const maxSpeed = this.sprinting ? 6.8 : inputMag < 0.55 ? 2.8 : 4.8;
      const targetVx = hasMove ? this.moveDir.x * maxSpeed * Math.max(0.5, inputMag) : 0;
      const targetVz = hasMove ? this.moveDir.z * maxSpeed * Math.max(0.5, inputMag) : 0;

      const curSpeed = Math.hypot(this.velocity.x, this.velocity.z);

      // Weight & momentum: turning or reversing at high speed has real physical inertia
      let accelRate = hasMove ? (this.sprinting ? 7.8 : 9.4) : 11.5;
      if (hasMove && curSpeed > 2.6) {
        const dot = (this.velocity.x * this.moveDir.x + this.velocity.z * this.moveDir.z) / curSpeed;
        if (dot < -0.25) {
          // Hard reversal / braking
          accelRate = 7.2;
          if (curSpeed > 4.2 && this.scuffCooldown <= 0) {
            this.scuffCooldown = 0.5;
            this.events.emit('player:stop_scuff', this.surfaceType);
          }
        } else if (dot < 0.55) {
          // Sharp turn while running
          accelRate = 8.0;
        }
      }

      // Slipping reduces traction temporarily, but countering with directional input recovers balance
      if (this.state === 'SLIPPING') {
        accelRate *= 0.55;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.setState(curSpeed > 0.35 ? 'WALKING' : 'IDLE');
        }
      }

      const blend = 1 - Math.exp(-accelRate * friction * dt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, blend);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, blend);

      // Check for recoverable small slip on narrow surfaces when making sharp high-speed maneuvers
      if (
        this.narrowSurface &&
        this.state !== 'SLIPPING' &&
        this.slipCooldown <= 0 &&
        curSpeed > 3.6 &&
        hasMove
      ) {
        const dot = (this.velocity.x * this.moveDir.x + this.velocity.z * this.moveDir.z) / Math.max(curSpeed, 0.01);
        if (dot < 0.35) {
          this.slipDir = Math.sign(this.velocity.x * this.moveDir.z - this.velocity.z * this.moveDir.x) || 1;
          this.stateTimer = 0.42;
          this.slipCooldown = 1.4;
          this.setState('SLIPPING');
          this.events.emit('player:slip', this.surfaceType);
        }
      }
    } else {
      // Airborne: preserve launch momentum with limited, believable directional weight influence
      const airInfluence = 2.4;
      if (hasMove) {
        this.velocity.x += this.moveDir.x * airInfluence * dt;
        this.velocity.z += this.moveDir.z * airInfluence * dt;
        // Soft cap horizontal air speed only if trying to accelerate past normal sprint speed
        const horiz = Math.hypot(this.velocity.x, this.velocity.z);
        const maxAir = Math.max(7.4, Math.hypot(this.prevHorizVel.x, this.prevHorizVel.z));
        if (horiz > maxAir) {
          const scale = maxAir / horiz;
          this.velocity.x *= scale;
          this.velocity.z *= scale;
        }
      }
    }

    // 5. Jump takeoff (preserves horizontal momentum + subtle sprint momentum carry)
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && canMove) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const sprintBonus = this.sprinting && horizSpeed > 5.0 ? 0.55 : 0;
      this.velocity.y = 8.5 + sprintBonus;
      if (this.sprinting && hasMove) {
        this.velocity.x += this.moveDir.x * 0.6;
        this.velocity.z += this.moveDir.z * 0.6;
      }
      this.grounded = false;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.stateTimer = 0.14;
      this.setState('JUMPING');
      this.events.emit('player:jump', this.sprinting);
    }

    // 6. Gravity
    this.velocity.y -= GRAVITY * dt;
    if (this.velocity.y < -36) {
      this.velocity.y = -36;
    }

    // 7. Compute body lean from horizontal acceleration & turning (physical weight visualization)
    const accelX = (this.velocity.x - this.prevHorizVel.x) / Math.max(dt, 0.001);
    const accelZ = (this.velocity.z - this.prevHorizVel.z) / Math.max(dt, 0.001);
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const targetLeanFwd = THREE.MathUtils.clamp((accelX * fwdX + accelZ * fwdZ) * 0.045, -0.5, 0.7);
    const targetLeanSide = THREE.MathUtils.clamp((accelX * rightX + accelZ * rightZ) * 0.055, -0.7, 0.7);
    this.leanForward = THREE.MathUtils.lerp(this.leanForward, targetLeanFwd, 1 - Math.exp(-9 * dt));
    this.leanSide = THREE.MathUtils.lerp(this.leanSide, targetLeanSide, 1 - Math.exp(-9 * dt));

    // Smooth character facing toward movement direction
    if (hasMove && canMove) {
      const targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = this.grounded ? 11.5 : 4.2;
      this.yaw += diff * (1 - Math.exp(-turnRate * dt));
    }

    // 8. Execute Rapier KinematicCharacterController collision sweep
    const prevVelY = this.velocity.y;
    this.controller.computeColliderMovement(this.collider, {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    });
    const corrected = this.controller.computedMovement();
    const curT = this.body.translation();
    const nextX = curT.x + corrected.x;
    const nextY = curT.y + corrected.y;
    const nextZ = curT.z + corrected.z;
    this.body.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });

    this.grounded = this.controller.computedGrounded();
    this.position.set(nextX, nextY - CAPSULE_CENTER_OFFSET, nextZ);

    // If blocked against a ceiling while jumping, zero upward velocity cleanly
    if (!this.grounded && prevVelY > 0.5 && corrected.y < this.velocity.y * dt * 0.35) {
      this.velocity.y = 0;
    }

    // Safety floor reset if player falls off the test courtyard perimeter
    if (this.position.y < -12) {
      this.falls += 1;
      this.teleportTo(0, 0.1, 10, Math.PI);
      this.stateTimer = 1.1;
      this.setState('RECOVERING');
      this.events.emit('player:fall_impact', 12, this.falls);
      this.events.emit('status:banner', 'FELL OFF COURTYARD — RECOVERING');
      return;
    }

    // 9. Track airborne peak & handle landing impact
    if (!this.grounded) {
      if (this.wasGrounded || this.position.y > this.airbornePeakY) {
        this.airbornePeakY = this.position.y;
      }
    } else if (!this.wasGrounded && this.grounded) {
      const dropHeight = Math.max(0, this.airbornePeakY - this.position.y);
      const impactSpeed = Math.abs(prevVelY);
      if (impactSpeed > 2.4) {
        this.events.emit('player:land', impactSpeed, this.surfaceType);
        camera.triggerLandingFeedback(impactSpeed);
      }

      if (dropHeight >= 4.8 || impactSpeed >= 14.5) {
        // Significant fall -> controlled physical recovery
        this.falls += 1;
        this.stateTimer = 1.25;
        this.velocity.x *= 0.35;
        this.velocity.z *= 0.35;
        this.setState('RECOVERING');
        this.events.emit('player:fall_impact', dropHeight, this.falls);
        this.events.emit('status:banner', `HARD FALL (-${dropHeight.toFixed(1)}m)`);
      } else if (impactSpeed >= 4.0) {
        // Responsive landing compression that preserves horizontal momentum
        this.landingImpact = THREE.MathUtils.clamp(impactSpeed / 12.5, 0.25, 1.0);
        this.stateTimer = 0.14 + this.landingImpact * 0.12;
        this.setState('LANDING');
      }
      this.airbornePeakY = this.position.y;
    }

    if (this.grounded && this.velocity.y < 0) {
      this.velocity.y = -0.5;
    }

    // 10. Update movement state machine cleanly
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.state === 'RECOVERING' || this.state === 'SLIPPING') {
      // Handled by timers above
    } else if (!this.grounded) {
      if (this.state === 'JUMPING' || this.state === 'RELEASING') {
        this.stateTimer -= dt;
        if (this.stateTimer <= 0 || this.velocity.y < 0) {
          this.setState(this.velocity.y <= -10.5 ? 'FALLING' : 'AIRBORNE');
        }
      } else {
        const dropSoFar = this.airbornePeakY - this.position.y;
        this.setState(this.velocity.y <= -10.5 || dropSoFar >= 3.6 ? 'FALLING' : 'AIRBORNE');
      }
    } else {
      // Grounded state transitions
      if (this.state === 'LANDING') {
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.selectGroundState(horizSpeed);
        }
      } else {
        this.selectGroundState(horizSpeed);
      }
    }

    // 11. Footstep & clothing audio cadence
    if (
      this.grounded &&
      horizSpeed > 0.65 &&
      (this.state === 'WALKING' || this.state === 'RUNNING' || this.state === 'SPRINTING')
    ) {
      const cadence = this.state === 'SPRINTING' ? 3.35 : this.state === 'RUNNING' ? 2.55 : 1.85;
      this.footstepAccum += dt * cadence;
      if (this.footstepAccum >= 1) {
        this.footstepAccum -= 1;
        this.events.emit('player:footstep', this.surfaceType, Math.min(1, horizSpeed / 6.8));
        if (this.state === 'SPRINTING' && Math.random() < 0.35) {
          this.events.emit('player:cloth_rustle', 0.45);
        }
      }
    } else {
      this.footstepAccum = 0.6;
    }

    this.wasGrounded = this.grounded;
  }

  private selectGroundState(horizSpeed: number): void {
    if (horizSpeed < 0.25) {
      this.setState('IDLE');
    } else if (this.sprinting && horizSpeed > 5.0) {
      this.setState('SPRINTING');
    } else if (horizSpeed > 3.25) {
      this.setState('RUNNING');
    } else {
      this.setState('WALKING');
    }
  }

  private probeGroundSupport(): void {
    this.probeOrigin.set(this.position.x, this.position.y + 0.35, this.position.z);
    const centerHit = this.physics.raycast(this.probeOrigin, this.downDir, 0.72, true);
    if (centerHit) {
      this.surfaceType = centerHit.metadata.surface;
      if (centerHit.metadata.narrow) {
        this.narrowSurface = true;
        return;
      }
    }

    // Check left/right side probes to detect narrow beams or ledges even without explicit flag
    if (this.grounded) {
      const rx = Math.cos(this.yaw) * 0.28;
      const rz = -Math.sin(this.yaw) * 0.28;
      this.probeOrigin.set(this.position.x + rx, this.position.y + 0.35, this.position.z + rz);
      const hitR = this.physics.raycast(this.probeOrigin, this.downDir, 0.62, true);
      this.probeOrigin.set(this.position.x - rx, this.position.y + 0.35, this.position.z - rz);
      const hitL = this.physics.raycast(this.probeOrigin, this.downDir, 0.62, true);
      this.narrowSurface = !hitL || !hitR;
    } else {
      this.narrowSurface = false;
    }
  }

  updateIdleAnimation(dt: number): void {
    this.animator.update(dt, {
      state: 'IDLE',
      horizSpeed: 0,
      velY: 0,
      grounded: true,
      leanForward: 0,
      leanSide: 0,
      weightShiftForward: 0,
      weightShiftSide: 0,
      swingAngle: 0,
      swingAngularVel: 0,
      nearCatchable: false,
      narrowSurface: false,
      landingImpact: 0,
      slipDir: 0,
      stateTimer: 0,
    });
    this.syncVisuals();
  }

  private syncVisuals(): void {
    this.animator.root.position.copy(this.position);
    this.animator.root.rotation.y = this.yaw;
  }

  getSnapshot(): PlayerSnapshot {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const cand = this.catchSystem.bestCandidate;
    return {
      x: Math.round(this.position.x * 100) / 100,
      y: Math.round(this.position.y * 100) / 100,
      z: Math.round(this.position.z * 100) / 100,
      vx: Math.round(this.velocity.x * 100) / 100,
      vy: Math.round(this.velocity.y * 100) / 100,
      vz: Math.round(this.velocity.z * 100) / 100,
      speed: Math.round(horizSpeed * 100) / 100,
      yaw: Math.round(this.yaw * 100) / 100,
      state: this.state,
      grounded: this.grounded,
      sprinting: this.sprinting,
      catching: this.state === 'CATCHING',
      hanging: this.state === 'HANGING',
      swinging: this.state === 'SWINGING',
      slipping: this.state === 'SLIPPING',
      recovering: this.state === 'RECOVERING',
      narrowSurface: this.narrowSurface,
      altitude: Math.max(0, Math.round(this.position.y * 10) / 10),
      peakAltitude: Math.round(this.peakAltitude * 10) / 10,
      falls: this.falls,
      surfaceType: this.surfaceType,
      catchableKind: cand ? cand.surface.kind : 'none',
      catchableLabel: cand ? cand.surface.label : '',
      swingAngle: Math.round(((this.swingAngle * 180) / Math.PI) * 10) / 10,
      swingSpeed: Math.round(this.swingAngularVel * 100) / 100,
      leanForward: Math.round(this.leanForward * 100) / 100,
      leanSide: Math.round(this.leanSide * 100) / 100,
      activeDevice: this.activeDevice,
    };
  }
}
