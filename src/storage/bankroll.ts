// Persisted practice bankroll. Practice credits only: no real money.
import type { KeyValueStore } from './settings';

export const BANKROLL_STORAGE_KEY = 'uth-royale.bankroll.v1';
export const STARTING_BANKROLL = 1000;

function defaultStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadBankroll(store: KeyValueStore | null = defaultStore()): number {
  try {
    const v = Number(store?.getItem(BANKROLL_STORAGE_KEY));
    return Number.isFinite(v) && v >= 0 && store?.getItem(BANKROLL_STORAGE_KEY) !== null ? Math.floor(v * 100) / 100 : STARTING_BANKROLL;
  } catch {
    return STARTING_BANKROLL;
  }
}

export function saveBankroll(amount: number, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(BANKROLL_STORAGE_KEY, String(amount));
    return true;
  } catch {
    return false;
  }
}
