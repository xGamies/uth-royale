// Every choreography duration in one place. Seconds at Normal speed.

export const SPEEDS = ['normal', 'fast', 'turbo'] as const;
export type Speed = (typeof SPEEDS)[number];

export const SPEED_LABEL_KEYS: Readonly<Record<Speed, string>> = {
  normal: 'speed.normal',
  fast: 'speed.fast',
  turbo: 'speed.turbo',
};

export const TIMINGS = {
  shufflerRun: 0.75,
  dispenseEach: 0.13,
  /** Dealer slide of one card from the tray to its spot. */
  slide: 0.36,
  /** Stagger between consecutive slides (~120 ms). */
  slideStagger: 0.12,
  peekLift: 0.28,
  peekFlip: 0.42,
  flip: 0.38,
  flipStagger: 0.16,
  /** Pause between the turn and river flips (200 ms). */
  turnRiverPause: 0.2,
  /** Hold before the dealer's cards turn (600 ms). */
  revealHold: 0.6,
  revealFlip: 0.65,
  chipArc: 0.38,
  chipStagger: 0.06,
  payout: 0.55,
  rake: 0.6,
  cameraPush: 0.9,
  cameraReturn: 0.8,
  orbit: 3.2,
  banner: 2.2,
} as const;

/** Global time scale per speed; Turbo also skips cinematics. */
export const SPEED_SCALE: Readonly<Record<Speed, number>> = { normal: 1, fast: 1.8, turbo: 4 };

/** Turbo cap for the shuffle + board layout and for the hole/dealer deal (≤ 0.5 s). */
export const TURBO_DEAL_CAP = 0.45;

export interface MotionProfile {
  readonly speed: Speed;
  readonly reducedMotion: boolean;
}

/** Timeline time scale for a profile. Reduced motion shortens everything. */
export function timeScaleFor(p: MotionProfile): number {
  return SPEED_SCALE[p.speed] * (p.reducedMotion ? 2 : 1);
}

/** Camera moves and celebrations are skipped in Turbo and with reduced motion. */
export function cinematicsEnabled(p: MotionProfile): boolean {
  return p.speed !== 'turbo' && !p.reducedMotion;
}

/** Time scale that fits a timeline of `duration` seconds into `cap` seconds (never slows it down). */
export function fitTimeScale(duration: number, cap: number, base: number): number {
  return Math.max(base, duration / cap);
}

export function isSpeed(v: unknown): v is Speed {
  return typeof v === 'string' && (SPEEDS as readonly string[]).includes(v);
}
