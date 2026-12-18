import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CameraSettings } from '../types';

export class ThirdPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly physics: PhysicsWorld;

  private yaw = 0; // Camera behind player (+Z), looking forward (-Z) toward THE STACK climb structures
  private pitch = 0.24;
  private targetDistance = 4.6;
  private currentDistance = 4.6;
  private sensitivity = 1.0;

  private readonly pivotPos = new THREE.Vector3(0, 1.45, 0);
  private readonly smoothedPivot = new THREE.Vector3(0, 1.45, 0);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly currentCamPos = new THREE.Vector3(0, 2.8, 5.2);
  private readonly rayDir = new THREE.Vector3();

  private titleOrbitAngle = 0;

  constructor(camera: THREE.PerspectiveCamera, physics: PhysicsWorld) {
    this.camera = camera;
    this.physics = physics;
  }

  applySettings(settings: CameraSettings): void {
    this.sensitivity = settings.sensitivity;
    this.targetDistance = THREE.MathUtils.clamp(settings.distance, 2.5, 7.5);
  }

  getYaw(): number {
    return this.yaw;
  }

  getForwardXZ(out = new THREE.Vector3()): THREE.Vector3 {
    // Camera looks from (sin(yaw), cos(yaw)) toward pivot, so forward is (-sin(yaw), -cos(yaw))
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  getRightXZ(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  snapToTarget(playerPos: THREE.Vector3): void {
    this.smoothedPivot.set(playerPos.x, playerPos.y + 1.45, playerPos.z);
    this.currentDistance = this.targetDistance;
    this.computeDesiredCameraPosition(this.smoothedPivot, this.currentDistance, this.currentCamPos);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.smoothedPivot);
  }

  updateTitleShowcase(dt: number, playerPos: THREE.Vector3): void {
    this.titleOrbitAngle += dt * 0.14;
    const focus = new THREE.Vector3(playerPos.x, playerPos.y + 1.65, playerPos.z - 1.2);
    const radius = 5.4;
    const angle = Math.PI * 0.16 + Math.sin(this.titleOrbitAngle) * 0.24;
    this.camera.position.set(
      playerPos.x + Math.sin(angle) * radius,
      playerPos.y + 2.35,
      playerPos.z + Math.cos(angle) * radius,
    );
    this.camera.lookAt(focus);
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerVelY: number,
    lookDeltaX: number,
    lookDeltaY: number,
    zoomDelta: number,
    onDistanceChanged?: (dist: number) => void,
  ): void {
    // Smooth mouse-controlled rotation with adjustable sensitivity
    const rotSpeed = 0.0028 * this.sensitivity;
    this.yaw -= lookDeltaX * rotSpeed;
    this.pitch = THREE.MathUtils.clamp(this.pitch + lookDeltaY * rotSpeed, -0.58, 1.18);

    // Distance adjustment via mouse wheel
    if (Math.abs(zoomDelta) > 0.001) {
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + zoomDelta, 2.5, 7.5);
      onDistanceChanged?.(this.targetDistance);
    }

    // Stable follow pivot: faster XZ follow, steady Y damping during jumps/falls (no shake)
    this.pivotPos.set(playerPos.x, playerPos.y + 1.42, playerPos.z);
    const xzLerp = 1 - Math.exp(-14 * dt);
    const yDamp = playerVelY < -6 ? 12 : 9.5;
    const yLerp = 1 - Math.exp(-yDamp * dt);

    this.smoothedPivot.x = THREE.MathUtils.lerp(this.smoothedPivot.x, this.pivotPos.x, xzLerp);
    this.smoothedPivot.z = THREE.MathUtils.lerp(this.smoothedPivot.z, this.pivotPos.z, xzLerp);
    this.smoothedPivot.y = THREE.MathUtils.lerp(this.smoothedPivot.y, this.pivotPos.y, yLerp);

    // Compute unobstructed ideal camera position
    this.computeDesiredCameraPosition(this.smoothedPivot, this.targetDistance, this.desiredCamPos);

    // Camera collision raycast from pivot to desired camera position to preserve visibility in confined spaces
    this.rayDir.subVectors(this.desiredCamPos, this.smoothedPivot);
    const idealDist = this.rayDir.length();
    let safeDist = this.targetDistance;

    if (idealDist > 0.01) {
      const hit = this.physics.raycast(this.smoothedPivot, this.rayDir, idealDist + 0.25, true);
      if (hit) {
        safeDist = Math.max(1.15, hit.distance - 0.32);
      }
    }

    // Pull in immediately on wall collision, ease out smoothly when space opens up
    const distRate = safeDist < this.currentDistance ? 24 : 7.5;
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      safeDist,
      1 - Math.exp(-distRate * dt),
    );

    this.computeDesiredCameraPosition(this.smoothedPivot, this.currentDistance, this.currentCamPos);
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
      pivot.y + vert + 0.25,
      pivot.z + Math.cos(this.yaw) * horiz,
    );
  }
}
