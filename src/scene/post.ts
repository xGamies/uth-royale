// Post-processing: depth of field → bloom, ACES tone mapping, vignette, grain → SMAA (+ MSAA).
import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import type { QualityPreset } from './quality';

const SMAA_PRESETS: Record<QualityPreset['smaa'], SMAAPreset> = {
  low: SMAAPreset.LOW,
  medium: SMAAPreset.MEDIUM,
  high: SMAAPreset.HIGH,
  ultra: SMAAPreset.ULTRA,
};

/**
 * Legibility over cinema: nothing within SHARP_ZONE metres of the focus point
 * is blurred, so the hole cards, circles, board and pay tables stay crisp whatever is in focus.
 * Blur then ramps up to full at FOCUS_RANGE, which only the salon reaches.
 */
const SHARP_ZONE = 1.1;
const FOCUS_RANGE = 3.2;
const BOKEH_SCALE = 1.6;

/** Adds a sharp zone to postprocessing's circle-of-confusion shader. */
function addSharpZone(dof: DepthOfFieldEffect): void {
  const mat = dof.cocMaterial;
  const from = 'smoothstep(0.0,focusRange,abs(signedDistance))';
  if (!mat.fragmentShader.includes(from)) {
    console.warn('DoF sharp zone: shader changed upstream; falling back to the plain ramp');
    return;
  }
  mat.uniforms['sharpZone'] = new THREE.Uniform(SHARP_ZONE);
  mat.fragmentShader = 'uniform float sharpZone;\n' + mat.fragmentShader.replace(from, 'smoothstep(sharpZone,focusRange,abs(signedDistance))');
  mat.needsUpdate = true;
}

export class PostStack {
  readonly composer: EffectComposer;
  /** World-space point the depth of field follows; the stage moves it every frame. */
  readonly focus = new THREE.Vector3(0, 0.76, 0.53);
  private bloom: BloomEffect | null = null;
  private readonly bloomBase = 0.5;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    quality: QualityPreset,
  ) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
    this.build(quality);
  }

  /** Rebuilds the pass chain for a quality preset. */
  build(q: QualityPreset): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.removeAllPasses();
    this.composer.multisampling = Math.min(q.msaaSamples, this.renderer.capabilities.maxSamples);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    if (q.depthOfField) {
      const dof = new DepthOfFieldEffect(this.camera, {
        focusDistance: 1,
        focusRange: FOCUS_RANGE,
        bokehScale: BOKEH_SCALE,
        resolutionScale: q.dofResolution,
      });
      addSharpZone(dof);
      dof.target = this.focus; // focus distance is recomputed from this point every frame
      this.composer.addPass(new EffectPass(this.camera, dof));
    }

    const effects = [];
    this.bloom = null;
    if (q.bloom) {
      this.bloom = new BloomEffect({ luminanceThreshold: 1.05, luminanceSmoothing: 0.3, intensity: this.bloomBase, mipmapBlur: true, radius: 0.7 });
      effects.push(this.bloom);
    }
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
    effects.push(new VignetteEffect({ offset: 0.35, darkness: 0.5 }));
    if (q.filmGrain) {
      const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
      grain.blendMode.opacity.value = 0.035;
      effects.push(grain);
    }
    this.composer.addPass(new EffectPass(this.camera, ...effects));
    this.composer.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: SMAA_PRESETS[q.smaa] })));
  }

  /** Brief bloom boost for wins; 1 = normal. */
  setBloomBoost(multiplier: number): void {
    if (this.bloom) this.bloom.intensity = this.bloomBase * multiplier;
  }

  /** Call after renderer.setSize / setPixelRatio: the composer sizes its targets from the renderer's pixel ratio. */
  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  render(delta: number): void {
    this.composer.render(delta);
  }

  dispose(): void {
    this.composer.dispose();
  }
}
