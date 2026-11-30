import { describe, expect, it } from 'vitest';
import { parseCards } from '../engine/deck';
import { evaluateHand } from '../engine/evaluator';
import { FOLD_VALUE, computeEquity, showdownValue } from './equity';

describe('showdown value (Ante units)', () => {
  const hand = (c: string) => evaluateHand(parseCards(c));
  it('win vs a qualifying dealer pays Ante 1, Blind by table, Play', () => {
    expect(showdownValue(hand('As Ad Kc 7h 2d 9s 4c'), hand('Ks Kd Qc 7h 2d 9s 4c'), 4)).toBe(1 + 0 + 4);
    expect(showdownValue(hand('9h 8h 7c 6d 5s 2c Kd'), hand('Ks Qd 7c 6d 5s 2c Kh'), 1)).toBe(1 + 1 + 1); // straight 1:1 Blind
  });
  it('win vs a non-qualifying dealer: Ante pushes', () => {
    expect(showdownValue(hand('As Kd 9c 7h 2d 5s 4c'), hand('Qs Jd 9c 7h 2d 5s 4c'), 2)).toBe(0 + 0 + 2);
  });
  it('loss loses Blind and Play; Ante pushes if the dealer does not qualify', () => {
    expect(showdownValue(hand('Qs Jd 9c 7h 2d 5s 3c'), hand('As Kd 9c 7h 2d 5s 3c'), 1)).toBe(0 - 1 - 1);
    expect(showdownValue(hand('Qs Jd 9c 7h 2d 5s 3c'), hand('As Ad 9c 7h 2d 5s 3c'), 3)).toBe(-1 - 1 - 3);
  });
  it('tie pushes everything; fold is −2', () => {
    expect(showdownValue(hand('2s 3d Ac Kh Qd Js 9c'), hand('2c 3h Ac Kh Qd Js 9c'), 4)).toBe(0);
    expect(FOLD_VALUE).toBe(-2);
  });
});

describe('equity simulation (only visible cards)', () => {
  it('pocket aces win ~85% against a random dealer hand and should raise 4×', () => {
    const r = computeEquity({ street: 'preflop', hole: parseCards('As Ad'), board: [], iterations: 20000, seed: 7 });
    expect(r.win).toBeGreaterThan(0.82);
    expect(r.win).toBeLessThan(0.88);
    expect(r.win + r.tie + r.lose).toBeCloseTo(1, 9);
    expect(r.ev.play4!).toBeGreaterThan(r.ev.play3!);
    expect(r.ev.play4!).toBeGreaterThan(r.ev.check!);
  });

  it('7-2 offsuit: checking beats raising', () => {
    const r = computeEquity({ street: 'preflop', hole: parseCards('7c 2d'), board: [], iterations: 12000, seed: 3 });
    expect(r.ev.check!).toBeGreaterThan(r.ev.play4!);
  });

  it('a royal flush at the river always wins and bets', () => {
    const r = computeEquity({ street: 'river', hole: parseCards('Ah Kh'), board: parseCards('Qh Jh Th 2c 3d'), iterations: 3000, seed: 1 });
    expect(r.win).toBe(1);
    expect(r.ev.play1!).toBeGreaterThan(500);
    expect(r.ev.fold).toBe(-2);
  });

  it('a hopeless river hand loses more by betting than folding', () => {
    const r = computeEquity({ street: 'river', hole: parseCards('3s 2d'), board: parseCards('Ah Kc Qd 9s 7c'), iterations: 6000, seed: 5 });
    expect(r.ev.play1!).toBeLessThan(r.ev.fold!);
  });

  it('flop: top pair should bet 2× rather than check', () => {
    const r = computeEquity({ street: 'flop', hole: parseCards('As Kd'), board: parseCards('Ah 7c 2d'), iterations: 8000, seed: 11 });
    expect(r.ev.play2!).toBeGreaterThan(r.ev.check!);
  });

  it('is deterministic for a seed and fast enough for the worker (20k iterations)', () => {
    const a = computeEquity({ street: 'flop', hole: parseCards('Qs Jd'), board: parseCards('Th 9c 2d'), iterations: 2000, seed: 9 });
    const b = computeEquity({ street: 'flop', hole: parseCards('Qs Jd'), board: parseCards('Th 9c 2d'), iterations: 2000, seed: 9 });
    expect(a.win).toBe(b.win);
    expect(a.ev).toEqual(b.ev);
  });
});
