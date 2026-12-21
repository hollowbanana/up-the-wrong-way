import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { CatchKind, SurfaceType } from '../types';

export interface ColliderMetadata {
  surface: SurfaceType;
  climbable: boolean;
  narrow?: boolean;
  label?: string;
  catchKind?: CatchKind;
  movingPlatformId?: string;
  unstableId?: string;
}

export interface PhysicsRaycastHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  colliderHandle: number;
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
    rotationEuler?: { x: number; y: number; z: number },
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      center.x,
      center.y,
      center.z,
    );
    if (rotationEuler) {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rotationEuler.x, rotationEuler.y, rotationEuler.z),
      );
      rbDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    const collider = this.world.createCollider(colDesc, body);
    this.colliderMeta.set(collider.handle, metadata);
    return { body, collider };
  }

  createDynamicBox(
    center: { x: number; y: number; z: number },
    halfExtents: { x: number; y: number; z: number },
    metadata: ColliderMetadata,
    options?: {
      density?: number;
      friction?: number;
      restitution?: number;
      linearDamping?: number;
      angularDamping?: number;
    },
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(center.x, center.y, center.z)
      .setLinearDamping(options?.linearDamping ?? 2.2)
      .setAngularDamping(options?.angularDamping ?? 2.8);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setDensity(options?.density ?? 0.55)
      .setFriction(options?.friction ?? 0.78)
      .setRestitution(options?.restitution ?? 0.08);
    const collider = this.world.createCollider(colDesc, body);
    this.colliderMeta.set(collider.handle, metadata);
    return { body, collider };
  }

  createPlayerControllerBody(spawn: { x: number; y: number; z: number }): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
    controller: RAPIER.KinematicCharacterController;
  } {
    // Capsule total height = 2 * 0.56 + 2 * 0.30 = 1.72m; center at y + 0.86m
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawn.x,
      spawn.y + 0.86,
      spawn.z,
    );
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(0.56, 0.30);
    const collider = this.world.createCollider(colDesc, body);
    this.registerPlayerCollider(collider);

    const controller = this.world.createCharacterController(0.035);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle((46 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((50 * Math.PI) / 180);
    controller.enableAutostep(0.30, 0.22, true);
    controller.enableSnapToGround(0.24);
    controller.setApplyImpulsesToDynamicBodies(true);

    return { body, collider, controller };
  }

  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    ignorePlayer = true,
    excludeColliderHandle?: number,
  ): PhysicsRaycastHit | null {
    const len = direction.length();
    if (len < 1e-6) return null;
    const inv = 1 / len;
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: direction.x * inv, y: direction.y * inv, z: direction.z * inv },
    );

    const filterPredicate = (col: RAPIER.Collider): boolean => {
      if (ignorePlayer && this.playerColliderHandle !== null && col.handle === this.playerColliderHandle) {
        return false;
      }
      if (excludeColliderHandle !== undefined && col.handle === excludeColliderHandle) {
        return false;
      }
      return true;
    };

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      filterPredicate,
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
      colliderHandle: hit.collider.handle,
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
