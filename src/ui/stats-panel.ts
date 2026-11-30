// Stats page: hands, net, accuracy by street, EV lost, a bankroll chart, the biggest
// mistakes, and a review of the last 50 hands. Everything comes from the persisted stats.
import { parseCard } from '../engine/deck';
import type { Coach } from '../game/coach';
import { formatNumber, getLocale, onLocaleChange, t, tf } from '../i18n/i18n';
import { cardLabel, type Street } from '../strategy/advisor';
import { accuracy, overallAccuracy, type HandRecord, type Stats } from '../storage/stats';
import { decisionLabel, reasonText } from './coach-panel';

const LINE = '#B58A2E'; // validated for the dark panel (dataviz validator: lightness, chroma, contrast)
const pct = (v: number | null) => (v === null ? '—' : formatNumber(v, { style: 'percent', maximumFractionDigits: 0 }));
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + formatNumber(Math.abs(n));

/** Card codes rendered as suit-coloured chips ("A♠"). */
function cards(codes: readonly string[]): HTMLElement {
  const span = document.createElement('span');
  span.className = 'cardrow';
  for (const code of codes) {
    const c = parseCard(code);
    const s = document.createElement('span');
    s.className = `cardchip ${c.suit === 'h' || c.suit === 'd' ? 'is-red' : ''}`;
    s.textContent = cardLabel(c);
    span.append(s);
  }
  return span;
}

function tile(label: string, value: string, sub?: string): HTMLElement {
  const d = document.createElement('div');
  d.className = 'stattile';
  d.innerHTML = '';
  const l = document.createElement('div');
  l.className = 'stattile__label';
  l.textContent = label;
  const v = document.createElement('div');
  v.className = 'stattile__value';
  v.textContent = value;
  d.append(l, v);
  if (sub) {
    const s = document.createElement('div');
    s.className = 'stattile__sub';
    s.textContent = sub;
    d.append(s);
  }
  return d;
}

/** One-series line chart with a crosshair tooltip; no legend (the title names it). */
function bankrollChart(points: readonly number[]): HTMLElement {
  const wrap = document.createElement('figure');
  wrap.className = 'chart';
  const W = 720;
  const H = 200;
  const pad = { l: 56, r: 12, t: 10, b: 26 };
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || Math.max(1, max * 0.1);
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  const x = (i: number) => pad.l + (points.length < 2 ? 0 : (i / (points.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', tf('stats.chartSummary', { start: formatNumber(points[0]!), end: formatNumber(points.at(-1)!), min: formatNumber(min), max: formatNumber(max) }));
  const el = (name: string, attrs: Record<string, string | number>) => {
    const n = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    svg.append(n);
    return n;
  };
  // Recessive grid: 4 horizontal lines with value labels.
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3;
    el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'chart__grid' });
    const label = el('text', { x: pad.l - 8, y: y(v) + 4, class: 'chart__axis', 'text-anchor': 'end' });
    label.textContent = formatNumber(Math.round(v));
  }
  const first = el('text', { x: pad.l, y: H - 6, class: 'chart__axis' });
  first.textContent = '0';
  const last = el('text', { x: W - pad.r, y: H - 6, class: 'chart__axis', 'text-anchor': 'end' });
  last.textContent = tf('stats.handN', { n: points.length - 1 });
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  el('path', { d, fill: 'none', stroke: LINE, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  el('circle', { cx: x(points.length - 1), cy: y(points.at(-1)!), r: 4, fill: LINE, stroke: '#17110c', 'stroke-width': 2 });

  // Hover: crosshair + tooltip with the hand number and bankroll.
  const cross = el('line', { x1: 0, x2: 0, y1: pad.t, y2: H - pad.b, class: 'chart__cross', visibility: 'hidden' });
  const dot = el('circle', { r: 4, fill: LINE, stroke: '#17110c', 'stroke-width': 2, visibility: 'hidden' });
  const tip = document.createElement('div');
  tip.className = 'chart__tip';
  tip.hidden = true;
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (points.length - 1))));
    for (const n of [cross, dot]) n.setAttribute('visibility', 'visible');
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    dot.setAttribute('cx', String(x(i)));
    dot.setAttribute('cy', String(y(points[i]!)));
    tip.hidden = false;
    tip.textContent = `${tf('stats.handN', { n: i })} · ${formatNumber(points[i]!)}`;
    tip.style.left = `${(x(i) / W) * 100}%`;
    tip.style.top = `${(y(points[i]!) / H) * 100}%`;
  });
  svg.addEventListener('pointerleave', () => {
    for (const n of [cross, dot]) n.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });
  wrap.append(svg, tip);
  return wrap;
}

