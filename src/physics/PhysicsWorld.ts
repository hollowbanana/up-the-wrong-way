import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SurfaceType } from '../types';

export interface ColliderMetadata {
  surface: SurfaceType;
  climbable: boolean;
  label?: string;
}

export interface PhysicsRaycastHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  metadata: ColliderMetadata;
}

export class PhysicsWorld {
  public world!: RAPIER.World;
  public readonly fixedTimeStep = 1 / 60;
  private accumulator = 0;

  private readonly colliderMeta = new Map<number, ColliderMetadata>();
  private playerColliderHandle: number | null = null;

  async init(): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
  }

  registerPlayerCollider(collider: RAPIER.Collider): void {
    this.playerColliderHandle = collider.handle;
  }

  createStaticBox(
    center: { x: number; y: number; z: number },
    halfExtents: { x: number; y: number; z: number },
    metadata: ColliderMetadata,
    rotationEuler?: { x: number; y: number; z: number },
  ): RAPIER.Collider {
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z);
    if (rotationEuler) {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rotationEuler.x, rotationEuler.y, rotationEuler.z),
      );
      rbDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const rb = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    const col = this.world.createCollider(colDesc, rb);
    this.colliderMeta.set(col.handle, metadata);
    return col;
  }

  createKinematicBox(
    center: { x: number; y: number; z: number },
    halfExtents: { x: number; y: number; z: number },
    metadata: ColliderMetadata,
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      center.x,
      center.y,
      center.z,
    );
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    const collider = this.world.createCollider(colDesc, body);
    this.colliderMeta.set(collider.handle, metadata);
    return { body, collider };
  }

  createPlayerControllerBody(spawn: { x: number; y: number; z: number }): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
    controller: RAPIER.KinematicCharacterController;
  } {
    // Capsule total height = 2 * 0.56 + 2 * 0.32 = 1.76m; center at y + 0.88m
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawn.x,
      spawn.y + 0.88,
      spawn.z,
    );
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(0.56, 0.32);
    const collider = this.world.createCollider(colDesc, body);
    this.registerPlayerCollider(collider);

    const controller = this.world.createCharacterController(0.04);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((52 * Math.PI) / 180);
    controller.enableAutostep(0.32, 0.24, true);
    controller.enableSnapToGround(0.28);
    controller.setApplyImpulsesToDynamicBodies(true);

    return { body, collider, controller };
  }

  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    ignorePlayer = true,
  ): PhysicsRaycastHit | null {
    const dir = direction.clone().normalize();
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z },
    );

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      ignorePlayer && this.playerColliderHandle !== null
        ? this.world.getCollider(this.playerColliderHandle) ?? undefined
        : undefined,
    );

    if (!hit) return null;

    const pt = ray.pointAt(hit.timeOfImpact);
    const meta = this.colliderMeta.get(hit.collider.handle) ?? {
      surface: 'concrete' as SurfaceType,
      climbable: true,
    };

    return {
      point: new THREE.Vector3(pt.x, pt.y, pt.z),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      distance: hit.timeOfImpact,
      metadata: meta,
    };
  }

  getMetadata(colliderHandle: number): ColliderMetadata {
    return (
      this.colliderMeta.get(colliderHandle) ?? {
        surface: 'concrete',
        climbable: true,
      }
    );
  }

  stepAccumulated(dt: number, onFixedStep: (fixedDt: number) => void): void {
    this.accumulator = Math.min(this.accumulator + dt, 0.15);
    while (this.accumulator >= this.fixedTimeStep) {
      onFixedStep(this.fixedTimeStep);
      this.world.step();
      this.accumulator -= this.fixedTimeStep;
    }
  }

  stepOnce(onFixedStep: (fixedDt: number) => void): void {
    onFixedStep(this.fixedTimeStep);
    this.world.step();
  }

  dispose(): void {
    this.colliderMeta.clear();
    this.world?.free();
  }
}
