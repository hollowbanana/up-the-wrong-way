import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { GraphicsSettings } from '../types';

export class RendererManager {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly composer: EffectComposer;

  private readonly bloomPass: UnrealBloomPass;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
  };
  private readonly dustPoints: THREE.Points;
  private readonly dustBasePositions: Float32Array;
  private readonly managedTextures = new Set<THREE.Texture>();
  private readonly managedMaterials = new Set<THREE.MeshStandardMaterial>();
  private readonly savedMaps = new WeakMap<THREE.MeshStandardMaterial, THREE.Texture | null>();

  private postProcessingEnabled = true;
  private envEffectsLevel: GraphicsSettings['environmentalEffects'] = 'medium';
  private contextLost = false;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const width = Math.max(canvas.clientWidth || window.innerWidth, 1);
    const height = Math.max(canvas.clientHeight || window.innerHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#6e7680', 0.0085);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.15, 220);

    // Atmospheric gradient sky dome
    this.skyUniforms = {
      uZenith: { value: new THREE.Color('#253447') },
      uHorizon: { value: new THREE.Color('#8e9296') },
      uGround: { value: new THREE.Color('#282b30') },
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, -1.0, 1.0);
          vec3 col = h >= 0.0
            ? mix(uHorizon, uZenith, pow(max(h, 1e-4), 0.55))
            : mix(uHorizon, uGround, pow(max(-h, 1e-4), 0.45));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    // Balanced 3-point industrial world rig
    this.hemiLight = new THREE.HemisphereLight('#c8d5e4', '#3b3733', 1.25);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff1dc', 2.45);
    this.keyLight.position.set(18, 32, 16);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    const d = 24;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight('#7fa2c9', 0.65);
    this.rimLight.position.set(-16, 14, -18);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    // Floating construction dust particles (environmental effects)
    const count = 260;
    this.dustBasePositions = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 34;
      const y = Math.random() * 20 + 0.5;
      const z = (Math.random() - 0.5) * 34;
      this.dustBasePositions[i * 3] = x;
      this.dustBasePositions[i * 3 + 1] = y;
      this.dustBasePositions[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#d8d4c8',
      size: 0.09,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    // Single EffectComposer pipeline with selective UnrealBloomPass + OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.42, 0.9);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
  }

  registerManagedTexture(tex: THREE.Texture): void {
    this.managedTextures.add(tex);
  }

  registerManagedMaterial(mat: THREE.MeshStandardMaterial): void {
    this.managedMaterials.add(mat);
    if (!this.savedMaps.has(mat)) {
      this.savedMaps.set(mat, mat.map ?? null);
    }
  }

  private readonly targetFogColor = new THREE.Color('#6f757c');
  private readonly targetZenithColor = new THREE.Color('#223142');
  private readonly targetHorizonColor = new THREE.Color('#949490');
  private atmosphereInitialized = false;

  setAtmosphere(fogColor: string, zenith: string, horizon: string): void {
    this.targetFogColor.set(fogColor);
    this.targetZenithColor.set(zenith);
    this.targetHorizonColor.set(horizon);
    if (!this.atmosphereInitialized) {
      this.atmosphereInitialized = true;
      this.fog.color.copy(this.targetFogColor);
      this.skyUniforms.uZenith.value.copy(this.targetZenithColor);
      this.skyUniforms.uHorizon.value.copy(this.targetHorizonColor);
    }
  }

  applyGraphicsSettings(settings: GraphicsSettings): void {
    // 1. Pixel ratio scaling by preset
    const dpr = window.devicePixelRatio || 1;
    const cap =
      settings.preset === 'ultra'
        ? 2
        : settings.preset === 'medium'
          ? 1.5
          : settings.preset === 'low'
            ? 1.1
            : 0.85;
    this.renderer.setPixelRatio(Math.min(dpr, cap));

    // 2. Shadows
    const shadowsOn = settings.shadows !== 'off';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.keyLight.castShadow = shadowsOn;
    const mapSize =
      settings.shadows === 'high' ? 2048 : settings.shadows === 'medium' ? 1024 : 512;
    if (this.keyLight.shadow.mapSize.x !== mapSize) {
      this.keyLight.shadow.mapSize.set(mapSize, mapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }

    // 3. Ambient lighting
    if (settings.ambientLighting === 'high') {
      this.hemiLight.intensity = 1.3;
      this.rimLight.intensity = 0.72;
    } else if (settings.ambientLighting === 'medium') {
      this.hemiLight.intensity = 1.15;
      this.rimLight.intensity = 0.4;
    } else {
      this.hemiLight.intensity = 1.45;
      this.rimLight.intensity = 0.0;
    }

    // 4. Post-processing (selective bloom)
    this.postProcessingEnabled = settings.postProcessing;
    this.bloomPass.enabled = settings.postProcessing;

    // 5. Texture quality (anisotropy & potato flat-shading fallback)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const targetAniso =
      settings.textureQuality === 'high'
        ? Math.min(8, maxAniso)
        : settings.textureQuality === 'medium'
          ? Math.min(4, maxAniso)
          : 1;
    for (const tex of this.managedTextures) {
      tex.anisotropy = targetAniso;
      tex.needsUpdate = true;
    }
    const useFlatPotato = settings.textureQuality === 'potato';
    for (const mat of this.managedMaterials) {
      const origMap = this.savedMaps.get(mat) ?? null;
      const desiredMap = useFlatPotato ? null : origMap;
      if (mat.map !== desiredMap) {
        mat.map = desiredMap;
        mat.needsUpdate = true;
      }
    }

    // 6. Environmental effects
    this.envEffectsLevel = settings.environmentalEffects;
    this.dustPoints.visible = settings.environmentalEffects !== 'off';
    const dustMat = this.dustPoints.material as THREE.PointsMaterial;
    dustMat.opacity = settings.environmentalEffects === 'high' ? 0.48 : 0.25;

    // 7. Draw distance & fog density (balanced so distant silhouettes fade while climbing routes stay crisp)
    this.camera.far = Math.max(160, settings.drawDistance + 220);
    this.camera.updateProjectionMatrix();
    this.skyMesh.scale.setScalar((this.camera.far * 0.85) / 180);
    this.fog.density =
      settings.environmentalEffects === 'off'
        ? 0.0020
        : Math.max(0.0024, 0.72 / Math.max(settings.drawDistance, 45));

    this.resize();
  }

  async warmupShaders(): Promise<void> {
    if (this.contextLost) return;
    try {
      const prevTarget = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.composer.readBuffer);
      await this.renderer.compileAsync(this.scene, this.camera);
      this.renderer.setRenderTarget(prevTarget);
      this.composer.render();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    } catch {
      // Safe fallback on software WebGL
    }
  }

  updateAtmosphere(dt: number, focusPos: THREE.Vector3): void {
    this.elapsed += dt;

    // Smooth atmospheric color transition between regions
    const lerpRate = 1 - Math.exp(-2.2 * Math.max(dt, 0.001));
    this.fog.color.lerp(this.targetFogColor, lerpRate);
    this.skyUniforms.uZenith.value.lerp(this.targetZenithColor, lerpRate);
    this.skyUniforms.uHorizon.value.lerp(this.targetHorizonColor, lerpRate);

    // Keep sky dome and shadow frustum centered on player; shift light angle across regions
    this.skyMesh.position.copy(focusPos);
    const discardedT = THREE.MathUtils.clamp((focusPos.y - 62.0) / 16.0, 0, 1);
    const machineT = THREE.MathUtils.clamp((focusPos.y - 154.0) / 16.0, 0, 1);
    const neighborhoodT = THREE.MathUtils.clamp((focusPos.y - 280.0) / 16.0, 0, 1);
    const aboveT = THREE.MathUtils.clamp((focusPos.y - 402.0) / 18.0, 0, 1);
    const topT = THREE.MathUtils.clamp((focusPos.y - 552.0) / 18.0, 0, 1);
    const quietT = THREE.MathUtils.clamp((focusPos.y - 660.0) / 12.0, 0, 1);
    const sunX = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(18, 25, discardedT), 14, machineT),
          22,
          neighborhoodT,
        ),
        30,
        aboveT,
      ),
      26,
      topT,
    );
    const sunY = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(30, 22, discardedT), 34, machineT),
          38,
          neighborhoodT,
        ),
        44,
        aboveT,
      ),
      34,
      topT,
    );
    const sunZ = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(16, 14, discardedT), 18, machineT),
          20,
          neighborhoodT,
        ),
        26,
        aboveT,
      ),
      32,
      topT,
    );
    this.keyLight.position.set(focusPos.x + sunX, focusPos.y + sunY, focusPos.z + sunZ);
    this.keyLight.target.position.copy(focusPos);
    this.keyLight.target.updateMatrixWorld();

    // Subtle altitude-driven exposure/lighting shift across Regions 01-06 (warm golden calm at THE TOP)
    const altT = THREE.MathUtils.clamp(focusPos.y / 64.0, 0, 1);
    const machineLightBoost = machineT * 0.15;
    const neighborhoodBoost = neighborhoodT * 0.12;
    const aboveWarmSun = aboveT * (0.14 + Math.max(0, Math.sin(this.elapsed * 0.08)) * 0.16);
    const topGoldenWarmth = topT * 0.18 + quietT * 0.12;
    this.keyLight.intensity =
      2.35 + altT * 0.35 + machineLightBoost + neighborhoodBoost + aboveWarmSun + topGoldenWarmth + Math.sin(this.elapsed * 0.17) * 0.06;

    // Gentle golden dust motes in THE QUIET PLACE and THE TOP
    const dustMat = this.dustPoints.material as THREE.PointsMaterial;
    dustMat.color.setRGB(
      THREE.MathUtils.lerp(0.85, 0.98, topT),
      THREE.MathUtils.lerp(0.83, 0.89, topT),
      THREE.MathUtils.lerp(0.78, 0.72, topT),
    );

    // Animate construction & junkyard dust motes when enabled (faster horizontal drift higher up in wind)
    if (this.envEffectsLevel !== 'off') {
      const attr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const speed = this.envEffectsLevel === 'high' ? 1.0 : 0.5;
      const windDrift = 0.6 + altT * 1.4 + discardedT * 0.8;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = this.dustBasePositions[i];
        const by = this.dustBasePositions[i + 1];
        const bz = this.dustBasePositions[i + 2];
        arr[i] = focusPos.x + bx + Math.sin(this.elapsed * 0.45 * speed + by) * windDrift;
        arr[i + 1] = focusPos.y + ((by + this.elapsed * 0.18 * speed) % 20) - 2;
        arr[i + 2] = focusPos.z + bz + Math.cos(this.elapsed * 0.35 * speed + bx) * 0.6;
      }
      attr.needsUpdate = true;
    }
  }

  render(): void {
    if (this.contextLost) return;
    if (this.postProcessingEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(parent?.clientWidth || window.innerWidth, 1);
    const height = Math.max(parent?.clientHeight || window.innerHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
  };

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.composer.dispose();
    this.renderer.dispose();
  }
}
