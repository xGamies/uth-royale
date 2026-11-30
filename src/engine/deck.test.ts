import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cardToString,
  createDeck,
  cryptoRandomInt,
  newShuffledDeck,
  parseCard,
  parseCards,
  sameCard,
  shuffle,
  type RandomInt,
} from './deck';

/** Deterministic RNG for tests: a small LCG. */
function seeded(seed: number): RandomInt {
  let s = seed >>> 0;
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s % n;
  };
}

describe('createDeck', () => {
  it('has 52 distinct cards, 13 per suit', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map(cardToString)).size).toBe(52);
    for (const suit of ['s', 'h', 'd', 'c']) expect(deck.filter((c) => c.suit === suit)).toHaveLength(13);
  });
});

describe('shuffle', () => {
  it('returns a permutation and does not mutate the input', () => {
    const deck = createDeck();
    const before = deck.map(cardToString);
    const shuffled = shuffle(deck, seeded(1));
    expect(deck.map(cardToString)).toEqual(before);
    expect(shuffled.map(cardToString).sort()).toEqual([...before].sort());
    expect(shuffled.map(cardToString)).not.toEqual(before);
  });

  it('is deterministic for a given rng', () => {
    expect(shuffle(createDeck(), seeded(42))).toEqual(shuffle(createDeck(), seeded(42)));
  });

  it('handles empty and single-item arrays', () => {
    expect(shuffle([], seeded(1))).toEqual([]);
    expect(shuffle([7], seeded(1))).toEqual([7]);
  });

  it('newShuffledDeck uses the crypto rng by default and gives 52 distinct cards', () => {
    const deck = newShuffledDeck();
    expect(new Set(deck.map(cardToString)).size).toBe(52);
  });

  it('spreads a card evenly over positions (rough uniformity check)', () => {
    const counts = new Array<number>(4).fill(0);
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const order = shuffle([0, 1, 2, 3]);
      counts[order.indexOf(0)]!++;
    }
    for (const c of counts) expect(Math.abs(c - trials / 4)).toBeLessThan(trials * 0.03);
  });
});

describe('cryptoRandomInt', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stays within range', () => {
    for (let i = 0; i < 1000; i++) {
      const x = cryptoRandomInt(52);
      expect(Number.isInteger(x) && x >= 0 && x < 52).toBe(true);
    }
    expect(cryptoRandomInt(1)).toBe(0);
  });

  it('rejects invalid ranges', () => {
    expect(() => cryptoRandomInt(0)).toThrow(RangeError);
    expect(() => cryptoRandomInt(-3)).toThrow(RangeError);
    expect(() => cryptoRandomInt(2.5)).toThrow(RangeError);
    expect(() => cryptoRandomInt(2 ** 32 + 1)).toThrow(RangeError);
  });

  it('rejects biased values above the sampling limit (no modulo bias)', () => {
    // For n = 3 the limit is 4294967295; the max uint32 must be redrawn.
    const values = [0xffffffff, 7];
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(buf: T): T => {
      (buf as unknown as Uint32Array)[0] = values.shift()!;
      return buf;
    });
    expect(cryptoRandomInt(3)).toBe(7 % 3);
    expect(values).toHaveLength(0);
  });
});

describe('card codes', () => {
  it('round-trips every card', () => {
    for (const card of createDeck()) expect(parseCard(cardToString(card))).toEqual(card);
  });

  it('parses ten, faces and case-insensitive ranks', () => {
    expect(parseCard('Td')).toEqual({ rank: 10, suit: 'd' });
    expect(parseCard('as')).toEqual({ rank: 14, suit: 's' });
    expect(parseCards(' Kh  2c ')).toEqual([{ rank: 13, suit: 'h' }, { rank: 2, suit: 'c' }]);
  });

  it('rejects bad codes', () => {
    expect(() => parseCard('1s')).toThrow();
    expect(() => parseCard('Ax')).toThrow();
    expect(() => parseCard('10h')).toThrow();
  });

  it('sameCard compares rank and suit', () => {
    expect(sameCard(parseCard('As'), parseCard('As'))).toBe(true);
    expect(sameCard(parseCard('As'), parseCard('Ah'))).toBe(false);
    expect(sameCard(parseCard('As'), parseCard('Ks'))).toBe(false);
  });
});
