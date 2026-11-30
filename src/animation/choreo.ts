// GSAP choreography for every beat of a hand. Each beat builds one timeline and
// resolves when it finishes; durations live in timings.ts and scale with the speed setting.
import gsap from 'gsap';
import * as THREE from 'three';
import { emitSound, type SoundEvent } from '../audio/soundbank';
import type { Card } from '../engine/deck';
import { HAND_NAME_KEYS, HandCategory } from '../engine/evaluator';
import type { Settlement, BetResult } from '../engine/settle';
import type { DealtHand } from '../engine/state-machine';
import type { CardMesh } from '../scene/cards';
import type { ChipStack } from '../scene/chips';
import {
  BANKROLL_SPOT,
  BET_SPOTS,
  BOARD_CARD_SCALE,
  BOARD_CARDS,
  CARD_HEIGHT,
  CARD_THICKNESS,
  DEALER_CARD_SCALE,
  DEALER_CARDS,
  FELT_Y,
  FOCUS_POINTS,
  HOLE_CARD_SCALE,
  HOLE_CARD_TILT_DEG,
  PLAYER_CARDS,
  HOLE_DELIVERY,
  FOLD_SPOT,
  CARD_GUARD,
  CARD_STACK_STEP,
  type BetSpot,
  type Spot,
} from '../scene/layout';
import type { Stage } from '../scene/stage';
import type { Banner } from '../ui/banner';
import { TIMINGS as T, TURBO_DEAL_CAP, cinematicsEnabled, fitTimeScale, timeScaleFor, type MotionProfile } from './timings';

const v3 = (s: Spot, y = FELT_Y) => new THREE.Vector3(s.x, y, s.z);
const TILT = THREE.MathUtils.degToRad(HOLE_CARD_TILT_DEG);
const flatY = (scale: number) => FELT_Y + (CARD_THICKNESS * scale) / 2 + 0.0002;
/** Arc height when a card crosses the brass guard (guard is 3.7 cm tall; a flipping card hangs ~4 cm). */
const GUARD_CLEARANCE = 0.1;

/** Adds a move along a shallow arc (dealer slide / chip toss) to `tl` at `at`. */
function arc(tl: gsap.core.Timeline, obj: THREE.Object3D, to: THREE.Vector3, lift: number, duration: number, at: gsap.Position, ease = 'power2.inOut'): void {
  const from = new THREE.Vector3();
  const p = { t: 0 };
  tl.to(
    p,
    {
      t: 1,
      duration,
      ease,
      onStart: () => void from.copy(obj.position),
      onUpdate: () => {
        obj.position.lerpVectors(from, to, p.t);
        obj.position.y += Math.sin(Math.PI * p.t) * lift;
      },
    },
    at,
  );
}

function sound(tl: gsap.core.Timeline, event: SoundEvent, at: gsap.Position, x?: number, pitch?: number): void {
  tl.call(() => emitSound({ event, ...(x === undefined ? {} : { x }), ...(pitch === undefined ? {} : { pitch }) }), [], at);
}

export interface BetStacks {
  ante?: ChipStack;
  blind?: ChipStack;
  trips?: ChipStack;
  play?: ChipStack;
}

export class Choreographer {
  private board: CardMesh[] = [];
  private player: CardMesh[] = [];
  private dealer: CardMesh[] = [];
  private discardCount = 0;
  /** Scheduled real-time length (s) of each timeline played, newest last; independent of frame rate. */
  readonly history: { beat: string; seconds: number }[] = [];

  constructor(
    private readonly stage: Stage,
    private readonly banner: Banner,
    public profile: MotionProfile,
  ) {}

  private get cine(): boolean {
    return cinematicsEnabled(this.profile);
  }

  /** Plays a timeline at the profile's speed; Turbo can cap its length. Resolves on completion. */
  private run(tl: gsap.core.Timeline, turboCap?: number, beat = 'beat'): Promise<void> {
    const base = timeScaleFor(this.profile);
    tl.timeScale(turboCap !== undefined && this.profile.speed === 'turbo' ? fitTimeScale(tl.duration(), turboCap, base) : base);
    this.history.push({ beat, seconds: Number((tl.duration() / tl.timeScale()).toFixed(3)) });
    if (this.history.length > 50) this.history.shift();
    if (tl.duration() === 0) return Promise.resolve();
    return new Promise((resolve) => {
      tl.eventCallback('onComplete', () => resolve());
      tl.play(0);
    });
  }

