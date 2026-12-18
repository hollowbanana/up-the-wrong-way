import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CharacterAnimState, HandGripState } from '../types';

interface JianRigJoints {
  hips?: THREE.Object3D;
  spine?: THREE.Object3D;
  chest?: THREE.Object3D;
  neck?: THREE.Object3D;
  head?: THREE.Object3D;
  shoulder_L?: THREE.Object3D;
  upperArm_L?: THREE.Object3D;
  forearm_L?: THREE.Object3D;
  hand_L?: THREE.Object3D;
  shoulder_R?: THREE.Object3D;
  upperArm_R?: THREE.Object3D;
  forearm_R?: THREE.Object3D;
  hand_R?: THREE.Object3D;
  hip_L?: THREE.Object3D;
  thigh_L?: THREE.Object3D;
  shin_L?: THREE.Object3D;
  foot_L?: THREE.Object3D;
  hip_R?: THREE.Object3D;
  thigh_R?: THREE.Object3D;
  shin_R?: THREE.Object3D;
  foot_R?: THREE.Object3D;
  backpack?: THREE.Object3D;
}

export class CharacterAnimator {
  public readonly root = new THREE.Group();
  public currentState: CharacterAnimState = 'idle';

  private readonly loader = new GLTFLoader();
  private modelRoot: THREE.Object3D | null = null;
  private readonly joints: JianRigJoints = {};
  private readonly contactShadow: THREE.Mesh;

  private phase = 0;
  private elapsed = 0;
  private baseHipsY = 0.94;

