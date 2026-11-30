// Persisted stats: hands, net, accuracy by street, biggest mistakes, the
// last 50 hands for review, and the bankroll after every hand. Pure updates + localStorage I/O.
import type { Decision, Street } from '../strategy/advisor';
import type { KeyValueStore } from './settings';

export const STATS_STORAGE_KEY = 'uth-royale.stats.v1';
export const HISTORY_LIMIT = 50;
export const MISTAKE_LIMIT = 10;
export const BANKROLL_POINTS = 500;

export type Mode = 'free' | 'coach' | 'drill' | 'challenge';
export const MODES: readonly Mode[] = ['free', 'coach', 'drill', 'challenge'];
export const isMode = (v: unknown): v is Mode => typeof v === 'string' && (MODES as readonly string[]).includes(v);

export interface DecisionRecord {
  readonly street: Street;
  readonly chosen: Decision;
  readonly best: Decision;
  readonly correct: boolean;
  /** EV given up versus the best play, in Ante units (0 when correct or within noise). */
  readonly evLost: number;
  readonly reasonKey: string;
  readonly reasonParams: Readonly<Record<string, string | number>>;
  /** Board cards visible when the decision was made. */
  readonly board: readonly string[];
}

export interface HandRecord {
  readonly id: number;
  readonly at: string;
  readonly mode: Mode;
  readonly hole: readonly string[];
  readonly board: readonly string[];
  readonly dealer: readonly string[];
  readonly ante: number;
  readonly trips: number;
  readonly decisions: readonly DecisionRecord[];
  readonly outcome: 'win' | 'lose' | 'tie' | 'fold';
  readonly net: number;
  readonly bankrollAfter: number;
}

export interface Mistake extends DecisionRecord {
  readonly handId: number;
  readonly hole: readonly string[];
}

export interface Stats {
  readonly version: 1;
  readonly hands: number;
  readonly net: number;
  readonly streets: Readonly<Record<Street, { readonly correct: number; readonly total: number }>>;
  readonly evLost: number;
  readonly mistakes: readonly Mistake[];
  readonly history: readonly HandRecord[];
  readonly bankroll: readonly number[];
  readonly bestChallenge: number | null;
}

export function emptyStats(startingBankroll: number): Stats {
  return {
    version: 1,
    hands: 0,
    net: 0,
    streets: { preflop: { correct: 0, total: 0 }, flop: { correct: 0, total: 0 }, river: { correct: 0, total: 0 } },
    evLost: 0,
    mistakes: [],
    history: [],
    bankroll: [startingBankroll],
    bestChallenge: null,
  };
}

/** Adds a finished hand: totals, per-street accuracy, the top mistakes, history and the bankroll line. */
export function recordHand(stats: Stats, hand: Omit<HandRecord, 'id'>): Stats {
  const id = (stats.history.at(-1)?.id ?? stats.hands) + 1;
  const record: HandRecord = { ...hand, id };
  const streets = { ...stats.streets } as Record<Street, { correct: number; total: number }>;
  for (const d of hand.decisions) {
    const s = streets[d.street];
    streets[d.street] = { correct: s.correct + (d.correct ? 1 : 0), total: s.total + 1 };
  }
  const newMistakes: Mistake[] = hand.decisions.filter((d) => !d.correct && d.evLost > 0).map((d) => ({ ...d, handId: id, hole: hand.hole }));
  const mistakes = [...stats.mistakes, ...newMistakes].sort((a, b) => b.evLost - a.evLost).slice(0, MISTAKE_LIMIT);
  return {
    ...stats,
    hands: stats.hands + 1,
    net: stats.net + hand.net,
    streets,
    evLost: stats.evLost + hand.decisions.reduce((s, d) => s + d.evLost, 0),
    mistakes,
    history: [...stats.history, record].slice(-HISTORY_LIMIT),
    bankroll: [...stats.bankroll, hand.bankrollAfter].slice(-BANKROLL_POINTS),
  };
}

export function accuracy(s: { correct: number; total: number }): number | null {
  return s.total ? s.correct / s.total : null;
}

export function overallAccuracy(stats: Stats): number | null {
  const all = Object.values(stats.streets).reduce((a, s) => ({ correct: a.correct + s.correct, total: a.total + s.total }), { correct: 0, total: 0 });
  return accuracy(all);
}

function defaultStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadStats(startingBankroll: number, store: KeyValueStore | null = defaultStore()): Stats {
  try {
    const raw = store?.getItem(STATS_STORAGE_KEY);
    if (!raw) return emptyStats(startingBankroll);
    const s = JSON.parse(raw) as Partial<Stats>;
    if (s.version !== 1 || typeof s.hands !== 'number' || !Array.isArray(s.history) || !Array.isArray(s.bankroll) || !s.streets) {
      return emptyStats(startingBankroll);
    }
    return { ...emptyStats(startingBankroll), ...s } as Stats;
  } catch {
    return emptyStats(startingBankroll);
  }
}

export function saveStats(stats: Stats, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    return true;
  } catch {
    return false;
  }
}