  private newCard(card: Card): CardMesh {
    const mesh = this.stage.cards.create(card, false);
    mesh.visible = false;
    this.stage.scene.add(mesh);
    return mesh;
  }

  /**
   * Shuffler runs, pushes `cards` one at a time into its tray, and the dealer slides each to `spots`
   * face down, in order. Cards are dispensed in reverse so the first spot gets the top card.
   */
  private dispenseAndSlide(tl: gsap.core.Timeline, cards: readonly Card[], spots: readonly Spot[], scale: number, yaw: (i: number) => number, run: number): CardMesh[] {
    const sh = this.stage.shuffler;
    const meshes = cards.map((c) => this.newCard(c));
    const start = tl.duration();
    tl.to(sh, { running: 1, duration: 0.15 }, start);
    sound(tl, 'shuffler.run', start, -0.6);
    let t = start + run;
    for (let k = meshes.length - 1, slot = 0; k >= 0; k--, slot++) {
      const m = meshes[k]!;
      const at = t + slot * T.dispenseEach;
      tl.call(() => {
        m.visible = true;
        m.position.copy(sh.slotPoint());
        m.rotation.set(0, sh.trayYaw, Math.PI);
        m.scale.setScalar(1);
      }, [], at);
      arc(tl, m, sh.trayPoint(slot), 0.004, T.dispenseEach * 0.9, at, 'power1.out');
      sound(tl, 'shuffler.dispense', at, -0.6);
    }
    t += meshes.length * T.dispenseEach;
    tl.to(sh, { running: 0, duration: 0.2 }, t);
    // Dealer slides each card, top of the tray first, to its spot.
    meshes.forEach((m, i) => {
      const at = t + 0.1 + i * (T.slide * 0.6 + T.slideStagger);
      const spot = spots[i]!;
      arc(tl, m, v3(spot, flatY(scale)), 0.01, T.slide, at);
      tl.to(m.rotation, { y: yaw(i), duration: T.slide, ease: 'power2.out' }, at);
      tl.to(m.scale, { x: scale, y: scale, z: scale, duration: T.slide, ease: 'power2.out' }, at);
      sound(tl, 'card.slide', at, spot.x);
      sound(tl, 'card.tap', at + T.slide, spot.x);
    });
    return meshes;
  }

  /** Shuffle, lay the 5 board cards face down left to right, then the player's 2 and the dealer's 2. */
  async dealHand(hand: DealtHand): Promise<void> {
    this.stage.setFocus('board');
    const boardTl = gsap.timeline({ paused: true });
    this.board = this.dispenseAndSlide(boardTl, hand.board, BOARD_CARDS, BOARD_CARD_SCALE, (i) => Math.sin(i * 7.3) * 0.006, T.shufflerRun);
    await this.run(boardTl, TURBO_DEAL_CAP, 'shuffle+board');

    const holeTl = gsap.timeline({ paused: true });
    // Delivered face down in front of the guard; the peek lifts them over it.
    this.player = this.dispenseAndSlide(holeTl, hand.player, HOLE_DELIVERY, HOLE_CARD_SCALE, () => 0, T.shufflerRun * 0.3);
    this.dealer = this.dispenseAndSlide(holeTl, hand.dealer, DEALER_CARDS, DEALER_CARD_SCALE, (i) => Math.sin(i * 3.1) * 0.01, T.shufflerRun * 0.3);
    await this.run(holeTl, TURBO_DEAL_CAP, 'player+dealer');
  }

  /** Lean pose behind the card guard for hole card `i` (top edge resting on the guard). */
  private leanPose(i: number): THREE.Vector3 {
    const h = CARD_HEIGHT * HOLE_CARD_SCALE;
    const spot = PLAYER_CARDS[i]!;
    return new THREE.Vector3(spot.x, FELT_Y + (h / 2) * Math.sin(TILT) + CARD_THICKNESS, spot.z);
  }

