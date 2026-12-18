import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { MovementState } from '../types';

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

export interface CharacterAnimInput {
  state: MovementState;
  horizSpeed: number;
  velY: number;
  grounded: boolean;
  leanForward: number;
  leanSide: number;
  weightShiftForward: number;
  weightShiftSide: number;
  swingAngle: number;
  swingAngularVel: number;
  nearCatchable: boolean;
  narrowSurface: boolean;
  landingImpact: number;
  slipDir: number;
  stateTimer: number;
}

export class CharacterAnimator {
  public readonly root = new THREE.Group();
  public currentState: MovementState = 'IDLE';

  private readonly loader = new GLTFLoader();
  private modelRoot: THREE.Object3D | null = null;
  private readonly joints: JianRigJoints = {};
  private readonly contactShadow: THREE.Mesh;

  private phase = 0;
  private elapsed = 0;
  private baseHipsY = 0.94;
  private smoothedSwingPitch = 0;
  private smoothedSwingLag = 0;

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
    // Preserve Jian Loca's existing character model intact
    const gltf = await this.loader.loadAsync('assets/models/jian_loca.glb');
    this.modelRoot = gltf.scene;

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

  update(dt: number, input: CharacterAnimInput): void {
    this.elapsed += dt;
    this.currentState = input.state;

    // Contact shadow fades smoothly when airborne or hanging
    const shadowMat = this.contactShadow.material as THREE.ShaderMaterial;
    shadowMat.uniforms.uOpacity.value = input.grounded ? 0.45 : 0.1;

    const j = this.joints;
    if (!j.hips) return;

    const blend = 1 - Math.exp(-13 * dt);
    const fastBlend = 1 - Math.exp(-18 * dt);
    const lerpRot = (obj: THREE.Object3D | undefined, rx: number, ry: number, rz: number, b = blend) => {
      if (!obj) return;
      obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, rx, b);
      obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ry, b);
      obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, rz, b);
    };

    // Secondary swing inertia for realistic hanging/swinging legs
    const targetSwingPitch =
      input.state === 'HANGING' || input.state === 'SWINGING' || input.state === 'CATCHING'
        ? THREE.MathUtils.clamp(input.swingAngle * 0.72, -0.95, 0.95)
        : 0;
    this.smoothedSwingPitch = THREE.MathUtils.lerp(this.smoothedSwingPitch, targetSwingPitch, fastBlend);

    const targetSwingLag =
      input.state === 'SWINGING' || input.state === 'CATCHING'
        ? THREE.MathUtils.clamp(-input.swingAngularVel * 0.18 + input.weightShiftForward * 0.35, -0.65, 0.65)
        : 0;
    this.smoothedSwingLag = THREE.MathUtils.lerp(this.smoothedSwingLag, targetSwingLag, blend);

    // Stride cadence proportional to ground speed
    if (input.state === 'WALKING' || input.state === 'RUNNING' || input.state === 'SPRINTING') {
      const freq = input.state === 'SPRINTING' ? 11.2 : input.state === 'RUNNING' ? 8.8 : 6.4;
      this.phase += dt * freq * Math.min(1.45, Math.max(0.4, input.horizSpeed / 3.6));
    }

    let hipsOffsetY = 0;
    let hipsPitch = 0;
    let hipsRoll = 0;

    switch (input.state) {
      case 'IDLE': {
        const breath = Math.sin(this.elapsed * 2.1);
        hipsOffsetY = breath * 0.012;
        lerpRot(j.spine, 0.03 + input.leanForward * 0.18, 0, input.leanSide * 0.12);
        lerpRot(j.chest, breath * 0.02, 0, 0);
        lerpRot(j.head, -0.1 + Math.sin(this.elapsed * 0.65) * 0.05, Math.sin(this.elapsed * 0.45) * 0.1, 0);
        lerpRot(j.thigh_L, 0, 0, 0.03);
        lerpRot(j.shin_L, 0.04, 0, 0);
        lerpRot(j.thigh_R, 0, 0, -0.03);
        lerpRot(j.shin_R, 0.04, 0, 0);
        // Subtle balance arms when standing on a narrow beam
        const armOut = input.narrowSurface ? 0.42 : 0.1;
        lerpRot(j.upperArm_L, 0.05, 0, armOut);
        lerpRot(j.forearm_L, -0.22, 0, 0);
        lerpRot(j.upperArm_R, 0.05, 0, -armOut);
        lerpRot(j.forearm_R, -0.22, 0, 0);
        break;
      }

      case 'WALKING':
      case 'RUNNING':
      case 'SPRINTING': {
        const isSprint = input.state === 'SPRINTING';
        const isRun = input.state === 'RUNNING';
        const amp = isSprint ? 0.82 : isRun ? 0.62 : 0.42;
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);
        hipsOffsetY = Math.abs(c) * (isSprint ? 0.06 : isRun ? 0.042 : 0.026) - 0.018;
        hipsRoll = THREE.MathUtils.clamp(-input.leanSide * 0.22, -0.22, 0.22);

        const fwdLean = (isSprint ? 0.24 : isRun ? 0.14 : 0.06) + input.leanForward * 0.18;
        lerpRot(j.spine, fwdLean, s * 0.06, -input.leanSide * 0.2);
        lerpRot(j.chest, 0.04, -s * 0.09, -input.leanSide * 0.1);
        lerpRot(j.head, -fwdLean * 0.45, 0, input.leanSide * 0.15);

        lerpRot(j.thigh_L, s * amp, 0, 0.02);
        lerpRot(j.shin_L, Math.max(0, -s) * amp * 1.15 + 0.08, 0, 0);
        lerpRot(j.thigh_R, -s * amp, 0, -0.02);
        lerpRot(j.shin_R, Math.max(0, s) * amp * 1.15 + 0.08, 0, 0);

        const balanceOut = input.narrowSurface ? 0.48 : 0.12;
        const armAmp = input.narrowSurface ? amp * 0.4 : amp * 0.88;
        lerpRot(j.upperArm_L, -s * armAmp, 0, balanceOut);
        lerpRot(j.forearm_L, -0.34 - Math.max(0, s) * 0.42, 0, 0);
        lerpRot(j.upperArm_R, s * armAmp, 0, -balanceOut);
        lerpRot(j.forearm_R, -0.34 - Math.max(0, -s) * 0.42, 0, 0);
        break;
      }

      case 'JUMPING':
      case 'RELEASING': {
        hipsOffsetY = 0.07;
        hipsPitch = -0.08;
        lerpRot(j.spine, -0.08 + input.leanForward * 0.15, 0, -input.leanSide * 0.14);
        lerpRot(j.chest, -0.06, 0, 0);
        lerpRot(j.head, -0.22, 0, 0);
        lerpRot(j.thigh_L, -0.52, 0, 0.06);
        lerpRot(j.shin_L, 0.78, 0, 0);
        lerpRot(j.thigh_R, -0.22, 0, -0.06);
        lerpRot(j.shin_R, 0.42, 0, 0);
        const reachUp = input.nearCatchable ? -2.25 : -1.35;
        lerpRot(j.upperArm_L, reachUp, 0, 0.28);
        lerpRot(j.forearm_L, -0.28, 0, 0);
        lerpRot(j.upperArm_R, reachUp, 0, -0.28);
        lerpRot(j.forearm_R, -0.28, 0, 0);
        break;
      }

      case 'AIRBORNE':
      case 'FALLING': {
        const isFalling = input.state === 'FALLING';
        hipsOffsetY = isFalling ? 0.04 : 0.05;
        hipsPitch = isFalling ? 0.14 : input.leanForward * 0.12;
        lerpRot(j.spine, isFalling ? 0.18 : 0.06, 0, -input.leanSide * 0.14);
        lerpRot(j.chest, isFalling ? 0.1 : 0.03, 0, 0);
        lerpRot(j.head, isFalling ? 0.24 : -0.14, 0, 0);
        lerpRot(j.thigh_L, isFalling ? -0.34 : -0.44, 0, 0.08);
        lerpRot(j.shin_L, isFalling ? 0.56 : 0.72, 0, 0);
        lerpRot(j.thigh_R, isFalling ? -0.18 : -0.26, 0, -0.08);
        lerpRot(j.shin_R, isFalling ? 0.36 : 0.46, 0, 0);

        if (input.nearCatchable) {
          // Controlled reaching posture when a catchable surface is within reach
          lerpRot(j.upperArm_L, -2.35, 0.1, 0.18, fastBlend);
          lerpRot(j.forearm_L, -0.22, 0, 0, fastBlend);
          lerpRot(j.upperArm_R, -2.35, -0.1, -0.18, fastBlend);
          lerpRot(j.forearm_R, -0.22, 0, 0, fastBlend);
        } else {
          const flail = isFalling ? Math.sin(this.elapsed * 12) * 0.22 : 0;
          lerpRot(j.upperArm_L, -1.05 + flail, 0, 0.48);
          lerpRot(j.forearm_L, -0.35, 0, 0);
          lerpRot(j.upperArm_R, -1.05 - flail, 0, -0.48);
          lerpRot(j.forearm_R, -0.35, 0, 0);
        }
        break;
      }

      case 'CATCHING':
      case 'HANGING':
      case 'SWINGING': {
        // Physical pendulum hanging & swinging body posture
        const isCatch = input.state === 'CATCHING';
        hipsOffsetY = isCatch ? 0.08 : 0.04;
        hipsPitch = this.smoothedSwingPitch * 0.85;
        hipsRoll = THREE.MathUtils.clamp(-input.weightShiftSide * 0.24, -0.28, 0.28);

        // Torso curls/arches with weight shift to visually pump the swing
        const torsoPump = input.weightShiftForward * 0.28;
        lerpRot(j.spine, 0.08 + torsoPump, 0, -input.weightShiftSide * 0.16, fastBlend);
        lerpRot(j.chest, -0.04 + torsoPump * 0.5, 0, 0, fastBlend);
        lerpRot(j.head, -0.34 - torsoPump * 0.4, 0, 0, fastBlend);

        // Arms extended overhead gripping the rail/ledge
        const armAngle = isCatch ? -2.95 : -2.82;
        lerpRot(j.upperArm_L, armAngle - this.smoothedSwingPitch * 0.4, 0.08, 0.14, fastBlend);
        lerpRot(j.forearm_L, -0.16, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, armAngle - this.smoothedSwingPitch * 0.4, -0.08, -0.14, fastBlend);
        lerpRot(j.forearm_R, -0.16, 0, 0, fastBlend);

        // Legs trail behind swing velocity + tuck on forward pump
        const legSwing = this.smoothedSwingLag * 0.95 - torsoPump * 0.85;
        const kneeBend = Math.max(0.18, 0.34 + Math.abs(this.smoothedSwingLag) * 0.65);
        lerpRot(j.thigh_L, legSwing - 0.06, 0, 0.05, fastBlend);
        lerpRot(j.shin_L, kneeBend, 0, 0, fastBlend);
        lerpRot(j.thigh_R, legSwing + 0.06, 0, -0.05, fastBlend);
        lerpRot(j.shin_R, kneeBend + 0.06, 0, 0, fastBlend);
        break;
      }

      case 'LANDING': {
        const impact = THREE.MathUtils.clamp(input.landingImpact, 0.2, 1.0);
        hipsOffsetY = -0.16 * impact;
        lerpRot(j.spine, 0.24 * impact + input.leanForward * 0.12, 0, -input.leanSide * 0.12, fastBlend);
        lerpRot(j.chest, 0.08 * impact, 0, 0, fastBlend);
        lerpRot(j.head, -0.12, 0, 0, fastBlend);
        lerpRot(j.thigh_L, -0.42 * impact, 0, 0.12, fastBlend);
        lerpRot(j.shin_L, 0.72 * impact, 0, 0, fastBlend);
        lerpRot(j.thigh_R, -0.38 * impact, 0, -0.12, fastBlend);
        lerpRot(j.shin_R, 0.68 * impact, 0, 0, fastBlend);
        lerpRot(j.upperArm_L, -0.25, 0, 0.42 * impact, fastBlend);
        lerpRot(j.forearm_L, -0.55, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, -0.25, 0, -0.42 * impact, fastBlend);
        lerpRot(j.forearm_R, -0.55, 0, 0, fastBlend);
        break;
      }

      case 'SLIPPING': {
        const wobble = Math.sin(this.elapsed * 16) * 0.18;
        hipsOffsetY = -0.08;
        hipsRoll = input.slipDir * 0.28 + wobble * 0.3;
        lerpRot(j.spine, 0.18, wobble * 0.2, input.slipDir * 0.24, fastBlend);
        lerpRot(j.head, 0.12, -input.slipDir * 0.2, -input.slipDir * 0.18, fastBlend);
        lerpRot(j.thigh_L, -0.26 + wobble, 0, 0.18, fastBlend);
        lerpRot(j.shin_L, 0.42, 0, 0, fastBlend);
        lerpRot(j.thigh_R, 0.14 - wobble, 0, -0.18, fastBlend);
        lerpRot(j.shin_R, 0.28, 0, 0, fastBlend);
        // Windmilling balance arms
        lerpRot(j.upperArm_L, -0.65 + wobble * 2.2, 0, 0.85, fastBlend);
        lerpRot(j.forearm_L, -0.3, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, -0.65 - wobble * 2.2, 0, -0.85, fastBlend);
        lerpRot(j.forearm_R, -0.3, 0, 0, fastBlend);
        break;
      }

      case 'RECOVERING': {
        // Two-beat physical recovery: brief daze hunch -> dusting off & adjusting glasses
        const phase2 = input.stateTimer < 0.55;
        if (!phase2) {
          hipsOffsetY = -0.2;
          const wobble = Math.sin(this.elapsed * 7.5);
          lerpRot(j.spine, 0.38, 0, wobble * 0.08);
          lerpRot(j.head, 0.24, wobble * 0.28, 0);
          lerpRot(j.thigh_L, -0.5, 0, 0.16);
          lerpRot(j.shin_L, 0.78, 0, 0);
          lerpRot(j.thigh_R, -0.5, 0, -0.16);
          lerpRot(j.shin_R, 0.78, 0, 0);
          lerpRot(j.upperArm_L, -1.1, 0.32, 0.2);
          lerpRot(j.forearm_L, -1.2, 0, 0);
          lerpRot(j.upperArm_R, -0.35, 0, -0.32);
          lerpRot(j.forearm_R, -0.55, 0, 0);
        } else {
          hipsOffsetY = -0.04;
          lerpRot(j.spine, -0.04, 0, 0);
          lerpRot(j.head, -0.24, 0, 0);
          lerpRot(j.thigh_L, -0.08, 0, 0.05);
          lerpRot(j.shin_L, 0.12, 0, 0);
          lerpRot(j.thigh_R, -0.08, 0, -0.05);
          lerpRot(j.shin_R, 0.12, 0, 0);
          lerpRot(j.upperArm_L, -0.28, 0, 0.24);
          lerpRot(j.forearm_L, -0.62, 0, 0);
          lerpRot(j.upperArm_R, -0.28, 0, -0.24);
          lerpRot(j.forearm_R, -0.62, 0, 0);
        }
        break;
      }
    }

    // Apply hips bounce, pitch & roll
    j.hips.position.y = THREE.MathUtils.lerp(j.hips.position.y, this.baseHipsY + hipsOffsetY, fastBlend);
    j.hips.rotation.x = THREE.MathUtils.lerp(j.hips.rotation.x, hipsPitch, fastBlend);
    j.hips.rotation.z = THREE.MathUtils.lerp(j.hips.rotation.z, hipsRoll, fastBlend);

    // Subtle backpack lag/bob
    if (j.backpack) {
      const targetBpRot = -0.04 - Math.min(0.16, input.horizSpeed * 0.022) - this.smoothedSwingLag * 0.2;
      j.backpack.rotation.x = THREE.MathUtils.lerp(j.backpack.rotation.x, targetBpRot, blend);
    }
  }
}
