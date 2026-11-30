// Settlement of Ante / Blind / Play / Trips. Pure logic only.
import type { Card } from './deck';
import { compareHands, evaluateHand, type HandResult } from './evaluator';
import { DEFAULT_PAYTABLES, payoutMultiplier, type PayTables } from './paytables';
import { BOARD_CARDS, HOLE_CARDS, dealerQualifies, validateWager, type PlayMultiple } from './rules';

export type Outcome = 'win' | 'lose' | 'push';

export interface BetResult {
  readonly stake: number;
  readonly outcome: Outcome;
  /** Profit (+) or loss (−) on this bet; 0 for a push. The stake itself is not included. */
  readonly net: number;
}

export interface SettleInput {
  readonly ante: number;
  /** 0 = no Trips bet. */
  readonly trips: number;
  /** Play bet as a multiple of the Ante. 0 = the player folded at the river. */
  readonly playMultiple: PlayMultiple | 0;
  readonly player: readonly Card[];
  readonly dealer: readonly Card[];
  readonly board: readonly Card[];
}

export type HandOutcome = 'win' | 'lose' | 'tie' | 'fold';

export interface Settlement {
  readonly outcome: HandOutcome;
  readonly playerHand: HandResult;
  readonly dealerHand: HandResult;
  readonly dealerQualifies: boolean;
  readonly ante: BetResult;
  readonly blind: BetResult;
  /** Stake 0 and a push when the player folded. */
  readonly play: BetResult;
  /** null when no Trips bet was placed. */
  readonly trips: BetResult | null;
  /** Sum of every bet's net. */
  readonly net: number;
}

const win = (stake: number, multiplier: number): BetResult => ({ stake, outcome: 'win', net: stake * multiplier });
const lose = (stake: number): BetResult => ({ stake, outcome: 'lose', net: -stake });
const push = (stake: number): BetResult => ({ stake, outcome: 'push', net: 0 });

function settleTrips(stake: number, player: HandResult, tables: PayTables): BetResult | null {
  if (stake === 0) return null;
  const multiplier = payoutMultiplier(tables.trips, player.category);
  return multiplier > 0 ? win(stake, multiplier) : lose(stake);
}

export function settleHand(input: SettleInput, tables: PayTables = DEFAULT_PAYTABLES): Settlement {
  const { ante, trips, playMultiple, player, dealer, board } = input;
  validateWager(ante, trips);
  if (player.length !== HOLE_CARDS || dealer.length !== HOLE_CARDS || board.length !== BOARD_CARDS) {
    throw new RangeError('settleHand needs 2 player cards, 2 dealer cards and 5 board cards');
  }

  const playerHand = evaluateHand([...player, ...board]);
  const dealerHand = evaluateHand([...dealer, ...board]);
  const qualifies = dealerQualifies(dealerHand);
  const blindStake = ante;
  const playStake = ante * playMultiple;
  const tripsResult = settleTrips(trips, playerHand, tables);

  let outcome: HandOutcome;
  let anteResult: BetResult;
  let blindResult: BetResult;
  let playResult: BetResult;

  if (playMultiple === 0) {
    outcome = 'fold';
    anteResult = lose(ante);
    blindResult = lose(blindStake);
    playResult = push(0);
  } else {
    const cmp = compareHands(playerHand, dealerHand);
    if (cmp > 0) {
      outcome = 'win';
      anteResult = qualifies ? win(ante, 1) : push(ante);
      const blindMultiplier = payoutMultiplier(tables.blind, playerHand.category);
      blindResult = blindMultiplier > 0 ? win(blindStake, blindMultiplier) : push(blindStake);
      playResult = win(playStake, 1);
    } else if (cmp < 0) {
      outcome = 'lose';
      // The Ante pushes whenever the dealer doesn't qualify, win or lose.
      anteResult = qualifies ? lose(ante) : push(ante);
      blindResult = lose(blindStake);
      playResult = lose(playStake);
    } else {
      outcome = 'tie';
      anteResult = push(ante);
      blindResult = push(blindStake);
      playResult = push(playStake);
    }
  }

  const net = anteResult.net + blindResult.net + playResult.net + (tripsResult?.net ?? 0);
  return {
    outcome,
    playerHand,
    dealerHand,
    dealerQualifies: qualifies,
    ante: anteResult,
    blind: blindResult,
    play: playResult,
    trips: tripsResult,
    net,
  };
}
