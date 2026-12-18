import * as THREE from 'three';
import type { GameEventBus } from '../events';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { WorldManager } from '../world/WorldManager';
import type { SurfaceType } from '../types';

export class EnvironmentInteractionSystem {
  public currentSurface: SurfaceType = 'concrete';
  public nearBeacon = false;

  private readonly physics: PhysicsWorld;
  private readonly world: WorldManager;
  private readonly events: GameEventBus;

  private readonly downDir = new THREE.Vector3(0, -1, 0);
  private readonly probeOrigin = new THREE.Vector3();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempEuler = new THREE.Euler();
  private bannerTimer = 0;

  constructor(physics: PhysicsWorld, world: WorldManager, events: GameEventBus) {
    this.physics = physics;
    this.world = world;
    this.events = events;
  }

  update(dt: number, playerPos: THREE.Vector3, interactPressed: boolean): void {
    // 1. Detect ground surface material under feet
    this.probeOrigin.set(playerPos.x, playerPos.y + 0.35, playerPos.z);
    const hit = this.physics.raycast(this.probeOrigin, this.downDir, 0.75, true);
    if (hit) {
      this.currentSurface = hit.metadata.surface;
    }

    // 2. Update interactive tilting rusted beams based on player leverage
    for (const beam of this.world.tiltingBeams) {
      const dx = playerPos.x - beam.pivot.x;
      const dy = playerPos.y - beam.pivot.y;
      const dz = playerPos.z - beam.pivot.z;

      let torque = -beam.currentAngle * 7.5; // Restoring spring
      if (Math.abs(dx) < beam.halfLength && Math.abs(dz) < 0.85 && dy > -0.2 && dy < 1.2) {
        torque += -(dx / beam.halfLength) * 5.2;
      }

      beam.angularVelocity += torque * dt;
      beam.angularVelocity *= Math.exp(-3.6 * dt);
      beam.currentAngle = THREE.MathUtils.clamp(
        beam.currentAngle + beam.angularVelocity * dt,
        -0.32,
        0.32,
      );

      beam.mesh.rotation.z = beam.currentAngle;
      this.tempEuler.set(0, 0, beam.currentAngle);
      this.tempQuat.setFromEuler(this.tempEuler);
      beam.body.setNextKinematicRotation({
        x: this.tempQuat.x,
        y: this.tempQuat.y,
        z: this.tempQuat.z,
        w: this.tempQuat.w,
      });
    }

    // 3. Check proximity to Sector 01 vantage beacon
    const distToBeacon = playerPos.distanceTo(this.world.beaconPos);
    this.nearBeacon = distToBeacon < 2.2;
    if (this.nearBeacon && interactPressed) {
      this.events.emit('status:banner', 'SECTOR 01 BEACON INSPECTED — ALTITUDE 6.0m VERIFIED');
      this.bannerTimer = 3.0;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.events.emit('status:banner', null);
      }
    }
  }

  getSurfaceFrictionMultiplier(): number {
    switch (this.currentSurface) {
      case 'rusted_steel':
        return 0.78;
      case 'hazard':
        return 0.88;
      case 'wood':
        return 0.94;
      default:
        return 1.0;
    }
  }
}
