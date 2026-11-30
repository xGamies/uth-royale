// Strategy advisor: the well-known simplified optimal UTH strategy. Pure, no DOM.
//
// Pre-flop: raise 4× with any pair 33+, any Ace, any suited King, K5+ offsuit, Q6+ suited /
//   Q8+ offsuit, J8+ suited / JT+ offsuit; otherwise check. Pocket 22 is a 4× raise in the full
//   optimal strategy but a check in the simplified one, so it's an option (`raisePocketDeuces`).
// Flop: bet 2× with two pair or better (using a hole card), a hidden pair (except pocket deuces),
//   or four to a flush holding a hidden 10 or better of that suit; otherwise check.
// River: bet 1× with a hidden pair or better, or when fewer than 21 of the 45 unseen cards would
//   give the dealer a better hand ("dealer outs"); otherwise fold.
import { cardToString, type Card, type Rank, type Suit } from '../engine/deck';
import { HAND_NAME_KEYS, HandCategory, compareHands, evaluateHand, type HandResult } from '../engine/evaluator';
import { createDeck } from '../engine/deck';

export type Street = 'preflop' | 'flop' | 'river';
export type Decision = 'play4' | 'play3' | 'play2' | 'play1' | 'check' | 'fold';

/** i18n key plus values for the one-line reason. */
export interface Reason {
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export interface Advice {
  readonly street: Street;
  readonly best: Decision;
  readonly reason: Reason;
  /** River only: dealer outs among the 45 unseen cards. */
  readonly outs?: number;
}

export interface AdvisorOptions {
  /** Full optimal strategy raises pocket 22 pre-flop; the simplified strategy checks it. */
  readonly raisePocketDeuces: boolean;
}

export const DEFAULT_ADVISOR_OPTIONS: AdvisorOptions = { raisePocketDeuces: false };

const RANK_CHAR: Record<Rank, string> = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUIT_CHAR: Record<Suit, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };

/** "A♠" style label (suits are symbols, so it reads the same in both languages). */
export const cardLabel = (c: Card): string => RANK_CHAR[c.rank] + SUIT_CHAR[c.suit];
/** "AK" + suited/offsuit flag for a starting hand. */
export function startingHand(hole: readonly Card[]): { label: string; suited: boolean; pair: boolean } {
  const [a, b] = [...hole].sort((x, y) => y.rank - x.rank) as [Card, Card];
  return { label: RANK_CHAR[a.rank] + RANK_CHAR[b.rank], suited: a.suit === b.suit, pair: a.rank === b.rank };
}

// ---------- Pre-flop ----------

export function shouldRaisePreflop(hi: number, lo: number, suited: boolean, opts: AdvisorOptions): boolean {
  if (hi === lo) return hi >= 3 || opts.raisePocketDeuces;
  if (hi === 14) return true;
  if (hi === 13) return suited || lo >= 5;
  if (hi === 12) return suited ? lo >= 6 : lo >= 8;
  if (hi === 11) return suited ? lo >= 8 : lo >= 10;
  return false;
}

export function advisePreflop(hole: readonly Card[], opts: AdvisorOptions = DEFAULT_ADVISOR_OPTIONS): Advice {
  const hi = Math.max(hole[0]!.rank, hole[1]!.rank);
  const lo = Math.min(hole[0]!.rank, hole[1]!.rank);
  const sh = startingHand(hole);
  const hand = sh.label + (sh.pair ? '' : sh.suited ? 's' : 'o');
  const raise = shouldRaisePreflop(hi, lo, sh.suited, opts);
  let key: string;
  if (hi === lo) key = hi >= 3 ? 'reason.pre.pair' : opts.raisePocketDeuces ? 'reason.pre.deucesRaise' : 'reason.pre.deuces';
  else if (hi === 14) key = 'reason.pre.ace';
  else if (hi === 13) key = sh.suited ? 'reason.pre.kingSuited' : raise ? 'reason.pre.kingOff' : 'reason.pre.kingOffWeak';
  else if (hi === 12) key = raise ? 'reason.pre.queen' : 'reason.pre.queenWeak';
  else if (hi === 11) key = raise ? 'reason.pre.jack' : 'reason.pre.jackWeak';
  else key = 'reason.pre.none';
  return { street: 'preflop', best: raise ? 'play4' : 'check', reason: { key, params: { hand } } };
}

// ---------- Made hands that use a hole card ----------

