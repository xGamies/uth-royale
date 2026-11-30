// Bottom action bar: bankroll, the wager, the prompt for this moment, big
// press-down buttons (shortcut shown on hover), and the betting row: chip denominations, add to
// Ante / Trips, Clear and Re-bet. The betting row keeps its height so the camera never re-frames.
import { HAND_NAME_KEYS } from '../engine/evaluator';
import { legalActions } from '../engine/state-machine';
import type { PlayMultiple } from '../engine/rules';
import type { DirectorView, GameDirector } from '../game/director';
import { formatNumber, onLocaleChange, t, tf } from '../i18n/i18n';
import { DENOMINATIONS, type Denomination } from '../scene/chips';

const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + formatNumber(Math.abs(n));

/** Shortcut keys for the betting row (not used by the play keys). */
export const BET_KEYS = { ante: 'A', trips: 'T', clear: 'X', rebet: 'R' } as const;

export function mountActionBar(root: HTMLElement, director: GameDirector): HTMLElement {
  const bar = document.createElement('section');
  bar.className = 'actionbar glass';
  root.appendChild(bar);
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  root.appendChild(live);

  let view: DirectorView | null = null;

  const button = (label: string, key: string, onClick: () => void, opts: { primary?: boolean; disabled?: boolean; small?: boolean } = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = ['btn', opts.primary ? 'btn--primary' : '', opts.small ? 'btn--small' : ''].join(' ').trim();
    b.disabled = !!opts.disabled;
    const main = document.createElement('span');
    main.className = 'btn__label';
    main.textContent = label;
    b.append(main);
    if (key) {
      const kbd = document.createElement('kbd');
      kbd.textContent = key === ' ' ? t('key.space') : key;
      b.append(kbd);
      b.setAttribute('aria-keyshortcuts', key === ' ' ? 'Space' : key);
      b.title = `${label} (${kbd.textContent})`;
    }
    b.addEventListener('click', onClick);
    return b;
  };

  const render = () => {
    if (!view) return;
    const v = view;
    const legal = legalActions(v.state);
    const onTable = v.wager.ante * 2 + v.wager.trips;
    bar.setAttribute('aria-label', t('hud.actions'));
    bar.innerHTML = '';

    // Bankroll and wager.
    const info = document.createElement('div');
    info.className = 'actionbar__info';
    info.innerHTML = '';
    const bank = document.createElement('div');
    bank.className = 'actionbar__bank';
    const bankLabel = document.createElement('span');
    bankLabel.textContent = t('hud.bankroll');
    const bankValue = document.createElement('strong');
    bankValue.textContent = formatNumber(v.bankroll);
    bank.append(bankLabel, bankValue);
    const bets = document.createElement('div');
    bets.className = 'actionbar__bets';
    bets.textContent = tf('hud.wager', { ante: formatNumber(v.wager.ante), trips: formatNumber(v.wager.trips), total: formatNumber(onTable) });
    info.append(bank, bets);

    // Prompt or result.
    const prompt = document.createElement('div');
    prompt.className = 'actionbar__prompt';
    let message = '';
    if (v.lastResult) {
      const r = v.lastResult;
      const hands = tf('result.hands', { player: t(HAND_NAME_KEYS[r.playerHand.category]), dealer: t(HAND_NAME_KEYS[r.dealerHand.category]) });
      message = `${tf(`result.${r.outcome}`, { net: signed(r.net) })} · ${hands}${!r.dealerQualifies ? ` · ${t('result.noQualify')}` : ''}`;
    } else if (v.betting) {
      message = v.broke ? t('hud.broke') : v.wager.ante > 0 ? t('prompt.ready') : t('prompt.bet');
    } else if (v.state.phase !== 'idle' && v.state.phase !== 'showdown') {
      message = t(`prompt.${v.state.phase}`);
    }
    prompt.textContent = message;

    // Main actions.
    const actions = document.createElement('div');
    actions.className = 'actionbar__buttons';
    if (v.betting || v.state.phase === 'idle' || v.state.phase === 'showdown') {
      if (v.broke && v.wager.ante === 0) actions.append(button(t('action.topUp'), '', () => director.topUp(), { primary: true, disabled: v.busy }));
      else actions.append(button(t('action.deal'), ' ', () => void director.deal(), { primary: true, disabled: !v.betting || v.wager.ante <= 0 }));
    } else {
      for (const m of legal.play) actions.append(button(tf('action.play', { n: m }), String(m), () => void director.play(m as PlayMultiple), { primary: m === legal.play[0], disabled: v.busy }));
      if (legal.check) actions.append(button(t('action.check'), 'C', () => void director.check(), { disabled: v.busy }));
      if (legal.fold) actions.append(button(t('action.fold'), 'F', () => void director.fold(), { disabled: v.busy }));
    }

    // Betting row: always present (fixed height); disabled outside betting.
    const betRow = document.createElement('div');
    betRow.className = 'actionbar__betting';
    const rack = document.createElement('div');
    rack.className = 'chiprack';
    rack.setAttribute('role', 'radiogroup');
    rack.setAttribute('aria-label', t('bet.chip'));
    for (const d of [...DENOMINATIONS].reverse() as Denomination[]) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `chip chip--${d}`;
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(v.selectedChip === d));
      chip.setAttribute('aria-label', tf('bet.chipValue', { value: formatNumber(d) }));
      chip.title = tf('bet.chipValue', { value: formatNumber(d) });
      chip.disabled = !v.betting;
      chip.textContent = formatNumber(d, { notation: 'compact' });
      chip.addEventListener('click', () => director.selectChip(d));
      rack.appendChild(chip);
    }
    const betButtons = document.createElement('div');
    betButtons.className = 'actionbar__betbuttons';
    betButtons.append(
      button(t('bet.addAnte'), BET_KEYS.ante, () => void director.addChip('ante'), { small: true, disabled: !v.betting || v.broke }),
      button(t('bet.addTrips'), BET_KEYS.trips, () => void director.addChip('trips'), { small: true, disabled: !v.betting || v.broke || v.wager.ante === 0 }),
      button(t('bet.clear'), BET_KEYS.clear, () => void director.clearBets(), { small: true, disabled: !v.betting || onTable === 0 }),
      button(t('bet.rebet'), BET_KEYS.rebet, () => void director.rebet(), { small: true, disabled: !v.betting || !v.lastWager }),
    );
    betRow.append(rack, betButtons);
    betRow.classList.toggle('is-disabled', !v.betting);

    const note = document.createElement('div');
    note.className = 'actionbar__note';
    note.textContent = t('hud.practice');

    bar.append(info, prompt, actions, betRow, note);
    if (message && message !== live.textContent) live.textContent = message;
  };

  director.onChange((v) => {
    view = v;
    render();
  });
  onLocaleChange(render);
  return bar;
}
