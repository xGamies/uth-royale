// Seated player POV with a slow breathing drift and a limited look-around.
import * as THREE from 'three';
import { SEAT, frameTargets } from './layout';

const DEG = Math.PI / 180;

export interface SeatCameraOptions {
  /** Max look-around from the rest pose, in degrees. */
  readonly maxYawDeg?: number;
  readonly maxPitchDeg?: number;
  /** ±drift amplitude in degrees (±0.3°). */
  readonly breathDeg?: number;
  readonly reducedMotion?: boolean;
}

export class SeatCamera {
  readonly camera: THREE.PerspectiveCamera;
  private readonly maxYaw: number;
  private readonly maxPitch: number;
  private readonly breath: number;
  private reducedMotion: boolean;
  /** Look offsets in radians: target (from input) and current (smoothed). */
  private readonly target = new THREE.Vector2();
  private readonly current = new THREE.Vector2();
  private dragging: { id: number; x: number; y: number; start: THREE.Vector2 } | null = null;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private detach: (() => void) | null = null;
  /** Animated by the choreography; `weight` 0 = seat view, 1 = fully on the shot. */
  readonly cine = { weight: 0, position: new THREE.Vector3(), target: new THREE.Vector3() };
  private readonly cineMatrix = new THREE.Matrix4();
  private readonly cineQuat = new THREE.Quaternion();
  /** Seat pose after framing for the current aspect and HUD (see `fit`). */
  private pitchDeg: number = SEAT.pitchDeg;
  private readonly eye = new THREE.Vector3(SEAT.eye.x, SEAT.eye.y, SEAT.eye.z);
  /** Fractions of the canvas height covered by the HUD at the top and the bottom. */
  private safe = { top: 0, bottom: 0 };
  private readonly targets = frameTargets().map(([x, y, z]) => new THREE.Vector3(x, y, z));

