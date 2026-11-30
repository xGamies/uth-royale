import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from './settings';
import { HISTORY_LIMIT, MISTAKE_LIMIT, STATS_STORAGE_KEY, emptyStats, loadStats, overallAccuracy, recordHand, saveStats, type DecisionRecord } from './stats';

const mem = (data: Record<string, string> = {}): KeyValueStore => ({ getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) });

const decision = (street: DecisionRecord['street'], correct: boolean, evLost = 0): DecisionRecord => ({
  street,
  chosen: correct ? 'play4' : 'check',
  best: 'play4',
  correct,
  evLost,
  reasonKey: 'reason.pre.ace',
  reasonParams: { hand: 'A2o' },
  board: [],
});

const hand = (net: number, decisions: DecisionRecord[], bankrollAfter: number) => ({
  at: '2026-11-29T00:00:00Z',
  mode: 'coach' as const,
  hole: ['As', '2d'],
  board: ['Kc', '7h', '3d', '9s', 'Qc'],
  dealer: ['5h', '5c'],
  ante: 25,
  trips: 0,
  decisions,
  outcome: net > 0 ? ('win' as const) : ('lose' as const),
  net,
  bankrollAfter,
});

describe('stats', () => {
  it('counts hands, net, per-street accuracy and EV lost', () => {
    let s = emptyStats(1000);
    s = recordHand(s, hand(50, [decision('preflop', true)], 1050));
    s = recordHand(s, hand(-60, [decision('preflop', false, 0.4), decision('flop', true), decision('river', false, 0.2)], 990));
    expect(s.hands).toBe(2);
    expect(s.net).toBe(-10);
    expect(s.streets.preflop).toEqual({ correct: 1, total: 2 });
    expect(s.streets.flop).toEqual({ correct: 1, total: 1 });
    expect(s.streets.river).toEqual({ correct: 0, total: 1 });
    expect(overallAccuracy(s)).toBeCloseTo(0.5);
    expect(s.evLost).toBeCloseTo(0.6);
    expect(s.bankroll).toEqual([1000, 1050, 990]);
  });

  it('keeps the biggest mistakes, largest first', () => {
    let s = emptyStats(1000);
    for (let i = 1; i <= 15; i++) s = recordHand(s, hand(-1, [decision('river', false, i / 10)], 1000));
    expect(s.mistakes).toHaveLength(MISTAKE_LIMIT);
    expect(s.mistakes[0]!.evLost).toBeCloseTo(1.5);
    expect(s.mistakes.at(-1)!.evLost).toBeCloseTo(0.6);
    expect(s.mistakes[0]!.handId).toBe(15);
  });

  it('keeps only the last 50 hands for review', () => {
    let s = emptyStats(1000);
    for (let i = 0; i < 60; i++) s = recordHand(s, hand(1, [], 1000 + i));
    expect(s.history).toHaveLength(HISTORY_LIMIT);
    expect(s.history[0]!.id).toBe(11);
    expect(s.history.at(-1)!.id).toBe(60);
    expect(s.hands).toBe(60);
  });

  it('persists and ignores junk', () => {
    const store = mem();
    const s = recordHand(emptyStats(1000), hand(10, [decision('flop', true)], 1010));
    expect(saveStats(s, store)).toBe(true);
    expect(loadStats(1000, store)).toEqual(s);
    expect(loadStats(1000, mem({ [STATS_STORAGE_KEY]: '{bad' }))).toEqual(emptyStats(1000));
    expect(loadStats(1000, mem({ [STATS_STORAGE_KEY]: '{"version":2}' }))).toEqual(emptyStats(1000));
    expect(loadStats(500, null)).toEqual(emptyStats(500));
    expect(saveStats(s, null)).toBe(false);
  });
});
