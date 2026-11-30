import { describe, expect, it } from 'vitest';
import { cardToString, createDeck, parseCards, sameCard, type Card } from './deck';
import {
  INITIAL_STATE,
  IllegalActionError,
  createDealAction,
  legalActions,
  transition,
  visibleBoard,
  type HandAction,
  type HandState,
} from './state-machine';

/** Deck stacked in dealing order: board(5), player(2), dealer(2); the rest follows. */
function stackedDeck(player: string, dealer: string, board: string): Card[] {
  const top = parseCards(`${board} ${player} ${dealer}`);
  return [...top, ...createDeck().filter((c) => !top.some((t) => sameCard(t, c)))];
}

const deal = (deck: Card[], ante = 10, trips = 0): HandAction => ({ type: 'deal', ante, trips, deck });
const run = (actions: HandAction[], from: HandState = INITIAL_STATE) => actions.reduce((s, a) => transition(s, a), from);
const codes = (cards: readonly Card[]) => cards.map(cardToString);

// Player K-Q makes a pair of kings; dealer 9-8 makes a pair of nines.
const DECK = stackedDeck('Ks Qd', '9d 8c', 'Kh 9s 5c 4d 2h');

describe('dealing order (board 5 → player 2 → dealer 2)', () => {
  it('takes the board from the top of the deck, then the player, then the dealer', () => {
    const deck = createDeck(); // unshuffled: 2s 3s 4s ... As 2h ...
    const s = transition(INITIAL_STATE, { type: 'deal', ante: 10, trips: 0, deck });
    if (s.phase !== 'preflop') throw new Error('expected preflop');
    expect(codes(s.hand.board)).toEqual(codes(deck.slice(0, 5)));
    expect(codes(s.hand.player)).toEqual(codes(deck.slice(5, 7)));
    expect(codes(s.hand.dealer)).toEqual(codes(deck.slice(7, 9)));
    expect(codes(s.hand.board)).toEqual(['2s', '3s', '4s', '5s', '6s']);
    expect(codes(s.hand.player)).toEqual(['7s', '8s']);
    expect(codes(s.hand.dealer)).toEqual(['9s', 'Ts']);
  });

  it('only the first nine cards matter; the rest of the deck is untouched', () => {
    const deck = createDeck();
    const a = transition(INITIAL_STATE, { type: 'deal', ante: 10, trips: 0, deck });
    const b = transition(INITIAL_STATE, { type: 'deal', ante: 10, trips: 0, deck: [...deck.slice(0, 9), ...deck.slice(9).reverse()] });
    expect(a).toEqual(b);
  });
});

describe('hand flow', () => {
  it('starts idle with only Deal allowed', () => {
    expect(INITIAL_STATE.phase).toBe('idle');
    expect(legalActions(INITIAL_STATE)).toEqual({ deal: true, check: false, fold: false, play: [] });
    expect(visibleBoard(INITIAL_STATE)).toEqual([]);
  });

  it('deals 2 / 2 / 5 and starts pre-flop', () => {
    const s = run([deal(DECK)]);
    expect(s.phase).toBe('preflop');
    if (s.phase !== 'preflop') return;
    expect(codes(s.hand.player)).toEqual(['Ks', 'Qd']);
    expect(codes(s.hand.dealer)).toEqual(['9d', '8c']);
    expect(codes(s.hand.board)).toHaveLength(5);
    expect(visibleBoard(s)).toEqual([]);
    expect(legalActions(s)).toEqual({ deal: false, check: true, fold: false, play: [4, 3] });
  });

  it('pre-flop 4x goes straight to showdown and settles', () => {
    const s = run([deal(DECK), { type: 'play', multiple: 4 }]);
    expect(s.phase).toBe('showdown');
    if (s.phase !== 'showdown') return;
    expect(s.hand.playMultiple).toBe(4);
    expect(s.hand.playedOn).toBe('preflop');
    expect(s.settlement.net).toBe(50);
    expect(visibleBoard(s)).toHaveLength(5);
    expect(legalActions(s).deal).toBe(true);
  });

  it('pre-flop 3x is allowed', () => {
    const s = run([deal(DECK), { type: 'play', multiple: 3 }]);
    expect(s.phase === 'showdown' && s.settlement.play.net).toBe(30);
  });

  it('check → flop shows 3 cards and allows only 2x or check', () => {
    const s = run([deal(DECK), { type: 'check' }]);
    expect(s.phase).toBe('flop');
    expect(codes(visibleBoard(s))).toEqual(['Kh', '9s', '5c']);
    expect(legalActions(s)).toEqual({ deal: false, check: true, fold: false, play: [2] });
    const end = transition(s, { type: 'play', multiple: 2 });
    expect(end.phase === 'showdown' && end.hand.playedOn).toBe('flop');
  });

  it('check → check → river shows 5 cards and allows only 1x or fold', () => {
    const s = run([deal(DECK), { type: 'check' }, { type: 'check' }]);
    expect(s.phase).toBe('river');
    expect(visibleBoard(s)).toHaveLength(5);
    expect(legalActions(s)).toEqual({ deal: false, check: false, fold: true, play: [1] });
    const end = transition(s, { type: 'play', multiple: 1 });
    expect(end.phase === 'showdown' && end.settlement.net).toBe(20);
  });

  it('fold at the river settles as a fold', () => {
    const s = run([deal(DECK, 10, 5), { type: 'check' }, { type: 'check' }, { type: 'fold' }]);
    expect(s.phase).toBe('showdown');
    if (s.phase !== 'showdown') return;
    expect(s.settlement.outcome).toBe('fold');
    expect(s.hand.playMultiple).toBe(0);
    expect(s.hand.playedOn).toBeNull();
    expect(s.settlement.net).toBe(-25);
  });

  it('deals the next hand from showdown', () => {
    const s = run([deal(DECK), { type: 'play', multiple: 4 }, deal(DECK)]);
    expect(s.phase).toBe('preflop');
  });

  it('never mutates the previous state', () => {
    const s1 = run([deal(DECK)]);
    const snapshot = JSON.stringify(s1);
    transition(s1, { type: 'check' });
    transition(s1, { type: 'play', multiple: 4 });
    expect(JSON.stringify(s1)).toBe(snapshot);
  });
});

