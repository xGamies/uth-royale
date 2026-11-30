// Promise wrapper around the equity worker. Falls back to computing on the main thread (with fewer
// iterations) if workers aren't available.
import type { Card } from '../engine/deck';
import type { Street } from './advisor';
import { computeEquity, type EquityResult } from './equity';

export class EquityClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, (r: EquityResult) => void>();

  constructor() {
    try {
      this.worker = new Worker(new URL('./equity.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; result: EquityResult }>) => {
        this.pending.get(e.data.id)?.(e.data.result);
        this.pending.delete(e.data.id);
      };
    } catch {
      this.worker = null;
    }
  }

  compute(street: Street, hole: readonly Card[], board: readonly Card[], iterations = 20000): Promise<EquityResult> {
    if (!this.worker) return Promise.resolve(computeEquity({ street, hole, board, iterations: Math.min(iterations, 4000) }));
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.worker!.postMessage({ id, street, hole: [...hole], board: [...board], iterations });
    });
  }
}
