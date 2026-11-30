// Typed state machine for one hand of UTH. Pure: `transition` never mutates or randomises.
import { cardToString, newShuffledDeck, cryptoRandomInt, type Card, type RandomInt } from './deck';
import type { PayTables } from './paytables';
import { CARDS_PER_HAND, PLAY_MULTIPLES, VISIBLE_BOARD_CARDS, isLegalPlay, validateWager, type PlayMultiple, type Street } from './rules';
import { settleHand, type Settlement } from './settle';

export type Phase = 'idle' | Street | 'showdown';

export interface DealtHand {
  readonly ante: number;
  readonly trips: number;
  readonly player: readonly Card[];
  readonly dealer: readonly Card[];
  /** All five community cards, dealt up front; see `visibleBoard` for what the player can see. */
  readonly board: readonly Card[];
  /** 0 until a Play bet is made, and stays 0 on a fold. */
  readonly playMultiple: PlayMultiple | 0;
  /** Street on which the Play bet was made, or null. */
  readonly playedOn: Street | null;
}

export type HandState =
  | { readonly phase: 'idle' }
  | { readonly phase: Street; readonly hand: DealtHand }
  | { readonly phase: 'showdown'; readonly hand: DealtHand; readonly settlement: Settlement };

export type HandAction =
  | { readonly type: 'deal'; readonly ante: number; readonly trips: number; readonly deck: readonly Card[] }
  | { readonly type: 'check' }
  | { readonly type: 'play'; readonly multiple: PlayMultiple }
  | { readonly type: 'fold' };

export class IllegalActionError extends Error {
  constructor(
    readonly phase: Phase,
    readonly action: HandAction['type'],
    detail = '',
  ) {
    super(`Illegal action "${action}" in phase "${phase}"${detail ? `: ${detail}` : ''}`);
    this.name = 'IllegalActionError';
  }
}

export const INITIAL_STATE: HandState = { phase: 'idle' };

const NEXT_STREET: Readonly<Record<'preflop' | 'flop', Street>> = { preflop: 'flop', flop: 'river' };

function deal(action: Extract<HandAction, { type: 'deal' }>, phase: Phase): HandState {
  try {
    validateWager(action.ante, action.trips);
  } catch (err) {
    throw new IllegalActionError(phase, 'deal', (err as Error).message);
  }
  const cards = action.deck.slice(0, CARDS_PER_HAND);
  if (cards.length < CARDS_PER_HAND || new Set(cards.map(cardToString)).size !== CARDS_PER_HAND) {
    throw new IllegalActionError(phase, 'deal', `deck must start with ${CARDS_PER_HAND} distinct cards`);
  }
  return {
    phase: 'preflop',
    hand: {
      ante: action.ante,
      trips: action.trips,
      // Casino order: the shuffler dispenses the 5 board cards first,
      // then the player's 2, then the dealer's 2.
      board: cards.slice(0, 5),
      player: cards.slice(5, 7),
      dealer: cards.slice(7, 9),
      playMultiple: 0,
      playedOn: null,
    },
  };
}

function showdown(hand: DealtHand, tables?: PayTables): HandState {
  const settlement = settleHand(
    { ante: hand.ante, trips: hand.trips, playMultiple: hand.playMultiple, player: hand.player, dealer: hand.dealer, board: hand.board },
    tables,
  );
  return { phase: 'showdown', hand, settlement };
}

/** Pure reducer: returns the next state, or throws IllegalActionError. */
export function transition(state: HandState, action: HandAction, tables?: PayTables): HandState {
  if (action.type === 'deal') {
    if (state.phase !== 'idle' && state.phase !== 'showdown') throw new IllegalActionError(state.phase, 'deal');
    return deal(action, state.phase);
  }
  if (state.phase === 'idle' || state.phase === 'showdown') throw new IllegalActionError(state.phase, action.type);

  const { phase, hand } = state;
  switch (action.type) {
    case 'check':
      if (phase === 'river') throw new IllegalActionError(phase, 'check', 'at the river you must play 1x or fold');
      return { phase: NEXT_STREET[phase], hand };
    case 'play':
      if (!isLegalPlay(phase, action.multiple)) {
        throw new IllegalActionError(phase, 'play', `${action.multiple}x is not allowed on the ${phase}`);
      }
      return showdown({ ...hand, playMultiple: action.multiple, playedOn: phase }, tables);
    case 'fold':
      if (phase !== 'river') throw new IllegalActionError(phase, 'fold', 'you can only fold at the river');
      return showdown(hand, tables);
  }
}

export interface LegalActions {
  readonly deal: boolean;
  readonly check: boolean;
  readonly fold: boolean;
  readonly play: readonly PlayMultiple[];
}

export function legalActions(state: HandState): LegalActions {
  if (state.phase === 'idle' || state.phase === 'showdown') return { deal: true, check: false, fold: false, play: [] };
  return {
    deal: false,
    check: state.phase !== 'river',
    fold: state.phase === 'river',
    play: PLAY_MULTIPLES[state.phase],
  };
}

/** Community cards the player can currently see. Everything is face up at showdown. */
export function visibleBoard(state: HandState): readonly Card[] {
  if (state.phase === 'idle') return [];
  if (state.phase === 'showdown') return state.hand.board;
  return state.hand.board.slice(0, VISIBLE_BOARD_CARDS[state.phase]);
}

/** Builds a deal action with a freshly shuffled deck (the only impure helper here). */
export function createDealAction(ante: number, trips = 0, rng: RandomInt = cryptoRandomInt): HandAction {
  return { type: 'deal', ante, trips, deck: newShuffledDeck(rng) };
}
