// Runs the table: betting (chips onto the circles), then a hand through the engine state machine and
// the choreography, then settlement. One action at a time; input is ignored while a beat plays.
import * as THREE from 'three';
import type { BetStacks, Choreographer } from '../animation/choreo';
import { emitSound } from '../audio/soundbank';
import { DEFAULT_PAYTABLES, type PayTables } from '../engine/paytables';
import { affordableRebet, canAfford, type PlayMultiple, type Wager } from '../engine/rules';
import type { Settlement } from '../engine/settle';
import type { Card } from '../engine/deck';
import type { Decision } from '../strategy/advisor';
import { createDealAction, INITIAL_STATE, legalActions, transition, type HandState } from '../engine/state-machine';
import type { ChipStack, Denomination } from '../scene/chips';
import { BANKROLL_SPOT, BET_SPOTS, FELT_Y } from '../scene/layout';
import type { Stage } from '../scene/stage';
import { STARTING_BANKROLL, saveBankroll } from '../storage/bankroll';

/** Circles the player can bet on directly; the Blind always mirrors the Ante. */
export type BettableSpot = 'ante' | 'trips';

export interface DirectorView {
  readonly state: HandState;
  readonly busy: boolean;
  /** Credits off the table. */
  readonly bankroll: number;
  /** The wager currently on the table (or being placed). */
  readonly wager: Wager;
  readonly lastWager: Wager | null;
  readonly selectedChip: Denomination;
  /** Betting is open: between hands, nothing animating. */
  readonly betting: boolean;
  readonly lastResult: Settlement | null;
  /** Not even a 1-credit Ante with a 4× Play is affordable. */
  readonly broke: boolean;
}

/** Lets the coach follow the hand without the director knowing about it. */
export interface HandObserver {
  onSpot(street: 'preflop' | 'flop' | 'river', hole: readonly Card[], board: readonly Card[], ante: number): void;
  onDecision(decision: Decision): void;
  onHandEnd(info: { hole: readonly Card[]; board: readonly Card[]; dealer: readonly Card[]; ante: number; trips: number; settlement: Settlement; bankrollAfter: number }): void;
}

export class GameDirector {
  observer: HandObserver | null = null;
  private state: HandState = INITIAL_STATE;
  private busy = false;
  private bankStacks: ChipStack[] = [];
  private bets: BetStacks = {};
  private wager: Wager = { ante: 0, trips: 0 };
  private lastWager: Wager | null = null;
  private lastResult: Settlement | null = null;
  private selectedChip: Denomination = 25;
  /** Cards from the last hand are still on the felt. */
  private tableDirty = false;
  private tables: PayTables = DEFAULT_PAYTABLES;
  private readonly listeners = new Set<(v: DirectorView) => void>();

  constructor(
    private readonly stage: Stage,
    private readonly choreo: Choreographer,
    private bankroll: number,
  ) {
    this.refreshBankroll();
  }

  onChange(listener: (v: DirectorView) => void): void {
    this.listeners.add(listener);
    listener(this.view());
  }

  view(): DirectorView {
    const phase = this.state.phase;
    return {
      state: this.state,
      busy: this.busy,
      bankroll: this.bankroll,
      wager: this.wager,
      lastWager: this.lastWager,
      selectedChip: this.selectedChip,
      betting: !this.busy && (phase === 'idle' || phase === 'showdown'),
      lastResult: this.lastResult,
      broke: !canAfford({ ante: 1, trips: 0 }, this.credits()),
    };
  }

  /** Pay tables for the next hand (a change mid-hand applies from the next deal). */
  setPayTables(tables: PayTables): void {
    this.tables = tables;
  }

  selectChip(d: Denomination): void {
    this.selectedChip = d;
    this.emit();
  }

  /** Bankroll plus the wager already on the table. */
  private credits(): number {
    return this.bankroll + this.wager.ante * 2 + this.wager.trips;
  }

  private emit(): void {
    const v = this.view();
    for (const l of this.listeners) l(v);
  }

