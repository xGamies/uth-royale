// Coach session: follows every decision point, asks the advisor and the equity
// worker, judges the player's action (EV lost vs the recommended play), drives the four modes and
// the Challenge score, and records each hand into the persisted stats.
import { cardToString, type Card } from '../engine/deck';
import type { Settlement } from '../engine/settle';
import { advise, type Advice, type AdvisorOptions, type Decision, type Street } from '../strategy/advisor';
import type { EquityClient } from '../strategy/equity-client';
import type { EquityResult } from '../strategy/equity';
import { loadStats, recordHand, saveStats, type DecisionRecord, type Mode, type Stats } from '../storage/stats';

/** Simulation noise floor: smaller EV gaps count as a close call, not a costly mistake. */
export const EV_NOISE = 0.03;
export const CHALLENGE_HANDS = 20;

export interface Spot {
  readonly street: Street;
  readonly hole: readonly Card[];
  readonly board: readonly Card[];
  readonly advice: Advice;
  equity: EquityResult | null;
}

export interface Verdict {
  readonly spot: Spot;
  readonly chosen: Decision;
  readonly correct: boolean;
  /** Ante units given up versus the recommended play (0 if correct or within noise). */
  readonly evLost: number;
}

export interface ChallengeState {
  readonly hand: number;
  readonly total: number;
  readonly correct: number;
  readonly decisions: number;
  readonly evLost: number;
  readonly score: number;
  readonly done: boolean;
}

export interface CoachView {
  readonly mode: Mode;
  readonly spot: Spot | null;
  readonly verdict: Verdict | null;
  readonly challenge: ChallengeState | null;
  readonly ante: number;
}

/** EV lost by `chosen` versus the advice, from the simulated EVs (never negative). */
export function evLostFor(advice: Advice, chosen: Decision, ev: Partial<Record<Decision, number>> | undefined): number {
  if (chosen === advice.best || !ev) return 0;
  const best = ev[advice.best];
  const mine = ev[chosen];
  if (best === undefined || mine === undefined) return 0;
  const lost = best - mine;
  return lost > EV_NOISE ? lost : 0;
}

/** Challenge points: +10 per correct decision, minus 20 points per Ante of EV given away. */
export function challengeScore(correct: number, evLost: number): number {
  return Math.max(0, Math.round(correct * 10 - evLost * 20));
}

export class Coach {
  private mode: Mode;
  private spot: Spot | null = null;
  private verdict: Verdict | null = null;
  private handDecisions: Promise<DecisionRecord>[] = [];
  private challenge: ChallengeState | null = null;
  private ante = 0;
  stats: Stats;
  private readonly listeners = new Set<(v: CoachView) => void>();

  constructor(
    private readonly equity: EquityClient,
    mode: Mode,
    private advisorOptions: AdvisorOptions,
    startingBankroll: number,
  ) {
    this.mode = mode;
    this.stats = loadStats(startingBankroll);
    if (mode === 'challenge') this.resetChallenge();
  }

  onChange(l: (v: CoachView) => void): void {
    this.listeners.add(l);
    l(this.view());
  }

  view(): CoachView {
    return { mode: this.mode, spot: this.spot, verdict: this.verdict, challenge: this.challenge, ante: this.ante };
  }

  private emit(): void {
    const v = this.view();
    for (const l of this.listeners) l(v);
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.verdict = null;
    if (mode === 'challenge') this.resetChallenge();
    else this.challenge = null;
    this.emit();
  }

  setAdvisorOptions(opts: AdvisorOptions): void {
    this.advisorOptions = opts;
  }

  resetChallenge(): void {
    this.challenge = { hand: 0, total: CHALLENGE_HANDS, correct: 0, decisions: 0, evLost: 0, score: 0, done: false };
    this.emit();
  }

  /** A new decision point is on the table (after the peek, the flop, the turn and river). */
  onSpot(street: Street, hole: readonly Card[], board: readonly Card[], ante: number): void {
    this.ante = ante;
    const spot: Spot = { street, hole, board, advice: advise(street, hole, board, this.advisorOptions), equity: null };
    this.spot = spot;
    // Coach mode keeps the last verdict on screen until the next decision; a new hand clears it.
    if (this.mode !== 'coach' || street === 'preflop') this.verdict = null;
    this.emit();
    void this.equity.compute(street, hole, board).then((r) => {
      spot.equity = r;
      if (this.spot === spot) this.emit();
    });
  }

  /** The player acted at the current spot. */
  onDecision(chosen: Decision): void {
    const spot = this.spot;
    if (!spot) return;
    const judged = (async () => {
      const equity = spot.equity ?? (await this.equity.compute(spot.street, spot.hole, spot.board));
      spot.equity = equity;
      const correct = chosen === spot.advice.best;
      const verdict: Verdict = { spot, chosen, correct, evLost: evLostFor(spot.advice, chosen, equity.ev) };
      if (this.spot === spot) {
        this.verdict = verdict;
        this.emit();
      }
      return {
        street: spot.street,
        chosen,
        best: spot.advice.best,
        correct,
        evLost: verdict.evLost,
        reasonKey: spot.advice.reason.key,
        reasonParams: spot.advice.reason.params,
        board: spot.board.map(cardToString),
      } satisfies DecisionRecord;
    })();
    this.handDecisions.push(judged);
  }

  /** The hand is settled: record it (and score it in Challenge mode). */
  async onHandEnd(info: { hole: readonly Card[]; board: readonly Card[]; dealer: readonly Card[]; ante: number; trips: number; settlement: Settlement; bankrollAfter: number }): Promise<void> {
    const decisions = await Promise.all(this.handDecisions);
    this.handDecisions = [];
    this.spot = null;
    this.stats = recordHand(this.stats, {
      at: new Date().toISOString(),
      mode: this.mode,
      hole: info.hole.map(cardToString),
      board: info.board.map(cardToString),
      dealer: info.dealer.map(cardToString),
      ante: info.ante,
      trips: info.trips,
      decisions,
      outcome: info.settlement.outcome,
      net: info.settlement.net,
      bankrollAfter: info.bankrollAfter,
    });
    if (this.mode === 'challenge' && this.challenge && !this.challenge.done) {
      const c = this.challenge;
      const correct = c.correct + decisions.filter((d) => d.correct).length;
      const evLost = c.evLost + decisions.reduce((s, d) => s + d.evLost, 0);
      const hand = c.hand + 1;
      const done = hand >= c.total;
      this.challenge = { ...c, hand, correct, decisions: c.decisions + decisions.length, evLost, score: challengeScore(correct, evLost), done };
      if (done && (this.stats.bestChallenge === null || this.challenge.score > this.stats.bestChallenge)) {
        this.stats = { ...this.stats, bestChallenge: this.challenge.score };
      }
    }
    saveStats(this.stats);
    this.emit();
  }

  resetStats(startingBankroll: number): void {
    this.stats = { ...loadStats(startingBankroll, null) };
    saveStats(this.stats);
    this.emit();
  }
}
