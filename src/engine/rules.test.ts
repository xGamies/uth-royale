import { describe, expect, it } from 'vitest';
import { parseCards } from './deck';
import { evaluateHand } from './evaluator';
import { CARDS_PER_HAND, dealerQualifies, isLegalPlay, maxHandExposure, validateWager } from './rules';

describe('rules', () => {
  it('allows 4x/3x pre-flop, 2x on the flop and 1x at the river only', () => {
    expect([1, 2, 3, 4].filter((m) => isLegalPlay('preflop', m))).toEqual([3, 4]);
    expect([1, 2, 3, 4].filter((m) => isLegalPlay('flop', m))).toEqual([2]);
    expect([1, 2, 3, 4].filter((m) => isLegalPlay('river', m))).toEqual([1]);
  });

  it('dealer qualifies with a pair or better, not with high card', () => {
    expect(dealerQualifies(evaluateHand(parseCards('2c 2d 9h 7s 5c 4d Kh')))).toBe(true);
    expect(dealerQualifies(evaluateHand(parseCards('Ac Kd 9h 7s 5c 3d 2h')))).toBe(false);
  });

  it('validates the opening wager', () => {
    expect(() => validateWager(10, 0)).not.toThrow();
    expect(() => validateWager(0, 0)).toThrow(RangeError);
    expect(() => validateWager(Number.NaN, 0)).toThrow(RangeError);
    expect(() => validateWager(10, -1)).toThrow(RangeError);
    expect(() => validateWager(10, Infinity)).toThrow(RangeError);
  });

  it('max exposure is Ante + Blind + 4x Play + Trips', () => {
    expect(maxHandExposure(10, 5)).toBe(65);
    expect(CARDS_PER_HAND).toBe(9);
  });
});
