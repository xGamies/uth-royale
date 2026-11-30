import { describe, expect, it } from 'vitest';
import { parseCards } from './deck';
import { HandCategory } from './evaluator';
import { DEFAULT_PAYTABLES, payTablesFor, type PayTables } from './paytables';
import type { PlayMultiple } from './rules';
import { settleHand } from './settle';

interface Spot {
  player: string;
  dealer: string;
  board: string;
  play: PlayMultiple | 0;
  ante?: number;
  trips?: number;
}

const settle = ({ player, dealer, board, play, ante = 10, trips = 0 }: Spot, tables?: PayTables) =>
  settleHand(
    { ante, trips, playMultiple: play, player: parseCards(player), dealer: parseCards(dealer), board: parseCards(board) },
    tables,
  );

const nets = (s: ReturnType<typeof settle>) => ({
  ante: s.ante.net,
  blind: s.blind.net,
  play: s.play.net,
  trips: s.trips?.net ?? null,
  total: s.net,
});

describe('settleHand: dealer does not qualify', () => {
  it('player wins: Ante pushes, Play pays 1:1, Blind pushes on high card', () => {
    const s = settle({ player: 'As Kd', dealer: '7c 2d', board: 'Qh 9s 5c 4d 3h', play: 4 });
    expect(s.outcome).toBe('win');
    expect(s.dealerQualifies).toBe(false);
    expect(s.ante.outcome).toBe('push');
    expect(s.blind.outcome).toBe('push');
    expect(nets(s)).toEqual({ ante: 0, blind: 0, play: 40, trips: null, total: 40 });
  });

  it('player loses: Ante still pushes, Blind and Play lose', () => {
    const s = settle({ player: '8c 6d', dealer: 'As 7c', board: 'Qh 9s 5c 4d 3h', play: 1 });
    expect(s.outcome).toBe('lose');
    expect(s.dealerQualifies).toBe(false);
    expect(nets(s)).toEqual({ ante: 0, blind: -10, play: -10, trips: null, total: -20 });
  });

  it('player wins with a straight: Ante pushes, Blind still pays', () => {
    const s = settle({ player: '6s 2d', dealer: 'Kc 8h', board: 'Qh 9s 5c 4d 3h', play: 2 });
    expect(s.playerHand.category).toBe(HandCategory.Straight);
    expect(nets(s)).toEqual({ ante: 0, blind: 10, play: 20, trips: null, total: 30 });
  });
});

describe('settleHand: dealer qualifies', () => {
  it('blind pushes on a winning pair', () => {
    const s = settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4 });
    expect(s.outcome).toBe('win');
    expect(s.dealerQualifies).toBe(true);
    expect(s.blind).toEqual({ stake: 10, outcome: 'push', net: 0 });
    expect(nets(s)).toEqual({ ante: 10, blind: 0, play: 40, trips: null, total: 50 });
  });

  it('flush pays the Blind 3:2 and Trips 6:1 on the default (House) table', () => {
    const s = settle({ player: 'Qh 3h', dealer: 'Ad 7s', board: 'Ah 9h 5h 2c Kd', play: 2, trips: 5 });
    expect(s.playerHand.category).toBe(HandCategory.Flush);
    expect(nets(s)).toEqual({ ante: 10, blind: 15, play: 20, trips: 30, total: 75 });
  });

  it('royal flush pays the Blind 500:1 and Trips 50:1', () => {
    const s = settle({ player: 'Jh Th', dealer: '2s 2d', board: 'Ah Kh Qh 2c 3d', play: 4, trips: 5 });
    expect(s.playerHand.category).toBe(HandCategory.RoyalFlush);
    expect(nets(s)).toEqual({ ante: 10, blind: 5000, play: 40, trips: 250, total: 5300 });
  });

  it('wheel straight beats a pair and pays the Blind 1:1', () => {
    const s = settle({ player: 'As 2d', dealer: 'Kh Qs', board: '3c 4h 5s Kd 9c', play: 1 });
    expect(s.playerHand.category).toBe(HandCategory.Straight);
    expect(s.playerHand.ranks).toEqual([5]);
    expect(nets(s)).toEqual({ ante: 10, blind: 10, play: 10, trips: null, total: 30 });
  });

  it('wheel loses to a higher straight: everything loses', () => {
    const s = settle({ player: 'As Qc', dealer: '6h 7c', board: '2c 3d 4h 5s Kd', play: 4 });
    expect(s.outcome).toBe('lose');
    expect(nets(s)).toEqual({ ante: -10, blind: -10, play: -40, trips: null, total: -60 });
  });

  it('kicker decides: player A-A with K kicker beats A-A with Q kicker', () => {
    const s = settle({ player: 'Kc 3d', dealer: 'Qc 4d', board: 'Ah Ad 9c 6s 2h', play: 3 });
    expect(s.outcome).toBe('win');
    expect(nets(s)).toEqual({ ante: 10, blind: 0, play: 30, trips: null, total: 40 });
  });
});