  /**
   * Player peeks: the near corner lifts, then the card rises clear of the brass guard (never
   * through it), turns face up and settles leaning back against the guard.
   */
  async peekHoleCards(): Promise<void> {
    this.stage.setFocus('hole');
    const tl = gsap.timeline({ paused: true });
    this.player.forEach((m, i) => {
      const at = i * 0.12;
      sound(tl, 'card.peek', at, m.position.x);
      tl.to(m.rotation, { x: -0.18, duration: T.peekLift, ease: 'power2.out' }, at);
      tl.to(m.position, { y: FELT_Y + 0.012, duration: T.peekLift, ease: 'power2.out' }, at);
      const flipAt = at + T.peekLift;
      const dur = T.peekFlip * 1.5;
      sound(tl, 'card.flip', flipAt, m.position.x);
      // 10 cm arc: the card's lowest edge stays above the guard (3.7 cm) while it passes over.
      // Arrive tilted, hovering just behind and above the guard, then settle back onto it, so the top
      // edge never dips into the guard on the way down.
      const hover = this.leanPose(i).add(new THREE.Vector3(0, 0.012, 0.014));
      arc(tl, m, hover, GUARD_CLEARANCE, dur, flipAt, 'power2.inOut');
      tl.to(m.position, { y: this.leanPose(i).y, z: this.leanPose(i).z, duration: 0.14, ease: 'power2.inOut' }, flipAt + dur);
      tl.to(m.rotation, { z: 0, duration: dur * 0.7, ease: 'power2.inOut' }, flipAt);
      tl.to(m.rotation, { x: TILT, duration: dur * 0.5, ease: 'power2.inOut' }, flipAt + dur * 0.5);
    });
    await this.run(tl, undefined, 'peek');
  }

  /** Raises a hole card straight up off the guard before it moves anywhere (no clipping). */
  private raiseOffGuard(tl: gsap.core.Timeline, m: CardMesh, at: number, duration: number): void {
    tl.to(m.position, { y: FELT_Y + CARD_GUARD.height + 0.04, duration, ease: 'power2.out' }, at);
  }


  private flip(tl: gsap.core.Timeline, m: CardMesh, at: number, duration: number, pitch = 1): void {
    const base = m.position.y;
    sound(tl, 'card.flip', at, m.position.x, pitch);
    tl.to(m.position, { y: base + 0.035 * m.scale.x, duration: duration / 2, ease: 'power2.out' }, at);
    tl.to(m.position, { y: base, duration: duration / 2, ease: 'power2.in' }, at + duration / 2);
    tl.to(m.rotation, { z: 0, duration, ease: 'power2.inOut' }, at);
  }

  /** A small push toward a point and back, for emphasis beats (only when cinematics are on). */
  private nudge(tl: gsap.core.Timeline, target: THREE.Vector3, amount: number, at: number, hold: number): void {
    if (!this.cine) return;
    const cam = this.stage.seat;
    tl.call(() => {
      cam.cine.target.copy(target);
      cam.cine.position.copy(cam.seatPosition).lerp(target, amount);
    }, [], at);
    tl.to(cam.cine, { weight: 1, duration: 0.5, ease: 'power2.out' }, at);
    tl.to(cam.cine, { weight: 0, duration: 0.6, ease: 'power2.inOut' }, at + 0.5 + hold);
  }

  /** Flop: the left three board cards turn, left to right, rising pitch. */
  async flop(): Promise<void> {
    this.stage.setFocus('board');
    const tl = gsap.timeline({ paused: true });
    this.board.slice(0, 3).forEach((m, i) => this.flip(tl, m, i * (T.flip * 0.5 + T.flipStagger), T.flip, 1 + i * 0.06));
    this.nudge(tl, v3(BOARD_CARDS[1]!), 0.08, 0, 0.4);
    await this.run(tl);
  }