function handRow(h: HandRecord): HTMLElement {
  const det = document.createElement('details');
  det.className = 'handrow';
  const sum = document.createElement('summary');
  const id = document.createElement('span');
  id.className = 'handrow__id';
  id.textContent = tf('stats.handOf', { id: h.id });
  const res = document.createElement('span');
  res.className = `handrow__net ${h.net > 0 ? 'is-up' : h.net < 0 ? 'is-down' : ''}`;
  res.textContent = signed(h.net);
  const mistakes = h.decisions.filter((d) => !d.correct).length;
  const flag = document.createElement('span');
  flag.className = 'handrow__flag';
  flag.textContent = mistakes ? `✕ ${mistakes}` : h.decisions.length ? '✓' : '';
  sum.append(id, cards(h.hole), res, flag);
  det.append(sum);
  // Review: the board, the dealer, and every decision with the coach's reading.
  const body = document.createElement('div');
  body.className = 'handrow__body';
  const line = (label: string, content: HTMLElement | string) => {
    const p = document.createElement('div');
    p.className = 'handrow__line';
    const b = document.createElement('span');
    b.className = 'handrow__label';
    b.textContent = label;
    p.append(b, typeof content === 'string' ? document.createTextNode(content) : content);
    body.append(p);
  };
  line(t('stats.board'), cards(h.board));
  line(t('stats.dealer'), cards(h.dealer));
  for (const d of h.decisions) {
    const verdict = d.correct ? `✓ ${decisionLabel(d.chosen)}` : `✕ ${decisionLabel(d.chosen)} → ${decisionLabel(d.best)}${d.evLost > 0 ? ` (−${formatNumber(d.evLost, { maximumFractionDigits: 2 })})` : ''}`;
    line(t(`street.${d.street}`), `${verdict} · ${reasonText({ key: d.reasonKey, params: d.reasonParams }, getLocale())}`);
  }
  line(t('stats.result'), `${t(`outcome.${h.outcome}`)} · ${signed(h.net)}`);
  det.append(body);
  return det;
}

export class StatsPanel {
  private readonly el: HTMLElement;
  private opener: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    private readonly coach: Coach,
    private readonly currentBankroll: () => number,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'statspage';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-labelledby', 'stats-title');
    this.el.id = 'stats-panel';
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    });
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target === this.el) this.close();
    });
    root.append(this.el);
    onLocaleChange(() => this.isOpen && this.render());
    coach.onChange(() => this.isOpen && this.render());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(opener?: HTMLElement): void {
    this.opener = opener ?? null;
    this.render();
    this.el.hidden = false;
    (this.el.querySelector('.statspage__close') as HTMLElement | null)?.focus();
  }

  close(): void {
    this.el.hidden = true;
    this.opener?.focus();
  }

  toggle(opener?: HTMLElement): void {
    if (this.isOpen) this.close();
    else this.open(opener);
  }

  private render(): void {
    const s: Stats = this.coach.stats;
    this.el.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'statspage__card glass';

    const head = document.createElement('div');
    head.className = 'settings__head';
    const h2 = document.createElement('h2');
    h2.id = 'stats-title';
    h2.textContent = t('stats.title');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'iconbtn statspage__close';
    close.textContent = '×';
    close.setAttribute('aria-label', t('settings.close'));
    close.title = `${t('settings.close')} (Esc)`;
    close.addEventListener('click', () => this.close());
    head.append(h2, close);

    const tiles = document.createElement('div');
    tiles.className = 'stattiles';
    tiles.append(
      tile(t('stats.hands'), formatNumber(s.hands)),
      tile(t('stats.net'), signed(s.net)),
      tile(t('stats.accuracy'), pct(overallAccuracy(s))),
      tile(t('stats.evLost'), formatNumber(s.evLost, { maximumFractionDigits: 2 }), t('stats.evLostUnit')),
    );
    const streets = document.createElement('div');
    streets.className = 'stattiles stattiles--streets';
    for (const st of ['preflop', 'flop', 'river'] as Street[]) {
      const a = s.streets[st];
      streets.append(tile(t(`street.${st}`), pct(accuracy(a)), tf('stats.decisions', { n: a.total })));
    }

    const chartTitle = document.createElement('h3');
    chartTitle.textContent = t('stats.chart');

    const mistakesTitle = document.createElement('h3');
    mistakesTitle.textContent = t('stats.mistakes');
    const mistakes = document.createElement('ol');
    mistakes.className = 'mistakes';
    for (const m of s.mistakes) {
      const li = document.createElement('li');
      const top = document.createElement('div');
      top.className = 'mistakes__top';
      const ev = document.createElement('strong');
      ev.textContent = `−${formatNumber(m.evLost, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
      top.append(ev, document.createTextNode(` ${t(`street.${m.street}`)} · ${tf('stats.handOf', { id: m.handId })} · `), cards(m.hole), m.board.length ? cards(m.board) : '');
      const why = document.createElement('div');
      why.className = 'mistakes__why';
      why.textContent = `${decisionLabel(m.chosen)} → ${decisionLabel(m.best)} · ${reasonText({ key: m.reasonKey, params: m.reasonParams }, getLocale())}`;
      li.append(top, why);
      mistakes.append(li);
    }

    const historyTitle = document.createElement('h3');
    historyTitle.textContent = tf('stats.history', { n: s.history.length });
    const history = document.createElement('div');
    history.className = 'history';
    for (const h of [...s.history].reverse()) history.append(handRow(h));

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn btn--small statspage__reset';
    reset.textContent = t('stats.reset');
    reset.addEventListener('click', () => {
      if (window.confirm(t('stats.resetConfirm'))) this.coach.resetStats(this.currentBankroll());
    });

    card.append(head, tiles, streets, chartTitle, s.bankroll.length > 1 ? bankrollChart(s.bankroll) : Object.assign(document.createElement('p'), { className: 'muted', textContent: t('stats.none') }), mistakesTitle, s.mistakes.length ? mistakes : Object.assign(document.createElement('p'), { className: 'muted', textContent: t('stats.noMistakes') }), historyTitle, s.history.length ? history : Object.assign(document.createElement('p'), { className: 'muted', textContent: t('stats.none') }), reset);
    this.el.append(card);
  }
}
