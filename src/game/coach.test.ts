import { describe, expect, it } from 'vitest';
import { parseCards } from '../engine/deck';
import { advisePreflop, adviseRiver } from '../strategy/advisor';
import { EV_NOISE, challengeScore, evLostFor } from './coach';

describe('coach verdicts', () => {
  const ace = advisePreflop(parseCards('Ac 2d')); // best: play4

  it('no EV lost for the recommended play', () => {
    expect(evLostFor(ace, 'play4', { play4: 0.5, play3: 0.3, check: 0.1 })).toBe(0);
  });

  it('EV lost is the gap to the recommended play', () => {
    expect(evLostFor(ace, 'check', { play4: 0.5, play3: 0.3, check: 0.1 })).toBeCloseTo(0.4);
    expect(evLostFor(ace, 'play3', { play4: 0.5, play3: 0.3, check: 0.1 })).toBeCloseTo(0.2);
  });

  it('gaps within simulation noise, or in the player\'s favour, cost nothing', () => {
    expect(evLostFor(ace, 'check', { play4: 0.1, check: 0.1 - EV_NOISE / 2 })).toBe(0);
    expect(evLostFor(ace, 'check', { play4: 0.1, check: 0.2 })).toBe(0);
    expect(evLostFor(ace, 'check', undefined)).toBe(0);
  });

  it('river fold vs bet uses the fold value', () => {
    const r = adviseRiver(parseCards('Ks Jd'), parseCards('7h 7c 2d 9s 4c')); // bet: 15 outs
    expect(r.best).toBe('play1');
    expect(evLostFor(r, 'fold', { play1: -0.6, fold: -2 })).toBeCloseTo(1.4);
  });
});

describe('challenge score', () => {
  it('rewards correct decisions and charges EV given away, never below zero', () => {
    expect(challengeScore(10, 0)).toBe(100);
    expect(challengeScore(10, 1.5)).toBe(70);
    expect(challengeScore(1, 5)).toBe(0);
  });
});
