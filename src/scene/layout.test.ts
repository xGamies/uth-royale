import { describe, expect, it } from 'vitest';
import {
  BET_SPOTS,
  CARD_GUARD,
  CARD_HEIGHT,
  CARD_STACK_STEP,
  CARD_THICKNESS,
  FOLD_SPOT,
  HOLE_CARD_SCALE,
  HOLE_CARD_TILT_DEG,
  HOLE_DELIVERY,
  PAY_TABLES,
  PLAYER_CARDS,
  frameTargets,
} from './layout';

describe('layout invariants', () => {
  it('overlapping cards are always at least 0.3 mm apart in height', () => {
    expect(CARD_STACK_STEP).toBeGreaterThanOrEqual(0.0003);
    expect(CARD_STACK_STEP).toBeGreaterThan(CARD_THICKNESS); // a step clears a whole card
  });

  it('the card guard sits exactly where the leaning hole cards rest', () => {
    const h = CARD_HEIGHT * HOLE_CARD_SCALE;
    const tilt = (HOLE_CARD_TILT_DEG * Math.PI) / 180;
    const topEdgeZ = PLAYER_CARDS[0]!.z - (h / 2) * Math.cos(tilt);
    expect(topEdgeZ).toBeGreaterThan(CARD_GUARD.zNear - 0.002); // resting on the guard face…
    expect(topEdgeZ).toBeGreaterThanOrEqual(CARD_GUARD.zNear); // …never inside it
    expect(h * Math.sin(tilt)).toBeLessThan(CARD_GUARD.height); // top edge below the brass cap
  });

  it('cards delivered to the player and folded cards lie clear of the guard', () => {
    const halfLen = (CARD_HEIGHT * HOLE_CARD_SCALE) / 2;
    for (const s of HOLE_DELIVERY) expect(s.z + halfLen).toBeLessThan(CARD_GUARD.zFar);
    expect(FOLD_SPOT.z + halfLen).toBeLessThan(CARD_GUARD.zFar);
  });

  it('hole cards in front of the guard do not overlap each other', () => {
    const w = 0.0635 * HOLE_CARD_SCALE;
    expect(Math.abs(HOLE_DELIVERY[1]!.x - HOLE_DELIVERY[0]!.x)).toBeGreaterThan(w);
    expect(Math.abs(PLAYER_CARDS[1]!.x - PLAYER_CARDS[0]!.x)).toBeGreaterThan(w);
  });

  it('frame targets cover both pay tables, every circle, board, dealer, hole cards and chips', () => {
    const pts = frameTargets();
    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[2]);
    expect(Math.min(...xs)).toBeLessThanOrEqual(PAY_TABLES.blind.x - PAY_TABLES.width / 2);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(PAY_TABLES.trips.x + PAY_TABLES.width / 2);
    expect(Math.min(...zs)).toBeLessThan(-0.37); // dealer cards
    expect(Math.max(...zs)).toBeGreaterThan(0.56); // hole cards and chip stacks
    for (const s of Object.values(BET_SPOTS)) expect(pts.some(([x, , z]) => Math.abs(x - s.x) < 0.06 && Math.abs(z - s.z) < 0.06)).toBe(true);
  });
});
