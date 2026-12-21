import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameEventBus } from '../events';
import type { InputStateSnapshot } from '../input/InputManager';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { SurfaceCatchSystem } from '../systems/SurfaceCatchSystem';
import type { EnvironmentSystem } from '../systems/EnvironmentSystem';
import type { CharacterAnimator, HandIKTarget } from './CharacterAnimator';
import type {
  CatchSurface,
  FrustrationTier,
  InputDeviceType,
  MovementState,
  PlayerSnapshot,
  SurfaceType,
} from '../types';

const GRAVITY = 22.0;
const CAPSULE_CENTER_OFFSET = 0.86;
const HAND_HALF_SPREAD = 0.205; // Matches Jian's shoulder half-width
const MANTLE_CLIMB_DURATION = 0.84; // Manual hang-to-mantle climb duration (Steps 3..5)

const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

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

  // Dynamic Frustration System (purely expressive — zero effect on physics or controls)
  public frustrationScore = 0;
  public frustrationLevel = 0; // 0..1
  public frustrationTier: FrustrationTier = 'DETERMINED';
  private longFallVoiceTriggered = false;
  private longFallVoiceCooldown = 0;
  private recoveryVoicePlayed = false;
  private idleVoiceTimer = 0;
  private idleVoiceCooldown = 0;

  private readonly physics: PhysicsWorld;
  private readonly events: GameEventBus;
  private readonly catchSystem: SurfaceCatchSystem;
  private readonly animator: CharacterAnimator;
  private environment: EnvironmentSystem | null = null;

  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private controller!: RAPIER.KinematicCharacterController;

  // Phase 4: Moving platform footing, interactive machinery & hazard state
  private standingColliderHandle: number | null = null;
  private onMovingPlatformLabel: string | null = null;
  private nearbySwitch: { id: string; prompt: string } | null = null;
  private customInteractHandler: (() => { prompt: string; onActivate: () => void } | null) | null = null;
  private customInteractPrompt: string | null = null;
  private summitSerenity = false;
  private hazardWarning: string | null = null;
  private readonly platformDelta = new THREE.Vector3();
  private readonly platformVel = new THREE.Vector3();
  private readonly envForce = new THREE.Vector3();

  // Timers & state trackers (configurable coyote-time & jump-buffer windows)
  private coyoteTimeWindow = 0.13;
  private jumpBufferWindow = 0.15;
  private stateTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpLockoutTimer = 0;
  private postReleaseCatchLockout = 0;
  private requireFreshJumpRelease = false;
  private hasFreshCatchPress = false;
  private freshCatchPressAge = 0;
  private lastFreshPressDetected = false;
  private lastCatchRejectionReason = 'NO_TARGET';
  private hangInputLockout = 0;
  private snapToGroundEnabled = true;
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
  private takeoffHorizSpeed = 0;
  private scuffCooldown = 0;

  // OVERHEAD_SWING pendulum state (strictly for OVERHEAD_SWING surfaces)
  private activeCatch: CatchSurface | null = null;
  private readonly catchAnchor = new THREE.Vector3();
  private readonly catchEntryPos = new THREE.Vector3();
  private catchBlendTimer = 0;
  private readonly swingAxis = new THREE.Vector3(1, 0, 0); // Axis along the bar
  private readonly swingPlaneForward = new THREE.Vector3(0, 0, -1); // Perpendicular swing direction
  private swingTargetYaw = Math.PI;
  private swingAngle = 0; // Radians from vertical down (0 = straight down)
  private swingAngularVel = 0; // rad/s
  private swingLateralVel = 0; // Along-bar slide velocity
  private prevSwingSign = 0;

  // LEDGE hang & manual hang-to-mantle state (strictly for LEDGE surfaces — NEVER swings like a bar!)
  private mantleSurface: CatchSurface | null = null;
  private ledgeCanClimb = true;
  private ledgeMantleActive = false;
  private ledgeSettleTimer = 0;
  private ledgeHangSway = 0;
  private ledgeHangSwayVel = 0;
  private mantleTimer = 0;
  private mantleProgress = 0;
  private mantlePhase = 0; // 0 = none, 1 = Catch, 2 = Indefinite Hang, 3 = Pull-up, 4 = Leg Placement, 5 = Recovery
  private mantleStartYaw = Math.PI;
  private mantleTargetYaw = Math.PI;
  private readonly mantleStartPos = new THREE.Vector3();
  private readonly mantleHangPos = new THREE.Vector3();
  private readonly mantlePullStartPos = new THREE.Vector3();
  private readonly mantlePullPos = new THREE.Vector3();
  private readonly mantleLegPos = new THREE.Vector3();
  private readonly mantleStandPos = new THREE.Vector3();
  private readonly mantleLedgeAxis = new THREE.Vector3(1, 0, 0);
  private readonly mantleLedgeNormal = new THREE.Vector3(0, 0, 1);
  private readonly mantleLeftHand = new THREE.Vector3();
  private readonly mantleRightHand = new THREE.Vector3();
  private mantleCuePull = false;
  private mantleCueLeg = false;

  // Two-hand IK target payload passed to CharacterAnimator
  private readonly handIK: HandIKTarget = {
    active: false,
    weight: 0,
    mode: 'OVERHEAD_SWING',
    leftWorld: new THREE.Vector3(),
    rightWorld: new THREE.Vector3(),
    surfaceAxis: new THREE.Vector3(1, 0, 0),
    surfaceNormal: new THREE.Vector3(0, -1, 0),
  };

  // Scratch vectors
  private readonly camFwd = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly downDir = new THREE.Vector3(0, -1, 0);
  private readonly probeOrigin = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();
  private readonly tempVec = new THREE.Vector3();
  private readonly tempLeft = new THREE.Vector3();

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

  setEnvironmentSystem(env: EnvironmentSystem): void {
    this.environment = env;
  }

  setCustomInteractHandler(handler: (() => { prompt: string; onActivate: () => void } | null) | null): void {
    this.customInteractHandler = handler;
  }

  setSummitSerenity(enabled: boolean): void {
    this.summitSerenity = enabled;
  }

  resetRunStats(): void {
    this.falls = 0;
    this.peakAltitude = 0;
    this.frustrationScore = 0;
    this.frustrationLevel = 0;
    this.frustrationTier = 'DETERMINED';
    this.summitSerenity = false;
  }

  triggerNearbyInteract(): boolean {
    if (this.activeCatch || this.mantleSurface || this.state === 'RECOVERING') {
      return false;
    }
    const custom = this.customInteractHandler?.();
    if (custom) {
      custom.onActivate();
      return true;
    }
    if (!this.environment) return false;
    const found = this.environment.findNearbySwitch(this.position);
    if (!found) return false;
    return this.environment.activateSwitch(found.id);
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

  setJumpConfig(config: { coyoteTime?: number; jumpBufferTime?: number }): void {
    if (typeof config.coyoteTime === 'number' && Number.isFinite(config.coyoteTime)) {
      this.coyoteTimeWindow = THREE.MathUtils.clamp(config.coyoteTime, 0, 0.35);
    }
    if (typeof config.jumpBufferTime === 'number' && Number.isFinite(config.jumpBufferTime)) {
      this.jumpBufferWindow = THREE.MathUtils.clamp(config.jumpBufferTime, 0, 0.35);
    }
  }

  teleportTo(x: number, y: number, z: number, facingYaw = Math.PI): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.prevHorizVel.set(0, 0, 0);
    this.takeoffHorizSpeed = 0;
    this.yaw = facingYaw;
    this.swingTargetYaw = facingYaw;
    this.activeCatch = null;
    this.mantleSurface = null;
    this.standingColliderHandle = null;
    this.onMovingPlatformLabel = null;
    this.nearbySwitch = null;
    this.hazardWarning = null;
    this.platformDelta.set(0, 0, 0);
    this.platformVel.set(0, 0, 0);
    this.ledgeCanClimb = true;
    this.ledgeMantleActive = false;
    this.ledgeSettleTimer = 0;
    this.ledgeHangSway = 0;
    this.ledgeHangSwayVel = 0;
    this.mantleTimer = 0;
    this.mantleProgress = 0;
    this.mantlePhase = 0;
    this.handIK.active = false;
    this.handIK.weight = 0;
    this.swingAngle = 0;
    this.swingAngularVel = 0;
    this.swingLateralVel = 0;
    this.stateTimer = 0;
    this.coyoteTimer = this.coyoteTimeWindow;
    this.jumpBufferTimer = 0;
    this.jumpLockoutTimer = 0;
    this.postReleaseCatchLockout = 0;
    this.requireFreshJumpRelease = false;
    this.hasFreshCatchPress = false;
    this.freshCatchPressAge = 0;
    this.lastFreshPressDetected = false;
    this.lastCatchRejectionReason = 'NO_TARGET';
    this.catchBlendTimer = 0;
    this.hangInputLockout = 0;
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
    this.postReleaseCatchLockout = Math.max(0, this.postReleaseCatchLockout - dt);
    this.hangInputLockout = Math.max(0, this.hangInputLockout - dt);

    // Clear fresh-release requirement ONLY once Space / A is physically released.
    // Prevents a ground jump, bar release, or held button from ever carrying over into a catch!
    if (!input.jumpHeld) {
      this.requireFreshJumpRelease = false;
    }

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

    const isInteracting = Boolean(this.activeCatch || this.mantleSurface);

    // Evaluate reachable overhead swing bars & universally detected ledges
    const candidate = this.catchSystem.evaluate(
      this.position,
      this.velocity,
      this.yaw,
      this.grounded,
      isInteracting || this.state === 'RECOVERING',
      camera.getPosition(),
    );

    // Strict deliberate fresh-press catching (keyboard Space / controller A):
    // - Passing near any bar or ledge NEVER automatically attaches Jian.
    // - Holding Space / A while airborne NEVER triggers a catch or repeated catches.
    // - Releasing from a bar or jumping from ground sets requireFreshJumpRelease = true
    //   so a fresh release-and-press is ALWAYS required for the next catch.
    // - Precision (blue/cyan) bars use a tighter 90ms fresh-press timing window vs 130ms for amber bars.
    this.lastFreshPressDetected = false;
    let justCaught = false;

    if (this.grounded || isInteracting || this.state === 'RECOVERING') {
      this.hasFreshCatchPress = false;
      this.freshCatchPressAge = 0;
      this.lastCatchRejectionReason = this.grounded
        ? 'GROUNDED'
        : isInteracting
          ? 'ALREADY_INTERACTING'
          : 'RECOVERING';
    } else {
      // Tick any active fresh airborne press window
      if (this.hasFreshCatchPress) {
        this.freshCatchPressAge += dt;
        if (this.freshCatchPressAge > 0.13) {
          this.hasFreshCatchPress = false;
        }
      }

      // Register a brand-new rising-edge airborne press ONLY when not locked out and not held from prior action
      if (input.jumpPressed) {
        if (this.jumpLockoutTimer > 0 || this.postReleaseCatchLockout > 0) {
          this.lastCatchRejectionReason = 'POST_ACTION_LOCKOUT';
        } else if (this.requireFreshJumpRelease) {
          this.lastCatchRejectionReason = 'REQUIRES_FRESH_RELEASE';
        } else {
          this.hasFreshCatchPress = true;
          this.freshCatchPressAge = 0;
          this.lastFreshPressDetected = true;
          // Require releasing Space / A before another catch press can ever be accepted
          this.requireFreshJumpRelease = true;
        }
      }

      if (candidate) {
        const timingWindow = candidate.surface.kind === 'precision' ? 0.09 : 0.13;
        if (this.hasFreshCatchPress && this.freshCatchPressAge <= timingWindow) {
          this.jumpBufferTimer = 0;
          this.coyoteTimer = 0;
          this.hasFreshCatchPress = false;
          this.freshCatchPressAge = 0;
          this.enterCatch(candidate.surface, candidate.point);
          justCaught = true;
          this.lastFreshPressDetected = true;
          this.lastCatchRejectionReason = 'CAUGHT';
        } else if (this.jumpLockoutTimer > 0 || this.postReleaseCatchLockout > 0) {
          this.lastCatchRejectionReason = 'POST_ACTION_LOCKOUT';
        } else if (input.jumpHeld && this.requireFreshJumpRelease) {
          this.lastCatchRejectionReason = 'HELD_NOT_FRESH';
        } else if (this.hasFreshCatchPress && this.freshCatchPressAge > timingWindow) {
          this.lastCatchRejectionReason = 'PRECISION_TIMING_MISSED';
        } else {
          this.lastCatchRejectionReason = 'AWAITING_FRESH_PRESS';
        }
      } else {
        this.lastCatchRejectionReason = this.catchSystem.lastDiagnostics.rejectionReason;
      }
    }

    // Reliable rising-edge jump input buffer (only when NOT hanging/mantling and NOT catching this step)
    if (!this.activeCatch && !this.mantleSurface && !justCaught) {
      if (input.jumpPressed) {
        this.jumpBufferTimer = this.jumpBufferWindow;
      } else {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      }
    } else {
      this.jumpBufferTimer = 0;
    }

    // Contextual machinery switch & THE TOP overlook interaction (E / B when grounded/free and not hanging)
    if (!this.activeCatch && !this.mantleSurface && this.state !== 'RECOVERING') {
      const custom = this.customInteractHandler?.() ?? null;
      this.customInteractPrompt = custom ? custom.prompt : null;
      this.nearbySwitch = !custom && this.environment ? this.environment.findNearbySwitch(this.position) : null;
      if (input.releasePressed) {
        if (custom) {
          custom.onActivate();
        } else if (this.nearbySwitch && this.environment) {
          this.environment.activateSwitch(this.nearbySwitch.id);
        }
      }
    } else {
      this.customInteractPrompt = null;
      this.nearbySwitch = null;
    }

    // Strict separation by surface interaction type:
    // 1) LEDGE -> stable indefinite hang, second Space / A to mantle, E / B to drop (no swinging)
    // 2) OVERHEAD_SWING -> gravity pendulum hanging & swinging, Space / A to release & launch
    // 3) Ground / airborne Weight & Momentum physics
    if (this.mantleSurface) {
      this.stepLedgeMantle(dt, input, hasMove, justCaught);
    } else if (this.activeCatch) {
      this.stepOverheadSwing(dt, input, hasMove, inputMag, justCaught);
    } else {
      this.handIK.active = false;
      this.handIK.weight = 0;
      this.stepGroundAndAirborne(dt, input, hasMove, inputMag, camera);
    }

    // Tick voice & frustration timers (purely expressive, zero effect on controls/physics)
    this.longFallVoiceCooldown = Math.max(0, this.longFallVoiceCooldown - dt);
    this.idleVoiceCooldown = Math.max(0, this.idleVoiceCooldown - dt);
    if (this.state === 'IDLE' && this.grounded && this.frustrationTier !== 'DETERMINED' && !this.summitSerenity) {
      this.idleVoiceTimer += dt;
      if (this.idleVoiceTimer >= 7.5 && this.idleVoiceCooldown <= 0) {
        this.idleVoiceTimer = 0;
        this.idleVoiceCooldown = 20.0;
        this.events.emit('player:voice_idle', this.frustrationTier);
      }
    } else {
      this.idleVoiceTimer = 0;
    }

    // Track peak altitude
    const alt = Math.max(0, this.position.y);
    if (alt > this.peakAltitude) {
      this.peakAltitude = alt;
    }

    // IMPORTANT: Sync visual root transform BEFORE running CharacterAnimator
    // so world-space 2-bone arm IK reads exact current-frame root position & yaw (zero 1-frame lag!)
    this.syncVisuals();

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
      swingAngle: this.mantleSurface ? this.ledgeHangSway : this.swingAngle,
      swingAngularVel: this.mantleSurface ? this.ledgeHangSwayVel : this.swingAngularVel,
      nearCatchable: Boolean(this.catchSystem.bestCandidate),
      narrowSurface: this.narrowSurface,
      landingImpact: this.landingImpact,
      slipDir: this.slipDir,
      stateTimer: this.stateTimer,
      mantleProgress: this.mantleProgress,
      frustrationLevel: this.frustrationLevel,
      frustrationTier: this.frustrationTier,
      summitSerenity: this.summitSerenity,
      handIK: this.handIK,
    });
  }

  private recordFallFrustration(dropHeight: number): void {
    const distanceBonus = Math.min(1.5, Math.max(0, dropHeight - 4.5) / 14.0);
    this.frustrationScore += 1.0 + distanceBonus;
    this.frustrationLevel = THREE.MathUtils.clamp(this.frustrationScore / 9.0, 0, 1);
    if (this.frustrationLevel < 0.22) {
      this.frustrationTier = 'DETERMINED';
    } else if (this.frustrationLevel < 0.50) {
      this.frustrationTier = 'ANNOYED';
    } else if (this.frustrationLevel < 0.78) {
      this.frustrationTier = 'EXASPERATED';
    } else {
      this.frustrationTier = 'FUMING';
    }
  }

  private enterCatch(surface: CatchSurface, point: THREE.Vector3): void {
    if (surface.interactionType === 'LEDGE') {
      this.enterLedgeHang(surface, point);
    } else {
      this.enterOverheadSwing(surface, point);
    }
  }

  // ===========================================================================
  // OVERHEAD_SWING INTERACTION (Overhead Bars & Rails Only)
  // Catch with Space/A -> build momentum with WASD/Left Stick -> Release with Space/A
  // ===========================================================================
  private enterOverheadSwing(surface: CatchSurface, point: THREE.Vector3): void {
    this.activeCatch = surface;
    this.mantleSurface = null;
    this.ledgeMantleActive = false;
    this.mantlePhase = 0;
    this.mantleProgress = 0;
    this.hangInputLockout = 0.08;
    this.requireFreshJumpRelease = true;
    this.hasFreshCatchPress = false;
    this.freshCatchPressAge = 0;
    this.catchAnchor.copy(point);
    this.catchEntryPos.copy(this.position);
    this.catchBlendTimer = 0.08;
    this.grounded = false;
    this.wasGrounded = false;
    this.sprinting = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;

    // Determine bar axis and perpendicular horizontal swing direction
    this.segDir.subVectors(surface.end, surface.start);
    if (this.segDir.lengthSq() > 1e-5) {
      this.swingAxis.copy(this.segDir).normalize();
    } else {
      this.swingAxis.set(1, 0, 0);
    }

    this.swingPlaneForward.set(-this.swingAxis.z, 0, this.swingAxis.x).normalize();

    const approachX =
      Math.abs(this.velocity.x) + Math.abs(this.velocity.z) > 0.8 ? this.velocity.x : Math.sin(this.yaw);
    const approachZ =
      Math.abs(this.velocity.x) + Math.abs(this.velocity.z) > 0.8 ? this.velocity.z : Math.cos(this.yaw);
    if (approachX * this.swingPlaneForward.x + approachZ * this.swingPlaneForward.z < 0) {
      this.swingPlaneForward.negate();
    }

    // Smoothly align yaw toward the swing plane forward (avoid jarring snap on angled catches)
    this.swingTargetYaw = Math.atan2(this.swingPlaneForward.x, this.swingPlaneForward.z);

    // Exact hang drop from bar to Jian's feet so hands grip directly on the bar (never above it!)
    const hangDrop = this.animator.getOverheadHangDrop();

    // Project incoming offset & velocity onto pendulum so momentum is preserved
    const offsetX = this.position.x - point.x;
    const offsetZ = this.position.z - point.z;
    const horizAlongSwing = offsetX * this.swingPlaneForward.x + offsetZ * this.swingPlaneForward.z;
    this.swingAngle = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(horizAlongSwing / hangDrop, -0.78, 0.78)),
      -0.88,
      0.88,
    );

    const cosA = Math.cos(this.swingAngle);
    const sinA = Math.sin(this.swingAngle);
    const tangX = this.swingPlaneForward.x * cosA;
    const tangY = sinA;
    const tangZ = this.swingPlaneForward.z * cosA;
    const vTang = this.velocity.x * tangX + this.velocity.y * tangY + this.velocity.z * tangZ;
    this.swingAngularVel = THREE.MathUtils.clamp((vTang / hangDrop) * 0.94, -4.4, 4.4);
    this.swingLateralVel =
      (this.velocity.x * this.swingAxis.x + this.velocity.z * this.swingAxis.z) * 0.42;
    this.prevSwingSign = Math.sign(this.swingAngularVel);

    this.stateTimer = 0.14;
    this.setState('CATCHING');
    this.events.emit('player:catch', surface.surface, surface.kind);
  }

  private stepOverheadSwing(
    dt: number,
    input: InputStateSnapshot,
    hasMove: boolean,
    inputMag: number,
    justCaught: boolean,
  ): void {
    const surface = this.activeCatch!;
    const hangDrop = this.animator.getOverheadHangDrop();

    // Space / A releases the grip and launches along current momentum trajectory
    if (!justCaught && this.hangInputLockout <= 0) {
      if (input.jumpPressed) {
        this.jumpBufferTimer = 0;
        this.releaseFromOverheadSwing(false);
        return;
      }
      if (input.releasePressed) {
        this.jumpBufferTimer = 0;
        this.releaseFromOverheadSwing(true);
        return;
      }
    }

    // Smoothly align body yaw to the bar's perpendicular swing plane
    let yawDiff = this.swingTargetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.yaw += yawDiff * (1 - Math.exp(-18 * dt));

    // Project directional input onto swing plane (pumping) and bar axis (lateral shift)
    const pumpInput = hasMove
      ? (this.moveDir.x * this.swingPlaneForward.x + this.moveDir.z * this.swingPlaneForward.z) * inputMag
      : 0;
    const lateralInput = hasMove
      ? (this.moveDir.x * this.swingAxis.x + this.moveDir.z * this.swingAxis.z) * inputMag
      : 0;

    this.weightShiftForward = THREE.MathUtils.lerp(
      this.weightShiftForward,
      pumpInput,
      1 - Math.exp(-10 * dt),
    );
    this.weightShiftSide = THREE.MathUtils.lerp(
      this.weightShiftSide,
      lateralInput,
      1 - Math.exp(-10 * dt),
    );

    // Natural gravity-driven pendulum with readable, weighty period
    const effectiveL = hangDrop * 0.90;
    const gravityAccel = -(GRAVITY / effectiveL) * Math.sin(this.swingAngle);

    // Smooth, phase-aware pumping torque: builds clean arcs when pumping with the swing,
    // and smoothly brakes/reverses when pumping against it
    let pumpTorque = 0;
    if (Math.abs(pumpInput) > 0.08) {
      const sameDir =
        Math.sign(pumpInput) === Math.sign(this.swingAngularVel) || Math.abs(this.swingAngularVel) < 0.4;
      const resonance = 0.62 + 0.56 * Math.cos(this.swingAngle);
      pumpTorque = pumpInput * 7.6 * resonance * (sameDir ? 1.05 : 0.78);
    }

    // Progressive soft apex brake above 0.98 rad so the swing decelerates naturally instead of bouncing off a hard cap
    let apexBrake = 0;
    const absAngle = Math.abs(this.swingAngle);
    if (absAngle > 0.98) {
      const excess = absAngle - 0.98;
      apexBrake = -Math.sign(this.swingAngle) * excess * excess * 42.0;
    }

    const damping = -this.swingAngularVel * 0.34;
    const angularAccel = gravityAccel + pumpTorque + apexBrake + damping;

    this.swingAngularVel += angularAccel * dt;
    this.swingAngularVel = THREE.MathUtils.clamp(this.swingAngularVel, -4.6, 4.6);
    this.swingAngle += this.swingAngularVel * dt;

    const maxAngle = 1.20;
    if (this.swingAngle > maxAngle) {
      this.swingAngle = maxAngle;
      if (this.swingAngularVel > 0) this.swingAngularVel = 0;
    } else if (this.swingAngle < -maxAngle) {
      this.swingAngle = -maxAngle;
      if (this.swingAngularVel < 0) this.swingAngularVel = 0;
    }

    // Subtle lateral weight-shift slide along the bar segment (keeping room for both hands)
    this.swingLateralVel = THREE.MathUtils.lerp(
      this.swingLateralVel,
      lateralInput * 1.4,
      1 - Math.exp(-6.5 * dt),
    );
    if (Math.abs(this.swingLateralVel) > 0.01) {
      this.tempVec.copy(this.catchAnchor).addScaledVector(this.swingAxis, this.swingLateralVel * dt);
      this.clampPointToSegment(this.tempVec, surface.start, surface.end, 0.24, this.catchAnchor);
    } else {
      this.clampPointToSegment(this.catchAnchor, surface.start, surface.end, 0.24, this.catchAnchor);
    }

    // World position of Jian's feet hanging below the bar at exact hangDrop
    const sinA = Math.sin(this.swingAngle);
    const cosA = Math.cos(this.swingAngle);
    let targetX = this.catchAnchor.x + this.swingPlaneForward.x * (hangDrop * sinA);
    let targetY = this.catchAnchor.y - hangDrop * cosA;
    let targetZ = this.catchAnchor.z + this.swingPlaneForward.z * (hangDrop * sinA);

    // Smoothly settle from catch entry height into full hang drop over 80ms (prevents abrupt snap on chest-level catches)
    if (this.catchBlendTimer > 0) {
      this.catchBlendTimer = Math.max(0, this.catchBlendTimer - dt);
      const blendT = easeOutCubic(1 - this.catchBlendTimer / 0.08);
      targetX = THREE.MathUtils.lerp(this.catchEntryPos.x, targetX, blendT);
      targetY = THREE.MathUtils.lerp(this.catchEntryPos.y, targetY, blendT);
      targetZ = THREE.MathUtils.lerp(this.catchEntryPos.z, targetZ, blendT);
    }

    // Tangential linear velocity (faithfully preserved on release)
    const speedTang = this.swingAngularVel * hangDrop;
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

    // Compute exact left & right hand world targets directly ON the bar geometry using swingTargetYaw!
    this.tempLeft.set(Math.cos(this.swingTargetYaw), 0, -Math.sin(this.swingTargetYaw)).normalize();
    const axisSign = this.swingAxis.dot(this.tempLeft) >= 0 ? 1 : -1;
    const barLeftX = this.swingAxis.x * axisSign;
    const barLeftY = this.swingAxis.y * axisSign;
    const barLeftZ = this.swingAxis.z * axisSign;

    this.tempVec.set(
      this.catchAnchor.x + barLeftX * HAND_HALF_SPREAD,
      this.catchAnchor.y + barLeftY * HAND_HALF_SPREAD,
      this.catchAnchor.z + barLeftZ * HAND_HALF_SPREAD,
    );
    this.clampPointToSegment(this.tempVec, surface.start, surface.end, 0.04, this.handIK.leftWorld);
    this.handIK.leftWorld.y -= 0.015; // Wrap palms/fingers tightly around bar cylinder

    this.tempVec.set(
      this.catchAnchor.x - barLeftX * HAND_HALF_SPREAD,
      this.catchAnchor.y - barLeftY * HAND_HALF_SPREAD,
      this.catchAnchor.z - barLeftZ * HAND_HALF_SPREAD,
    );
    this.clampPointToSegment(this.tempVec, surface.start, surface.end, 0.04, this.handIK.rightWorld);
    this.handIK.rightWorld.y -= 0.015;

    this.handIK.active = true;
    this.handIK.weight = 1.0;
    this.handIK.mode = 'OVERHEAD_SWING';
    this.handIK.surfaceAxis.copy(this.swingAxis);
    this.handIK.surfaceNormal.set(0, -1, 0);

    // Audio cues for fast bottom-arc crossings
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
        this.setState(swingEnergy > 0.2 ? 'SWINGING' : 'HANGING');
      }
    } else {
      this.setState(swingEnergy > 0.2 ? 'SWINGING' : 'HANGING');
    }

    this.airbornePeakY = this.position.y;
  }

  private releaseFromOverheadSwing(dropOnly: boolean): void {
    const surface = this.activeCatch;
    if (surface) {
      this.catchSystem.setReleaseCooldown(surface.id, 0.34);
    }
    this.activeCatch = null;
    this.catchBlendTimer = 0;
    this.handIK.active = false;
    this.handIK.weight = 0;

    // Strictly require a fresh release-and-press before catching any subsequent bar or ledge
    this.requireFreshJumpRelease = true;
    this.postReleaseCatchLockout = 0.08;
    this.hasFreshCatchPress = false;
    this.freshCatchPressAge = 0;

    if (dropOnly) {
      this.velocity.x *= 0.35;
      this.velocity.z *= 0.35;
      this.velocity.y = Math.min(this.velocity.y, -0.5);
    } else {
      // Smooth, continuous momentum-based release trajectory (preserves existing swing velocity & direction)
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const speedRatio = THREE.MathUtils.clamp((horizSpeed - 1.5) / 4.5, 0, 1);
      const upswingFactor = THREE.MathUtils.clamp(
        Math.sin(this.swingAngle) * Math.sign(this.swingAngularVel),
        0,
        1,
      );

      // Subtle horizontal momentum carry on strong swings for reliable bar-to-bar chaining
      const horizCarry = 1.0 + 0.12 * speedRatio;
      this.velocity.x *= horizCarry;
      this.velocity.z *= horizCarry;

      // Continuous vertical launch assist proportional to swing speed & upswing angle
      const arcPop = 0.75 + 1.55 * speedRatio + 1.25 * upswingFactor;
      if (this.velocity.y >= 0) {
        this.velocity.y = Math.min(10.6, this.velocity.y * 1.12 + arcPop);
      } else {
        this.velocity.y = Math.max(this.velocity.y + arcPop * 0.65, -2.5);
      }
    }

    this.takeoffHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.swingAngle = 0;
    this.swingAngularVel = 0;
    this.swingLateralVel = 0;
    this.weightShiftForward = 0;
    this.weightShiftSide = 0;

    this.stateTimer = 0.14;
    this.setState('RELEASING');
    this.events.emit('player:release', this.velocity.length());
  }

  // ===========================================================================
  // LEDGE INTERACTION (Phase 1.1 Manual Ledge Hang & Mantle):
  //   - Catch with Space / A -> enters stable indefinite LEDGE_HANG state
  //   - Remains hanging indefinitely (no timer auto-mantle, no pendulum swinging)
  //   - Second Space / A press (when canClimb) -> performs complete hang-to-mantle:
  //       3. Pull-up (0.29..0.58)
  //       4. Leg Placement (0.58..0.80)
  //       5. Recovery (0.80..1.00)
  //   - Secondary release input (E / B) -> drops cleanly without mantling
  // ===========================================================================
  private enterLedgeHang(surface: CatchSurface, point: THREE.Vector3): void {
    const incomingVel = this.velocity.clone();

    this.activeCatch = null;
    this.mantleSurface = surface;
    this.ledgeCanClimb = surface.canClimb !== false;
    this.ledgeMantleActive = false;
    this.ledgeSettleTimer = 0;
    this.hangInputLockout = 0.08;
    this.requireFreshJumpRelease = true;
    this.hasFreshCatchPress = false;
    this.freshCatchPressAge = 0;
    this.mantleTimer = 0;
    this.mantleProgress = 0;
    this.mantlePhase = 1;
    this.mantleCuePull = false;
    this.mantleCueLeg = false;

    this.grounded = false;
    this.wasGrounded = false;
    this.sprinting = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpLockoutTimer = 0;
    this.swingAngle = 0;
    this.swingAngularVel = 0;
    this.swingLateralVel = 0;
    this.weightShiftForward = 0;
    this.weightShiftSide = 0;
    this.velocity.set(0, 0, 0);

    // Ledge coordinate frame
    this.mantleLedgeNormal.copy(surface.normal).setY(0).normalize();
    if (this.mantleLedgeNormal.lengthSq() < 1e-4) {
      this.mantleLedgeNormal.set(0, 0, 1);
    }
    const inwardX = -this.mantleLedgeNormal.x;
    const inwardZ = -this.mantleLedgeNormal.z;

    this.mantleStartYaw = this.yaw;
    this.mantleTargetYaw = Math.atan2(inwardX, inwardZ);

    this.segDir.subVectors(surface.end, surface.start);
    if (this.segDir.lengthSq() > 1e-5) {
      this.mantleLedgeAxis.copy(this.segDir).normalize();
    } else {
      this.mantleLedgeAxis.set(1, 0, 0);
    }

    // Subtle, quickly damped initial catch settle (no pendulum swinging or weight-building on ledges)
    const inwardSpeed = incomingVel.x * inwardX + incomingVel.z * inwardZ;
    this.ledgeHangSway = 0;
    this.ledgeHangSwayVel = THREE.MathUtils.clamp(
      inwardSpeed * 0.18 + Math.max(0, -incomingVel.y) * 0.06,
      -0.8,
      0.8,
    );

    // Clamp catch anchor slightly away from ledge corners so both hands sit squarely on the ledge
    const edgePt = new THREE.Vector3();
    const endMargin = surface.kind === 'precision' ? 0.12 : 0.24;
    this.clampPointToSegment(point, surface.start, surface.end, endMargin, edgePt);

    // Compute exact left & right hand targets directly ON the ledge edge
    this.tempLeft.set(Math.cos(this.mantleTargetYaw), 0, -Math.sin(this.mantleTargetYaw)).normalize();
    const axisSign = this.mantleLedgeAxis.dot(this.tempLeft) >= 0 ? 1 : -1;
    const ledgeLeftX = this.mantleLedgeAxis.x * axisSign;
    const ledgeLeftZ = this.mantleLedgeAxis.z * axisSign;
    const handSpread = surface.kind === 'precision' ? 0.15 : HAND_HALF_SPREAD;

    this.mantleLeftHand.set(
      edgePt.x + ledgeLeftX * handSpread + inwardX * 0.04,
      edgePt.y + 0.01,
      edgePt.z + ledgeLeftZ * handSpread + inwardZ * 0.04,
    );
    this.mantleRightHand.set(
      edgePt.x - ledgeLeftX * handSpread + inwardX * 0.04,
      edgePt.y + 0.01,
      edgePt.z - ledgeLeftZ * handSpread + inwardZ * 0.04,
    );

    // Exact Pythagorean hang drop so hands physically touch the ledge with zero floating arms!
    const wallOffset = 0.31;
    const hangDrop = this.animator.getLedgeHangDrop(wallOffset + 0.04);

    // Continuous waypoint trajectory (zero teleporting!)
    this.mantleStartPos.copy(this.position);

    // Step 1/2: Hanging directly below & just in front of the ledge wall
    this.mantleHangPos.set(
      edgePt.x + this.mantleLedgeNormal.x * wallOffset,
      edgePt.y - hangDrop,
      edgePt.z + this.mantleLedgeNormal.z * wallOffset,
    );
    this.mantlePullStartPos.copy(this.mantleHangPos);

    // Adapt inward standing depth to platform width so narrow beams/platforms never overshoot!
    const topDepth = surface.topDepth ?? 0.56;
    const standInward = THREE.MathUtils.clamp(topDepth * 0.68, 0.22, 0.52);
    const legInward = standInward * 0.48;

    // Step 3: Chest pulled up to/above ledge top, elbows bent
    this.mantlePullPos.set(
      edgePt.x + this.mantleLedgeNormal.x * 0.22,
      edgePt.y - 0.92,
      edgePt.z + this.mantleLedgeNormal.z * 0.22,
    );

    // Step 4: Upper body over edge, right knee & leg planted on platform top
    this.mantleLegPos.set(
      edgePt.x + inwardX * legInward,
      edgePt.y - 0.14,
      edgePt.z + inwardZ * legInward,
    );

    // Step 5: Standing squarely on platform top
    this.mantleStandPos.set(
      edgePt.x + inwardX * standInward,
      edgePt.y + 0.02,
      edgePt.z + inwardZ * standInward,
    );

    this.setState('LEDGE_HANG');
    this.events.emit('player:catch', surface.surface, surface.kind);
  }

  private stepLedgeMantle(
    dt: number,
    input: InputStateSnapshot,
    hasMove: boolean,
    justCaught: boolean,
  ): void {
    const surface = this.mantleSurface!;

    // If hanging on or mantling onto a moving/swaying platform, carry all ledge anchors smoothly with it
    if (this.environment && surface.colliderHandle !== undefined) {
      const movingName = this.environment.getPlatformDelta(
        surface.colliderHandle,
        this.platformDelta,
        this.platformVel,
      );
      if (movingName && this.platformDelta.lengthSq() > 1e-10) {
        this.mantleStartPos.add(this.platformDelta);
        this.mantleHangPos.add(this.platformDelta);
        this.mantlePullStartPos.add(this.platformDelta);
        this.mantlePullPos.add(this.platformDelta);
        this.mantleLegPos.add(this.platformDelta);
        this.mantleStandPos.add(this.platformDelta);
        this.mantleLeftHand.add(this.platformDelta);
        this.mantleRightHand.add(this.platformDelta);
      }
    }

    // -------------------------------------------------------------------------
    // MODE A: STABLE INDEFINITE LEDGE HANG (until player presses Space/A to mantle or E/B to drop)
    // -------------------------------------------------------------------------
    if (!this.ledgeMantleActive) {
      if (!justCaught && this.hangInputLockout <= 0) {
        // Secondary release input (E / B): drop cleanly without mantling
        if (input.releasePressed) {
          this.releaseFromLedgeHang();
          return;
        }
        // Second Space / A press: initiate manual hang-to-mantle climb (if top is clear)
        if (input.jumpPressed && this.ledgeCanClimb) {
          this.ledgeMantleActive = true;
          this.mantleTimer = 0;
          this.mantlePullStartPos.copy(this.position);
          this.jumpBufferTimer = 0;
        }
      }

      if (!this.ledgeMantleActive) {
        this.ledgeSettleTimer += dt;
        const settleT = THREE.MathUtils.clamp(this.ledgeSettleTimer / 0.14, 0, 1);
        this.mantleProgress = THREE.MathUtils.lerp(0, 0.2, easeOutCubic(settleT));
        this.mantlePhase = settleT < 1 ? 1 : 2;
        this.setState('LEDGE_HANG');

        // Smoothly face the ledge
        const yawT = easeOutCubic(settleT);
        let yawDiff = this.mantleTargetYaw - this.mantleStartYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        this.yaw = this.mantleStartYaw + yawDiff * yawT;

        // No pendulum swinging or WASD weight-building on ledges: damp initial catch settle to 0
        this.weightShiftForward = 0;
        this.weightShiftSide = 0;
        const dampAccel = -18.0 * this.ledgeHangSway - 9.0 * this.ledgeHangSwayVel;
        this.ledgeHangSwayVel += dampAccel * dt;
        this.ledgeHangSway = THREE.MathUtils.clamp(this.ledgeHangSway + this.ledgeHangSwayVel * dt, -0.22, 0.22);
        if (Math.abs(this.ledgeHangSway) < 0.002 && Math.abs(this.ledgeHangSwayVel) < 0.005) {
          this.ledgeHangSway = 0;
          this.ledgeHangSwayVel = 0;
        }

        const prevX = this.position.x;
        const prevY = this.position.y;
        const prevZ = this.position.z;
        this.position.lerpVectors(this.mantleStartPos, this.mantleHangPos, easeOutCubic(settleT));
        this.velocity.set(
          (this.position.x - prevX) / Math.max(dt, 1e-4),
          (this.position.y - prevY) / Math.max(dt, 1e-4),
          (this.position.z - prevZ) / Math.max(dt, 1e-4),
        );

        this.body.setNextKinematicTranslation({
          x: this.position.x,
          y: this.position.y + CAPSULE_CENTER_OFFSET,
          z: this.position.z,
        });

        this.handIK.active = true;
        this.handIK.weight = 1.0;
        this.handIK.mode = 'LEDGE';
        this.handIK.leftWorld.copy(this.mantleLeftHand);
        this.handIK.rightWorld.copy(this.mantleRightHand);
        this.handIK.surfaceAxis.copy(this.mantleLedgeAxis);
        this.handIK.surfaceNormal.copy(this.mantleLedgeNormal);
        this.airbornePeakY = this.position.y;
        return;
      }
    }

    // -------------------------------------------------------------------------
    // MODE B: ACTIVE MANUAL MANTLE (triggered by second Space / A press)
    // Continuous Pull-up -> Leg Placement -> Recovery — zero teleporting or snapping!
    // -------------------------------------------------------------------------
    this.jumpBufferTimer = 0;

    this.mantleTimer += dt;
    const climbT = THREE.MathUtils.clamp(this.mantleTimer / MANTLE_CLIMB_DURATION, 0, 1);
    const u = THREE.MathUtils.lerp(0.29, 1.0, climbT);
    this.mantleProgress = u;

    // Ensure Jian faces the ledge cleanly during climb
    let yawDiff = this.mantleTargetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.yaw += yawDiff * (1 - Math.exp(-16 * dt));

    // Damp residual hang sway immediately
    this.ledgeHangSway *= Math.exp(-12 * dt);
    this.ledgeHangSwayVel *= Math.exp(-12 * dt);

    const prevX = this.position.x;
    const prevY = this.position.y;
    const prevZ = this.position.z;

    if (u < 0.58) {
      // Step 3: Pull-up (elbows bend, chest rises to ledge)
      this.mantlePhase = 3;
      this.setState('MANTLING');
      if (!this.mantleCuePull) {
        this.mantleCuePull = true;
        this.events.emit('player:cloth_rustle', 0.65);
      }
      const localT = easeInOutCubic((u - 0.29) / 0.29);
      this.position.lerpVectors(this.mantlePullStartPos, this.mantlePullPos, localT);
    } else if (u < 0.8) {
      // Step 4: Leg Placement (right knee comes onto platform before body follows)
      this.mantlePhase = 4;
      this.setState('MANTLING');
      if (!this.mantleCueLeg) {
        this.mantleCueLeg = true;
        this.events.emit('player:footstep', surface.surface, 0.45);
      }
      const localT = easeInOutCubic((u - 0.58) / 0.22);
      this.position.lerpVectors(this.mantlePullPos, this.mantleLegPos, localT);
      // Slight upward arc clearance over the ledge lip
      this.position.y += Math.sin(localT * Math.PI) * 0.08;
    } else {
      // Step 5: Recovery (pushes onto platform, stands, smoothly returns to movement)
      this.mantlePhase = 5;
      this.setState('MANTLING');
      const localT = easeOutCubic((u - 0.8) / 0.2);
      this.position.lerpVectors(this.mantleLegPos, this.mantleStandPos, localT);
    }

    // Track instantaneous velocity for smooth camera lead
    this.velocity.set(
      (this.position.x - prevX) / Math.max(dt, 1e-4),
      (this.position.y - prevY) / Math.max(dt, 1e-4),
      (this.position.z - prevZ) / Math.max(dt, 1e-4),
    );

    // Move Rapier kinematic body smoothly along the mantle trajectory
    this.body.setNextKinematicTranslation({
      x: this.position.x,
      y: this.position.y + CAPSULE_CENTER_OFFSET,
      z: this.position.z,
    });

    // Keep both hands planted on the ledge edge through Steps 3-4, then smoothly release during Step 5
    const ikWeight = u < 0.8 ? 1.0 : 1.0 - easeInOutCubic(THREE.MathUtils.clamp((u - 0.8) / 0.16, 0, 1));
    this.handIK.active = ikWeight > 0.005;
    this.handIK.weight = ikWeight;
    this.handIK.mode = 'LEDGE';
    this.handIK.leftWorld.copy(this.mantleLeftHand);
    this.handIK.rightWorld.copy(this.mantleRightHand);
    this.handIK.surfaceAxis.copy(this.mantleLedgeAxis);
    this.handIK.surfaceNormal.copy(this.mantleLedgeNormal);

    this.airbornePeakY = this.position.y;

    // Complete mantle smoothly into grounded standing or forward-step movement
    if (u >= 1.0) {
      this.position.copy(this.mantleStandPos);
      this.body.setNextKinematicTranslation({
        x: this.position.x,
        y: this.position.y + CAPSULE_CENTER_OFFSET,
        z: this.position.z,
      });
      if (hasMove) {
        // Carry gentle forward step momentum if player is already holding movement input
        this.velocity.set(this.moveDir.x * 1.35, -0.25, this.moveDir.z * 1.35);
      } else {
        this.velocity.set(0, -0.25, 0);
      }
      this.grounded = true;
      this.wasGrounded = true;
      this.coyoteTimer = this.coyoteTimeWindow;
      this.airbornePeakY = this.position.y;
      this.catchSystem.setReleaseCooldown(surface.id, 0.48);
      this.mantleSurface = null;
      this.ledgeCanClimb = true;
      this.ledgeMantleActive = false;
      this.ledgeSettleTimer = 0;
      this.mantleTimer = 0;
      this.mantleProgress = 0;
      this.mantlePhase = 0;
      this.handIK.active = false;
      this.handIK.weight = 0;
      this.setState(hasMove ? 'WALKING' : 'IDLE');
      this.events.emit('player:footstep', surface.surface, 0.35);
    }
  }

  private releaseFromLedgeHang(): void {
    const surface = this.mantleSurface;
    if (surface) {
      this.catchSystem.setReleaseCooldown(surface.id, 0.38);
    }
    this.mantleSurface = null;
    this.ledgeCanClimb = true;
    this.ledgeMantleActive = false;
    this.ledgeSettleTimer = 0;
    this.mantleTimer = 0;
    this.mantleProgress = 0;
    this.mantlePhase = 0;
    this.ledgeHangSway = 0;
    this.ledgeHangSwayVel = 0;
    this.handIK.active = false;
    this.handIK.weight = 0;

    this.velocity.set(
      this.mantleLedgeNormal.x * 0.65,
      -0.6,
      this.mantleLedgeNormal.z * 0.65,
    );
    this.takeoffHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);

    this.grounded = false;
    this.wasGrounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.requireFreshJumpRelease = true;
    this.postReleaseCatchLockout = 0.08;
    this.hasFreshCatchPress = false;
    this.freshCatchPressAge = 0;
    this.stateTimer = 0.14;
    this.setState('RELEASING');
    this.events.emit('player:release', this.velocity.length());
  }

  private setSnapToGround(enabled: boolean): void {
    if (this.snapToGroundEnabled === enabled) return;
    this.snapToGroundEnabled = enabled;
    if (enabled) {
      this.controller.enableSnapToGround(0.20);
    } else {
      this.controller.disableSnapToGround();
    }
  }

  private clampPointToSegment(
    p: THREE.Vector3,
    a: THREE.Vector3,
    b: THREE.Vector3,
    endMarginMeters: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    this.segDir.subVectors(b, a);
    const len = this.segDir.length();
    if (len < 1e-4) {
      return out.copy(a);
    }
    const marginT = Math.min(0.45, endMarginMeters / len);
    const tRaw =
      ((p.x - a.x) * this.segDir.x + (p.y - a.y) * this.segDir.y + (p.z - a.z) * this.segDir.z) /
      (len * len);
    const t = THREE.MathUtils.clamp(tRaw, marginT, 1 - marginT);
    return out.copy(a).addScaledVector(this.segDir, t);
  }

  // ===========================================================================
  // GROUND & AIRBORNE WEIGHT & MOMENTUM PHYSICS (Phase 2 Refined)
  // ===========================================================================
  private stepGroundAndAirborne(
    dt: number,
    input: InputStateSnapshot,
    hasMove: boolean,
    inputMag: number,
    camera: ThirdPersonCamera,
  ): void {
    // 1. Tick jump takeoff lockout & refresh configurable coyote-time window
    this.jumpLockoutTimer = Math.max(0, this.jumpLockoutTimer - dt);
    if (this.grounded && this.jumpLockoutTimer <= 0) {
      this.coyoteTimer = this.coyoteTimeWindow;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 2. Determine sprinting
    const canMove = this.state !== 'RECOVERING';
    this.sprinting = canMove && input.sprintHeld && hasMove && this.grounded && this.state !== 'SLIPPING';

    // 3. Weight-assisted velocity update
    this.prevHorizVel.set(this.velocity.x, 0, this.velocity.z);

    if (this.state === 'RECOVERING') {
      // Strong grounded damping during hard-fall recovery so Jian settles cleanly with zero slide
      const damp = Math.exp(-12.5 * dt);
      this.velocity.x *= damp;
      this.velocity.z *= damp;
      if (Math.hypot(this.velocity.x, this.velocity.z) < 0.04) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
      this.stateTimer -= dt;
      if (!this.recoveryVoicePlayed && this.stateTimer <= 0.85) {
        this.recoveryVoicePlayed = true;
        this.events.emit('player:recover', this.frustrationTier, this.falls);
      }
      if (this.stateTimer <= 0) {
        this.events.emit('status:banner', null);
        this.setState('IDLE');
      }
    } else if (this.grounded) {
      const friction =
        this.surfaceType === 'rusted_steel' ? 0.80 : this.surfaceType === 'wood' ? 0.92 : 1.0;

      // Continuous Walk -> Run -> Sprint speed curve (eliminates abrupt stick-threshold jumps)
      let desiredSpeed = 0;
      if (hasMove) {
        if (this.sprinting) {
          desiredSpeed = THREE.MathUtils.lerp(4.85, 6.85, THREE.MathUtils.clamp((inputMag - 0.25) / 0.75, 0, 1));
        } else if (inputMag <= 0.55) {
          desiredSpeed = (inputMag / 0.55) * 2.85;
        } else {
          desiredSpeed = THREE.MathUtils.lerp(2.85, 4.85, (inputMag - 0.55) / 0.45);
        }
      }
      const targetVx = hasMove ? this.moveDir.x * desiredSpeed : 0;
      const targetVz = hasMove ? this.moveDir.z * desiredSpeed : 0;

      const curSpeed = Math.hypot(this.velocity.x, this.velocity.z);

      // Weighted acceleration, crisp planted-foot braking, and smooth stopping
      let accelRate: number;
      if (!hasMove) {
        // Stopping: immediate at walk speeds, subtle weighted follow-through from full sprint
        accelRate = curSpeed > 4.6 ? 10.8 : 13.0;
      } else if (this.sprinting && curSpeed > 4.4) {
        // Building from run into full sprint feels weighted & physical
        accelRate = 7.4;
      } else {
        accelRate = 10.0;
      }

      if (hasMove && curSpeed > 2.2) {
        const dot = (this.velocity.x * this.moveDir.x + this.velocity.z * this.moveDir.z) / curSpeed;
        if (dot < -0.25) {
          // Crisp planted-foot directional reversal without ice-skating
          accelRate = 11.2;
          if (curSpeed > 4.0 && this.scuffCooldown <= 0) {
            this.scuffCooldown = 0.48;
            this.events.emit('player:stop_scuff', this.surfaceType);
          }
        } else if (dot < 0.55) {
          accelRate = 8.6;
        }
      }

      if (this.state === 'LANDING') {
        // Heavy landings briefly absorb momentum before smoothly accelerating back out
        const landingGrip = THREE.MathUtils.lerp(0.92, 0.65, this.landingImpact);
        accelRate *= landingGrip;
      } else if (this.state === 'SLIPPING') {
        accelRate *= 0.55;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.setState(curSpeed > 0.35 ? 'WALKING' : 'IDLE');
        }
      }

      const blend = 1 - Math.exp(-accelRate * friction * dt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, blend);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, blend);

      // Snap tiny residual creep to zero when stopping to eliminate micro-sliding
      if (!hasMove && Math.hypot(this.velocity.x, this.velocity.z) < 0.04) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }

      if (
        this.narrowSurface &&
        this.state !== 'SLIPPING' &&
        this.slipCooldown <= 0 &&
        curSpeed > 3.6 &&
        hasMove
      ) {
        const dot =
          (this.velocity.x * this.moveDir.x + this.velocity.z * this.moveDir.z) / Math.max(curSpeed, 0.01);
        if (dot < 0.35) {
          this.slipDir = Math.sign(this.velocity.x * this.moveDir.z - this.velocity.z * this.moveDir.x) || 1;
          this.stateTimer = 0.42;
          this.slipCooldown = 1.4;
          this.setState('SLIPPING');
          this.events.emit('player:slip', this.surfaceType);
        }
      }
    } else {
      // Decomposed momentum-preserving air control:
      // - Responsive micro-adjustments from standing/low-speed jumps
      // - Controlled lateral alignment for beams & bars
      // - Believable air braking without unrealistic instantaneous 180-deg midair reversals
      const curHoriz = Math.hypot(this.velocity.x, this.velocity.z);
      if (hasMove) {
        if (curHoriz < 2.2) {
          const lowAirAccel = 4.2 * inputMag;
          this.velocity.x += this.moveDir.x * lowAirAccel * dt;
          this.velocity.z += this.moveDir.z * lowAirAccel * dt;
          const nextHoriz = Math.hypot(this.velocity.x, this.velocity.z);
          const lowCap = Math.max(3.2, this.takeoffHorizSpeed);
          if (nextHoriz > lowCap) {
            const s = lowCap / nextHoriz;
            this.velocity.x *= s;
            this.velocity.z *= s;
          }
        } else {
          const velDirX = this.velocity.x / curHoriz;
          const velDirZ = this.velocity.z / curHoriz;
          const parallelDot = this.moveDir.x * velDirX + this.moveDir.z * velDirZ;
          const latX = this.moveDir.x - velDirX * parallelDot;
          const latZ = this.moveDir.z - velDirZ * parallelDot;

          // Reduce air-steering slightly during fast plunges so falling feels consequential
          const fallAuthority = this.velocity.y < -11.0 ? 0.72 : 1.0;

          // Parallel component: gentle forward nudge or controlled braking (never instant reverse)
          const parallelAccel = (parallelDot >= 0 ? 2.2 : 2.8) * inputMag * fallAuthority;
          let nextParallelSpeed = curHoriz + parallelDot * parallelAccel * dt;
          if (parallelDot < 0) {
            // Resist crossing past zero rapidly from high takeoff momentum
            nextParallelSpeed = Math.max(0.25, nextParallelSpeed);
          }

          // Lateral steering for fair precision alignment
          const latAccel = 3.4 * inputMag * fallAuthority;
          this.velocity.x = velDirX * nextParallelSpeed + latX * latAccel * dt;
          this.velocity.z = velDirZ * nextParallelSpeed + latZ * latAccel * dt;

          const nextHoriz = Math.hypot(this.velocity.x, this.velocity.z);
          const maxAir = Math.max(5.4, this.takeoffHorizSpeed, curHoriz);
          if (nextHoriz > maxAir) {
            const s = maxAir / nextHoriz;
            this.velocity.x *= s;
            this.velocity.z *= s;
          }
        }
      } else if (curHoriz > 0.05) {
        // Very light aerodynamic drag preserves >88% of jump momentum cleanly
        const airDrag = Math.exp(-0.16 * dt);
        this.velocity.x *= airDrag;
        this.velocity.z *= airDrag;
      }
    }

    // 3b. Phase 4: Query moving platform carry & readable environmental hazard forces
    this.platformDelta.set(0, 0, 0);
    this.platformVel.set(0, 0, 0);
    if (this.environment && this.wasGrounded && this.standingColliderHandle !== null) {
      this.onMovingPlatformLabel = this.environment.getPlatformDelta(
        this.standingColliderHandle,
        this.platformDelta,
        this.platformVel,
      );
    } else {
      this.onMovingPlatformLabel = null;
    }

    if (this.environment && this.state !== 'RECOVERING') {
      this.hazardWarning = this.environment.getExternalForce(this.position, this.envForce);
      if (this.envForce.lengthSq() > 1e-6) {
        this.velocity.x += this.envForce.x * dt;
        this.velocity.z += this.envForce.z * dt;
      }
    } else {
      this.hazardWarning = null;
    }

    // 4. Jump takeoff (buffered + coyote-time + smooth momentum-scaled arc)
    let jumpedThisStep = false;
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && canMove) {
      jumpedThisStep = true;
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const speedMomentumT = THREE.MathUtils.clamp((horizSpeed - 4.2) / 2.4, 0, 1);
      const sprintBonus = this.sprinting ? 0.55 * Math.max(0.4, speedMomentumT) : 0.2 * speedMomentumT;
      this.velocity.y = 8.5 + sprintBonus + THREE.MathUtils.clamp(this.platformVel.y * 0.45, 0, 1.8);
      if (this.onMovingPlatformLabel) {
        this.velocity.x += THREE.MathUtils.clamp(this.platformVel.x * 0.55, -2.6, 2.6);
        this.velocity.z += THREE.MathUtils.clamp(this.platformVel.z * 0.55, -2.6, 2.6);
      }
      if (this.sprinting && hasMove) {
        this.velocity.x += this.moveDir.x * 0.55;
        this.velocity.z += this.moveDir.z * 0.55;
      }
      this.takeoffHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      this.grounded = false;
      this.wasGrounded = false;
      this.standingColliderHandle = null;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.jumpLockoutTimer = 0.08;
      this.requireFreshJumpRelease = true;
      this.hasFreshCatchPress = false;
      this.freshCatchPressAge = 0;
      this.setSnapToGround(false);
      this.stateTimer = 0.14;
      this.setState('JUMPING');
      this.events.emit('player:jump', this.sprinting);
    }

    // 5. Gravity (fixed 60 Hz step -> frame-rate-independent jump height & arc)
    this.velocity.y -= GRAVITY * dt;
    if (this.velocity.y < -36) {
      this.velocity.y = -36;
    }

    // Only snap to ground while already grounded (prevents 20cm vertical snap when landing from air!)
    this.setSnapToGround(this.wasGrounded && this.jumpLockoutTimer <= 0 && this.velocity.y <= 0.4);

    // 6. Body lean from horizontal acceleration & centripetal turning
    const accelX = (this.velocity.x - this.prevHorizVel.x) / Math.max(dt, 0.001);
    const accelZ = (this.velocity.z - this.prevHorizVel.z) / Math.max(dt, 0.001);
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const curSpd = Math.hypot(this.velocity.x, this.velocity.z);
    const turnCross = hasMove && this.grounded ? (this.velocity.x * this.moveDir.z - this.velocity.z * this.moveDir.x) : 0;
    const targetLeanFwd = THREE.MathUtils.clamp((accelX * fwdX + accelZ * fwdZ) * 0.045, -0.5, 0.7);
    const targetLeanSide = THREE.MathUtils.clamp(
      (accelX * rightX + accelZ * rightZ) * 0.052 + turnCross * 0.045,
      -0.7,
      0.7,
    );
    this.leanForward = THREE.MathUtils.lerp(this.leanForward, targetLeanFwd, 1 - Math.exp(-9 * dt));
    this.leanSide = THREE.MathUtils.lerp(this.leanSide, targetLeanSide, 1 - Math.exp(-9 * dt));

    if (hasMove && canMove) {
      const targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = this.grounded ? (curSpd > 5.0 ? 9.5 : 12.0) : 4.2;
      this.yaw += diff * (1 - Math.exp(-turnRate * dt));
    }

    // 7. Rapier KinematicCharacterController sweep (includes exact moving-platform carry)
    const carryActive = !jumpedThisStep && this.wasGrounded && this.jumpLockoutTimer <= 0;
    const carryX = carryActive ? this.platformDelta.x : 0;
    const carryY = carryActive ? this.platformDelta.y : 0;
    const carryZ = carryActive ? this.platformDelta.z : 0;
    const prevVelY = this.velocity.y;
    const sweepY =
      carryActive && carryY > 0
        ? Math.max(0, this.velocity.y * dt) + carryY
        : this.velocity.y * dt + carryY;
    this.controller.computeColliderMovement(this.collider, {
      x: this.velocity.x * dt + carryX,
      y: sweepY,
      z: this.velocity.z * dt + carryZ,
    });
    const corrected = this.controller.computedMovement();
    const curT = this.body.translation();
    const nextX = curT.x + corrected.x;
    const nextY = curT.y + corrected.y;
    const nextZ = curT.z + corrected.z;
    this.body.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });
    this.position.set(nextX, nextY - CAPSULE_CENTER_OFFSET, nextZ);

    // 8. Reliable multi-point ground contact & surface support detection
    const controllerGrounded = this.controller.computedGrounded();
    const footContact = this.detectGroundContact();
    if (this.jumpLockoutTimer > 0) {
      this.grounded = false;
    } else {
      this.grounded = controllerGrounded || (footContact && this.velocity.y <= 0.45);
    }

    // Notify unstable structures when Jian stands or lands on them
    if (this.environment && this.grounded && this.standingColliderHandle !== null) {
      this.environment.notifyPlayerStandingOn(
        this.standingColliderHandle,
        this.position,
        !this.wasGrounded,
        Math.abs(prevVelY),
      );
    }

    // Head/ceiling bump cancellation only when genuinely hitting an overhead solid
    if (!this.grounded && prevVelY > 0.5 && corrected.y < this.velocity.y * dt * 0.35) {
      this.velocity.y = 0;
    }

    if (this.position.y < -12) {
      this.falls += 1;
      this.recordFallFrustration(12);
      this.recoveryVoicePlayed = false;
      this.longFallVoiceTriggered = false;
      this.teleportTo(0, 0.1, 22, Math.PI);
      camera.snapToTarget(this.position);
      this.stateTimer = 1.15;
      this.setState('RECOVERING');
      this.events.emit('player:fall_impact', 12, this.falls);
      this.events.emit('status:banner', 'FELL OFF SITE — RECOVERING');
      return;
    }

    // 9. Airborne peak & 3-tier momentum-based landing absorption
    if (!this.grounded) {
      if (this.wasGrounded || this.position.y > this.airbornePeakY) {
        this.airbornePeakY = this.position.y;
      }
      const dropSoFar = this.airbornePeakY - this.position.y;
      if (
        !this.longFallVoiceTriggered &&
        this.longFallVoiceCooldown <= 0 &&
        (this.velocity.y <= -12.5 || dropSoFar >= 4.2)
      ) {
        this.longFallVoiceTriggered = true;
        this.longFallVoiceCooldown = 3.0;
        this.events.emit('player:long_fall_start', Math.abs(this.velocity.y), this.frustrationTier);
      }
    } else if (!this.wasGrounded && this.grounded) {
      this.longFallVoiceTriggered = false;
      const dropHeight = Math.max(0, this.airbornePeakY - this.position.y);
      const impactSpeed = Math.abs(prevVelY);
      this.takeoffHorizSpeed = 0;

      if (impactSpeed > 2.4) {
        this.events.emit('player:land', impactSpeed, this.surfaceType);
        camera.triggerLandingFeedback(impactSpeed);
      }

      if (dropHeight >= 4.8 || impactSpeed >= 14.5) {
        // Tier 3: Hard fall recovery (comedic daze, zero unintended slide/bounce)
        this.falls += 1;
        this.recordFallFrustration(dropHeight);
        this.recoveryVoicePlayed = false;
        this.stateTimer = 1.20;
        this.landingImpact = 1.0;
        this.velocity.x *= 0.28;
        this.velocity.z *= 0.28;
        this.jumpBufferTimer = 0;
        this.setState('RECOVERING');
        this.events.emit('player:fall_impact', dropHeight, this.falls);
        this.events.emit('status:banner', `HARD FALL (-${dropHeight.toFixed(1)}m)`);
      } else if (impactSpeed >= 7.5 || dropHeight >= 2.0) {
        // Tier 2: Heavy momentum landing — deep knee absorption, controlled horizontal damping
        this.landingImpact = THREE.MathUtils.clamp((impactSpeed - 4.0) / 10.0, 0.52, 0.96);
        const carry = THREE.MathUtils.lerp(0.80, 0.56, this.landingImpact);
        this.velocity.x *= carry;
        this.velocity.z *= carry;
        this.stateTimer = 0.16 + this.landingImpact * 0.15;
        this.setState('LANDING');
      } else if (impactSpeed >= 3.2) {
        // Tier 1: Soft/light landing — springy knee bend, preserves ~92% momentum for fluid traversal
        this.landingImpact = THREE.MathUtils.clamp((impactSpeed - 2.4) / 9.5, 0.20, 0.50);
        this.velocity.x *= 0.92;
        this.velocity.z *= 0.92;
        this.stateTimer = 0.12 + this.landingImpact * 0.10;
        this.setState('LANDING');
      }
      this.airbornePeakY = this.position.y;
    }

    if (this.grounded && this.velocity.y < 0) {
      this.velocity.y = -0.5;
    }

    // 10. Movement state machine
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.state === 'RECOVERING' || this.state === 'SLIPPING') {
      // Timer-controlled
    } else if (!this.grounded) {
      if (this.state === 'JUMPING' || this.state === 'RELEASING') {
        this.stateTimer -= dt;
        if (this.stateTimer <= 0 || this.velocity.y < 0) {
          this.setState(this.velocity.y <= -10.0 ? 'FALLING' : 'AIRBORNE');
        }
      } else {
        const dropSoFar = this.airbornePeakY - this.position.y;
        this.setState(this.velocity.y <= -10.0 || dropSoFar >= 3.2 ? 'FALLING' : 'AIRBORNE');
      }
    } else {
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

  /**
   * 5-point foot contact probe (center + 4 cardinal capsule-footprint points).
   * Provides reliable ground contact on seams, platform edges, and narrow steel beams,
   * while simultaneously identifying ground surface material & narrow-beam footing.
   */
  private detectGroundContact(): boolean {
    const probeY = this.position.y + 0.26;
    const contactDist = 0.34; // 0.08m below feet
    const radius = 0.21;

    const rx = Math.cos(this.yaw) * radius;
    const rz = -Math.sin(this.yaw) * radius;
    const fx = Math.sin(this.yaw) * radius;
    const fz = Math.cos(this.yaw) * radius;

    let hitCount = 0;
    let flaggedNarrow = false;
    let hitL = false;
    let hitR = false;
    let supportCollider: number | null = null;

    // 1. Center probe
    this.probeOrigin.set(this.position.x, probeY, this.position.z);
    const centerHit = this.physics.raycast(this.probeOrigin, this.downDir, contactDist + 0.1, true);
    if (centerHit && centerHit.normal.y >= 0.65) {
      this.surfaceType = centerHit.metadata.surface;
      if (centerHit.metadata.narrow) flaggedNarrow = true;
      if (centerHit.distance <= contactDist) {
        hitCount++;
        supportCollider = centerHit.colliderHandle;
      }
    }

    // 2. Right & Left footprint probes (also used for narrow-surface balance detection)
    this.probeOrigin.set(this.position.x + rx, probeY, this.position.z + rz);
    const rightHit = this.physics.raycast(this.probeOrigin, this.downDir, contactDist, true);
    if (rightHit && rightHit.normal.y >= 0.65) {
      hitR = true;
      hitCount++;
      if (supportCollider === null) supportCollider = rightHit.colliderHandle;
      if (!centerHit) this.surfaceType = rightHit.metadata.surface;
      if (rightHit.metadata.narrow) flaggedNarrow = true;
    }

    this.probeOrigin.set(this.position.x - rx, probeY, this.position.z - rz);
    const leftHit = this.physics.raycast(this.probeOrigin, this.downDir, contactDist, true);
    if (leftHit && leftHit.normal.y >= 0.65) {
      hitL = true;
      hitCount++;
      if (supportCollider === null) supportCollider = leftHit.colliderHandle;
      if (!centerHit && !rightHit) this.surfaceType = leftHit.metadata.surface;
      if (leftHit.metadata.narrow) flaggedNarrow = true;
    }

    // 3. Front & Back footprint probes (ensures reliable edge/lip ground contact!)
    if (hitCount === 0) {
      this.probeOrigin.set(this.position.x + fx, probeY, this.position.z + fz);
      const frontHit = this.physics.raycast(this.probeOrigin, this.downDir, contactDist, true);
      if (frontHit && frontHit.normal.y >= 0.65) {
        hitCount++;
        supportCollider = frontHit.colliderHandle;
        this.surfaceType = frontHit.metadata.surface;
      } else {
        this.probeOrigin.set(this.position.x - fx, probeY, this.position.z - fz);
        const backHit = this.physics.raycast(this.probeOrigin, this.downDir, contactDist, true);
        if (backHit && backHit.normal.y >= 0.65) {
          hitCount++;
          supportCollider = backHit.colliderHandle;
          this.surfaceType = backHit.metadata.surface;
        }
      }
    }

    this.standingColliderHandle = hitCount > 0 ? supportCollider : null;
    this.narrowSurface = hitCount > 0 && (flaggedNarrow || !hitL || !hitR);
    return hitCount > 0;
  }

  updateIdleAnimation(dt: number): void {
    this.syncVisuals();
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
      mantleProgress: 0,
      frustrationLevel: this.frustrationLevel,
      frustrationTier: this.frustrationTier,
    });
  }

  private syncVisuals(): void {
    this.animator.root.position.copy(this.position);
    this.animator.root.rotation.y = this.yaw;
  }

  getSnapshot(): PlayerSnapshot {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const cand = this.catchSystem.bestCandidate;
    const sysDiag = this.catchSystem.lastDiagnostics;
    const eligible =
      Boolean(cand) &&
      !this.grounded &&
      !this.activeCatch &&
      !this.mantleSurface &&
      this.state !== 'RECOVERING' &&
      this.jumpLockoutTimer <= 0 &&
      this.postReleaseCatchLockout <= 0;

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
      hanging: this.state === 'HANGING' || this.state === 'LEDGE_HANG',
      swinging: this.state === 'SWINGING',
      mantling: this.state === 'MANTLING',
      mantlePhase: this.mantlePhase,
      ledgeCanClimb: this.mantleSurface ? this.ledgeCanClimb : cand?.surface.canClimb !== false,
      autoDetectedLedge: Boolean(this.mantleSurface?.autoDetected || cand?.surface.autoDetected),
      coyoteTimeRemaining: Math.round(this.coyoteTimer * 1000) / 1000,
      jumpBufferRemaining: Math.round(this.jumpBufferTimer * 1000) / 1000,
      slipping: this.state === 'SLIPPING',
      recovering: this.state === 'RECOVERING',
      narrowSurface: this.narrowSurface,
      altitude: Math.max(0, Math.round(this.position.y * 10) / 10),
      peakAltitude: Math.round(this.peakAltitude * 10) / 10,
      falls: this.falls,
      surfaceType: this.surfaceType,
      activeInteractionType: this.mantleSurface
        ? 'LEDGE'
        : this.activeCatch
          ? 'OVERHEAD_SWING'
          : 'NONE',
      catchableKind: cand ? cand.surface.kind : 'none',
      catchableInteractionType: cand ? cand.surface.interactionType : 'NONE',
      catchableLabel: cand ? cand.surface.label : '',
      catchableCanClimb: cand ? cand.surface.canClimb !== false : false,
      catchableCategory: cand?.surface.ledgeCategory ?? 'none',
      catchDiagnostics: {
        nearestLabel: sysDiag.nearestLabel,
        nearestKind: sysDiag.nearestKind,
        nearestInteractionType: sysDiag.nearestInteractionType,
        targetActive: sysDiag.targetActive,
        handToTargetDist: sysDiag.handToTargetDist,
        eligible,
        freshPressDetected: this.lastFreshPressDetected,
        rejectionReason: this.lastCatchRejectionReason,
      },
      swingAngle: Math.round(((this.swingAngle * 180) / Math.PI) * 10) / 10,
      swingSpeed: Math.round(this.swingAngularVel * 100) / 100,
      leanForward: Math.round(this.leanForward * 100) / 100,
      leanSide: Math.round(this.leanSide * 100) / 100,
      activeDevice: this.activeDevice,
      interactPrompt: this.customInteractPrompt ?? (this.nearbySwitch ? this.nearbySwitch.prompt : null),
      onMovingPlatform: this.onMovingPlatformLabel,
      hazardWarning: this.hazardWarning,
      frustrationLevel: Math.round(this.frustrationLevel * 100) / 100,
      frustrationTier: this.frustrationTier,
    };
  }
}