describe('settleHand: ties', () => {
  it('board plays for both: everything pushes', () => {
    const s = settle({ player: '2c 3d', dealer: '4c 5h', board: 'Ah Ad Kc Qs Jh', play: 4 });
    expect(s.outcome).toBe('tie');
    expect(nets(s)).toEqual({ ante: 0, blind: 0, play: 0, trips: null, total: 0 });
    expect([s.ante.outcome, s.blind.outcome, s.play.outcome]).toEqual(['push', 'push', 'push']);
  });

  it('tie with a non-qualifying dealer still pushes everything, Trips still settles', () => {
    const s = settle({ player: '2c 3d', dealer: '4c 5h', board: 'As Ks Qd Jc 9h', play: 1, trips: 5 });
    expect(s.outcome).toBe('tie');
    expect(s.dealerQualifies).toBe(false);
    expect(nets(s)).toEqual({ ante: 0, blind: 0, play: 0, trips: -5, total: -5 });
  });

  it('equal pairs with equal kickers tie even when hole cards differ', () => {
    const s = settle({ player: 'Kc 2d', dealer: 'Kd 3c', board: 'Ah Ad Qs Jh 9c', play: 2 });
    expect(s.outcome).toBe('tie');
  });
});

describe('settleHand: Trips', () => {
  it('pays even when the player loses the hand', () => {
    const s = settle({ player: 'Kc 3d', dealer: '9h 9s', board: 'Kh Kd 9c 5s 2h', play: 4, trips: 5 });
    expect(s.outcome).toBe('lose');
    expect(s.playerHand.category).toBe(HandCategory.ThreeOfAKind);
    expect(s.dealerHand.category).toBe(HandCategory.FullHouse);
    expect(nets(s)).toEqual({ ante: -10, blind: -10, play: -40, trips: 15, total: -45 });
  });

  it('loses below three of a kind', () => {
    const s = settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4, trips: 5 });
    expect(s.trips).toEqual({ stake: 5, outcome: 'lose', net: -5 });
  });

  it('is null when no Trips bet was placed', () => {
    expect(settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4 }).trips).toBeNull();
  });
});

describe('settleHand: Trips presets', () => {
  const STRAIGHT: Spot = { player: '6s 2d', dealer: 'Kc 8h', board: 'Qh 9s 5c 4d 3h', play: 2, trips: 5 };
  const FLUSH: Spot = { player: 'Qh 3h', dealer: 'Ad 7s', board: 'Ah 9h 5h 2c Kd', play: 2, trips: 5 };
  const FULL_HOUSE: Spot = { player: 'Kc 9h', dealer: 'Ad 7s', board: 'Kh Kd 9c 5s 2h', play: 4, trips: 5 };
  const TRIPS: Spot = { player: 'Kc 3d', dealer: '9h 9s', board: 'Kh Kd 9c 5s 2h', play: 4, trips: 5 };

  it.each([
    ['straight', STRAIGHT, 25, 20],
    ['flush', FLUSH, 30, 35],
    ['full house', FULL_HOUSE, 40, 45],
    ['three of a kind', TRIPS, 15, 15],
  ])('%s: House pays %i, Standard pays %i on a 5 Trips bet', (_name, spot, house, standard) => {
    expect(settle(spot, payTablesFor('house')).trips?.net).toBe(house);
    expect(settle(spot, payTablesFor('standard')).trips?.net).toBe(standard);
    expect(settle(spot).trips?.net).toBe(house); // default
  });

  it('the preset never changes Ante, Blind or Play', () => {
    const d = settle(FLUSH, payTablesFor('house'));
    const s = settle(FLUSH, payTablesFor('standard'));
    expect([d.ante, d.blind, d.play]).toEqual([s.ante, s.blind, s.play]);
  });
});

describe('settleHand: fold', () => {
  it('loses Ante and Blind, no Play bet, Trips still pays on the board trips', () => {
    const s = settle({ player: '4h 3c', dealer: 'As Kd', board: 'Qs Qh Qd 7c 2s', play: 0, trips: 5 });
    expect(s.outcome).toBe('fold');
    expect(s.play).toEqual({ stake: 0, outcome: 'push', net: 0 });
    expect(nets(s)).toEqual({ ante: -10, blind: -10, play: 0, trips: 15, total: -5 });
  });

  it('loses Ante and Blind even if the folded hand would have won', () => {
    const s = settle({ player: 'As Ad', dealer: '3c 2d', board: 'Kh 9s 7c 5d 4h', play: 0 });
    expect(s.outcome).toBe('fold');
    expect(nets(s)).toEqual({ ante: -10, blind: -10, play: 0, trips: null, total: -20 });
  });
});

describe('settleHand: pay tables and validation', () => {
  it('uses swapped pay tables', () => {
    const tables: PayTables = { ...DEFAULT_PAYTABLES, blind: { [HandCategory.Pair]: { win: 1, per: 1 } } };
    const s = settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4 }, tables);
    expect(s.blind.net).toBe(10);
  });

  it('rejects wrong card counts', () => {
    expect(() => settle({ player: 'Ks', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4 })).toThrow(RangeError);
    expect(() => settle({ player: 'Ks Qd', dealer: '9d', board: 'Kh 9s 5c 4d 2h', play: 4 })).toThrow(RangeError);
    expect(() => settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d', play: 4 })).toThrow(RangeError);
  });

  it('rejects an invalid Ante or Trips', () => {
    expect(() => settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4, ante: 0 })).toThrow(RangeError);
    expect(() => settle({ player: 'Ks Qd', dealer: '9d 8c', board: 'Kh 9s 5c 4d 2h', play: 4, trips: -1 })).toThrow(RangeError);
  });
});