  /** Turn + river: the right two turn together, with a 200 ms breath between them; the room dims 10%. */
  async turnRiver(): Promise<void> {
    this.stage.setFocus('board');
    const tl = gsap.timeline({ paused: true });
    tl.call(() => this.stage.lighting.setAmbientDim(0.9), [], 0);
    sound(tl, 'tension.swell', 0);
    const [turn, river] = [this.board[3]!, this.board[4]!];
    this.flip(tl, turn, 0.1, T.flip);
    this.flip(tl, river, 0.1 + T.flip + T.turnRiverPause, T.flip, 1.04);
    tl.call(() => this.stage.lighting.setAmbientDim(1), [], `+=${0.2}`);
    await this.run(tl);
  }

  /** Any board cards still face down (when the Play bet ends the decisions early). */
  async runOutBoard(): Promise<void> {
    const down = this.board.filter((m) => Math.abs(m.rotation.z) > 0.1);
    if (down.length === 5) await this.flop();
    if (this.board.some((m) => Math.abs(m.rotation.z) > 0.1)) await this.turnRiver();
  }

  /** Dealer reveal: 600 ms hold with a heartbeat, camera eases toward the dealer, slow flip. */
  async revealDealer(withCamera = true): Promise<void> {
    this.stage.setFocus('dealer');
    const tl = gsap.timeline({ paused: true });
    sound(tl, 'tension.heartbeat', 0);
    const cam = this.stage.seat;
    const target = v3(FOCUS_POINTS.dealer);
    if (withCamera && this.cine) {
      tl.call(() => {
        cam.cine.target.copy(target);
        cam.cine.position.copy(cam.seatPosition).lerp(target, 0.32);
        cam.cine.position.y += 0.05;
      }, [], 0);
      tl.to(cam.cine, { weight: 1, duration: T.cameraPush, ease: 'power2.inOut' }, 0);
    }
    this.dealer.forEach((m, i) => this.flip(tl, m, T.revealHold + i * 0.18, T.revealFlip));
    tl.to({}, { duration: 0.35 }); // let it land
    await this.run(tl);
  }

  /** Cinematic return to the default seat view. */
  async returnToSeat(): Promise<void> {
    const cam = this.stage.seat;
    if (cam.cine.weight === 0) return;
    const tl = gsap.timeline({ paused: true });
    tl.to(cam.cine, { weight: 0, duration: T.cameraReturn, ease: 'power2.inOut' });
    await this.run(tl);
  }

  /** Chips arc from the bankroll to a betting circle with a small bounce. */
  async placeBet(stack: ChipStack, spot: BetSpot): Promise<void> {
    const tl = gsap.timeline({ paused: true });
    stack.anchor.position.copy(v3(BANKROLL_SPOT));
    arc(tl, stack.anchor, v3(BET_SPOTS[spot]), 0.07, T.chipArc, 0, 'power2.out');
    tl.to(stack.anchor.position, { y: FELT_Y + 0.004, duration: 0.06, ease: 'power1.out' });
    tl.to(stack.anchor.position, { y: FELT_Y, duration: 0.08, ease: 'bounce.out' });
    sound(tl, 'chip.clack', T.chipArc, BET_SPOTS[spot].x);
    await this.run(tl);
  }

  /** Moves a chip stack along a shallow arc (a bet taken back, a re-bet). */
  async moveStack(stack: ChipStack, to: THREE.Vector3, lift = 0.05): Promise<void> {
    const tl = gsap.timeline({ paused: true });
    arc(tl, stack.anchor, to, lift, T.chipArc, 0, 'power2.inOut');
    sound(tl, 'chip.stack', T.chipArc, to.x);
    await this.run(tl, undefined, 'chips');
  }

