// Equity and EV by simulation, using only the cards the player can see.
// Pure and synchronous; the Web Worker (equity.worker.ts) runs it off the main thread.
//
// - Win / tie / lose: Monte Carlo over the dealer's hole cards and any undealt board cards.
// - EV of playing now: from the same samples (Ante + Blind + Play, in Ante units; Trips excluded,
//   it doesn't depend on the decision).
// - EV of checking: the hand is continued with the advisor's strategy on later streets, so the
//   number answers "what is checking worth if I then play well?".
import { cardToString, createDeck, type Card } from '../engine/deck';
import { compareHands, evaluateHand, type HandResult } from '../engine/evaluator';
import { BLIND_PAYTABLE, payoutMultiplier } from '../engine/paytables';
import { dealerQualifies } from '../engine/rules';
import { adviseFlop, adviseRiver, type Decision, type Street } from './advisor';

export interface EquityRequest {
  readonly street: Street;
  readonly hole: readonly Card[];
  /** Visible board cards only: 0 pre-flop, 3 on the flop, 5 at the river. */
  readonly board: readonly Card[];
  readonly iterations?: number;
  readonly seed?: number;
}

export interface EquityResult {
  readonly win: number;
  readonly tie: number;
  readonly lose: number;
  /** Expected value of each legal decision, in Ante units. */
  readonly ev: Partial<Record<Decision, number>>;
  readonly iterations: number;
  readonly ms: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws `n` distinct cards from `pool` (partial Fisher–Yates on a scratch copy). */
function draw(pool: Card[], n: number, rand: () => number): Card[] {
  const out: Card[] = [];
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rand() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    out.push(pool[i]!);
  }
  return out;
}

/** Net result in Ante units of a showdown with Play = `multiple` × Ante (Ante + Blind + Play). */
export function showdownValue(player: HandResult, dealer: HandResult, multiple: number): number {
  const cmp = compareHands(player, dealer);
  if (cmp === 0) return 0;
  const q = dealerQualifies(dealer);
  if (cmp > 0) return (q ? 1 : 0) + payoutMultiplier(BLIND_PAYTABLE, player.category) + multiple;
  return (q ? -1 : 0) - 1 - multiple;
}

export const FOLD_VALUE = -2;

const unseenAfter = (known: readonly Card[]): Card[] => {
  const seen = new Set(known.map(cardToString));
  return createDeck().filter((c) => !seen.has(cardToString(c)));
};

/** River decision value given a full board, following the advisor; dealer hands sampled. */
function riverValueByRule(hole: readonly Card[], board: readonly Card[], dealerSamples: number, rand: () => number): number {
  if (adviseRiver(hole, board).best === 'fold') return FOLD_VALUE;
  const pool = unseenAfter([...hole, ...board]);
  const player = evaluateHand([...hole, ...board]);
  let sum = 0;
  for (let i = 0; i < dealerSamples; i++) sum += showdownValue(player, evaluateHand([...board, ...draw(pool, 2, rand)]), 1);
  return sum / dealerSamples;
}

export function computeEquity(req: EquityRequest): EquityResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rand = rng(req.seed ?? Math.floor(Math.random() * 2 ** 31));
  const iterations = req.iterations ?? 20000;
  const { hole, board } = req;
  const pool = unseenAfter([...hole, ...board]);
  const missing = 5 - board.length;
  const multiples: readonly number[] = req.street === 'preflop' ? [4, 3] : req.street === 'flop' ? [2] : [1];

  let win = 0;
  let tie = 0;
  const playSums = multiples.map(() => 0);
  for (let i = 0; i < iterations; i++) {
    const drawn = draw(pool, missing + 2, rand);
    const full = [...board, ...drawn.slice(0, missing)];
    const player = evaluateHand([...hole, ...full]);
    const dealer = evaluateHand([...full, ...drawn.slice(missing)]);
    const cmp = compareHands(player, dealer);
    if (cmp > 0) win++;
    else if (cmp === 0) tie++;
    multiples.forEach((m, k) => (playSums[k]! += showdownValue(player, dealer, m)));
  }
  const ev: Partial<Record<Decision, number>> = {};
  multiples.forEach((m, k) => (ev[`play${m}` as Decision] = playSums[k]! / iterations));

  // Checking: continue with the advisor on later streets.
  if (req.street === 'river') {
    ev.fold = FOLD_VALUE;
  } else if (req.street === 'flop') {
    const runouts = Math.max(60, Math.round(iterations / 40));
    let sum = 0;
    for (let i = 0; i < runouts; i++) sum += riverValueByRule(hole, [...board, ...draw(pool, 2, rand)], 30, rand);
    ev.check = sum / runouts;
  } else {
    const flops = Math.max(40, Math.round(iterations / 100));
    let sum = 0;
    for (let i = 0; i < flops; i++) {
      const flop = draw(pool, 3, rand);
      if (adviseFlop(hole, flop).best === 'play2') {
        // Bet 2× on the flop: average over turn/river and dealer hands.
        const rest = pool.filter((c) => !flop.includes(c));
        let s = 0;
        for (let k = 0; k < 16; k++) {
          const d = draw(rest, 4, rand);
          const full = [...flop, d[0]!, d[1]!];
          s += showdownValue(evaluateHand([...hole, ...full]), evaluateHand([...full, d[2]!, d[3]!]), 2);
        }
        sum += s / 16;
      } else {
        const rest = pool.filter((c) => !flop.includes(c));
        let s = 0;
        for (let k = 0; k < 5; k++) s += riverValueByRule(hole, [...flop, ...draw(rest, 2, rand)], 12, rand);
        sum += s / 5;
      }
    }
    ev.check = sum / flops;
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { win: win / iterations, tie: tie / iterations, lose: 1 - (win + tie) / iterations, ev, iterations, ms: Math.round(t1 - t0) };
}