  constructor(aspect: number, opts: SeatCameraOptions = {}) {
    this.camera = new THREE.PerspectiveCamera(SEAT.fovDeg, aspect, 0.1, 30); // near ≥ 0.1 m keeps depth precision for 0.3 mm card steps
    this.camera.position.set(SEAT.eye.x, SEAT.eye.y, SEAT.eye.z);
    this.maxYaw = (opts.maxYawDeg ?? 9) * DEG;
    this.maxPitch = (opts.maxPitchDeg ?? 6) * DEG;
    this.breath = (opts.breathDeg ?? 0.3) * DEG;
    this.reducedMotion = opts.reducedMotion ?? false;
    this.update(0, 0);
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  /** Mouse: look follows the pointer position. Touch/pen: drag to look, eases back on release. */
  attach(element: HTMLElement): void {
    this.detach?.();
    const onMove = (e: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (e.pointerType === 'mouse') {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        this.target.set(-nx * this.maxYaw, -ny * this.maxPitch);
      } else if (this.dragging && this.dragging.id === e.pointerId) {
        const dx = (e.clientX - this.dragging.x) / rect.width;
        const dy = (e.clientY - this.dragging.y) / rect.height;
        this.target.set(
          THREE.MathUtils.clamp(this.dragging.start.x + dx * this.maxYaw * 3, -this.maxYaw, this.maxYaw),
          THREE.MathUtils.clamp(this.dragging.start.y + dy * this.maxPitch * 3, -this.maxPitch, this.maxPitch),
        );
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') this.dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, start: this.target.clone() };
    };
    const onUp = (e: PointerEvent) => {
      if (this.dragging?.id === e.pointerId) {
        this.dragging = null;
        this.target.set(0, 0);
      }
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.target.set(0, 0);
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('pointerleave', onLeave);
    this.detach = () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('pointerleave', onLeave);
    };
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.fit();
  }

  /** HUD insets as fractions of canvas height; the table is framed inside what's left. */
  setSafeArea(top: number, bottom: number): void {
    this.safe = { top: THREE.MathUtils.clamp(top, 0, 0.4), bottom: THREE.MathUtils.clamp(bottom, 0, 0.45) };
    this.fit();
  }

  private limits(margin = 0.03) {
    return { x: 1 - margin, top: 1 - 2 * this.safe.top - margin, bottom: -1 + 2 * this.safe.bottom + margin };
  }

  /**
   * Frames the table for the current aspect ratio and HUD: the smallest FOV
   * (with a small pitch adjustment) that keeps every frame target inside the safe area; if a wide
   * FOV still isn't enough (e.g. phone landscape), the seat eases back along its view direction.
   */
  fit(): void {
    const cam = this.camera;
    const lim = this.limits();
    const base = new THREE.Vector3(SEAT.eye.x, SEAT.eye.y, SEAT.eye.z);
    const forward = new THREE.Vector3();
    const v = new THREE.Vector3();
    const pitchOffsets = [0];
    for (let d = 0.5; d <= 8; d += 0.5) pitchOffsets.push(-d, d);
    /** Vertical imbalance (|top gap − bottom gap|) if the pose fits, otherwise null. */
    const fits = (fov: number, pitch: number, back: number): number | null => {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.euler.set(pitch * DEG, 0, 0);
      cam.quaternion.setFromEuler(this.euler);
      forward.set(0, 0, -1).applyQuaternion(cam.quaternion);
      cam.position.copy(base).addScaledVector(forward, -back);
      cam.updateMatrixWorld();
      let hi = -Infinity;
      let lo = Infinity;
      for (const p of this.targets) {
        v.copy(p).project(cam);
        if (Math.abs(v.x) > lim.x || v.y > lim.top || v.y < lim.bottom) return null;
        hi = Math.max(hi, v.y);
        lo = Math.min(lo, v.y);
      }
      return Math.abs(lim.top - hi - (lo - lim.bottom));
    };
    for (let back = 0; back <= 1.2001; back += 0.1) {
      for (let fov = SEAT.fovDeg; fov <= 68.001; fov += 0.5) {
        // Of the pitches that fit at this FOV, keep the one closest to the standard ~45° view:
        // a flatter view would shrink the board's ranks (legibility beats centring).
        let best: { dp: number } | null = null;
        for (const dp of pitchOffsets) {
          if (fits(fov, SEAT.pitchDeg + dp, back) !== null) {
            best = { dp };
            break;
          }
        }
        if (best) {
          fits(fov, SEAT.pitchDeg + best.dp, back);
          this.pitchDeg = SEAT.pitchDeg + best.dp;
          this.eye.copy(cam.position);
          this.update(0, 0);
          return;
        }
      }
    }
    // Nothing fits (extremely tall/narrow window): widest view, fully pulled back.
    this.pitchDeg = SEAT.pitchDeg;
    this.eye.copy(cam.position);
    this.update(0, 0);
  }

  update(dt: number, time: number): void {
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 3.5);
    this.current.lerp(this.target, dt === 0 ? 1 : k);
    let yaw = this.current.x;
    let pitch = this.pitchDeg * DEG + this.current.y;
    let bob = 0;
    if (!this.reducedMotion) {
      // Two slow, incommensurate sines read as breathing rather than a loop.
      pitch += this.breath * Math.sin((time * Math.PI * 2) / 5.2);
      yaw += this.breath * 0.6 * Math.sin((time * Math.PI * 2) / 8.7 + 1.3);
      bob = 0.0012 * Math.sin((time * Math.PI * 2) / 5.2 + 0.4);
    }
    this.euler.set(pitch, yaw, 0);
    this.camera.quaternion.setFromEuler(this.euler);
    this.camera.position.copy(this.eye);
    this.camera.position.y += bob;

    // Cinematic layer: blend toward a look-at shot; weight 0 is the seat view.
    const w = this.reducedMotion ? 0 : THREE.MathUtils.clamp(this.cine.weight, 0, 1);
    if (w > 0) {
      this.cineMatrix.lookAt(this.cine.position, this.cine.target, this.camera.up);
      this.cineQuat.setFromRotationMatrix(this.cineMatrix);
      this.camera.position.lerp(this.cine.position, w);
      this.camera.quaternion.slerp(this.cineQuat, w);
    }
  }

  /** Seat eye position (for building cinematic shots relative to it). */
  get seatPosition(): THREE.Vector3 {
    return this.eye.clone();
  }

  dispose(): void {
    this.detach?.();
  }
}