  private refreshBankroll(): void {
    for (const s of this.bankStacks) this.stage.chips.removeStack(s);
    this.bankStacks = this.stage.chips.createBankroll(BANKROLL_SPOT, this.bankroll);
  }

  private persist(): void {
    saveBankroll(this.credits());
  }

  /** Runs one beat with input locked. */
  private async beat(work: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.emit();
    try {
      await work();
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  /** Clears the last hand's cards before the first chip of a new wager lands. */
  private async readyTable(): Promise<void> {
    if (!this.tableDirty) return;
    await this.choreo.clearTable();
    this.tableDirty = false;
    this.lastResult = null;
    this.state = INITIAL_STATE;
  }

  /** Rebuilds the wager stacks in place (no animation) from `this.wager`. */
  private rebuildWagerStacks(): void {
    const chips = this.stage.chips;
    for (const s of [this.bets.ante, this.bets.blind, this.bets.trips]) if (s) chips.removeStack(s);
    this.bets = {};
    if (this.wager.ante > 0) {
      this.bets.ante = chips.createStack(BET_SPOTS.ante, this.wager.ante);
      this.bets.blind = chips.createStack(BET_SPOTS.blind, this.wager.ante);
    }
    if (this.wager.trips > 0) this.bets.trips = chips.createStack(BET_SPOTS.trips, this.wager.trips);
  }

  /** Puts the selected chip on a circle (the Blind matches the Ante automatically). */
  addChip(spot: BettableSpot): Promise<void> {
    if (!this.view().betting) return Promise.resolve();
    const amount = this.selectedChip;
    const next: Wager = spot === 'ante' ? { ...this.wager, ante: this.wager.ante + amount } : { ...this.wager, trips: this.wager.trips + amount };
    if (!canAfford(next, this.credits())) return Promise.resolve();
    return this.beat(async () => {
      await this.readyTable();
      const cost = spot === 'ante' ? amount * 2 : amount;
      this.bankroll -= cost;
      this.refreshBankroll();
      const flights = (spot === 'ante' ? (['ante', 'blind'] as const) : (['trips'] as const)).map((s) => {
        const chip = this.stage.chips.createStack(BANKROLL_SPOT, amount);
        return this.choreo.placeBet(chip, s).then(() => this.stage.chips.removeStack(chip));
      });
      await Promise.all(flights);
      this.wager = next;
      this.rebuildWagerStacks();
      this.persist();
    });
  }

  /** Takes every chip off the circles back to the bankroll. */
  clearBets(): Promise<void> {
    if (!this.view().betting || (this.wager.ante === 0 && this.wager.trips === 0)) return Promise.resolve();
    return this.beat(async () => {
      const home = new THREE.Vector3(BANKROLL_SPOT.x, FELT_Y, BANKROLL_SPOT.z);
      await Promise.all([this.bets.ante, this.bets.blind, this.bets.trips].filter((s): s is ChipStack => !!s).map((s) => this.choreo.moveStack(s, home)));
      this.bankroll += this.wager.ante * 2 + this.wager.trips;
      this.wager = { ante: 0, trips: 0 };
      this.rebuildWagerStacks();
      this.refreshBankroll();
      this.persist();
    });
  }

  /** Repeats the last hand's wager (dropping Trips if that's all that's unaffordable). */
  rebet(): Promise<void> {
    if (!this.view().betting || !this.lastWager) return Promise.resolve();
    const target = affordableRebet(this.lastWager, this.credits());
    if (!target) return Promise.resolve();
    return this.beat(async () => {
      await this.readyTable();
      this.bankroll += this.wager.ante * 2 + this.wager.trips; // take back anything already placed
      this.wager = { ante: 0, trips: 0 };
      this.rebuildWagerStacks();
      this.bankroll -= target.ante * 2 + target.trips;
      this.refreshBankroll();
      const flights: Promise<void>[] = [];
      for (const [spot, amount] of [['ante', target.ante], ['blind', target.ante], ['trips', target.trips]] as const) {
        if (amount <= 0) continue;
        const chip = this.stage.chips.createStack(BANKROLL_SPOT, amount);
        flights.push(this.choreo.placeBet(chip, spot).then(() => this.stage.chips.removeStack(chip)));
      }
      await Promise.all(flights);
      this.wager = target;
      this.rebuildWagerStacks();
      this.persist();
    });
  }

  /** Practice top-up when the bankroll can't cover a hand. */
  topUp(): void {
    if (!this.view().broke || this.busy) return;
    this.bankroll = STARTING_BANKROLL;
    this.refreshBankroll();
    this.persist();
    this.emit();
  }

  /** Space: deal with the wager on the table. */
  deal(): Promise<void> {
    if (!this.view().betting || this.wager.ante <= 0 || !legalActions(this.state).deal) return Promise.resolve();
    return this.beat(async () => {
      await this.readyTable();
      this.lastWager = this.wager;
      this.lastResult = null;
      this.state = transition(this.state, createDealAction(this.wager.ante, this.wager.trips), this.tables);
      if (this.state.phase !== 'preflop') return;
      this.emit();
      await this.choreo.dealHand(this.state.hand);
      await this.choreo.peekHoleCards();
      this.observer?.onSpot('preflop', this.state.hand.player, [], this.wager.ante);
    });
  }

  check(): Promise<void> {
    if (!legalActions(this.state).check) return Promise.resolve();
    return this.beat(async () => {
      const from = this.state.phase;
      emitSound({ event: 'table.knock' }); // two knuckle taps on the felt
      this.observer?.onDecision('check');
      this.state = transition(this.state, { type: 'check' }, this.tables);
      this.emit();
      await (from === 'preflop' ? this.choreo.flop() : this.choreo.turnRiver());
      const s = this.state;
      if (s.phase === 'flop') this.observer?.onSpot('flop', s.hand.player, s.hand.board.slice(0, 3), s.hand.ante);
      else if (s.phase === 'river') this.observer?.onSpot('river', s.hand.player, s.hand.board, s.hand.ante);
    });
  }

  play(multiple: PlayMultiple): Promise<void> {
    if (!legalActions(this.state).play.includes(multiple)) return Promise.resolve();
    return this.beat(async () => {
      this.observer?.onDecision(`play${multiple}` as Decision);
      this.bankroll -= this.wager.ante * multiple;
      this.refreshBankroll();
      this.bets.play = this.stage.chips.createStack(BANKROLL_SPOT, this.wager.ante * multiple);
      await this.choreo.placeBet(this.bets.play, 'play');
      this.state = transition(this.state, { type: 'play', multiple }, this.tables);
      this.emit();
      await this.choreo.runOutBoard();
      await this.choreo.revealDealer();
      await this.settle();
    });
  }

  fold(): Promise<void> {
    if (!legalActions(this.state).fold) return Promise.resolve();
    return this.beat(async () => {
      this.observer?.onDecision('fold');
      this.state = transition(this.state, { type: 'fold' }, this.tables);
      this.emit();
      await this.choreo.fold(this.bets); // collects cards and rakes Ante/Blind, then reveals
      await this.settle(); // only Trips is left to settle
    });
  }

  private async settle(): Promise<void> {
    if (this.state.phase !== 'showdown') return;
    const s = this.state.settlement;
    this.lastResult = s;
    this.emit();
    await this.choreo.settle(s, this.bets);
    // Everything not lost comes back: stake + net on every bet.
    const back = [s.ante, s.blind, s.play, s.trips].reduce((sum, b) => sum + (b ? Math.max(0, b.stake + b.net) : 0), 0);
    this.bankroll += back;
    this.bets = {};
    this.wager = { ante: 0, trips: 0 };
    this.tableDirty = true;
    this.refreshBankroll();
    this.persist();
    const h = this.state.hand;
    this.observer?.onHandEnd({ hole: h.player, board: h.board, dealer: h.dealer, ante: h.ante, trips: h.trips, settlement: s, bankrollAfter: this.bankroll });
  }
}

export { STARTING_BANKROLL };
