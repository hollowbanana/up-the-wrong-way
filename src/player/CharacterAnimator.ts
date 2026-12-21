import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CatchInteractionType, FrustrationTier, MovementState } from '../types';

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
  gripPoint_L?: THREE.Object3D;
  shoulder_R?: THREE.Object3D;
  upperArm_R?: THREE.Object3D;
  forearm_R?: THREE.Object3D;
  hand_R?: THREE.Object3D;
  gripPoint_R?: THREE.Object3D;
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

interface RestTransform {
  obj: THREE.Object3D;
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: THREE.Vector3;
}

interface JianFaceParts {
  eyebrow_L?: RestTransform;
  eyebrow_R?: RestTransform;
  eye_white_L?: RestTransform;
  eye_white_R?: RestTransform;
  pupil_L?: RestTransform;
  pupil_R?: RestTransform;
  mouth_lip?: RestTransform;
  mustache_center?: RestTransform;
  mustache_L?: RestTransform;
  mustache_R?: RestTransform;
  glasses: RestTransform[];
}

export interface HandIKTarget {
  active: boolean;
  weight: number;
  mode: CatchInteractionType;
  leftWorld: THREE.Vector3;
  rightWorld: THREE.Vector3;
  surfaceAxis: THREE.Vector3; // Horizontal axis along bar/ledge
  surfaceNormal: THREE.Vector3; // Outward normal (for ledge) or down (for bar)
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
  mantleProgress: number; // 0..1 continuous across 5-step ledge hang-to-mantle
  frustrationLevel?: number; // 0..1 cumulative fall frustration
  frustrationTier?: FrustrationTier;
  summitSerenity?: boolean; // True once Jian experiences THE TOP conclusion
  handIK?: HandIKTarget;
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(edge1 - edge0, 1e-5), 0, 1);
  return t * t * (3 - 2 * t);
};

export class CharacterAnimator {
  public readonly root = new THREE.Group();
  public currentState: MovementState = 'IDLE';

  private readonly loader = new GLTFLoader();
  private modelRoot: THREE.Object3D | null = null;
  private readonly joints: JianRigJoints = {};
  private readonly face: JianFaceParts = { glasses: [] };
  private readonly contactShadow: THREE.Mesh;

  private phase = 0;
  private elapsed = 0;
  private idleTimer = 0;
  private baseHipsY = 0.92;
  private baseShoulderY = 0.215;

  // Measured exact rig dimensions for analytical 2-bone IK
  private upperArmLen = 0.28;
  private forearmToGripLen = 0.312;
  private standingShoulderHeight = 1.415;

  private smoothedSwingPitch = 0;
  private smoothedSwingLag = 0;
  private smoothedSpeedRatio = 0;

  // Scratch math objects for zero-allocation 2-bone IK
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpT = new THREE.Vector3();
  private readonly tmpToTarget = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPole = new THREE.Vector3();
  private readonly tmpBend = new THREE.Vector3();
  private readonly tmpElbow = new THREE.Vector3();
  private readonly tmpUpperDir = new THREE.Vector3();
  private readonly tmpForeDir = new THREE.Vector3();
  private readonly tmpX = new THREE.Vector3();
  private readonly tmpY = new THREE.Vector3();
  private readonly tmpZ = new THREE.Vector3();
  private readonly tmpHint = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpWorldQ = new THREE.Quaternion();
  private readonly tmpParentQ = new THREE.Quaternion();
  private readonly tmpLocalQ = new THREE.Quaternion();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpLeft = new THREE.Vector3();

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

  /**
   * Returns the exact natural drop distance from an overhead bar to Jian's feet
   * so shoulders sit comfortably inside 2-bone IK reach (~91% extension) with zero floating.
   */
  getOverheadHangDrop(): number {
    return this.standingShoulderHeight + (this.upperArmLen + this.forearmToGripLen) * 0.91;
  }

  /**
   * Returns the exact vertical drop from a wall ledge edge to Jian's feet given the
   * horizontal chest-to-edge offset, using Pythagoras so both hands physically touch
   * the ledge with a natural slight elbow bend and zero floating arms.
   */
  getLedgeHangDrop(horizOffset: number): number {
    const reach = (this.upperArmLen + this.forearmToGripLen) * 0.92;
    const vertReach = Math.sqrt(Math.max(0.06, reach * reach - horizOffset * horizOffset));
    return this.standingShoulderHeight + vertReach;
  }

