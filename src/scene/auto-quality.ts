// Automatic quality: device hints can't see a weak GPU, so measure the real frame rate and step down
// while it's too low. Only used until the player picks a quality. It never steps up and never picks Ultra.
import { QUALITY_LEVELS, type QualityLevel } from './quality';

/** Below this average, the table doesn't feel smooth. */
export const MIN_SMOOTH_FPS = 40;
/** Ignored after start and after every step: loading and shader compiles cause one-off hitches. */
export const WARMUP_MS = 3000;
/** Length of one measurement. */
export const WINDOW_MS = 4000;
/** A longer gap than this means the page was paused, not slow. */
const PAUSE_MS = 2000;
/** If a step didn't help by this much, the limit isn't the GPU (e.g. a 30 fps battery saver), so stop. */
const MIN_GAIN = 1.1;

export class AutoQuality {
  private last: number | null = null;
  private warmup = WARMUP_MS;
  private time = 0;
  private frames = 0;
  private fpsBeforeStep: number | null = null;
  private stopped = false;

  /** Starts measuring again, e.g. after the page was hidden or while the splash is up. */
  reset(): void {
    this.last = null;
    this.warmup = WARMUP_MS;
    this.time = 0;
    this.frames = 0;
  }

  /** Call once per rendered frame. Returns the lower level to switch to, or null to stay. */
  frame(now: number, level: QualityLevel): QualityLevel | null {
    if (this.stopped) return null;
    const dt = this.last === null ? 0 : now - this.last;
    this.last = now;
    if (dt <= 0) return null;
    if (dt > PAUSE_MS) {
      this.reset();
      this.last = now;
      return null;
    }
    if (this.warmup > 0) {
      this.warmup -= dt;
      return null;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW_MS) return null;

    const fps = (this.frames * 1000) / this.time;
    this.time = 0;
    this.frames = 0;
    if (fps >= MIN_SMOOTH_FPS) {
      this.fpsBeforeStep = null;
      return null;
    }
    if (this.fpsBeforeStep !== null && fps < this.fpsBeforeStep * MIN_GAIN) {
      this.stopped = true;
      return null;
    }
    const lower = QUALITY_LEVELS[QUALITY_LEVELS.indexOf(level) - 1];
    if (!lower) {
      this.stopped = true;
      return null;
    }
    this.fpsBeforeStep = fps;
    this.warmup = WARMUP_MS;
    return lower;
  }
}
