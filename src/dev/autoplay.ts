// Dev-only: drive hands from the console for checks and screenshots. Long runs return immediately;
// poll `__job`. `__run(() => __follow())` plays the current hand the way the advisor recommends.
import type { Coach } from '../game/coach';
import type { GameDirector } from '../game/director';
import { MODES, type Mode } from '../storage/stats';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function installAutoplay(game: GameDirector, coach: Coach, setMode: (m: Mode) => void): void {
  /** Plays the hand by the advisor; `stopAt` halts at that street's decision. `mistakeAt` deliberately errs there. */
  const follow = async (opts: { stopAt?: string; mistakeAt?: string } = {}) => {
    for (let guard = 0; guard < 600; guard++) {
      const v = game.view();
      const ph = v.state.phase;
      if ((ph === 'showdown' || ph === 'idle') && !v.busy) return 'done';
      const spot = coach.view().spot;
      if (v.busy || !spot || spot.street !== ph) {
        await sleep(150);
        continue;
      }
      if (opts.stopAt === ph) return 'stopped';
      let d = spot.advice.best;
      if (opts.mistakeAt === ph) d = d === 'check' ? (ph === 'preflop' ? 'play4' : 'play2') : d === 'fold' ? 'play1' : ph === 'river' ? 'fold' : 'check';
      if (d === 'check') await game.check();
      else if (d === 'fold') await game.fold();
      else await game.play(Number(d.slice(4)) as 1 | 2 | 3 | 4);
    }
    return 'guard';
  };
  const job: { current: { done: boolean; result: unknown } | null } = { current: null };
  const w = window as unknown as Record<string, unknown>;
  w['__follow'] = follow;
  w['__startHand'] = async () => {
    await game.rebet();
    if (game.view().wager.ante === 0) {
      game.selectChip(25);
      await game.addChip('ante');
      game.selectChip(5);
      await game.addChip('trips');
      game.selectChip(25);
    }
    await game.deal();
    return game.view().state.phase;
  };
  w['__mode'] = (m: Mode) => {
    if (MODES.includes(m)) setMode(m);
    return coach.view().mode;
  };
  w['__run'] = (fn: () => Promise<unknown>) => {
    job.current = { done: false, result: null };
    fn().then(
      (r) => (job.current = { done: true, result: r }),
      (e: Error) => (job.current = { done: true, result: `ERR ${e.message}` }),
    );
    return 'started';
  };
  Object.defineProperty(w, '__job', { get: () => job.current, configurable: true });
}