  async load(): Promise<void> {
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
      'gripPoint_L',
      'shoulder_R',
      'upperArm_R',
      'forearm_R',
      'hand_R',
      'gripPoint_R',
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

    const facePartNames = new Set<string>([
      'eyebrow_L',
      'eyebrow_R',
      'eye_white_L',
      'eye_white_R',
      'pupil_L',
      'pupil_R',
      'mouth_lip',
      'mustache_center',
      'mustache_L',
      'mustache_R',
    ]);

    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      if ((jointNames as string[]).includes(obj.name)) {
        this.joints[obj.name as keyof JianRigJoints] = obj;
      }
      if (facePartNames.has(obj.name)) {
        (this.face as unknown as Record<string, RestTransform>)[obj.name] = {
          obj,
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
          scale: obj.scale.clone(),
        };
      } else if (obj.name.startsWith('glasses_')) {
        this.face.glasses.push({
          obj,
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
          scale: obj.scale.clone(),
        });
      }
    });

    if (this.joints.hips) {
      this.baseHipsY = this.joints.hips.position.y;
    }
    if (this.joints.shoulder_L) {
      this.baseShoulderY = this.joints.shoulder_L.position.y;
    }

    // Measure exact bone lengths from the loaded GLB hierarchy
    this.root.add(this.modelRoot);
    this.root.updateMatrixWorld(true);
    if (this.joints.upperArm_L && this.joints.forearm_L && this.joints.hand_L) {
      const pShoulder = new THREE.Vector3();
      const pElbow = new THREE.Vector3();
      const pGrip = new THREE.Vector3();
      this.joints.upperArm_L.getWorldPosition(pShoulder);
      this.joints.forearm_L.getWorldPosition(pElbow);
      if (this.joints.gripPoint_L) {
        this.joints.gripPoint_L.getWorldPosition(pGrip);
      } else {
        this.joints.hand_L.getWorldPosition(pGrip);
        pGrip.y -= 0.06;
      }
      this.upperArmLen = Math.max(0.18, pShoulder.distanceTo(pElbow));
      this.forearmToGripLen = Math.max(0.18, pElbow.distanceTo(pGrip));
      this.standingShoulderHeight = Math.max(1.2, pShoulder.y - this.root.position.y);
    }
  }

  /**
   * Call after `root.position` and `root.rotation.y` have been synced to PlayerController
   * so world-space 2-bone arm IK targets align with sub-millimeter precision.
   */
  update(dt: number, input: CharacterAnimInput): void {
    this.elapsed += dt;
    this.currentState = input.state;

    // Contact shadow fades smoothly when airborne, hanging, or mantling
    const shadowMat = this.contactShadow.material as THREE.ShaderMaterial;
    const targetShadowOpacity = input.grounded ? 0.45 : input.state === 'MANTLING' ? 0.18 : 0.08;
    shadowMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      shadowMat.uniforms.uOpacity.value,
      targetShadowOpacity,
      1 - Math.exp(-12 * dt),
    );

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

    // Secondary swing inertia for realistic overhead hanging/swinging
    const isOverheadHang =
      input.state === 'HANGING' || input.state === 'SWINGING' || input.state === 'CATCHING';
    const targetSwingPitch = isOverheadHang
      ? THREE.MathUtils.clamp(input.swingAngle, -1.35, 1.35)
      : 0;
    this.smoothedSwingPitch = THREE.MathUtils.lerp(this.smoothedSwingPitch, targetSwingPitch, fastBlend);

    const targetSwingLag =
      input.state === 'SWINGING' || input.state === 'CATCHING'
        ? THREE.MathUtils.clamp(-input.swingAngularVel * 0.18 + input.weightShiftForward * 0.34, -0.7, 0.7)
        : 0;
    this.smoothedSwingLag = THREE.MathUtils.lerp(this.smoothedSwingLag, targetSwingLag, blend);

    // Continuous speed-driven locomotion blending (prevents Walk -> Run -> Sprint snap!)
    const targetSpeedRatio =
      input.state === 'WALKING' || input.state === 'RUNNING' || input.state === 'SPRINTING'
        ? THREE.MathUtils.clamp(input.horizSpeed / 6.8, 0, 1)
        : 0;
    this.smoothedSpeedRatio = THREE.MathUtils.lerp(
      this.smoothedSpeedRatio,
      targetSpeedRatio,
      1 - Math.exp(-10 * dt),
    );

    if (input.state === 'WALKING' || input.state === 'RUNNING' || input.state === 'SPRINTING') {
      const freq = THREE.MathUtils.lerp(5.8, 11.4, this.smoothedSpeedRatio);
      this.phase += dt * freq;
    }

    let hipsOffsetY = 0;
    let hipsOffsetZ = 0;
    let hipsPitch = 0;
    let hipsRoll = 0;
    let shoulderLift = 0;

    if (input.state === 'IDLE') {
      this.idleTimer += dt;
    } else {
      this.idleTimer = 0;
    }

    const frust = THREE.MathUtils.clamp(input.frustrationLevel ?? 0, 0, 1);
    const tier = input.frustrationTier ?? 'DETERMINED';

    switch (input.state) {
      case 'IDLE': {
        const breathRate = THREE.MathUtils.lerp(2.0, 2.85, frust);
        const breathAmp = THREE.MathUtils.lerp(1.0, 1.55, frust);
        const breath = Math.sin(this.elapsed * breathRate);
        // Subtle posture slump as frustration rises (purely visual)
        const slump = frust * 0.085;
        shoulderLift = -frust * 0.022;
        hipsOffsetY = breath * 0.01 * breathAmp - frust * 0.015;

        // Rotating expressive idle beats every 6.0s (window 2.2s..4.4s of each cycle)
        const cycleLen = 6.0;
        const cycleIdx = Math.floor(this.idleTimer / cycleLen);
        const cycleT = (this.idleTimer % cycleLen) / cycleLen;
        const beatActive = !input.narrowSurface && this.idleTimer > 1.8 && cycleT > 0.34 && cycleT < 0.78;
        const beatPhase = beatActive ? (cycleT - 0.34) / 0.44 : 0; // 0..1
        const beatEnv = beatActive ? Math.sin(beatPhase * Math.PI) : 0;

        // Choose expressive idle action based on frustration tier
        // 0 = adjust glasses, 1 = check wristwatch, 2 = exasperated sigh & head shake, 3 = glare up at The Stack
        let idleAction = 0;
        if (tier === 'DETERMINED') {
          idleAction = 0;
        } else if (tier === 'ANNOYED') {
          idleAction = cycleIdx % 3; // glasses, watch, sigh/shake
        } else if (tier === 'EXASPERATED') {
          idleAction = (cycleIdx % 3) + 1; // watch, sigh/shake, glare up
        } else {
          idleAction = cycleIdx % 2 === 0 ? 3 : 2; // glare up, sigh/shake
        }

        let spinePitch = 0.03 + slump + input.leanForward * 0.16;
        let chestPitch = breath * 0.018 * breathAmp;
        let headPitch = -0.06 + slump * 0.4 + Math.sin(this.elapsed * 0.6) * 0.04;
        let headYaw = Math.sin(this.elapsed * 0.42) * 0.09;
        let headRoll = 0;

        const armOut = input.narrowSurface ? 0.44 : 0.09 + frust * 0.04;
        let uArmL_x = 0.04 + breath * 0.015;
        let uArmL_y = 0;
        let uArmL_z = armOut;
        let fArmL_x = -0.22;
        let uArmR_x = 0.04 + breath * 0.015;
        let uArmR_y = 0;
        let uArmR_z = -armOut;
        let fArmR_x = -0.22;

        if (beatEnv > 0.01) {
          if (idleAction === 0) {
            // Adjust black rectangular glasses with left hand
            uArmL_x = THREE.MathUtils.lerp(uArmL_x, -1.14, beatEnv);
            uArmL_y = THREE.MathUtils.lerp(0, 0.32, beatEnv);
            uArmL_z = THREE.MathUtils.lerp(armOut, 0.18, beatEnv);
            fArmL_x = THREE.MathUtils.lerp(-0.22, -1.28, beatEnv);
            headPitch += -0.08 * beatEnv;
          } else if (idleAction === 1) {
            // Check wristwatch on left forearm & tilt head down slightly
            uArmL_x = THREE.MathUtils.lerp(uArmL_x, -0.82, beatEnv);
            uArmL_y = THREE.MathUtils.lerp(0, 0.56, beatEnv);
            uArmL_z = THREE.MathUtils.lerp(armOut, 0.22, beatEnv);
            fArmL_x = THREE.MathUtils.lerp(-0.22, -1.08, beatEnv);
            headPitch = THREE.MathUtils.lerp(headPitch, 0.26, beatEnv);
            headYaw = THREE.MathUtils.lerp(headYaw, 0.22, beatEnv);
          } else if (idleAction === 2) {
            // Heavy exasperated sigh & slow disbelief head-shake
            const shake = Math.sin(beatPhase * Math.PI * 4.0) * 0.24 * beatEnv;
            spinePitch += 0.09 * beatEnv;
            chestPitch += 0.08 * Math.sin(beatPhase * Math.PI);
            headPitch += 0.12 * beatEnv;
            headYaw = shake;
            headRoll = shake * 0.25;
            shoulderLift -= 0.018 * beatEnv;
          } else if (idleAction === 3) {
            // Glare sharply upward at The Stack with arms braced wide
            spinePitch -= 0.08 * beatEnv;
            headPitch = THREE.MathUtils.lerp(headPitch, -0.44, beatEnv);
            headYaw = Math.sin(beatPhase * Math.PI * 2.0) * 0.12 * beatEnv;
            uArmL_x = THREE.MathUtils.lerp(uArmL_x, 0.16, beatEnv);
            uArmL_z = THREE.MathUtils.lerp(armOut, 0.36, beatEnv);
            fArmL_x = THREE.MathUtils.lerp(-0.22, -0.92, beatEnv);
            uArmR_x = THREE.MathUtils.lerp(uArmR_x, 0.16, beatEnv);
            uArmR_z = THREE.MathUtils.lerp(-armOut, -0.36, beatEnv);
            fArmR_x = THREE.MathUtils.lerp(-0.22, -0.92, beatEnv);
          }
        }

        lerpRot(j.spine, spinePitch, 0, input.leanSide * 0.1);
        lerpRot(j.chest, chestPitch, 0, 0);
        lerpRot(j.neck, -0.02, 0, 0);
        lerpRot(j.head, headPitch, headYaw, headRoll);
        lerpRot(j.thigh_L, -0.02, 0, 0.025 + frust * 0.02);
        lerpRot(j.shin_L, 0.05, 0, 0);
        lerpRot(j.foot_L, -0.03, 0, 0);
        lerpRot(j.thigh_R, 0.02, 0, -0.025 - frust * 0.02);
        lerpRot(j.shin_R, 0.04, 0, 0);
        lerpRot(j.foot_R, -0.03, 0, 0);
        lerpRot(j.upperArm_L, uArmL_x, uArmL_y, uArmL_z);
        lerpRot(j.forearm_L, fArmL_x, 0, 0);
        lerpRot(j.hand_L, 0, 0, 0);
        lerpRot(j.upperArm_R, uArmR_x, uArmR_y, uArmR_z);
        lerpRot(j.forearm_R, fArmR_x, 0, 0);
        lerpRot(j.hand_R, 0, 0, 0);
        break;
      }

      case 'WALKING':
      case 'RUNNING':
      case 'SPRINTING': {
        const sr = this.smoothedSpeedRatio;
        const amp = THREE.MathUtils.lerp(0.36, 0.86, sr);
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);

        // Pelvis bob, hip sway & weight lean
        hipsOffsetY = Math.abs(c) * THREE.MathUtils.lerp(0.022, 0.058, sr) - 0.016;
        hipsRoll = THREE.MathUtils.clamp(-input.leanSide * 0.2 + s * 0.035, -0.22, 0.22);

        const fwdLean = THREE.MathUtils.lerp(0.05, 0.25, sr) + input.leanForward * 0.16;
        lerpRot(j.spine, fwdLean, s * (0.04 + sr * 0.05), -input.leanSide * 0.18);
        lerpRot(j.chest, 0.03, -s * (0.06 + sr * 0.07), -input.leanSide * 0.09);
        lerpRot(j.neck, -fwdLean * 0.28, 0, 0);
        lerpRot(j.head, -fwdLean * 0.35, 0, input.leanSide * 0.12);

        // Legs with realistic knee drive & ankle push-off / dorsiflexion
        lerpRot(j.thigh_L, s * amp, 0, 0.02);
        lerpRot(j.shin_L, Math.max(0, -s) * amp * 1.18 + 0.07, 0, 0);
        lerpRot(j.foot_L, -s * 0.22 + Math.max(0, s) * 0.15, 0, 0);

        lerpRot(j.thigh_R, -s * amp, 0, -0.02);
        lerpRot(j.shin_R, Math.max(0, s) * amp * 1.18 + 0.07, 0, 0);
        lerpRot(j.foot_R, s * 0.22 + Math.max(0, -s) * 0.15, 0, 0);

        // Natural counter-swinging arms (or out for balance on narrow steel beams)
        const balanceOut = input.narrowSurface ? 0.5 : 0.1 + sr * 0.06;
        const armAmp = input.narrowSurface ? amp * 0.38 : amp * 0.92;
        const baseElbow = THREE.MathUtils.lerp(-0.28, -0.75, sr);
        lerpRot(j.upperArm_L, -s * armAmp, 0, balanceOut);
        lerpRot(j.forearm_L, baseElbow - Math.max(0, s) * 0.45, 0, 0);
        lerpRot(j.hand_L, 0, 0, 0);
        lerpRot(j.upperArm_R, s * armAmp, 0, -balanceOut);
        lerpRot(j.forearm_R, baseElbow - Math.max(0, -s) * 0.45, 0, 0);
        lerpRot(j.hand_R, 0, 0, 0);
        break;
      }

      case 'JUMPING':
      case 'RELEASING': {
        hipsOffsetY = 0.06;
        hipsPitch = -0.08;
        lerpRot(j.spine, -0.08 + input.leanForward * 0.14, 0, -input.leanSide * 0.12);
        lerpRot(j.chest, -0.05, 0, 0);
        lerpRot(j.neck, -0.04, 0, 0);
        lerpRot(j.head, -0.18, 0, 0);
        // Athletic staggered takeoff pose (front knee driven up, trailing leg extended with toe point)
        lerpRot(j.thigh_L, -0.58, 0, 0.05);
        lerpRot(j.shin_L, 0.86, 0, 0);
        lerpRot(j.foot_L, 0.25, 0, 0);
        lerpRot(j.thigh_R, 0.18, 0, -0.05);
        lerpRot(j.shin_R, 0.28, 0, 0);
        lerpRot(j.foot_R, 0.42, 0, 0);
        const reachUp = input.nearCatchable ? -2.35 : -1.45;
        lerpRot(j.upperArm_L, reachUp, 0.06, 0.24);
        lerpRot(j.forearm_L, -0.32, 0, 0);
        lerpRot(j.hand_L, 0, 0, 0);
        lerpRot(j.upperArm_R, reachUp, -0.06, -0.24);
        lerpRot(j.forearm_R, -0.32, 0, 0);
        lerpRot(j.hand_R, 0, 0, 0);
        break;
      }

      case 'AIRBORNE':
      case 'FALLING': {
        const fallRatio = THREE.MathUtils.clamp((-input.velY - 5.5) / 10.0, 0, 1);
        const isFalling = input.state === 'FALLING' || fallRatio > 0.45;
        hipsOffsetY = THREE.MathUtils.lerp(0.045, 0.025, fallRatio);
        hipsPitch = THREE.MathUtils.clamp(-input.velY * 0.011, -0.10, 0.15);
        lerpRot(
          j.spine,
          THREE.MathUtils.lerp(0.04, 0.18, fallRatio) + input.leanForward * 0.1,
          0,
          -input.leanSide * 0.12,
        );
        lerpRot(j.chest, THREE.MathUtils.lerp(0.02, 0.09, fallRatio), 0, 0);
        lerpRot(j.neck, 0, 0, 0);
        lerpRot(j.head, THREE.MathUtils.lerp(-0.10, 0.24, fallRatio), 0, 0);
        lerpRot(j.thigh_L, THREE.MathUtils.lerp(-0.44, -0.28, fallRatio), 0, 0.06);
        lerpRot(j.shin_L, THREE.MathUtils.lerp(0.72, 0.48, fallRatio), 0, 0);
        lerpRot(j.foot_L, 0.18, 0, 0);
        lerpRot(j.thigh_R, THREE.MathUtils.lerp(-0.22, -0.14, fallRatio), 0, -0.06);
        lerpRot(j.shin_R, THREE.MathUtils.lerp(0.44, 0.32, fallRatio), 0, 0);
        lerpRot(j.foot_R, 0.22, 0, 0);

        if (input.nearCatchable) {
          // Anticipatory upward reach toward nearby bar or ledge
          lerpRot(j.upperArm_L, -2.42, 0.08, 0.16, fastBlend);
          lerpRot(j.forearm_L, -0.24, 0, 0, fastBlend);
          lerpRot(j.upperArm_R, -2.42, -0.08, -0.16, fastBlend);
          lerpRot(j.forearm_R, -0.24, 0, 0, fastBlend);
        } else {
          const flail = isFalling ? Math.sin(this.elapsed * 9.5) * (0.08 + fallRatio * 0.14) : 0;
          const armRaise = THREE.MathUtils.lerp(-0.88, -1.25, fallRatio);
          const armSpread = THREE.MathUtils.lerp(0.38, 0.56, fallRatio);
          lerpRot(j.upperArm_L, armRaise + flail, 0, armSpread);
          lerpRot(j.forearm_L, -0.36, 0, 0);
          lerpRot(j.upperArm_R, armRaise - flail, 0, -armSpread);
          lerpRot(j.forearm_R, -0.36, 0, 0);
        }
        lerpRot(j.hand_L, 0, 0, 0);
        lerpRot(j.hand_R, 0, 0, 0);
        break;
      }

      case 'CATCHING':
      case 'HANGING':
      case 'SWINGING': {
        // OVERHEAD SWING:
        // Lock hips & shoulders strictly onto the exact current-frame pendulum ray (zero phase lag!)
        // so shoulders always sit at exact 2-bone IK reach from the bar and hands never pull off.
        const swingA = THREE.MathUtils.clamp(input.swingAngle, -1.25, 1.25);
        this.smoothedSwingPitch = swingA;
        hipsOffsetY = this.baseHipsY * (Math.cos(swingA) - 1);
        hipsOffsetZ = -this.baseHipsY * Math.sin(swingA);
        hipsPitch = -swingA;
        hipsRoll = THREE.MathUtils.clamp(-input.weightShiftSide * 0.18, -0.22, 0.22);
        shoulderLift = 0.032; // Natural shoulder tension under body weight

        // Torso curls/arches naturally with pumping & swing follow-through
        const torsoPump = input.weightShiftForward * 0.22;
        const spineFollow = THREE.MathUtils.clamp(-input.swingAngularVel * 0.045, -0.18, 0.18);
        lerpRot(j.spine, 0.04 + torsoPump + spineFollow, 0, -input.weightShiftSide * 0.12, fastBlend);
        lerpRot(j.chest, -0.02 + torsoPump * 0.42, 0, 0, fastBlend);
        lerpRot(j.neck, -0.08, 0, 0, fastBlend);
        lerpRot(j.head, -0.22 - torsoPump * 0.25, 0, 0, fastBlend);

        // Baseline arm pose (overridden smoothly by exact 2-bone IK below)
        lerpRot(j.upperArm_L, -2.9, 0.06, 0.1, fastBlend);
        lerpRot(j.forearm_L, -0.14, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, -2.9, -0.06, -0.1, fastBlend);
        lerpRot(j.forearm_R, -0.14, 0, 0, fastBlend);

        // Legs follow pendulum inertia: trail on downswing, pike/kick through upswing
        const gravityDrag = Math.sin(this.elapsed * 2.4) * 0.02;
        const legSwing = THREE.MathUtils.clamp(
          this.smoothedSwingLag * 0.84 - torsoPump * 0.72 + gravityDrag,
          -0.68,
          0.68,
        );
        const kneeBend = Math.max(0.14, 0.22 + Math.abs(this.smoothedSwingLag) * 0.56);
        lerpRot(j.thigh_L, legSwing - 0.04, 0, 0.04, fastBlend);
        lerpRot(j.shin_L, kneeBend, 0, 0, fastBlend);
        lerpRot(j.foot_L, 0.24, 0, 0, fastBlend);
        lerpRot(j.thigh_R, legSwing + 0.04, 0, -0.04, fastBlend);
        lerpRot(j.shin_R, kneeBend + 0.05, 0, 0, fastBlend);
        lerpRot(j.foot_R, 0.24, 0, 0, fastBlend);
        break;
      }

      case 'LEDGE_HANG':
      case 'MANTLING': {
        // Continuous 5-Step Ledge Hang-to-Mantle Animation (u = 0..1):
        // Step 1 (0.00..0.12): Catch & grip settle
        // Step 2 (0.12..0.29): Brief gravity hang (suspended below ledge, shoulders engaged, legs hanging)
        // Step 3 (0.29..0.58): Pull-up (elbows bend, chest pulls toward/over ledge)
        // Step 4 (0.58..0.80): Leg placement (right knee comes up onto platform first, left leg follows)
        // Step 5 (0.80..1.00): Recovery (pushes off platform, straightens up into smooth standing pose)
        const u = THREE.MathUtils.clamp(input.mantleProgress, 0, 1);

        const pCatch = smoothstep(0.0, 0.12, u);
        const pPull = smoothstep(0.29, 0.58, u);
        const pLeg = smoothstep(0.58, 0.8, u);
        const pRec = smoothstep(0.8, 1.0, u);

        // Shoulder tension while hanging, easing during recovery
        shoulderLift = (1 - pPull * 0.7) * (1 - pRec) * 0.03;

        // Subtle torso forward lean during pull-up & leg placement, straightening cleanly in recovery
        const spineLean =
          0.06 * pCatch +
          0.34 * pPull * (1 - pRec) +
          0.26 * pLeg * (1 - pRec);
        const chestLean = 0.16 * pPull * (1 - pRec) + 0.14 * pLeg * (1 - pRec);
        const headPitch = -0.32 * (1 - pLeg) - 0.18 * pLeg * (1 - pRec);

        // Pelvis crouch during leg placement & smooth stand-up during recovery
        const isPersistentHang = input.state === 'LEDGE_HANG' && u <= 0.28;
        const momentumSway = isPersistentHang
          ? THREE.MathUtils.clamp(input.swingAngle * 0.55 + input.weightShiftForward * 0.14, -0.35, 0.35)
          : 0;
        const lateralSway = isPersistentHang
          ? THREE.MathUtils.clamp(input.weightShiftSide * 0.16, -0.22, 0.22)
          : 0;

        hipsOffsetY = -0.02 * (1 - pPull) - 0.16 * pLeg * (1 - pRec);
        hipsOffsetZ = -0.04 * pPull * (1 - pRec) + momentumSway * 0.14;
        hipsPitch = 0.06 * pPull * (1 - pRec) + 0.1 * pLeg * (1 - pRec) - momentumSway * 0.32;
        hipsRoll = -0.08 * Math.sin(pLeg * Math.PI) - lateralSway;

        lerpRot(j.spine, spineLean + momentumSway * 0.18, 0.06 * Math.sin(pLeg * Math.PI), -lateralSway * 0.5, fastBlend);
        lerpRot(j.chest, chestLean, -0.05 * Math.sin(pLeg * Math.PI), 0, fastBlend);
        lerpRot(j.neck, -spineLean * 0.35, 0, 0, fastBlend);
        lerpRot(j.head, headPitch, 0, 0, fastBlend);

        // Legs across the 5 phases (plus natural momentum pendulum sway while hanging):
        const hangSway = (Math.sin(this.elapsed * 3.4) * 0.04 + momentumSway * 0.85) * (1 - pPull);
        const pLeftFollow = smoothstep(0.7, 0.92, u);

        // Right leg (lead knee onto ledge in Step 4)
        const rThighHang = 0.06 + hangSway;
        const rThighPull = -0.28;
        const rThighPlant = -1.35; // High knee onto platform top!
        const rThighRec = 0.0;
        let rThigh = THREE.MathUtils.lerp(rThighHang, rThighPull, pPull);
        rThigh = THREE.MathUtils.lerp(rThigh, rThighPlant, pLeg);
        rThigh = THREE.MathUtils.lerp(rThigh, rThighRec, pRec);

        let rShin = THREE.MathUtils.lerp(0.18 + Math.abs(momentumSway) * 0.4, 0.52, pPull);
        rShin = THREE.MathUtils.lerp(rShin, 1.55, pLeg);
        rShin = THREE.MathUtils.lerp(rShin, 0.05, pRec);

        // Left leg (trails behind during pull-up & right knee plant, then swings up to stand)
        let lThigh = THREE.MathUtils.lerp(0.1 + hangSway * 0.92 - Math.sin(this.elapsed * 3.4) * 0.02, -0.14, pPull);
        lThigh = THREE.MathUtils.lerp(lThigh, -0.82, pLeftFollow * (1 - pRec * 0.85));
        lThigh = THREE.MathUtils.lerp(lThigh, 0.0, pRec);

        let lShin = THREE.MathUtils.lerp(0.22 + Math.abs(momentumSway) * 0.35, 0.38, pPull);
        lShin = THREE.MathUtils.lerp(lShin, 1.15, pLeftFollow * (1 - pRec * 0.85));
        lShin = THREE.MathUtils.lerp(lShin, 0.05, pRec);

        lerpRot(j.thigh_R, rThigh, 0, -0.08 * (1 - pRec) - lateralSway * 0.4, fastBlend);
        lerpRot(j.shin_R, rShin, 0, 0, fastBlend);
        lerpRot(j.foot_R, 0.18 * (1 - pRec), 0, 0, fastBlend);

        lerpRot(j.thigh_L, lThigh, 0, 0.06 * (1 - pRec) - lateralSway * 0.4, fastBlend);
        lerpRot(j.shin_L, lShin, 0, 0, fastBlend);
        lerpRot(j.foot_L, 0.2 * (1 - pRec), 0, 0, fastBlend);

        // Baseline arm pose for smooth blend-out in Step 5 Recovery (IK drives Phases 1..4)
        lerpRot(j.upperArm_L, 0.05, 0, 0.14, fastBlend);
        lerpRot(j.forearm_L, -0.28, 0, 0, fastBlend);
        lerpRot(j.hand_L, 0, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, 0.05, 0, -0.14, fastBlend);
        lerpRot(j.forearm_R, -0.28, 0, 0, fastBlend);
        lerpRot(j.hand_R, 0, 0, 0, fastBlend);
        break;
      }

      case 'LANDING': {
        // Momentum-scaled impact absorption with spring-up curve & athletic staggered footing when moving
        const impact = THREE.MathUtils.clamp(input.landingImpact, 0.18, 1.0);
        const moveRatio = THREE.MathUtils.clamp(input.horizSpeed / 5.2, 0, 1);
        const stagger = moveRatio * 0.24;
        // Spring curve: deepest compression right on touchdown, rising smoothly as stateTimer decays
        const springEase = THREE.MathUtils.clamp(input.stateTimer / (0.14 + impact * 0.16), 0, 1);
        const compress = impact * (0.42 + 0.58 * springEase);

        hipsOffsetY = -0.22 * compress;
        hipsPitch = 0.08 * compress + moveRatio * 0.06;
        hipsRoll = THREE.MathUtils.clamp(-input.leanSide * 0.16, -0.18, 0.18);
        lerpRot(
          j.spine,
          0.28 * compress + moveRatio * 0.14 + input.leanForward * 0.1,
          0,
          -input.leanSide * 0.12,
          fastBlend,
        );
        lerpRot(j.chest, 0.1 * compress, 0, 0, fastBlend);
        lerpRot(j.neck, -0.06, 0, 0, fastBlend);
        lerpRot(j.head, -0.14 * compress, 0, 0, fastBlend);
        lerpRot(j.thigh_L, -0.48 * compress - stagger, 0, 0.09 * compress, fastBlend);
        lerpRot(j.shin_L, 0.86 * compress + stagger * 0.5, 0, 0, fastBlend);
        lerpRot(j.foot_L, -0.26 * compress, 0, 0, fastBlend);
        lerpRot(j.thigh_R, -0.42 * compress + stagger * 0.7, 0, -0.09 * compress, fastBlend);
        lerpRot(j.shin_R, 0.78 * compress, 0, 0, fastBlend);
        lerpRot(j.foot_R, -0.22 * compress, 0, 0, fastBlend);
        // Counter-balance arms swing slightly outward/back on heavy landings
        const armOut = 0.22 + 0.36 * compress;
        lerpRot(j.upperArm_L, -0.24 * compress + stagger * 0.6, 0, armOut, fastBlend);
        lerpRot(j.forearm_L, -0.56 * (0.5 + 0.5 * compress), 0, 0, fastBlend);
        lerpRot(j.hand_L, 0, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, -0.24 * compress - stagger * 0.6, 0, -armOut, fastBlend);
        lerpRot(j.forearm_R, -0.56 * (0.5 + 0.5 * compress), 0, 0, fastBlend);
        lerpRot(j.hand_R, 0, 0, 0, fastBlend);
        break;
      }

      case 'SLIPPING': {
        const wobble = Math.sin(this.elapsed * 16) * 0.18;
        hipsOffsetY = -0.08;
        hipsRoll = input.slipDir * 0.26 + wobble * 0.28;
        lerpRot(j.spine, 0.16, wobble * 0.2, input.slipDir * 0.22, fastBlend);
        lerpRot(j.chest, 0.04, 0, 0, fastBlend);
        lerpRot(j.head, 0.12, -input.slipDir * 0.2, -input.slipDir * 0.16, fastBlend);
        lerpRot(j.thigh_L, -0.26 + wobble, 0, 0.16, fastBlend);
        lerpRot(j.shin_L, 0.44, 0, 0, fastBlend);
        lerpRot(j.foot_L, 0, 0, 0, fastBlend);
        lerpRot(j.thigh_R, 0.14 - wobble, 0, -0.16, fastBlend);
        lerpRot(j.shin_R, 0.28, 0, 0, fastBlend);
        lerpRot(j.foot_R, 0, 0, 0, fastBlend);
        lerpRot(j.upperArm_L, -0.65 + wobble * 2.1, 0, 0.82, fastBlend);
        lerpRot(j.forearm_L, -0.32, 0, 0, fastBlend);
        lerpRot(j.upperArm_R, -0.65 - wobble * 2.1, 0, -0.82, fastBlend);
        lerpRot(j.forearm_R, -0.32, 0, 0, fastBlend);
        break;
      }

      case 'RECOVERING': {
        // Three-beat physical comedic recovery (no graphic injury):
        // Beat 1 (> 0.82s): Deep impact hunch / daze settle
        // Beat 2 (0.36..0.82s): Dusting off & adjusting glasses
        // Beat 3 (0..0.36s): Standing tall, looking back up, ready to move
        if (input.stateTimer > 0.82) {
          hipsOffsetY = -0.28;
          hipsPitch = 0.14;
          lerpRot(j.spine, 0.46, 0, 0, fastBlend);
          lerpRot(j.chest, 0.16, 0, 0, fastBlend);
          lerpRot(j.head, 0.28, 0, 0, fastBlend);
          lerpRot(j.thigh_L, -0.62, 0, 0.14, fastBlend);
          lerpRot(j.shin_L, 0.96, 0, 0, fastBlend);
          lerpRot(j.foot_L, -0.24, 0, 0, fastBlend);
          lerpRot(j.thigh_R, -0.58, 0, -0.14, fastBlend);
          lerpRot(j.shin_R, 0.92, 0, 0, fastBlend);
          lerpRot(j.foot_R, -0.24, 0, 0, fastBlend);
          lerpRot(j.upperArm_L, -0.52, 0, 0.34, fastBlend);
          lerpRot(j.forearm_L, -0.62, 0, 0, fastBlend);
          lerpRot(j.upperArm_R, -0.52, 0, -0.34, fastBlend);
          lerpRot(j.forearm_R, -0.62, 0, 0, fastBlend);
        } else if (input.stateTimer > 0.36) {
          hipsOffsetY = -0.14;
          const wobble = Math.sin(this.elapsed * 7.5);
          lerpRot(j.spine, 0.24, 0, wobble * 0.06);
          lerpRot(j.chest, 0.08, 0, 0);
          lerpRot(j.head, 0.14, wobble * 0.22, 0);
          lerpRot(j.thigh_L, -0.34, 0, 0.10);
          lerpRot(j.shin_L, 0.56, 0, 0);
          lerpRot(j.foot_L, -0.14, 0, 0);
          lerpRot(j.thigh_R, -0.34, 0, -0.10);
          lerpRot(j.shin_R, 0.56, 0, 0);
          lerpRot(j.foot_R, -0.14, 0, 0);
          // Left hand adjusts glasses while right hand dusts off jacket
          lerpRot(j.upperArm_L, -1.12, 0.34, 0.18);
          lerpRot(j.forearm_L, -1.28, 0, 0);
          lerpRot(j.upperArm_R, -0.34 + wobble * 0.12, 0, -0.28);
          lerpRot(j.forearm_R, -0.58, 0, 0);
        } else {
          hipsOffsetY = -0.02;
          lerpRot(j.spine, -0.03, 0, 0);
          lerpRot(j.chest, 0, 0, 0);
          lerpRot(j.head, -0.20, 0, 0);
          lerpRot(j.thigh_L, -0.04, 0, 0.03);
          lerpRot(j.shin_L, 0.08, 0, 0);
          lerpRot(j.foot_L, -0.03, 0, 0);
          lerpRot(j.thigh_R, -0.04, 0, -0.03);
          lerpRot(j.shin_R, 0.08, 0, 0);
          lerpRot(j.foot_R, -0.03, 0, 0);
          lerpRot(j.upperArm_L, -0.12, 0, 0.14);
          lerpRot(j.forearm_L, -0.34, 0, 0);
          lerpRot(j.upperArm_R, -0.12, 0, -0.14);
          lerpRot(j.forearm_R, -0.34, 0, 0);
        }
        lerpRot(j.hand_L, 0, 0, 0);
        lerpRot(j.hand_R, 0, 0, 0);
        break;
      }
    }

    // Apply hips position, pitch & roll (tight tracking during overhead swing eliminates IK phase lag)
    const hipTrackBlend = isOverheadHang ? 1 - Math.exp(-38 * dt) : fastBlend;
    j.hips.position.y = THREE.MathUtils.lerp(j.hips.position.y, this.baseHipsY + hipsOffsetY, hipTrackBlend);
    j.hips.position.z = THREE.MathUtils.lerp(j.hips.position.z, hipsOffsetZ, hipTrackBlend);
    j.hips.rotation.x = THREE.MathUtils.lerp(j.hips.rotation.x, hipsPitch, hipTrackBlend);
    j.hips.rotation.z = THREE.MathUtils.lerp(j.hips.rotation.z, hipsRoll, fastBlend);

    // Subtle shoulder elevation under hanging/climbing load
    if (j.shoulder_L) {
      j.shoulder_L.position.y = THREE.MathUtils.lerp(
        j.shoulder_L.position.y,
        this.baseShoulderY + shoulderLift,
        fastBlend,
      );
    }
    if (j.shoulder_R) {
      j.shoulder_R.position.y = THREE.MathUtils.lerp(
        j.shoulder_R.position.y,
        this.baseShoulderY + shoulderLift,
        fastBlend,
      );
    }

    // Subtle backpack lag/bob
    if (j.backpack) {
      const targetBpRot =
        -0.04 - Math.min(0.15, input.horizSpeed * 0.02) - this.smoothedSwingLag * 0.18;
      j.backpack.rotation.x = THREE.MathUtils.lerp(j.backpack.rotation.x, targetBpRot, blend);
    }

    // -------------------------------------------------------------------------
    // EXACT ANALYTICAL TWO-BONE ARM IK FOR OVERHEAD BARS & LEDGES
    // -------------------------------------------------------------------------
    if (input.handIK && input.handIK.active && input.handIK.weight > 0.001) {
      this.applyTwoHandIK(input.handIK, input.mantleProgress);
    }

    // -------------------------------------------------------------------------
    // DYNAMIC FRUSTRATION & STATE-DRIVEN FACIAL EXPRESSIONS
    // -------------------------------------------------------------------------
    this.updateFacialExpression(dt, input, frust, tier);
  }

  private updateFacialExpression(
    dt: number,
    input: CharacterAnimInput,
    frust: number,
    tier: FrustrationTier,
  ): void {
    const f = this.face;
    const b = 1 - Math.exp(-14 * dt);

    const isFalling = input.state === 'FALLING' || input.velY <= -11.5;
    const isRecovering = input.state === 'RECOVERING';
    const isDazedBeat = isRecovering && input.stateTimer > 0.62;
    const isFuming = tier === 'FUMING';

    // 1. Eyebrows: furrow inward & lower with frustration, shoot up in shock during falls!
    const browDrop = isFalling ? 0.009 : -frust * 0.0065 - (isDazedBeat ? 0.004 : 0);
    const browAngle = isFalling ? -0.22 : frust * 0.34 + (isDazedBeat ? 0.18 : 0);
    if (f.eyebrow_L) {
      f.eyebrow_L.obj.position.y = THREE.MathUtils.lerp(
        f.eyebrow_L.obj.position.y,
        f.eyebrow_L.pos.y + browDrop,
        b,
      );
      f.eyebrow_L.obj.rotation.z = THREE.MathUtils.lerp(
        f.eyebrow_L.obj.rotation.z,
        f.eyebrow_L.rot.z + browAngle,
        b,
      );
    }
    if (f.eyebrow_R) {
      f.eyebrow_R.obj.position.y = THREE.MathUtils.lerp(
        f.eyebrow_R.obj.position.y,
        f.eyebrow_R.pos.y + browDrop + (isDazedBeat ? 0.005 : 0),
        b,
      );
      f.eyebrow_R.obj.rotation.z = THREE.MathUtils.lerp(
        f.eyebrow_R.obj.rotation.z,
        f.eyebrow_R.rot.z - browAngle,
        b,
      );
    }

    // 2. Eyes & pupils: widen in shock during falls, squint/narrow when annoyed/fuming
    const eyeScaleY = isFalling ? 1.28 : isDazedBeat ? 0.58 : THREE.MathUtils.lerp(1.0, 0.72, frust);
    for (const part of [f.eye_white_L, f.eye_white_R]) {
      if (!part) continue;
      part.obj.scale.y = THREE.MathUtils.lerp(part.obj.scale.y, part.scale.y * eyeScaleY, b);
    }
    const pupilScale = isFalling ? 0.82 : isFuming ? 0.92 : 1.0;
    for (const part of [f.pupil_L, f.pupil_R]) {
      if (!part) continue;
      part.obj.scale.setScalar(THREE.MathUtils.lerp(part.obj.scale.x, part.scale.x * pupilScale, b));
    }

    // 3. Mouth & Mustache: open gasp during fall, tight grit when annoyed, twitch when fuming, soft ease at THE TOP
    const effectiveFrust = input.summitSerenity ? 0 : frust;
    if (f.mouth_lip) {
      const targetMouthY = isFalling ? 1.85 : isDazedBeat ? 1.35 : input.summitSerenity ? 1.12 : THREE.MathUtils.lerp(1.0, 0.75, effectiveFrust);
      const targetMouthX = isFalling ? 0.85 : input.summitSerenity ? 1.15 : THREE.MathUtils.lerp(1.0, 1.18, effectiveFrust);
      f.mouth_lip.obj.scale.y = THREE.MathUtils.lerp(f.mouth_lip.obj.scale.y, f.mouth_lip.scale.y * targetMouthY, b);
      f.mouth_lip.obj.scale.x = THREE.MathUtils.lerp(f.mouth_lip.obj.scale.x, f.mouth_lip.scale.x * targetMouthX, b);
    }
    const mustacheTwitch = isFuming && !input.summitSerenity ? Math.sin(this.elapsed * 19.0) * 0.0018 : 0;
    if (f.mustache_center) {
      f.mustache_center.obj.position.y = THREE.MathUtils.lerp(
        f.mustache_center.obj.position.y,
        f.mustache_center.pos.y + mustacheTwitch,
        b,
      );
    }

    // 4. Glasses: slip slightly down & crooked during dazed recovery Beat 1, snap back when adjusted!
    const glassesDrop = isDazedBeat ? -0.008 : 0;
    const glassesTilt = isDazedBeat ? 0.09 : 0;
    for (const gp of f.glasses) {
      gp.obj.position.y = THREE.MathUtils.lerp(gp.obj.position.y, gp.pos.y + glassesDrop, b);
      gp.obj.rotation.z = THREE.MathUtils.lerp(gp.obj.rotation.z, gp.rot.z + glassesTilt, b);
    }
  }

  private applyTwoHandIK(ik: HandIKTarget, mantleProgress: number): void {
    const j = this.joints;
    if (!j.upperArm_L || !j.forearm_L || !j.upperArm_R || !j.forearm_R) return;

    // Ensure world matrices of root -> hips -> spine -> chest -> shoulders are up to date
    this.root.updateMatrixWorld(true);

    // Character forward & left in world space
    const yaw = this.root.rotation.y;
    this.tmpFwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    this.tmpLeft.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    const isMantlePush = ik.mode === 'LEDGE' && mantleProgress > 0.45;

    // Left arm pole vector: elbows bend slightly outward & forward when hanging,
    // and outward & backward/downward during mantle pull-up / press!
    if (isMantlePush) {
      this.tmpPole
        .copy(this.tmpLeft)
        .multiplyScalar(0.82)
        .addScaledVector(this.tmpFwd, -0.48)
        .add(new THREE.Vector3(0, -0.32, 0))
        .normalize();
    } else if (ik.mode === 'LEDGE') {
      this.tmpPole
        .copy(this.tmpLeft)
        .multiplyScalar(0.55)
        .addScaledVector(this.tmpFwd, 0.72)
        .add(new THREE.Vector3(0, -0.35, 0))
        .normalize();
    } else {
      // OVERHEAD_SWING: elbows point forward & slightly outward
      this.tmpPole
        .copy(this.tmpFwd)
        .multiplyScalar(0.86)
        .addScaledVector(this.tmpLeft, 0.48)
        .normalize();
    }

    this.solveTwoBoneArmIK(
      j.upperArm_L,
      j.forearm_L,
      j.hand_L,
      ik.leftWorld,
      this.tmpPole,
      ik.weight,
      ik.mode,
      1,
    );

    // Right arm pole vector (mirror left -> right)
    if (isMantlePush) {
      this.tmpPole
        .copy(this.tmpLeft)
        .multiplyScalar(-0.82)
        .addScaledVector(this.tmpFwd, -0.48)
        .add(new THREE.Vector3(0, -0.32, 0))
        .normalize();
    } else if (ik.mode === 'LEDGE') {
      this.tmpPole
        .copy(this.tmpLeft)
        .multiplyScalar(-0.55)
        .addScaledVector(this.tmpFwd, 0.72)
        .add(new THREE.Vector3(0, -0.35, 0))
        .normalize();
    } else {
      this.tmpPole
        .copy(this.tmpFwd)
        .multiplyScalar(0.86)
        .addScaledVector(this.tmpLeft, -0.48)
        .normalize();
    }

    this.solveTwoBoneArmIK(
      j.upperArm_R,
      j.forearm_R,
      j.hand_R,
      ik.rightWorld,
      this.tmpPole,
      ik.weight,
      ik.mode,
      -1,
    );
  }

  private solveTwoBoneArmIK(
    upperArm: THREE.Object3D,
    forearm: THREE.Object3D,
    hand: THREE.Object3D | undefined,
    targetWorld: THREE.Vector3,
    poleWorld: THREE.Vector3,
    weight: number,
    mode: CatchInteractionType,
    sideSign: 1 | -1,
  ): void {
    const parent = upperArm.parent;
    if (!parent) return;

    parent.updateWorldMatrix(true, false);
    upperArm.getWorldPosition(this.tmpS);
    this.tmpT.copy(targetWorld);

    const L1 = this.upperArmLen;
    const L2 = this.forearmToGripLen;

    this.tmpToTarget.subVectors(this.tmpT, this.tmpS);
    const rawDist = this.tmpToTarget.length();
    if (rawDist < 1e-4) return;

    this.tmpDir.copy(this.tmpToTarget).divideScalar(rawDist);
    const minDist = Math.abs(L1 - L2) + 0.025;
    const maxDist = (L1 + L2) * 0.994;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

    // Project pole vector orthogonal to shoulder->target line
    this.tmpBend.copy(poleWorld).addScaledVector(this.tmpDir, -poleWorld.dot(this.tmpDir));
    if (this.tmpBend.lengthSq() < 1e-5) {
      this.tmpBend.set(0, 0, 1).addScaledVector(this.tmpDir, -this.tmpDir.z);
    }
    this.tmpBend.normalize();

    // Analytical law of cosines for elbow position
    const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    this.tmpElbow
      .copy(this.tmpS)
      .addScaledVector(this.tmpDir, L1 * cosAlpha)
      .addScaledVector(this.tmpBend, L1 * sinAlpha);

    // 1. Solve upperArm world rotation (bone extends along local -Y)
    this.tmpUpperDir.subVectors(this.tmpElbow, this.tmpS).normalize();
    this.tmpY.copy(this.tmpUpperDir).negate();
    this.tmpHint.copy(this.tmpBend);
    this.tmpX.crossVectors(this.tmpY, this.tmpHint);
    if (this.tmpX.lengthSq() < 1e-5) {
      this.tmpX.set(1, 0, 0);
    } else {
      this.tmpX.normalize();
    }
    this.tmpZ.crossVectors(this.tmpX, this.tmpY).normalize();
    this.tmpMat.makeBasis(this.tmpX, this.tmpY, this.tmpZ);
    this.tmpWorldQ.setFromRotationMatrix(this.tmpMat);

    parent.getWorldQuaternion(this.tmpParentQ);
    this.tmpLocalQ.copy(this.tmpParentQ).invert().multiply(this.tmpWorldQ);
    upperArm.quaternion.slerp(this.tmpLocalQ, weight);
    upperArm.updateMatrixWorld(true);

    // 2. Solve forearm world rotation (bone extends along local -Y toward exact targetWorld)
    forearm.getWorldPosition(this.tmpElbow);
    this.tmpForeDir.subVectors(this.tmpT, this.tmpElbow);
    if (this.tmpForeDir.lengthSq() < 1e-6) return;
    this.tmpForeDir.normalize();

    this.tmpY.copy(this.tmpForeDir).negate();
    this.tmpX.crossVectors(this.tmpY, this.tmpHint);
    if (this.tmpX.lengthSq() < 1e-5) {
      this.tmpX.set(1, 0, 0);
    } else {
      this.tmpX.normalize();
    }
    this.tmpZ.crossVectors(this.tmpX, this.tmpY).normalize();
    this.tmpMat.makeBasis(this.tmpX, this.tmpY, this.tmpZ);
    this.tmpWorldQ.setFromRotationMatrix(this.tmpMat);

    upperArm.getWorldQuaternion(this.tmpParentQ);
    this.tmpLocalQ.copy(this.tmpParentQ).invert().multiply(this.tmpWorldQ);
    forearm.quaternion.slerp(this.tmpLocalQ, weight);

    // 3. Natural wrist/hand grip orientation (palm wrapping bar or hooking/pressing ledge)
    if (hand) {
      const targetWristX = mode === 'OVERHEAD_SWING' ? 0.22 : -0.35;
      const targetWristZ = mode === 'OVERHEAD_SWING' ? sideSign * -0.08 : sideSign * 0.12;
      hand.rotation.x = THREE.MathUtils.lerp(hand.rotation.x, targetWristX, weight);
      hand.rotation.y = THREE.MathUtils.lerp(hand.rotation.y, 0, weight);
      hand.rotation.z = THREE.MathUtils.lerp(hand.rotation.z, targetWristZ, weight);
    }
  }
}