  /**
   * Settles chips: winners get a payout stack from the tray, then everything owed slides to the
   * bankroll; losers are raked to the tray. Big hands get the banner, gold and an orbit.
   */
  async settle(s: Settlement, stacks: BetStacks): Promise<void> {
    const tl = gsap.timeline({ paused: true });
    const chips = this.stage.chips;
    const tray = chips.trayPoint();
    const bank = v3(BANKROLL_SPOT);
    const removeAfter: ChipStack[] = [];
    const results: [BetSpot, BetResult | null][] = [['ante', s.ante], ['blind', s.blind], ['play', s.play], ['trips', s.trips]];
    let t = 0.2;
    for (const [spot, result] of results) {
      const stack = stacks[spot];
      if (!stack || !result) continue;
      removeAfter.push(stack);
      if (result.outcome === 'lose') {
        arc(tl, stack.anchor, tray, 0.02, T.rake, t, 'power2.in');
        sound(tl, 'chip.rake', t, BET_SPOTS[spot].x);
      } else {
        if (result.outcome === 'win' && result.net >= 1) {
          const pay = chips.createStack({ x: tray.x, z: tray.z }, result.net);
          pay.anchor.position.copy(tray);
          removeAfter.push(pay);
          const beside = v3({ x: BET_SPOTS[spot].x + 0.045, z: BET_SPOTS[spot].z });
          arc(tl, pay.anchor, beside, 0.08, T.payout, t, 'power2.out');
          sound(tl, 'chip.clack', t + T.payout, beside.x);
          arc(tl, pay.anchor, bank, 0.05, T.payout, t + T.payout + 0.35);
        }
        arc(tl, stack.anchor, bank, 0.05, T.payout, t + (result.outcome === 'win' ? T.payout + 0.35 : 0));
        sound(tl, 'chip.stack', t + T.payout * 2 + 0.35, bank.x);
      }
      t += T.chipStagger * 3;
    }
    tl.call(() => removeAfter.forEach((st) => chips.removeStack(st)), [], tl.duration() + 0.05);

    // Mood: stingers, bloom pulse, vermilion rim on wins.
    const win = s.outcome === 'win';
    const cat = s.playerHand.category;
    const big = win && cat >= HandCategory.Straight;
    const royal = win && cat === HandCategory.RoyalFlush;
    if (!s.dealerQualifies && s.outcome !== 'fold') sound(tl, 'stinger.noQualify', 0);
    sound(tl, win ? (royal ? 'stinger.royal' : big ? 'stinger.winBig' : s.net >= 10 * s.ante.stake ? 'stinger.winMedium' : 'stinger.winSmall') : s.outcome === 'tie' ? 'stinger.push' : 'stinger.lose', 0.1);
    if (win) {
      const pulse = { k: 1 };
      tl.to(pulse, { k: big ? 2.6 : 1.7, duration: 0.25, yoyo: true, repeat: 1, onUpdate: () => this.stage.post.setBloomBoost(pulse.k) }, 0.1);
      tl.call(() => this.stage.lighting.setRimWin(true), [], 0.1);
      tl.call(() => this.stage.lighting.setRimWin(false), [], tl.duration() + 0.4);
    }
    if (big) {
      tl.call(() => {
        this.banner.show(HAND_NAME_KEYS[cat], T.banner * (royal ? 1.6 : 1), royal);
        this.stage.particles.burst(new THREE.Vector3(0, FELT_Y + 0.05, 0.3), royal ? 600 : 260, royal);
      }, [], 0.15);
    }
    await this.run(tl);

    if (big && this.cine) await this.celebrate(royal);
    await this.returnToSeat();
  }

  /** Slow orbit for Straight+, fast dolly with slow motion for a Royal Flush. */
  private async celebrate(royal: boolean): Promise<void> {
    const cam = this.stage.seat;
    const centre = new THREE.Vector3(0, FELT_Y, 0.05);
    const tl = gsap.timeline({ paused: true });
    const orbit = { a: 0 };
    const radius = royal ? 0.85 : 1.25;
    const height = royal ? 0.42 : 0.6;
    tl.call(() => cam.cine.target.copy(centre), [], 0);
    tl.to(orbit, {
      a: royal ? 0.9 : 0.55,
      duration: T.orbit * (royal ? 2 : 1), // the royal plays in slow motion
      ease: 'sine.inOut',
      onUpdate: () => {
        cam.cine.position.set(Math.sin(orbit.a) * radius, FELT_Y + height, centre.z + Math.cos(orbit.a) * radius);
      },
    }, 0);
    tl.to(cam.cine, { weight: 1, duration: royal ? 0.35 : 0.9, ease: 'power2.out' }, 0);
    if (royal) tl.call(() => this.stage.particles.burst(new THREE.Vector3(0, FELT_Y + 0.3, 0.1), 500, true), [], 0.6);
    await this.run(tl);
  }

