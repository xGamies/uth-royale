import { describe, expect, it } from 'vitest';
import { parseCards } from '../engine/deck';
import { evaluateHand } from '../engine/evaluator';
import { adviseFlop, advisePreflop, adviseRiver, advise, cardLabel, dealerOuts, startingHand, usesHoleCard, decisionMatches } from './advisor';

const pre = (h: string, raise22 = false) => advisePreflop(parseCards(h), { raisePocketDeuces: raise22 }).best;
const flop = (h: string, f: string) => adviseFlop(parseCards(h), parseCards(f));
const river = (h: string, b: string) => adviseRiver(parseCards(h), parseCards(b));

describe('pre-flop', () => {
  it.each([
    ['3c 3d', 'play4'],
    ['Ac 2d', 'play4'],
    ['Kc 2c', 'play4'], // any suited king
    ['Kc 5d', 'play4'],
    ['Kc 4d', 'check'],
    ['Qh 6h', 'play4'],
    ['Qh 5h', 'check'],
    ['Qh 8d', 'play4'],
    ['Qh 7d', 'check'],
    ['Js 8s', 'play4'],
    ['Js 7s', 'check'],
    ['Js Td', 'play4'],
    ['Js 9d', 'check'],
    ['Ts 9s', 'check'],
    ['7c 2d', 'check'],
  ])('%s → %s', (hand, best) => expect(pre(hand)).toBe(best));

  it('pocket 22 is a check in the simplified strategy and a raise when configured', () => {
    expect(pre('2c 2d')).toBe('check');
    expect(pre('2c 2d', true)).toBe('play4');
    expect(advisePreflop(parseCards('2c 2d')).reason.key).toBe('reason.pre.deuces');
    expect(advisePreflop(parseCards('2c 2d'), { raisePocketDeuces: true }).reason.key).toBe('reason.pre.deucesRaise');
  });

  it('labels the hand for the reason', () => {
    expect(advisePreflop(parseCards('Kd Qd')).reason.params['hand']).toBe('KQs');
    expect(advisePreflop(parseCards('5c Ad')).reason.params['hand']).toBe('A5o');
    expect(advisePreflop(parseCards('9c 9d')).reason.params['hand']).toBe('99');
  });
});

describe('flop', () => {
  it('bets a hidden pair', () => {
    expect(flop('As Kd', 'Ah 7c 2d').best).toBe('play2');
    expect(flop('3s 3d', 'Kh 7c 9d').best).toBe('play2'); // pocket pair counts
  });

  it('checks pocket deuces on an unpaired board', () => {
    const a = flop('2s 2d', 'Kh 7c 9d');
    expect(a.best).toBe('check');
    expect(a.reason.key).toBe('reason.flop.deuces');
  });

  it('bets two pair or better that uses a hole card', () => {
    expect(flop('Ks 7d', '7h 7c 2d').best).toBe('play2'); // trips using a hole seven
    expect(flop('Ks Kd', '7h 7c 2d').best).toBe('play2'); // two pair
  });

  it('checks when the only pair is on the board', () => {
    const a = flop('Ks Qd', '7h 7c 2d');
    expect(a.best).toBe('check');
    expect(a.reason.key).toBe('reason.flop.boardPair');
  });

  it('bets four to a flush with a hidden 10 or better, checks with a lower one', () => {
    expect(flop('As 5s', 'Ks 9s 2h').best).toBe('play2');
    expect(flop('Ks Jh', '2s 7s 9s').best).toBe('play2'); // one hidden king of spades
    const weak = flop('9s 5s', 'Ks 8s 2h');
    expect(weak.best).toBe('check');
    expect(weak.reason.params['card']).toBe('9♠');
  });

  it('checks with nothing', () => expect(flop('Qd Jd', '2c 7h 9s').best).toBe('check'));
});

describe('river', () => {
  it('bets any hidden pair or better', () => {
    const a = river('As Kd', 'Ah 7c 2d 9s 4c');
    expect(a.best).toBe('play1');
    expect(a.reason.key).toBe('reason.river.hidden');
  });

  it('counts dealer outs: board-pair hand with K-J kickers has 15 outs → bet', () => {
    // Beat 7-7-K-J-9 with one card: pair the 9, 4 or 2 (9), trip sevens (2), or an ace kicker (4) = 15.
    expect(dealerOuts(parseCards('Ks Jd'), parseCards('7h 7c 2d 9s 4c'))).toBe(15);
    const a = river('Ks Jd', '7h 7c 2d 9s 4c');
    expect(a.best).toBe('play1');
    expect(a.outs).toBe(15);
  });

  it('folds when 21 or more cards beat you: board plays A-K-Q-9-7', () => {
    // Any pair of the board (15) or a J, T or 8 kicker (12) = 27 outs.
    const a = river('3s 2d', 'Ah Kc Qd 9s 7c');
    expect(a.outs).toBe(27);
    expect(a.best).toBe('fold');
    expect(a.reason.key).toBe('reason.river.manyOuts');
  });

  it('two pair entirely on the board is not "hidden"', () => {
    const hole = parseCards('As Kd');
    expect(usesHoleCard(evaluateHand([...hole, ...parseCards('7h 7c 9d 9s 2c')]), hole)).toBe(false);
    expect(usesHoleCard(evaluateHand([...hole, ...parseCards('Ah 7c 9d 3s 2c')]), hole)).toBe(true);
    expect(usesHoleCard(evaluateHand([...hole, ...parseCards('Qh Jc Td 3s 2c')]), hole)).toBe(true); // straight with hole cards
    expect(usesHoleCard(evaluateHand([...parseCards('3s 4d'), ...parseCards('Ah Kh Qh Jh 9h')]), parseCards('3s 4d'))).toBe(false); // board flush
  });
});

describe('helpers', () => {
  it('routes by street', () => {
    expect(advise('preflop', parseCards('Ac 2d'), []).best).toBe('play4');
    expect(advise('flop', parseCards('As Kd'), parseCards('Ah 7c 2d 9s 4c')).best).toBe('play2');
    expect(advise('river', parseCards('3s 2d'), parseCards('Ah Kc Qd 9s 7c')).best).toBe('fold');
  });

  it('labels cards and hands', () => {
    expect(cardLabel(parseCards('Th')[0]!)).toBe('T♥');
    expect(startingHand(parseCards('2c Ac'))).toEqual({ label: 'A2', suited: true, pair: false });
  });

  it('matches decisions', () => {
    const a = advisePreflop(parseCards('Ac 2d'));
    expect(decisionMatches(a, 'play4')).toBe(true);
    expect(decisionMatches(a, 'play3')).toBe(false);
    expect(decisionMatches(a, 'check')).toBe(false);
  });
});
