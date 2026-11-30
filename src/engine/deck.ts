// Cards, deck and shuffling. Pure logic only: no DOM/Three imports.

export const SUITS = ['s', 'h', 'd', 'c'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
/** 2..10, J = 11, Q = 12, K = 13, A = 14. */
export type Rank = (typeof RANKS)[number];

export interface Card {
  readonly rank: Rank;
  readonly suit: Suit;
}

/** Returns an integer in [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number;

const UINT32_RANGE = 2 ** 32;

/**
 * Unbiased random integer from the platform CSPRNG (Web Crypto).
 * Uses rejection sampling so no value is favoured by the modulo.
 */
export const cryptoRandomInt: RandomInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > UINT32_RANGE) {
    throw new RangeError(`maxExclusive must be an integer in 1..2^32, got ${maxExclusive}`);
  }
  const limit = Math.floor(UINT32_RANGE / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    const x = buf[0]!;
    if (x < limit) return x % maxExclusive;
  }
};

/** A fresh, ordered 52-card deck. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit });
  return deck;
}

/** Fisher–Yates shuffle. Returns a new array and leaves the input untouched. */
export function shuffle<T>(items: readonly T[], rng: RandomInt = cryptoRandomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A freshly shuffled 52-card deck (the game reshuffles every hand). */
export function newShuffledDeck(rng: RandomInt = cryptoRandomInt): Card[] {
  return shuffle(createDeck(), rng);
}

const RANK_CHARS: Record<Rank, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

/** Short code such as "As", "Td", "2c". Also a stable identity key. */
export function cardToString(card: Card): string {
  return RANK_CHARS[card.rank] + card.suit;
}

/** Parses a code such as "As" or "Td" (case-insensitive rank, lower-case suit). */
export function parseCard(code: string): Card {
  const match = /^([2-9TJQKA])([shdc])$/i.exec(code.trim());
  if (!match) throw new Error(`Invalid card code: "${code}"`);
  const rankChar = match[1]!.toUpperCase();
  const rank = RANKS.find((r) => RANK_CHARS[r] === rankChar)!;
  return { rank, suit: match[2]!.toLowerCase() as Suit };
}

/** Parses a space-separated list such as "As Kd 7h". */
export function parseCards(codes: string): Card[] {
  return codes.trim().split(/\s+/).filter(Boolean).map(parseCard);
}

export function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}