/** How many of the five cards form the made part (the rest are kickers). */
const MADE_PART: Record<HandCategory, number> = { 0: 0, 1: 2, 2: 4, 3: 3, 4: 5, 5: 5, 6: 5, 7: 4, 8: 5, 9: 5 };

/** Pair or better whose made part (not just a kicker) includes at least one hole card. */
export function usesHoleCard(hand: HandResult, hole: readonly Card[]): boolean {
  if (hand.category < HandCategory.Pair) return false;
  const holeKeys = new Set(hole.map(cardToString));
  return hand.cards.slice(0, MADE_PART[hand.category]).some((c) => holeKeys.has(cardToString(c)));
}

// ---------- Flop ----------

export function adviseFlop(hole: readonly Card[], flop: readonly Card[]): Advice {
  const hand = evaluateHand([...hole, ...flop]);
  const handName = HAND_NAME_KEYS[hand.category];
  const hidden = usesHoleCard(hand, hole);
  if (hand.category >= HandCategory.TwoPair && hidden) {
    return { street: 'flop', best: 'play2', reason: { key: 'reason.flop.twoPairPlus', params: { handName } } };
  }
  if (hand.category === HandCategory.Pair && hidden) {
    const deuces = hole[0]!.rank === 2 && hole[1]!.rank === 2;
    if (deuces) return { street: 'flop', best: 'check', reason: { key: 'reason.flop.deuces', params: {} } };
    return { street: 'flop', best: 'play2', reason: { key: 'reason.flop.hiddenPair', params: { rank: RANK_CHAR[hand.ranks[0]!] } } };
  }
  const five = [...hole, ...flop];
  for (const suit of ['s', 'h', 'd', 'c'] as const) {
    if (five.filter((c) => c.suit === suit).length !== 4) continue;
    const mine = hole.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank)[0];
    if (!mine) continue;
    if (mine.rank >= 10) return { street: 'flop', best: 'play2', reason: { key: 'reason.flop.flushDraw', params: { card: cardLabel(mine) } } };
    return { street: 'flop', best: 'check', reason: { key: 'reason.flop.flushDrawWeak', params: { card: cardLabel(mine) } } };
  }
  if (hand.category >= HandCategory.Pair) return { street: 'flop', best: 'check', reason: { key: 'reason.flop.boardPair', params: {} } };
  return { street: 'flop', best: 'check', reason: { key: 'reason.flop.nothing', params: {} } };
}

// ---------- River ----------

/** Unseen cards that, with the board alone, would give the dealer a better hand than the player's. */
export function dealerOuts(hole: readonly Card[], board: readonly Card[]): number {
  const seen = new Set([...hole, ...board].map(cardToString));
  const player = evaluateHand([...hole, ...board]);
  let outs = 0;
  for (const c of createDeck()) {
    if (seen.has(cardToString(c))) continue;
    if (compareHands(evaluateHand([...board, c]), player) > 0) outs++;
  }
  return outs;
}

export const RIVER_OUTS_THRESHOLD = 21;

export function adviseRiver(hole: readonly Card[], board: readonly Card[]): Advice {
  const hand = evaluateHand([...hole, ...board]);
  if (usesHoleCard(hand, hole)) {
    return { street: 'river', best: 'play1', reason: { key: 'reason.river.hidden', params: { handName: HAND_NAME_KEYS[hand.category] } } };
  }
  const outs = dealerOuts(hole, board);
  return {
    street: 'river',
    best: outs < RIVER_OUTS_THRESHOLD ? 'play1' : 'fold',
    reason: { key: outs < RIVER_OUTS_THRESHOLD ? 'reason.river.fewOuts' : 'reason.river.manyOuts', params: { outs } },
    outs,
  };
}

/** Advice for the visible cards at a decision point. */
export function advise(street: Street, hole: readonly Card[], board: readonly Card[], opts: AdvisorOptions = DEFAULT_ADVISOR_OPTIONS): Advice {
  if (street === 'preflop') return advisePreflop(hole, opts);
  if (street === 'flop') return adviseFlop(hole, board.slice(0, 3));
  return adviseRiver(hole, board.slice(0, 5));
}

/** Whether a decision matches the advice (pre-flop 3× counts as a raise, but not the best one). */
export function decisionMatches(advice: Advice, chosen: Decision): boolean {
  return advice.best === chosen;
}
