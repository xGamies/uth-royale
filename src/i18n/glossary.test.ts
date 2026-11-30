// Strings must use the Hong Kong / Macau casino terms in glossary.md exactly.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import zh from './zh-Hant.json';

const glossary = new Map<string, string>();
for (const line of readFileSync(resolve(__dirname, 'glossary.md'), 'utf8').split('\n')) {
  const m = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/.exec(line.trim());
  if (m && m[1] !== 'English' && !m[1]!.startsWith('---')) glossary.set(m[1]!, m[2]!);
}

/** Dictionary key → the glossary term it must use (English term; Chinese comes from the glossary). */
const USES: Record<string, string> = {
  'felt.ante': 'Ante',
  'felt.blind': 'Blind',
  'felt.trips': 'Trips',
  'felt.play': 'Play',
  'action.check': 'Check',
  'action.fold': 'Fold',
  'action.play': 'Play',
  'bet.addAnte': 'Ante',
  'bet.addTrips': 'Trips',
  'hud.bankroll': 'Bankroll',
  'hud.practice': 'Practice credits only',
  'settings.practiceNote': 'Practice credits only',
  'prompt.preflop': 'Pre-flop',
  'prompt.flop': 'Flop',
  'prompt.river': 'River',
  'result.tie': 'Push',
  'hand.royalFlush': 'Royal Flush',
  'hand.straightFlush': 'Straight Flush',
  'hand.fourOfAKind': 'Four of a Kind',
  'hand.fullHouse': 'Full House',
  'hand.flush': 'Flush',
  'hand.straight': 'Straight',
  'hand.threeOfAKind': 'Three of a Kind',
  'hand.twoPair': 'Two Pair',
  'hand.pair': 'Pair',
  'hand.highCard': 'High Card',
};

describe('glossary', () => {
  it('parses the glossary table', () => {
    expect(glossary.get('Ante')).toBe('底注');
    expect(glossary.get('Practice credits only')).toBe('僅供練習籌碼');
    expect(glossary.size).toBeGreaterThanOrEqual(25);
  });

  it.each(Object.entries(USES))('%s uses the glossary term for "%s" in both languages', (key, term) => {
    const zhTerm = glossary.get(term)!;
    expect(zhTerm, term).toBeTruthy();
    expect((en as Record<string, string>)[key]!.toLowerCase()).toContain(term.toLowerCase());
    expect((zh as Record<string, string>)[key]).toContain(zhTerm);
  });

  it('"Dealer does not qualify" matches the glossary', () => {
    expect(zh['result.noQualify']).toBe(glossary.get('Dealer qualifies / does not qualify')!.split(' / ')[1]);
  });
});
