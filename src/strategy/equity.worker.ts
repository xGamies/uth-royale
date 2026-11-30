/// <reference lib="webworker" />
// Monte Carlo equity off the main thread.
import type { Card } from '../engine/deck';
import type { Street } from './advisor';
import { computeEquity } from './equity';

interface Request {
  readonly id: number;
  readonly street: Street;
  readonly hole: Card[];
  readonly board: Card[];
  readonly iterations?: number;
}

self.onmessage = (e: MessageEvent<Request>) => {
  const { id, ...req } = e.data;
  const result = computeEquity(req);
  (self as unknown as Worker).postMessage({ id, result });
};
