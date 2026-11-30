import { describe, expect, it } from 'vitest';
import { cardToString, parseCards } from './deck';
import { HAND_NAME_KEYS, HandCategory, compareHands, evaluateHand } from './evaluator';

const ev = (codes: string) => evaluateHand(parseCards(codes));
const cardsOf = (codes: string) => ev(codes).cards.map(cardToString);

describe('evaluateHand: categories', () => {
  it('royal flush', () => {
    const h = ev('Ah Kh Qh Jh Th 2c 3d');
    expect(h.category).toBe(HandCategory.RoyalFlush);
    expect(h.ranks).toEqual([14]);
    expect(h.cards.map(cardToString)).toEqual(['Ah', 'Kh', 'Qh', 'Jh', 'Th']);
  });

  it('straight flush picks the highest run inside the flush suit', () => {
    const h = ev('9s 8s 7s 6s 5s 4s Ah');
    expect(h.category).toBe(HandCategory.StraightFlush);
    expect(h.ranks).toEqual([9]);
  });

  it('steel wheel (A-2-3-4-5 suited) is a 5-high straight flush, not a royal', () => {
    const h = ev('Ad 2d 3d 4d 5d Kc Qh');
    expect(h.category).toBe(HandCategory.StraightFlush);
    expect(h.ranks).toEqual([5]);
    expect(h.cards.map(cardToString)).toEqual(['5d', '4d', '3d', '2d', 'Ad']);
  });

  it('four of a kind with the best kicker, even when the rest is a trips', () => {
    const h = ev('9c 9d 9h 9s Kc Kd Kh');
    expect(h.category).toBe(HandCategory.FourOfAKind);
    expect(h.ranks).toEqual([9]);
    expect(h.kickers).toEqual([13]);
    expect(h.cards).toHaveLength(5);
  });

  it('full house from two sets uses the higher set as trips', () => {
    const h = ev('5c 5d 5h Qs Qc Qd 2h');
    expect(h.category).toBe(HandCategory.FullHouse);
    expect(h.ranks).toEqual([12, 5]);
    expect(h.cards).toHaveLength(5);
  });

  it('full house with trips and two pairs uses the higher pair', () => {
    const h = ev('7c 7d 7h 2s 2c Kd Kh');
    expect(h.category).toBe(HandCategory.FullHouse);
    expect(h.ranks).toEqual([7, 13]);
  });

  it('flush with six suited cards keeps the top five', () => {
    const h = ev('Ah Jh 9h 6h 4h 2h Kc');
    expect(h.category).toBe(HandCategory.Flush);
    expect(h.ranks).toEqual([14, 11, 9, 6, 4]);
    expect(h.kickers).toEqual([]);
  });

  it('flush beats a straight on the same seven cards', () => {
    expect(ev('9h 8h 7c 6h 5h 2h Kd').category).toBe(HandCategory.Flush);
  });

  it('flush beats two pair', () => {
    expect(ev('Ah Kh 2h 3h 7h Ad Kd').category).toBe(HandCategory.Flush);
  });

  it('broadway straight', () => {
    const h = ev('Ac Kd Qh Js Tc 3d 2h');
    expect(h.category).toBe(HandCategory.Straight);
    expect(h.ranks).toEqual([14]);
  });

  it('wheel straight (A-2-3-4-5) plays the ace low', () => {
    const h = ev('As 2d 3c 4h 5s Kd 9c');
    expect(h.category).toBe(HandCategory.Straight);
    expect(h.ranks).toEqual([5]);
    expect(h.cards.map(cardToString)).toEqual(['5s', '4h', '3c', '2d', 'As']);
  });

  it('6-high straight beats the wheel when both are possible', () => {
    expect(ev('As 2d 3c 4h 5s 6d 9c').ranks).toEqual([6]);
  });

  it('straight with a paired card inside uses one card per rank', () => {
    const h = ev('8c 8d 7h 6s 5c 4d Kh');
    expect(h.category).toBe(HandCategory.Straight);
    expect(h.ranks).toEqual([8]);
    expect(new Set(h.cards.map((c) => c.rank)).size).toBe(5);
  });

  it('no straight around the corner (Q-K-A-2-3)', () => {
    expect(ev('Qc Kd Ah 2s 3c 8d 9h').category).toBe(HandCategory.HighCard);
  });

  it('three of a kind with two kickers', () => {
    const h = ev('Jc Jd Jh As 8c 4d 2h');
    expect(h.category).toBe(HandCategory.ThreeOfAKind);
    expect(h.ranks).toEqual([11]);
    expect(h.kickers).toEqual([14, 8]);
  });

  it('two pair from three pairs uses the top two and the best kicker', () => {
    const h = ev('Kc Kd 9h 9s 4c 4d 2h');
    expect(h.category).toBe(HandCategory.TwoPair);
    expect(h.ranks).toEqual([13, 9]);
    expect(h.kickers).toEqual([4]);
  });

  it('one pair with three kickers', () => {
    const h = ev('Tc Td As 8h 6c 3d 2h');
    expect(h.category).toBe(HandCategory.Pair);
    expect(h.ranks).toEqual([10]);
    expect(h.kickers).toEqual([14, 8, 6]);
    expect(cardsOf('Tc Td As 8h 6c 3d 2h').slice(2)).toEqual(['As', '8h', '6c']);
  });

  it('high card', () => {
    const h = ev('Ac Jd 9h 7s 5c 3d 2h');
    expect(h.category).toBe(HandCategory.HighCard);
    expect(h.ranks).toEqual([14]);
    expect(h.kickers).toEqual([11, 9, 7, 5]);
  });

  it('works on exactly five cards', () => {
    expect(ev('Ac Ad Kh Ks 2c').category).toBe(HandCategory.TwoPair);
  });

  it('always returns exactly five distinct cards drawn from the input', () => {
    const input = parseCards('Kc Kd 9h 9s 4c 4d 2h');
    const h = evaluateHand(input);
    expect(h.cards).toHaveLength(5);
    const codes = h.cards.map(cardToString);
    expect(new Set(codes).size).toBe(5);
    for (const code of codes) expect(input.map(cardToString)).toContain(code);
  });
});

