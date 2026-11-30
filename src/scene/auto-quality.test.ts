import { describe, expect, it } from 'vitest';
import { AutoQuality } from './auto-quality';
import type { QualityLevel } from './quality';

/** Runs `seconds` of frames at a frame rate that may depend on the level; returns the levels visited. */
function run(auto: AutoQuality, start: QualityLevel, fpsAt: (level: QualityLevel) => number, seconds = 60, from = 1000) {
  const visited: QualityLevel[] = [start];
  let level = start;
  let now = from;
  while (now < from + seconds * 1000) {
    now += 1000 / fpsAt(level);
    const next = auto.frame(now, level);
    if (next) {
      level = next;
      visited.push(next);
    }
  }
  return visited;
}

describe('automatic quality', () => {
  it('leaves a smooth machine alone', () => {
    expect(run(new AutoQuality(), 'high', () => 60)).toEqual(['high']);
  });

  it('steps down until it is smooth, then stays', () => {
    const fps = { low: 70, medium: 50, high: 22, ultra: 10 };
    expect(run(new AutoQuality(), 'high', (l) => fps[l])).toEqual(['high', 'medium']);
  });

  it('goes as far as Low on a weak GPU and no further', () => {
    const fps = { low: 30, medium: 18, high: 8, ultra: 4 };
    expect(run(new AutoQuality(), 'high', (l) => fps[l])).toEqual(['high', 'medium', 'low']);
  });

  it('stops after one step when lowering quality does not help (a 30 fps cap)', () => {
    expect(run(new AutoQuality(), 'high', () => 30)).toEqual(['high', 'medium']);
  });

  it('ignores the warm-up and does not judge a page that was paused', () => {
    const auto = new AutoQuality();
    expect(run(auto, 'high', () => 10, 2.5)).toEqual(['high']); // loading hitches
    for (let now = 10_000; now < 100_000; now += 5000) expect(auto.frame(now, 'high')).toBeNull();
  });

  it('measures again from scratch after a reset', () => {
    const auto = new AutoQuality();
    run(auto, 'high', () => 10, 6);
    auto.reset();
    expect(run(auto, 'high', () => 60, 30, 50_000)).toEqual(['high']);
  });
});