describe('illegal actions', () => {
  const expectIllegal = (s: HandState, a: HandAction) => expect(() => transition(s, a)).toThrow(IllegalActionError);
  const preflop = run([deal(DECK)]);
  const flop = run([deal(DECK), { type: 'check' }]);
  const river = run([deal(DECK), { type: 'check' }, { type: 'check' }]);
  const showdown = run([deal(DECK), { type: 'play', multiple: 4 }]);

  it('rejects betting actions before a deal and after showdown', () => {
    for (const a of [{ type: 'check' }, { type: 'fold' }, { type: 'play', multiple: 4 }] as HandAction[]) {
      expectIllegal(INITIAL_STATE, a);
      expectIllegal(showdown, a);
    }
  });

  it('rejects dealing mid-hand', () => {
    for (const s of [preflop, flop, river]) expectIllegal(s, deal(DECK));
  });

  it('rejects wrong Play sizes per street (only one Play bet per hand)', () => {
    expectIllegal(preflop, { type: 'play', multiple: 2 });
    expectIllegal(preflop, { type: 'play', multiple: 1 });
    expectIllegal(flop, { type: 'play', multiple: 4 });
    expectIllegal(flop, { type: 'play', multiple: 1 });
    expectIllegal(river, { type: 'play', multiple: 2 });
    expectIllegal(river, { type: 'play', multiple: 4 });
  });

  it('rejects folding before the river and checking at the river', () => {
    expectIllegal(preflop, { type: 'fold' });
    expectIllegal(flop, { type: 'fold' });
    expectIllegal(river, { type: 'check' });
  });

  it('rejects a bad wager or a bad deck', () => {
    expectIllegal(INITIAL_STATE, deal(DECK, 0));
    expectIllegal(INITIAL_STATE, deal(DECK, 10, -5));
    expectIllegal(INITIAL_STATE, deal(DECK.slice(0, 8)));
    expectIllegal(INITIAL_STATE, deal([...parseCards('As As Kd Qh Jc Tc 9d 8h 7s')]));
  });

  it('error carries the phase and action', () => {
    try {
      transition(river, { type: 'check' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(IllegalActionError);
      const e = err as IllegalActionError;
      expect([e.phase, e.action, e.name]).toEqual(['river', 'check', 'IllegalActionError']);
      expect(e.message).toMatch(/river/);
    }
  });
});

describe('createDealAction', () => {
  it('builds a deal with a full shuffled deck', () => {
    const a = createDealAction(10, 5);
    expect(a.type).toBe('deal');
    if (a.type !== 'deal') return;
    expect([a.ante, a.trips]).toEqual([10, 5]);
    expect(new Set(codes(a.deck)).size).toBe(52);
    expect(transition(INITIAL_STATE, a).phase).toBe('preflop');
  });

  it('defaults Trips to 0 and accepts an injected rng', () => {
    const a = createDealAction(5, undefined, () => 0);
    expect(a.type === 'deal' && a.trips).toBe(0);
  });
});