  constructor() {
    this.root.name = 'JianLoca_CharacterRoot';

    // Grounded contact-shadow blob decal
    const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      uniforms: { uOpacity: { value: 0.45 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float alpha = (1.0 - smoothstep(0.15, 1.0, d)) * uOpacity;
          gl_FragColor = vec4(0.03, 0.04, 0.06, alpha);
        }
      `,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.02;
    this.root.add(this.contactShadow);
  }

  async load(): Promise<void> {
    const gltf = await this.loader.loadAsync('assets/models/jian_loca.glb');
    this.modelRoot = gltf.scene;

    // Normalize grounding so minY = 0 exactly
    const box = new THREE.Box3().setFromObject(this.modelRoot);
    if (Number.isFinite(box.min.y)) {
      this.modelRoot.position.y -= box.min.y;
    }

    const jointNames: Array<keyof JianRigJoints> = [
      'hips',
      'spine',
      'chest',
      'neck',
      'head',
      'shoulder_L',
      'upperArm_L',
      'forearm_L',
      'hand_L',
      'shoulder_R',
      'upperArm_R',
      'forearm_R',
      'hand_R',
      'hip_L',
      'thigh_L',
      'shin_L',
      'foot_L',
      'hip_R',
      'thigh_R',
      'shin_R',
      'foot_R',
      'backpack',
    ];

    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      if ((jointNames as string[]).includes(obj.name)) {
        this.joints[obj.name as keyof JianRigJoints] = obj;
      }
    });

    if (this.joints.hips) {
      this.baseHipsY = this.joints.hips.position.y;
    }

    this.root.add(this.modelRoot);
  }

  update(
    dt: number,
    horizSpeed: number,
    velY: number,
    grounded: boolean,
    sprinting: boolean,
    bracing: boolean,
    dazed: boolean,
    recovering: boolean,
    frustration: number,
    leftGrip: HandGripState,
    rightGrip: HandGripState,
  ): CharacterAnimState {
    this.elapsed += dt;

    // Determine high-level state
    if (dazed) {
      this.currentState = 'dazed';
    } else if (recovering) {
      this.currentState = 'recover';
    } else if (leftGrip.gripping || rightGrip.gripping) {
      this.currentState = 'climb_grip';
    } else if (!grounded) {
      this.currentState = velY > 0.6 ? 'jump' : 'fall';
    } else if (bracing) {
      this.currentState = 'brace';
    } else if (horizSpeed > 0.25) {
      this.currentState = sprinting ? 'sprint' : 'walk';
    } else {
      this.currentState = 'idle';
    }

    // Contact shadow fades when airborne
    const shadowMat = this.contactShadow.material as THREE.ShaderMaterial;
    shadowMat.uniforms.uOpacity.value = grounded ? 0.45 : 0.14;

    const j = this.joints;
    if (!j.hips) return this.currentState;

    const blend = 1 - Math.exp(-12 * dt);
    const lerpRot = (obj: THREE.Object3D | undefined, rx: number, ry: number, rz: number) => {
      if (!obj) return;
      obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, rx, blend);
      obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ry, blend);
      obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, rz, blend);
    };

    // Advance stride phase proportional to horizontal speed
    const strideFreq = sprinting ? 10.5 : 7.4;
    if (this.currentState === 'walk' || this.currentState === 'sprint') {
      this.phase += dt * strideFreq * Math.min(1.4, horizSpeed / 3.8);
    }

    const frustRatio = frustration / 100;
    let hipsOffsetY = 0;

    if (this.currentState === 'idle') {
      const breath = Math.sin(this.elapsed * 2.2);
      hipsOffsetY = breath * 0.012;
      lerpRot(j.spine, 0.03 + frustRatio * 0.06, 0, 0);
      lerpRot(j.chest, breath * 0.02, 0, 0);
      // Occasional subtle look-up at THE STACK
      lerpRot(j.head, -0.14 + Math.sin(this.elapsed * 0.7) * 0.06, Math.sin(this.elapsed * 0.5) * 0.12, 0);
      lerpRot(j.thigh_L, 0, 0, 0.03);
      lerpRot(j.shin_L, 0.04, 0, 0);
      lerpRot(j.thigh_R, 0, 0, -0.03);
      lerpRot(j.shin_R, 0.04, 0, 0);
      lerpRot(j.upperArm_L, 0.06, 0, 0.1);
      lerpRot(j.forearm_L, -0.22, 0, 0);
      lerpRot(j.upperArm_R, 0.06, 0, -0.1);
      lerpRot(j.forearm_R, -0.22, 0, 0);
    } else if (this.currentState === 'walk' || this.currentState === 'sprint') {
      const amp = sprinting ? 0.78 : 0.52;
      const s = Math.sin(this.phase);
      const c = Math.cos(this.phase);
      hipsOffsetY = Math.abs(c) * (sprinting ? 0.055 : 0.032) - 0.02;

      lerpRot(j.spine, sprinting ? 0.22 : 0.1, s * 0.06, 0);
      lerpRot(j.chest, 0.04, -s * 0.08, 0);
      lerpRot(j.head, -0.08, 0, 0);

      lerpRot(j.thigh_L, s * amp, 0, 0.02);
      lerpRot(j.shin_L, Math.max(0, -s) * amp * 1.15 + 0.08, 0, 0);
      lerpRot(j.thigh_R, -s * amp, 0, -0.02);
      lerpRot(j.shin_R, Math.max(0, s) * amp * 1.15 + 0.08, 0, 0);

      lerpRot(j.upperArm_L, -s * amp * 0.85, 0, 0.12);
      lerpRot(j.forearm_L, -0.35 - Math.max(0, s) * 0.4, 0, 0);
      lerpRot(j.upperArm_R, s * amp * 0.85, 0, -0.12);
      lerpRot(j.forearm_R, -0.35 - Math.max(0, -s) * 0.4, 0, 0);
    } else if (this.currentState === 'jump' || this.currentState === 'fall') {
      const falling = this.currentState === 'fall';
      hipsOffsetY = falling ? 0.04 : 0.06;
      lerpRot(j.spine, falling ? 0.14 : -0.05, 0, 0);
      lerpRot(j.head, falling ? 0.22 : -0.18, 0, 0);
      lerpRot(j.thigh_L, falling ? -0.32 : -0.55, 0, 0.08);
      lerpRot(j.shin_L, falling ? 0.55 : 0.82, 0, 0);
      lerpRot(j.thigh_R, falling ? -0.18 : -0.25, 0, -0.08);
      lerpRot(j.shin_R, falling ? 0.35 : 0.45, 0, 0);
      // Arms flail slightly while falling
      const flail = falling ? Math.sin(this.elapsed * 11) * 0.18 : 0;
      lerpRot(j.upperArm_L, -1.05 + flail, 0, 0.45);
      lerpRot(j.forearm_L, -0.35, 0, 0);
      lerpRot(j.upperArm_R, -1.05 - flail, 0, -0.45);
      lerpRot(j.forearm_R, -0.35, 0, 0);
    } else if (this.currentState === 'brace') {
      // Wide low panic-brace stance
      hipsOffsetY = -0.14;
      lerpRot(j.spine, 0.28, 0, 0);
      lerpRot(j.head, -0.22, 0, 0);
      lerpRot(j.thigh_L, -0.42, 0, 0.22);
      lerpRot(j.shin_L, 0.68, 0, 0);
      lerpRot(j.thigh_R, -0.42, 0, -0.22);
      lerpRot(j.shin_R, 0.68, 0, 0);
      lerpRot(j.upperArm_L, -0.45, 0, 0.52);
      lerpRot(j.forearm_L, -0.85, 0, 0);
      lerpRot(j.upperArm_R, -0.45, 0, -0.52);
      lerpRot(j.forearm_R, -0.85, 0, 0);
    } else if (this.currentState === 'dazed') {
      // Comedic hunched daze: shaking head, adjusting glasses posture
      hipsOffsetY = -0.22;
      const wobble = Math.sin(this.elapsed * 6.5);
      lerpRot(j.spine, 0.42, 0, wobble * 0.08);
      lerpRot(j.head, 0.28, wobble * 0.32, 0);
      lerpRot(j.thigh_L, -0.55, 0, 0.18);
      lerpRot(j.shin_L, 0.85, 0, 0);
      lerpRot(j.thigh_R, -0.55, 0, -0.18);
      lerpRot(j.shin_R, 0.85, 0, 0);
      lerpRot(j.upperArm_L, -1.15, 0.35, 0.2);
      lerpRot(j.forearm_L, -1.25, 0, 0);
      lerpRot(j.upperArm_R, -0.35, 0, -0.35);
      lerpRot(j.forearm_R, -0.55, 0, 0);
    } else if (this.currentState === 'recover') {
      // Dusting off and standing tall, looking up
      hipsOffsetY = -0.04;
      lerpRot(j.spine, -0.05, 0, 0);
      lerpRot(j.head, -0.28, 0, 0);
      lerpRot(j.thigh_L, -0.08, 0, 0.05);
      lerpRot(j.shin_L, 0.12, 0, 0);
      lerpRot(j.thigh_R, -0.08, 0, -0.05);
      lerpRot(j.shin_R, 0.12, 0, 0);
      lerpRot(j.upperArm_L, -0.25, 0, 0.25);
      lerpRot(j.forearm_L, -0.65, 0, 0);
      lerpRot(j.upperArm_R, -0.25, 0, -0.25);
      lerpRot(j.forearm_R, -0.65, 0, 0);
    } else if (this.currentState === 'climb_grip') {
      hipsOffsetY = -0.04;
      lerpRot(j.spine, 0.14, 0, 0);
      lerpRot(j.head, -0.3, 0, 0);
      lerpRot(j.thigh_L, -0.28, 0, 0.12);
      lerpRot(j.shin_L, 0.45, 0, 0);
      lerpRot(j.thigh_R, -0.18, 0, -0.12);
      lerpRot(j.shin_R, 0.32, 0, 0);
    }

    // Procedural hand placement override when left or right grip is engaged
    if (leftGrip.gripping) {
      lerpRot(j.upperArm_L, -2.15, 0.18, 0.22);
      lerpRot(j.forearm_L, -0.45, 0, 0);
    }
    if (rightGrip.gripping) {
      lerpRot(j.upperArm_R, -2.15, -0.18, -0.22);
      lerpRot(j.forearm_R, -0.45, 0, 0);
    }

    // Apply vertical hips bounce
    j.hips.position.y = THREE.MathUtils.lerp(j.hips.position.y, this.baseHipsY + hipsOffsetY, blend);

    // Subtle backpack lag/bob
    if (j.backpack) {
      const targetBpRot = -0.04 - Math.min(0.14, horizSpeed * 0.02);
      j.backpack.rotation.x = THREE.MathUtils.lerp(j.backpack.rotation.x, targetBpRot, blend);
    }

    return this.currentState;
  }
}
