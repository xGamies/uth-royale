// Settings panel: quality, speed, reduced motion, Trips pay table,
// four-colour deck, sound levels, and the "Practice credits only" note. A glass side panel with brass borders.
import { SPEEDS, SPEED_LABEL_KEYS } from '../animation/timings';
import { HAND_NAME_KEYS, HandCategory } from '../engine/evaluator';
import { TRIPS_PAYTABLE_PRESETS, TRIPS_PAYTABLE_PRESET_IDS, TRIPS_PAYTABLE_PRESET_LABEL_KEYS, formatOdds } from '../engine/paytables';
import { onLocaleChange, t } from '../i18n/i18n';
import { QUALITY_LABEL_KEYS, QUALITY_LEVELS, type QualityLevel } from '../scene/quality';
import { MOTION_PREFERENCES, type AudioSettings, type Settings } from '../storage/settings';

export interface SettingsPanelOptions {
  readonly get: () => Settings & { readonly effectiveQuality: QualityLevel };
  readonly onChange: (patch: Partial<Settings>) => void;
}

const MOTION_LABEL_KEYS = { system: 'motion.system', on: 'motion.on', off: 'motion.off' } as const;

export class SettingsPanel {
  private readonly el: HTMLElement;
  private opener: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    private readonly opts: SettingsPanelOptions,
  ) {
    this.el = document.createElement('aside');
    this.el.className = 'settings glass';
    this.el.id = 'settings-panel';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-labelledby', 'settings-title');
    this.el.hidden = true;
    root.appendChild(this.el);
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    });
    onLocaleChange(() => this.render());
    this.render();
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(opener?: HTMLElement): void {
    this.opener = opener ?? null;
    this.render();
    this.el.hidden = false;
    opener?.setAttribute('aria-expanded', 'true');
    (this.el.querySelector('button[aria-pressed="true"], button') as HTMLElement | null)?.focus();
  }

  close(): void {
    this.el.hidden = true;
    this.opener?.setAttribute('aria-expanded', 'false');
    this.opener?.focus();
  }

  toggle(opener?: HTMLElement): void {
    if (this.isOpen) this.close();
    else this.open(opener);
  }

  /** A labelled row of press-down options (no native selects: they truncate in Chinese). */
  private segmented<T extends string>(label: string, values: readonly T[], labelOf: (v: T) => string, current: T, onPick: (v: T) => void): HTMLElement {
    const row = document.createElement('div');
    row.className = 'settings__row';
    const name = document.createElement('div');
    name.className = 'settings__label';
    name.textContent = label;
    const group = document.createElement('div');
    group.className = 'segmented segmented--wide';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const v of values) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = labelOf(v);
      b.setAttribute('aria-pressed', String(v === current));
      b.addEventListener('click', () => {
        onPick(v);
        this.render();
        (this.el.querySelector(`[aria-label="${label}"] button[aria-pressed="true"]`) as HTMLElement | null)?.focus();
      });
      group.appendChild(b);
    }
    row.append(name, group);
    return row;
  }

  /** A labelled 0–100 slider that updates live while dragging (no re-render, so the drag isn't lost). */
  private slider(label: string, value: number, onInput: (v: number) => void): HTMLElement {
    const row = document.createElement('label');
    row.className = 'settings__slider';
    const name = document.createElement('span');
    name.className = 'settings__label';
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.value = String(Math.round(value * 100));
    const readout = document.createElement('output');
    readout.textContent = input.value;
    input.addEventListener('input', () => {
      readout.textContent = input.value;
      onInput(Number(input.value) / 100);
    });
    row.append(name, input, readout);
    return row;
  }

  /** Shows a value that changed outside the panel (e.g. automatic quality). */
  refresh(): void {
    if (this.isOpen) this.render();
  }

  private render(): void {
    const s = this.opts.get();
    const set = this.opts.onChange;
    this.el.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'settings__head';
    const title = document.createElement('h2');
    title.id = 'settings-title';
    title.textContent = t('settings.title');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'iconbtn';
    close.textContent = '×';
    close.setAttribute('aria-label', t('settings.close'));
    close.title = `${t('settings.close')} (Esc)`;
    close.addEventListener('click', () => this.close());
    head.append(title, close);

    const display = document.createElement('section');
    display.append(
      this.segmented(t('settings.quality'), QUALITY_LEVELS, (q) => t(QUALITY_LABEL_KEYS[q]), s.effectiveQuality, (q) => set({ quality: q })),
      this.segmented(t('settings.fourColour'), ['off', 'on'] as const, (v) => t(v === 'on' ? 'toggle.on' : 'toggle.off'), s.fourColourDeck ? 'on' : 'off', (v) => set({ fourColourDeck: v === 'on' })),
    );

    const motion = document.createElement('section');
    motion.append(
      this.segmented(t('settings.speed'), SPEEDS, (v) => t(SPEED_LABEL_KEYS[v]), s.speed, (v) => set({ speed: v })),
      this.segmented(t('settings.reducedMotion'), MOTION_PREFERENCES, (v) => t(MOTION_LABEL_KEYS[v]), s.motion, (v) => set({ motion: v })),
    );

    const audio = document.createElement('section');
    const setAudio = (patch: Partial<AudioSettings>) => set({ audio: { ...this.opts.get().audio, ...patch } });
    const a = s.audio;
    const heading = document.createElement('h3');
    heading.textContent = t('settings.audio');
    audio.append(
      heading,
      this.segmented(t('audio.mute'), ['off', 'on'] as const, (v) => t(v === 'on' ? 'toggle.on' : 'toggle.off'), a.muted ? 'on' : 'off', (v) => setAudio({ muted: v === 'on' })),
      this.slider(t('audio.master'), a.master, (v) => setAudio({ master: v })),
      this.segmented(t('audio.musicOn'), ['off', 'on'] as const, (v) => t(v === 'on' ? 'toggle.on' : 'toggle.off'), a.musicOn ? 'on' : 'off', (v) => setAudio({ musicOn: v === 'on' })),
      this.slider(t('audio.music'), a.music, (v) => setAudio({ music: v })),
      this.slider(t('audio.sfx'), a.sfx, (v) => setAudio({ sfx: v })),
      this.slider(t('audio.ambience'), a.ambience, (v) => setAudio({ ambience: v })),
      this.slider(t('audio.ui'), a.ui, (v) => setAudio({ ui: v })),
    );

    const coachSection = document.createElement('section');
    coachSection.append(
      this.segmented(t('settings.raiseDeuces'), ['off', 'on'] as const, (v) => t(v === 'on' ? 'toggle.on' : 'toggle.off'), s.raiseDeuces ? 'on' : 'off', (v) => set({ raiseDeuces: v === 'on' })),
    );
    const deucesHint = document.createElement('p');
    deucesHint.className = 'settings__hint';
    deucesHint.textContent = t('settings.raiseDeucesHint');
    coachSection.append(deucesHint);

    const rules = document.createElement('section');
    rules.append(
      this.segmented(t('settings.tripsPaytable'), TRIPS_PAYTABLE_PRESET_IDS, (p) => t(TRIPS_PAYTABLE_PRESET_LABEL_KEYS[p]), s.tripsPaytable, (p) => set({ tripsPaytable: p })),
    );
    const preview = document.createElement('dl');
    preview.className = 'settings__paytable';
    const table = TRIPS_PAYTABLE_PRESETS[s.tripsPaytable];
    for (const cat of [HandCategory.RoyalFlush, HandCategory.StraightFlush, HandCategory.FourOfAKind, HandCategory.FullHouse, HandCategory.Flush, HandCategory.Straight, HandCategory.ThreeOfAKind]) {
      const odds = table[cat];
      if (!odds) continue;
      const dt = document.createElement('dt');
      dt.textContent = t(HAND_NAME_KEYS[cat]);
      const dd = document.createElement('dd');
      dd.textContent = formatOdds(odds);
      preview.append(dt, dd);
    }
    const hint = document.createElement('p');
    hint.className = 'settings__hint';
    hint.textContent = t('settings.nextHand');
    rules.append(preview, hint);

    const note = document.createElement('p');
    note.className = 'settings__note';
    note.textContent = t('settings.practiceNote');

    this.el.append(head, display, motion, audio, coachSection, rules, note);
  }
}
