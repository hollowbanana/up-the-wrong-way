import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CameraSettings, MovementState } from '../types';

export class ThirdPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly physics: PhysicsWorld;

  private yaw = 0; // Camera behind Jian (+Z), looking forward (-Z)
  private pitch = 0.24;
  private targetDistance = 4.8; // Medium default distance
  private currentDistance = 4.8;
  private sensitivity = 1.0;
  private invertX = false;
  private invertY = false;
  private smoothing = 0.65;

  private baseFov = 60;
  private currentFov = 60;
  private fallPullout = 0;
  private landImpulseY = 0;
  private microVibration = 0;
  private vibrationPhase = 0;

  private readonly pivotPos = new THREE.Vector3(0, 1.48, 0);
  private readonly smoothedPivot = new THREE.Vector3(0, 1.48, 0);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly currentCamPos = new THREE.Vector3(0, 3.0, 5.4);
  private readonly rayDir = new THREE.Vector3();
  private readonly rayOffsetOrigin = new THREE.Vector3();

  private titleOrbitAngle = 0;

  constructor(camera: THREE.PerspectiveCamera, physics: PhysicsWorld) {
    this.camera = camera;
    this.physics = physics;
  }

  applySettings(settings: CameraSettings): void {
    this.sensitivity = settings.sensitivity;
    this.invertX = settings.invertX;
    this.invertY = settings.invertY;
    this.targetDistance = THREE.MathUtils.clamp(settings.distance, 2.8, 8.0);
    this.smoothing = THREE.MathUtils.clamp(settings.smoothing, 0.2, 1.0);
  }

  getYaw(): number {
    return this.yaw;
  }

  getPosition(): THREE.Vector3 {
    return this.camera.position;
  }

  getForwardXZ(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  getRightXZ(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  triggerLandingFeedback(impactSpeed: number): void {
    const strength = THREE.MathUtils.clamp((impactSpeed - 4.5) / 14, 0, 1);
    this.landImpulseY = Math.max(this.landImpulseY, strength * 0.22);
  }

  triggerMicroVibration(intensity: number): void {
    this.microVibration = Math.max(this.microVibration, THREE.MathUtils.clamp(intensity, 0, 1) * 0.022);
  }

  snapToTarget(playerPos: THREE.Vector3): void {
    this.smoothedPivot.set(playerPos.x, playerPos.y + 1.48, playerPos.z);
    this.currentDistance = this.targetDistance;
    this.fallPullout = 0;
    this.landImpulseY = 0;
    this.currentFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.computeDesiredCameraPosition(this.smoothedPivot, this.currentDistance, this.currentCamPos);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.smoothedPivot);
  }

  updateTitleShowcase(dt: number, playerPos: THREE.Vector3): void {
    this.titleOrbitAngle += dt * 0.14;
    const focus = new THREE.Vector3(playerPos.x, playerPos.y + 1.65, playerPos.z - 2.0);
    const radius = 5.6;
    const angle = Math.PI * 0.15 + Math.sin(this.titleOrbitAngle) * 0.22;
    this.camera.position.set(
      playerPos.x + Math.sin(angle) * radius,
      playerPos.y + 2.45,
      playerPos.z + Math.cos(angle) * radius,
    );
    this.camera.lookAt(focus);
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    state: MovementState,
    mouseLookX: number,
    mouseLookY: number,
    orbitYawInput: number,
    orbitPitchInput: number,
    zoomDelta: number,
    onDistanceChanged?: (dist: number) => void,
  ): void {
    const signX = this.invertX ? -1 : 1;
    const signY = this.invertY ? -1 : 1;

    // 1. Optional mouse orbit
    const mouseSpeed = 0.0028 * this.sensitivity;
    this.yaw -= mouseLookX * mouseSpeed * signX;
    this.pitch += mouseLookY * mouseSpeed * signY;

    // 2. Smooth keyboard (Arrow keys) & controller (Right stick) orbit
    const stickSpeed = 2.15 * this.sensitivity;
    this.yaw -= orbitYawInput * stickSpeed * dt * signX;
    this.pitch += orbitPitchInput * (stickSpeed * 0.78) * dt * signY;

    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.58, 1.12);

    // 3. Scroll-wheel distance adjustment
    if (Math.abs(zoomDelta) > 0.001) {
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + zoomDelta, 2.8, 8.0);
      onDistanceChanged?.(Math.round(this.targetDistance * 20) / 20);
    }

    // 4. Subtle dynamic framing: widen slightly during major falls, subtle swing lead
    const isMajorFall = state === 'FALLING' || playerVel.y < -11.0;
    const targetFallPull = isMajorFall ? 1.55 : state === 'SWINGING' ? 0.55 : 0;
    this.fallPullout = THREE.MathUtils.lerp(this.fallPullout, targetFallPull, 1 - Math.exp(-3.5 * dt));

    const targetFov = isMajorFall ? 68 : state === 'SPRINTING' ? 63 : state === 'SWINGING' ? 62 : this.baseFov;
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, 1 - Math.exp(-4.5 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Decay subtle landing dip
    this.landImpulseY = THREE.MathUtils.lerp(this.landImpulseY, 0, 1 - Math.exp(-9.5 * dt));

    // 5. Follow pivot with user-configurable smoothing + subtle swing velocity lead & fall look-ahead
    const pivotYOffset =
      state === 'HANGING' || state === 'SWINGING' || state === 'CATCHING' || state === 'LEDGE_HANG'
        ? 1.58
        : state === 'MANTLING'
          ? 1.48
          : 1.46;
    const fallLookAheadY = isMajorFall
      ? THREE.MathUtils.clamp((playerVel.y + 9.0) * 0.045, -0.42, 0)
      : 0;
    const leadScale = state === 'SWINGING' ? 0.085 : state === 'MANTLING' ? 0.01 : 0.025;
    this.pivotPos.set(
      playerPos.x + THREE.MathUtils.clamp(playerVel.x * leadScale, -0.55, 0.55),
      playerPos.y + pivotYOffset + fallLookAheadY - this.landImpulseY,
      playerPos.z + THREE.MathUtils.clamp(playerVel.z * leadScale, -0.55, 0.55),
    );

    // Higher smoothing value = smoother / slightly softer follow; lower = tighter
    const followRateXZ = THREE.MathUtils.lerp(22, 9.5, this.smoothing);
    const followRateY = isMajorFall ? 14 : THREE.MathUtils.lerp(18, 8.0, this.smoothing);
    this.smoothedPivot.x = THREE.MathUtils.lerp(
      this.smoothedPivot.x,
      this.pivotPos.x,
      1 - Math.exp(-followRateXZ * dt),
    );
    this.smoothedPivot.z = THREE.MathUtils.lerp(
      this.smoothedPivot.z,
      this.pivotPos.z,
      1 - Math.exp(-followRateXZ * dt),
    );
    this.smoothedPivot.y = THREE.MathUtils.lerp(
      this.smoothedPivot.y,
      this.pivotPos.y,
      1 - Math.exp(-followRateY * dt),
    );

    const desiredDist = this.targetDistance + this.fallPullout;
    this.computeDesiredCameraPosition(this.smoothedPivot, desiredDist, this.desiredCamPos);

    // 6. Multi-ray collision avoidance (prevents clipping through walls and overhead structures)
    this.rayDir.subVectors(this.desiredCamPos, this.smoothedPivot);
    const idealDist = this.rayDir.length();
    let safeDist = desiredDist;

    if (idealDist > 0.01) {
      const centerHit = this.physics.raycast(this.smoothedPivot, this.rayDir, idealDist + 0.3, true);
      if (centerHit) {
        safeDist = Math.min(safeDist, Math.max(1.25, centerHit.distance - 0.36));
      }

      // Secondary upper offset ray to avoid clipping into overhead beams when hanging/swinging
      this.rayOffsetOrigin.set(this.smoothedPivot.x, this.smoothedPivot.y + 0.28, this.smoothedPivot.z);
      const upperHit = this.physics.raycast(this.rayOffsetOrigin, this.rayDir, idealDist + 0.25, true);
      if (upperHit) {
        safeDist = Math.min(safeDist, Math.max(1.25, upperHit.distance - 0.34));
      }
    }

    // Pull in smoothly on wall/beam collision (no jarring single-frame jolts), ease out smoothly when clear
    const distRate = safeDist < this.currentDistance ? 18 : 6.0;
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      safeDist,
      1 - Math.exp(-distRate * dt),
    );

    this.computeDesiredCameraPosition(this.smoothedPivot, this.currentDistance, this.currentCamPos);

    // Keep camera above ground floor
    if (this.currentCamPos.y < 0.35) {
      this.currentCamPos.y = 0.35;
    }

    // Apply subtle environmental structural micro-vibration (never disorienting)
    if (this.microVibration > 0.0005) {
      this.vibrationPhase += dt * 48.0;
      this.currentCamPos.x += Math.sin(this.vibrationPhase) * this.microVibration;
      this.currentCamPos.y += Math.cos(this.vibrationPhase * 1.3) * this.microVibration * 0.7;
      this.microVibration *= Math.exp(-3.6 * dt);
    } else {
      this.microVibration = 0;
    }

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.smoothedPivot);
  }

  private computeDesiredCameraPosition(
    pivot: THREE.Vector3,
    distance: number,
    out: THREE.Vector3,
  ): void {
    const horiz = Math.cos(this.pitch) * distance;
    const vert = Math.sin(this.pitch) * distance;
    out.set(
      pivot.x + Math.sin(this.yaw) * horiz,
      pivot.y + vert + 0.26,
      pivot.z + Math.cos(this.yaw) * horiz,
    );
  }
}