  /** Next free height in the discard holder; each card sits one CARD_STACK_STEP above the last. */
  private discardSlot(): THREE.Vector3 {
    const p = this.stage.dealerStation.discardPoint.clone();
    p.y += CARD_THICKNESS * 1.32 + this.discardCount * CARD_STACK_STEP;
    this.discardCount++;
    return p;
  }

  /** Moves a card into the discard holder, face down; it stays there until the table is cleared. */
  private toDiscard(tl: gsap.core.Timeline, m: CardMesh, at: number, duration: number): void {
    const to = this.discardSlot();
    arc(tl, m, to, 0.03, duration, at, 'power2.inOut');
    tl.to(m.rotation, { x: 0, z: Math.PI, y: 0.35, duration, ease: 'power2.inOut' }, at);
    tl.to(m.scale, { x: 1.32, y: 1.32, z: 1.32, duration }, at);
    tl.call(() => void (m.userData['discarded'] = true), [], at + duration);
  }

  /**
   * Fold (real procedure): the player's two cards rise off the guard, turn face down and slide
   * forward toward the dealer (~0.4 s); the dealer collects them into the discard holder while the
   * Ante and Blind are raked. The board and the dealer's cards are then turned so the result shows.
   */
  async fold(stacks: BetStacks): Promise<void> {
    this.stage.setFocus('hole');
    const tl = gsap.timeline({ paused: true });
    sound(tl, 'card.fold', 0);
    // 1. Forward to the dealer: up off the guard (0.12 s), then over it and down in front (0.28 s).
    this.player.forEach((m, i) => {
      this.raiseOffGuard(tl, m, i * 0.03, 0.12);
      // The two cards overlap a little as a pair; the second sits one stack step higher.
      const to = new THREE.Vector3(FOLD_SPOT.x + (i - 0.5) * 0.024, flatY(HOLE_CARD_SCALE) + i * CARD_STACK_STEP, FOLD_SPOT.z);
      arc(tl, m, to, 0.02, 0.28, 0.12 + i * 0.03, 'power2.inOut');
      tl.to(m.rotation, { x: 0, z: Math.PI, y: 0, duration: 0.2, ease: 'power2.inOut' }, 0.12 + i * 0.03);
    });
    // 2. Dealer collects the cards into the discard holder and rakes the Ante and Blind.
    const collect = 0.62;
    this.player.forEach((m, i) => this.toDiscard(tl, m, collect + i * 0.06, 0.5));
    sound(tl, 'card.slide', collect, 0.4);
    const tray = this.stage.chips.trayPoint();
    for (const spot of ['ante', 'blind'] as const) {
      const stack = stacks[spot];
      if (!stack) continue;
      arc(tl, stack.anchor, tray, 0.03, T.rake, collect + 0.1, 'power2.in');
      tl.call(() => this.stage.chips.removeStack(stack), [], collect + 0.1 + T.rake);
      delete stacks[spot];
    }
    sound(tl, 'chip.rake', collect + 0.1);
    await this.run(tl, undefined, 'fold');
    // 3. Show the result anyway.
    await this.runOutBoard();
    await this.revealDealer(false);
  }

  /** Clears every card still on the felt into the discard holder, then recycles all card meshes. */
  async clearTable(): Promise<void> {
    const all = [...this.player, ...this.board, ...this.dealer];
    if (all.length === 0) return;
    const tl = gsap.timeline({ paused: true });
    let n = 0;
    for (const m of all) {
      if (m.userData['discarded']) continue;
      const at = n * 0.04;
      const leaning = this.player.includes(m);
      if (leaning) this.raiseOffGuard(tl, m, at, 0.12); // up and over the guard, never through it
      this.toDiscard(tl, m, at + (leaning ? 0.12 : 0), 0.4);
      n++;
    }
    sound(tl, 'card.slide', 0, 0.5);
    await this.run(tl, TURBO_DEAL_CAP, 'clear');
    // Every card mesh of the hand is released here: nothing carries over to the next hand.
    all.forEach((m) => m.release());
    this.player = [];
    this.board = [];
    this.dealer = [];
    this.discardCount = 0;
  }

  /** Card meshes currently in the scene (for leak checks). */
  get cardCount(): number {
    return this.player.length + this.board.length + this.dealer.length;
  }
}
