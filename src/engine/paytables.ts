// Pay tables as data. Swap these objects to change the game's odds.
import { HandCategory } from './evaluator';

/** Odds of `win` to `per`, e.g. 3:2 is { win: 3, per: 2 }. */
export interface Odds {
  readonly win: number;
  readonly per: number;
}

/** Hands not listed do not pay (Blind: push; Trips: lose). */
export type PayTable = Readonly<Partial<Record<HandCategory, Odds>>>;

export interface PayTables {
  readonly blind: PayTable;
  readonly trips: PayTable;
}

/** Blind pays only when the player beats the dealer. */
export const BLIND_PAYTABLE: PayTable = {
  [HandCategory.RoyalFlush]: { win: 500, per: 1 },
  [HandCategory.StraightFlush]: { win: 50, per: 1 },
  [HandCategory.FourOfAKind]: { win: 10, per: 1 },
  [HandCategory.FullHouse]: { win: 3, per: 1 },
  [HandCategory.Flush]: { win: 3, per: 2 },
  [HandCategory.Straight]: { win: 1, per: 1 },
};

/** Trips pays on the player's own hand, regardless of the dealer. */
export const TRIPS_PAYTABLE_HOUSE: PayTable = {
  [HandCategory.RoyalFlush]: { win: 50, per: 1 },
  [HandCategory.StraightFlush]: { win: 40, per: 1 },
  [HandCategory.FourOfAKind]: { win: 30, per: 1 },
  [HandCategory.FullHouse]: { win: 8, per: 1 },
  [HandCategory.Flush]: { win: 6, per: 1 },
  [HandCategory.Straight]: { win: 5, per: 1 },
  [HandCategory.ThreeOfAKind]: { win: 3, per: 1 },
};

/** The most common Trips pay table. */
export const TRIPS_PAYTABLE_STANDARD: PayTable = {
  [HandCategory.RoyalFlush]: { win: 50, per: 1 },
  [HandCategory.StraightFlush]: { win: 40, per: 1 },
  [HandCategory.FourOfAKind]: { win: 30, per: 1 },
  [HandCategory.FullHouse]: { win: 9, per: 1 },
  [HandCategory.Flush]: { win: 7, per: 1 },
  [HandCategory.Straight]: { win: 4, per: 1 },
  [HandCategory.ThreeOfAKind]: { win: 3, per: 1 },
};

export const TRIPS_PAYTABLE_PRESETS = {
  house: TRIPS_PAYTABLE_HOUSE,
  standard: TRIPS_PAYTABLE_STANDARD,
} as const satisfies Record<string, PayTable>;

export type TripsPaytablePreset = keyof typeof TRIPS_PAYTABLE_PRESETS;

/** Presets in display order. */
export const TRIPS_PAYTABLE_PRESET_IDS: readonly TripsPaytablePreset[] = ['house', 'standard'];

export const DEFAULT_TRIPS_PAYTABLE_PRESET: TripsPaytablePreset = 'house';

/** i18n keys for each preset's name. */
export const TRIPS_PAYTABLE_PRESET_LABEL_KEYS: Readonly<Record<TripsPaytablePreset, string>> = {
  house: 'paytable.trips.house',
  standard: 'paytable.trips.standard',
};

export function isTripsPaytablePreset(value: unknown): value is TripsPaytablePreset {
  return typeof value === 'string' && Object.hasOwn(TRIPS_PAYTABLE_PRESETS, value);
}

/** The full set of pay tables for a Trips preset. */
export function payTablesFor(preset: TripsPaytablePreset): PayTables {
  return { blind: BLIND_PAYTABLE, trips: TRIPS_PAYTABLE_PRESETS[preset] };
}

export const DEFAULT_PAYTABLES: PayTables = payTablesFor(DEFAULT_TRIPS_PAYTABLE_PRESET);

/** Profit per unit staked for this hand, or 0 if the table doesn't list it. */
export function payoutMultiplier(table: PayTable, category: HandCategory): number {
  const odds = table[category];
  return odds ? odds.win / odds.per : 0;
}

/** "3:2", "500:1". */
export function formatOdds(odds: Odds): string {
  return `${odds.win}:${odds.per}`;
}
