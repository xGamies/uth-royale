// Ultimate Texas Hold'em rules. Pure logic only.
import { HandCategory, type HandResult } from './evaluator';

/** Decision points in a hand. "river" is the turn + river decision. */
export type Street = 'preflop' | 'flop' | 'river';

export type PlayMultiple = 1 | 2 | 3 | 4;

/** Play bet sizes allowed on each street, as multiples of the Ante. */
export const PLAY_MULTIPLES: Readonly<Record<Street, readonly PlayMultiple[]>> = {
  preflop: [4, 3],
  flop: [2],
  river: [1],
};

/** Community cards visible while the player decides on each street. */
export const VISIBLE_BOARD_CARDS: Readonly<Record<Street, number>> = {
  preflop: 0,
  flop: 3,
  river: 5,
};

export const HOLE_CARDS = 2;
export const BOARD_CARDS = 5;
/** Player 2 + dealer 2 + board 5. */
export const CARDS_PER_HAND = 2 * HOLE_CARDS + BOARD_CARDS;

/** The dealer needs a pair or better to qualify. */
export const DEALER_QUALIFYING_CATEGORY: HandCategory = HandCategory.Pair;

export function isLegalPlay(street: Street, multiple: number): multiple is PlayMultiple {
  return (PLAY_MULTIPLES[street] as readonly number[]).includes(multiple);
}

export function dealerQualifies(dealer: HandResult): boolean {
  return dealer.category >= DEALER_QUALIFYING_CATEGORY;
}

/** Throws if the opening wager is not playable. Blind always equals Ante. */
export function validateWager(ante: number, trips: number): void {
  if (!Number.isFinite(ante) || ante <= 0) throw new RangeError(`Ante must be a positive amount, got ${ante}`);
  if (!Number.isFinite(trips) || trips < 0) throw new RangeError(`Trips must be zero or more, got ${trips}`);
}

/** Most a player can put on the table in one hand: Ante + Blind + 4x Play + Trips. */
export function maxHandExposure(ante: number, trips: number): number {
  return ante * (2 + 4) + trips;
}

export interface Wager {
  readonly ante: number;
  readonly trips: number;
}

/**
 * Whether a wager is affordable: the player must be able to cover Ante + Blind + Trips and still
 * make the largest Play bet (4× Ante), out of `credits` (bankroll plus anything already on the table).
 */
export function canAfford(wager: Wager, credits: number): boolean {
  return maxHandExposure(wager.ante, wager.trips) <= credits;
}

/** Largest wager to re-bet that fits `credits`, or null if even the minimum Ante doesn't. */
export function affordableRebet(last: Wager, credits: number): Wager | null {
  if (canAfford(last, credits)) return last;
  const noTrips = { ante: last.ante, trips: 0 };
  return canAfford(noTrips, credits) ? noTrips : null;
}
