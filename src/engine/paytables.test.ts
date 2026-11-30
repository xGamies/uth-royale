import { describe, expect, it } from 'vitest';
import { HandCategory } from './evaluator';
import {
  BLIND_PAYTABLE,
  DEFAULT_PAYTABLES,
  DEFAULT_TRIPS_PAYTABLE_PRESET,
  TRIPS_PAYTABLE_HOUSE,
  TRIPS_PAYTABLE_PRESETS,
  TRIPS_PAYTABLE_PRESET_IDS,
  TRIPS_PAYTABLE_PRESET_LABEL_KEYS,
  TRIPS_PAYTABLE_STANDARD,
  formatOdds,
  isTripsPaytablePreset,
  payTablesFor,
  payoutMultiplier,
} from './paytables';

describe('Blind pay table', () => {
  it.each([
    [HandCategory.RoyalFlush, 500],
    [HandCategory.StraightFlush, 50],
    [HandCategory.FourOfAKind, 10],
    [HandCategory.FullHouse, 3],
    [HandCategory.Flush, 1.5],
    [HandCategory.Straight, 1],
    [HandCategory.ThreeOfAKind, 0],
    [HandCategory.TwoPair, 0],
    [HandCategory.Pair, 0],
    [HandCategory.HighCard, 0],
  ])('category %i pays %f', (cat, mult) => {
    expect(payoutMultiplier(BLIND_PAYTABLE, cat)).toBe(mult);
  });
});

describe('Trips pay table presets', () => {
  //              category                      House  Standard
  it.each([
    [HandCategory.RoyalFlush, 50, 50],
    [HandCategory.StraightFlush, 40, 40],
    [HandCategory.FourOfAKind, 30, 30],
    [HandCategory.FullHouse, 8, 9],
    [HandCategory.Flush, 6, 7],
    [HandCategory.Straight, 5, 4],
    [HandCategory.ThreeOfAKind, 3, 3],
    [HandCategory.TwoPair, 0, 0],
    [HandCategory.Pair, 0, 0],
    [HandCategory.HighCard, 0, 0],
  ])('category %i pays %f (House) / %f (Standard)', (cat, house, standard) => {
    expect(payoutMultiplier(TRIPS_PAYTABLE_HOUSE, cat)).toBe(house);
    expect(payoutMultiplier(TRIPS_PAYTABLE_STANDARD, cat)).toBe(standard);
  });

  it('defaults to House', () => {
    expect(DEFAULT_TRIPS_PAYTABLE_PRESET).toBe('house');
    expect(DEFAULT_PAYTABLES.trips).toBe(TRIPS_PAYTABLE_HOUSE);
    expect(DEFAULT_PAYTABLES.blind).toBe(BLIND_PAYTABLE);
  });

  it('payTablesFor swaps only the Trips table', () => {
    expect(payTablesFor('standard')).toEqual({ blind: BLIND_PAYTABLE, trips: TRIPS_PAYTABLE_STANDARD });
    expect(payTablesFor('house')).toEqual({ blind: BLIND_PAYTABLE, trips: TRIPS_PAYTABLE_HOUSE });
  });

  it('lists every preset once, each with a label key', () => {
    expect([...TRIPS_PAYTABLE_PRESET_IDS].sort()).toEqual(Object.keys(TRIPS_PAYTABLE_PRESETS).sort());
    for (const id of TRIPS_PAYTABLE_PRESET_IDS) expect(TRIPS_PAYTABLE_PRESET_LABEL_KEYS[id]).toMatch(/^paytable\.trips\./);
  });

  it('recognises valid preset ids only', () => {
    expect(isTripsPaytablePreset('house')).toBe(true);
    expect(isTripsPaytablePreset('standard')).toBe(true);
    expect(isTripsPaytablePreset('vegas')).toBe(false);
    expect(isTripsPaytablePreset('toString')).toBe(false);
    expect(isTripsPaytablePreset(1)).toBe(false);
    expect(isTripsPaytablePreset(undefined)).toBe(false);
  });
});

describe('formatOdds', () => {
  it('formats odds', () => {
    expect(formatOdds(BLIND_PAYTABLE[HandCategory.Flush]!)).toBe('3:2');
    expect(formatOdds(BLIND_PAYTABLE[HandCategory.RoyalFlush]!)).toBe('500:1');
  });
});
