import { describe, expect, it } from 'vitest';
import { canAfford, affordableRebet } from '../engine/rules';
import { BANKROLL_STORAGE_KEY, STARTING_BANKROLL, loadBankroll, saveBankroll } from './bankroll';
import type { KeyValueStore } from './settings';

const mem = (data: Record<string, string> = {}): KeyValueStore => ({ getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) });

describe('bankroll storage', () => {
  it('starts at 1000 practice credits and round-trips', () => {
    const s = mem();
    expect(loadBankroll(s)).toBe(STARTING_BANKROLL);
    expect(saveBankroll(1234.5, s)).toBe(true);
    expect(loadBankroll(s)).toBe(1234.5);
  });

  it('ignores junk and copes without storage', () => {
    expect(loadBankroll(mem({ [BANKROLL_STORAGE_KEY]: 'abc' }))).toBe(STARTING_BANKROLL);
    expect(loadBankroll(mem({ [BANKROLL_STORAGE_KEY]: '-5' }))).toBe(STARTING_BANKROLL);
    expect(loadBankroll(null)).toBe(STARTING_BANKROLL);
    expect(saveBankroll(10, null)).toBe(false);
    const broken: KeyValueStore = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(loadBankroll(broken)).toBe(STARTING_BANKROLL);
    expect(saveBankroll(10, broken)).toBe(false);
  });
});

describe('wager affordability', () => {
  it('needs Ante + Blind + Trips + a 4× Play', () => {
    expect(canAfford({ ante: 25, trips: 5 }, 155)).toBe(true);
    expect(canAfford({ ante: 25, trips: 5 }, 154)).toBe(false);
  });

  it('re-bet drops Trips before giving up', () => {
    expect(affordableRebet({ ante: 25, trips: 5 }, 200)).toEqual({ ante: 25, trips: 5 });
    expect(affordableRebet({ ante: 25, trips: 5 }, 150)).toEqual({ ante: 25, trips: 0 });
    expect(affordableRebet({ ante: 25, trips: 5 }, 100)).toBeNull();
  });
});