describe('evaluateHand: input validation', () => {
  it('rejects fewer than 5 or more than 7 cards', () => {
    expect(() => ev('As Kd Qh Jc')).toThrow(RangeError);
    expect(() => ev('As Kd Qh Jc Tc 9d 8h 7s')).toThrow(RangeError);
  });

  it('rejects duplicate cards', () => {
    expect(() => ev('As As Qh Jc Tc')).toThrow(/Duplicate/);
  });
});

describe('compareHands', () => {
  it('orders every category correctly', () => {
    const ladder = [
      'Ac Jd 9h 7s 5c 3d 2h', // high card
      'Tc Td As 8h 6c 3d 2h', // pair
      'Kc Kd 9h 9s 4c 3d 2h', // two pair
      'Jc Jd Jh As 8c 4d 2h', // trips
      'As 2d 3c 4h 5s Kd 9c', // straight
      'Ah Jh 9h 6h 4h 2c Kc', // flush
      '7c 7d 7h 2s 2c Kd Qh', // full house
      '9c 9d 9h 9s Kc 2d 3h', // quads
      '9s 8s 7s 6s 5s 2d Ah', // straight flush
      'Ah Kh Qh Jh Th 2c 3d', // royal
    ].map(ev);
    ladder.forEach((h, i) => expect(h.category).toBe(i));
    for (let i = 1; i < ladder.length; i++) expect(compareHands(ladder[i]!, ladder[i - 1]!)).toBe(1);
  });

  it('kicker decides between equal pairs', () => {
    const board = 'Ah Ad 9c 6s 2h';
    const a = ev(`Kc 3d ${board}`);
    const b = ev(`Qc 4d ${board}`);
    expect(compareHands(a, b)).toBe(1);
    expect(compareHands(b, a)).toBe(-1);
  });

  it('sixth and seventh cards never break a tie (board plays)', () => {
    const board = 'Ah Ad Kc Qs Jh';
    expect(compareHands(ev(`2c 3d ${board}`), ev(`4c 5h ${board}`))).toBe(0);
  });

  it('second kicker decides when the first is shared', () => {
    const board = 'Ah Ad Kc 7s 2h';
    expect(compareHands(ev(`Qc 3d ${board}`), ev(`Jc 4d ${board}`))).toBe(1);
  });

  it('two pair: the kicker decides when both pairs match', () => {
    const board = 'Kc Kd 9h 9s 2h';
    expect(compareHands(ev(`Ac 3d ${board}`), ev(`Qc 4d ${board}`))).toBe(1);
  });

  it('flushes compare card by card', () => {
    const board = 'Ah Jh 9h 2c 3d';
    expect(compareHands(ev(`6h 4h ${board}`), ev(`5h 4h ${board}`))).toBe(1);
    expect(compareHands(ev(`8h 2h ${board}`), ev(`7h 6h ${board}`))).toBe(1);
  });

  it('wheel loses to a 6-high straight', () => {
    expect(compareHands(ev('As Qc 2c 3d 4h 5s Kd'), ev('6h 7c 2c 3d 4h 5s Kd'))).toBe(-1);
  });

  it('identical straights tie regardless of suits', () => {
    expect(compareHands(ev('Tc 9d 8h 7s 6c 2d 2h'), ev('Td 9h 8s 7c 6d 3c 3s'))).toBe(0);
  });
});

describe('HAND_NAME_KEYS', () => {
  it('has a key for every category', () => {
    for (const cat of Object.values(HandCategory)) expect(HAND_NAME_KEYS[cat]).toMatch(/^hand\./);
  });
});
