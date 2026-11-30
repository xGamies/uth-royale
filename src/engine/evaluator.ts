// Poker hand evaluator: best 5 of 5–7 cards. Pure logic only.
import { cardToString, type Card, type Rank, type Suit } from './deck';

export const HandCategory = {
  HighCard: 0,
  Pair: 1,
  TwoPair: 2,
  ThreeOfAKind: 3,
  Straight: 4,
  Flush: 5,
  FullHouse: 6,
  FourOfAKind: 7,
  StraightFlush: 8,
  RoyalFlush: 9,
} as const;
export type HandCategory = (typeof HandCategory)[keyof typeof HandCategory];

/** i18n keys for hand names (see src/i18n/*.json and glossary.md). */
export const HAND_NAME_KEYS: Readonly<Record<HandCategory, string>> = {
  0: 'hand.highCard',
  1: 'hand.pair',
  2: 'hand.twoPair',
  3: 'hand.threeOfAKind',
  4: 'hand.straight',
  5: 'hand.flush',
  6: 'hand.fullHouse',
  7: 'hand.fourOfAKind',
  8: 'hand.straightFlush',
  9: 'hand.royalFlush',
};

export interface HandResult {
  readonly category: HandCategory;
  /**
   * Ranks that define the made hand, most significant first:
   * pair/trips/quads rank; two-pair high then low; full house trips then pair;
   * straight (flush) top card, 5 for the wheel; flush all five ranks; high card the top rank.
   */
  readonly ranks: readonly Rank[];
  /** Remaining tie-breaking ranks, high to low. */
  readonly kickers: readonly Rank[];
  /** The five cards that make the hand: the made part first, then kickers. Straights run high→low (wheel: 5-4-3-2-A). */
  readonly cards: readonly Card[];
  /** Totally ordered strength: a higher score always beats a lower one, equal scores tie. */
  readonly score: number;
}

const byRankDesc = (a: Card, b: Card): number => b.rank - a.rank;

function makeResult(
  category: HandCategory,
  ranks: readonly Rank[],
  kickers: readonly Card[],
  made: readonly Card[],
): HandResult {
  const kickerRanks = kickers.map((c) => c.rank);
  const tiebreak = [...ranks, ...kickerRanks];
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 16 + (tiebreak[i] ?? 0);
  return { category, ranks, kickers: kickerRanks, cards: [...made, ...kickers], score };
}

/** Highest 5-card straight among the cards (expects them sorted high→low), or null. */
function findStraight(sorted: readonly Card[]): Card[] | null {
  const firstOfRank = new Map<number, Card>();
  for (const c of sorted) if (!firstOfRank.has(c.rank)) firstOfRank.set(c.rank, c);
  for (let high = 14; high >= 5; high--) {
    const run: Card[] = [];
    for (let r = high; r > high - 5; r--) {
      const card = firstOfRank.get(r === 1 ? 14 : r); // the ace plays low in the wheel
      if (!card) break;
      run.push(card);
    }
    if (run.length === 5) return run;
  }
  return null;
}

/** Evaluates the best 5-card poker hand from 5, 6 or 7 distinct cards. */
export function evaluateHand(cards: readonly Card[]): HandResult {
  if (cards.length < 5 || cards.length > 7) {
    throw new RangeError(`evaluateHand needs 5–7 cards, got ${cards.length}`);
  }
  if (new Set(cards.map(cardToString)).size !== cards.length) {
    throw new Error(`Duplicate card in hand: ${cards.map(cardToString).join(' ')}`);
  }

  const sorted = [...cards].sort(byRankDesc);

  const bySuit = new Map<Suit, Card[]>();
  for (const c of sorted) bySuit.set(c.suit, [...(bySuit.get(c.suit) ?? []), c]);
  // With at most 7 cards, at most one suit can hold five or more.
  const flush = [...bySuit.values()].find((g) => g.length >= 5);

  if (flush) {
    const sf = findStraight(flush);
    if (sf) {
      const category = sf[0]!.rank === 14 ? HandCategory.RoyalFlush : HandCategory.StraightFlush;
      return makeResult(category, [sf[0]!.rank], [], sf);
    }
  }

  const byRank = new Map<Rank, Card[]>();
  for (const c of sorted) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
  const groups = [...byRank.values()].sort((a, b) => b.length - a.length || b[0]!.rank - a[0]!.rank);
  // Five or more distinct cards always span at least two ranks.
  const g0 = groups[0]!;
  const g1 = groups[1]!;
  const kickersOutside = (used: readonly Card[], n: number): Card[] =>
    sorted.filter((c) => !used.includes(c)).slice(0, n);

  if (g0.length === 4) {
    return makeResult(HandCategory.FourOfAKind, [g0[0]!.rank], kickersOutside(g0, 1), g0);
  }
  if (g0.length === 3 && g1.length >= 2) {
    return makeResult(HandCategory.FullHouse, [g0[0]!.rank, g1[0]!.rank], [], [...g0, ...g1.slice(0, 2)]);
  }
  if (flush) {
    const top = flush.slice(0, 5);
    return makeResult(HandCategory.Flush, top.map((c) => c.rank), [], top);
  }
  const straight = findStraight(sorted);
  if (straight) {
    return makeResult(HandCategory.Straight, [straight[0]!.rank], [], straight);
  }
  if (g0.length === 3) {
    return makeResult(HandCategory.ThreeOfAKind, [g0[0]!.rank], kickersOutside(g0, 2), g0);
  }
  if (g0.length === 2 && g1.length === 2) {
    const pairs = [...g0, ...g1];
    return makeResult(HandCategory.TwoPair, [g0[0]!.rank, g1[0]!.rank], kickersOutside(pairs, 1), pairs);
  }
  if (g0.length === 2) {
    return makeResult(HandCategory.Pair, [g0[0]!.rank], kickersOutside(g0, 3), g0);
  }
  return makeResult(HandCategory.HighCard, [sorted[0]!.rank], sorted.slice(1, 5), sorted.slice(0, 1));
}

/** 1 if a beats b, -1 if b beats a, 0 on a tie. */
export function compareHands(a: HandResult, b: HandResult): -1 | 0 | 1 {
  return a.score > b.score ? 1 : a.score < b.score ? -1 : 0;
}
