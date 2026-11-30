// Owns the renderer, scene graph, render loop and quality switching.
import * as THREE from 'three';
import type { TripsPaytablePreset } from '../engine/paytables';
import { SeatCamera } from './camera';
import { CardFactory } from './cards';
import { ChipSystem } from './chips';
import { buildDealerStation, type DealerStation } from './dealer';
import { GoldBurst } from './particles';
import { Shuffler } from './shuffler';
import { createEnvironment } from './environment';
import { Lighting } from './lighting';
import { PostStack } from './post';
import { QUALITY_PRESETS, pixelRatioFor, type QualityLevel, type QualityPreset } from './quality';
import { buildSalon } from './salon';
import { BET_CIRCLE_RADIUS, BET_SPOTS, FELT_Y, FOCUS_POINTS, type BetSpot, type FocusPoint } from './layout';
import type { GpuLimits } from './textures';
import { Table } from './table';

export interface StageOptions {
  readonly quality: QualityLevel;
  readonly tripsPreset: TripsPaytablePreset;
  readonly fourColourDeck: boolean;
  readonly reducedMotion: boolean;
  readonly label: string;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly seat: SeatCamera;
  readonly table: Table;
  readonly cards: CardFactory;
  readonly chips: ChipSystem;
  readonly lighting: Lighting;
  readonly post: PostStack;
  readonly shuffler: Shuffler;
  readonly dealerStation: DealerStation;
  readonly particles = new GoldBurst();
  private preset: QualityPreset;
  private level: QualityLevel;
  private readonly resizeObserver: ResizeObserver;
  /** Called after every rendered frame. */
  readonly frameListeners = new Set<() => void>();
  readonly gpu: GpuLimits;
  /** Where the depth of field is heading; the focus point eases toward it every frame. */
  private readonly focusGoal = new THREE.Vector3();
  private last = performance.now();
  private elapsed = 0;

  private constructor(private readonly container: HTMLElement, opts: StageOptions) {
    this.level = opts.quality;
    this.preset = QUALITY_PRESETS[opts.quality];

    this.renderer = new THREE.WebGLRenderer({ antialias: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // ACES happens in the post stack
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.setAttribute('aria-label', opts.label);
    this.renderer.domElement.classList.add('stage-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x040302);
    this.scene.fog = new THREE.FogExp2(0x0b0706, 0.075);
    this.scene.environmentIntensity = 0.22;

    const { width, height } = this.size();
    this.seat = new SeatCamera(width / height, { reducedMotion: opts.reducedMotion });
    this.seat.attach(this.renderer.domElement);

    this.gpu = {
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
    };
    this.lighting = new Lighting(this.preset);
    this.table = new Table(this.preset, { tripsPreset: opts.tripsPreset }, this.gpu);
    this.cards = new CardFactory(this.gpu.maxAnisotropy, opts.fourColourDeck);
    this.chips = new ChipSystem(this.preset.roundSegments, this.gpu.maxAnisotropy);
    this.shuffler = new Shuffler(this.preset.roundSegments);
    this.dealerStation = buildDealerStation();
    this.chips.fillTray();
    this.scene.add(
      buildSalon(this.preset.roundSegments),
      this.lighting.group,
      this.table.group,
      this.chips.group,
      this.shuffler.group,
      this.dealerStation.group,
      this.particles.points,
    );

    this.post = new PostStack(this.renderer, this.scene, this.seat.camera, this.preset);
    this.setFocus('hole', true);
    this.applyRendererQuality();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  static async create(container: HTMLElement, opts: StageOptions): Promise<Stage> {
    const stage = new Stage(container, opts);
    stage.envHighRes = opts.quality === 'ultra';
    stage.scene.environment = await createEnvironment(stage.renderer, stage.envHighRes);
    // Repaint the felt once web fonts are ready so canvas text uses them.
    void document.fonts?.ready.then(() => stage.table.repaint());
    return stage;
  }

  get quality(): QualityLevel {
    return this.level;
  }

  start(): void {
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  stop(): void {
    this.renderer.setAnimationLoop(null);
  }

  setQuality(level: QualityLevel): void {
    if (level === this.level) return;
    this.level = level;
    this.preset = QUALITY_PRESETS[level];
    this.lighting.applyQuality(this.preset);
    this.table.setFeltResolution(this.preset.feltTextureWidth);
    void this.reloadEnvironment();
    this.post.build(this.preset);
    this.applyRendererQuality();
    this.resize();
  }

  /** Moves the depth-of-field focus to the current beat: hole cards → board → dealer. */
  setFocus(point: FocusPoint, immediate = false): void {
    const p = FOCUS_POINTS[point];
    this.focusGoal.set(p.x, p.y, p.z);
    if (immediate) this.post.focus.copy(this.focusGoal);
  }

  /** Swaps the HDRI resolution when crossing the Ultra boundary. */
  private envHighRes: boolean | null = null;
  private async reloadEnvironment(): Promise<void> {
    const highRes = this.level === 'ultra';
    if (highRes === this.envHighRes) return;
    this.envHighRes = highRes;
    const env = await createEnvironment(this.renderer, highRes);
    this.scene.environment?.dispose();
    this.scene.environment = env;
  }

  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  /** The betting circle under a screen point, if any (for click-to-bet). */
  pickSpot(clientX: number, clientY: number): BetSpot | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.seat.camera);
    const { origin, direction } = this.ray.ray;
    if (direction.y >= 0) return null;
    const t = (FELT_Y - origin.y) / direction.y;
    const x = origin.x + direction.x * t;
    const z = origin.z + direction.z * t;
    for (const [key, s] of Object.entries(BET_SPOTS) as [BetSpot, { x: number; z: number }][]) {
      if (Math.hypot(x - s.x, z - s.z) <= BET_CIRCLE_RADIUS * 1.15) return key;
    }
    return null;
  }

  /** HUD insets in CSS pixels; the camera frames the table inside the remaining area. */
  setSafeArea(topPx: number, bottomPx: number): void {
    const h = Math.max(1, this.container.clientHeight);
    this.seat.setSafeArea(topPx / h, bottomPx / h);
  }

  setReducedMotion(on: boolean): void {
    this.seat.setReducedMotion(on);
  }

  private applyRendererQuality(): void {
    const type = this.preset.shadowType === 'vsm' ? THREE.VSMShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== type) {
      this.renderer.shadowMap.type = type;
      this.lighting.hero.shadow.map?.dispose();
      this.lighting.hero.shadow.map = null;
      // Shadow sampling is compiled into shaders, so materials must rebuild.
      this.scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
        else if (mat) mat.needsUpdate = true;
      });
    }
    this.renderer.setPixelRatio(pixelRatioFor(this.preset, window.devicePixelRatio || 1));
  }

  private size(): { width: number; height: number } {
    return { width: Math.max(1, this.container.clientWidth), height: Math.max(1, this.container.clientHeight) };
  }

  private resize(): void {
    const { width, height } = this.size();
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height);
    this.seat.setAspect(width / height);
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.elapsed += dt;
    this.seat.update(dt, this.elapsed);
    // Follow the focus object every frame (critically damped ease, ~0.3 s to settle).
    this.post.focus.lerp(this.focusGoal, 1 - Math.exp(-dt * 10));
    this.lighting.update(this.elapsed);
    this.shuffler.update(this.elapsed);
    this.particles.update(dt);
    this.chips.update();
    this.post.render(dt);
    for (const listener of this.frameListeners) listener();
  }

  dispose(): void {
    this.stop();
    this.resizeObserver.disconnect();
    this.seat.dispose();
    this.post.dispose();
    this.frameListeners.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
