// Coach panel, docked above the action bar so the camera frames around it.
// Free: hidden. Coach: verdict after you act. Drill: hint before you act + instant feedback.
// Challenge: no hints, just progress and score. H collapses it to one line.
import type { CoachView, Coach } from '../game/coach';
import { formatNumber, getLocale, onLocaleChange, t, tIn, tf, type Locale } from '../i18n/i18n';
import type { Decision, Reason } from '../strategy/advisor';

const pct = (v: number) => formatNumber(v, { style: 'percent', maximumFractionDigits: 1, minimumFractionDigits: 1 });
const signed = (v: number) => (v >= 0 ? '+' : '−') + formatNumber(Math.abs(v), { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function decisionLabel(d: Decision, locale?: Locale): string {
  const tr = (key: string) => (locale ? tIn(locale, key) : t(key));
  if (d === 'check') return tr('action.check');
  if (d === 'fold') return tr('action.fold');
  return tr('action.play').replace('{n}', d.slice(4));
}

/** The one-line reason in a given language, with hand names translated. */
export function reasonText(r: Reason, locale: Locale): string {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.params)) params[k] = k === 'handName' ? tIn(locale, String(v)) : String(v);
  return tIn(locale, r.key).replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? `{${k}}`);
}

export function mountCoachPanel(root: HTMLElement, coach: Coach): { element: HTMLElement; toggle: () => void } {
  const el = document.createElement('section');
  el.className = 'coach glass';
  el.setAttribute('aria-live', 'polite');
  root.prepend(el);
  let collapsed = false;
  let view: CoachView | null = null;

  const evTable = (v: CoachView, chosen: Decision | null) => {
    const spot = v.spot!;
    const box = document.createElement('div');
    box.className = 'coach__ev';
    const ev = spot.equity?.ev;
    const caption = document.createElement('div');
    caption.className = 'coach__caption';
    caption.textContent = t('coach.ev');
    box.append(caption);
    const order: Decision[] = spot.street === 'preflop' ? ['play4', 'play3', 'check'] : spot.street === 'flop' ? ['play2', 'check'] : ['play1', 'fold'];
    for (const d of order) {
      const row = document.createElement('div');
      row.className = 'coach__evrow';
      if (d === spot.advice.best) row.classList.add('is-best');
      if (d === chosen) row.classList.add('is-chosen');
      const name = document.createElement('span');
      name.textContent = `${d === spot.advice.best ? '★ ' : ''}${decisionLabel(d)}`;
      const val = document.createElement('strong');
      val.textContent = ev && ev[d] !== undefined ? signed(ev[d]!) : '…';
      row.append(name, val);
      box.append(row);
    }
    return box;
  };

  const equityBar = (v: CoachView) => {
    const e = v.spot?.equity;
    const box = document.createElement('div');
    box.className = 'coach__equity';
    const label = document.createElement('div');
    label.className = 'coach__caption';
    label.textContent = e ? tf('coach.equity', { win: pct(e.win), tie: pct(e.tie), lose: pct(e.lose) }) : t('coach.computing');
    const bar = document.createElement('div');
    bar.className = 'equitybar';
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', label.textContent);
    if (e) {
      for (const [cls, f] of [['win', e.win], ['tie', e.tie], ['lose', e.lose]] as const) {
        const seg = document.createElement('span');
        seg.className = `equitybar__${cls}`;
        seg.style.flexGrow = String(Math.max(0.001, f));
        bar.append(seg);
      }
    }
    box.append(label, bar);
    return box;
  };

  const render = () => {
    if (!view) return;
    const v = view;
    el.hidden = v.mode === 'free';
    el.classList.toggle('is-collapsed', collapsed);
    el.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'coach__head';
    const title = document.createElement('span');
    title.className = 'coach__title';
    title.textContent = t(`mode.${v.mode}`);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'iconbtn coach__toggle';
    toggle.textContent = collapsed ? '▴' : '▾';
    toggle.title = `${t(collapsed ? 'coach.expand' : 'coach.collapse')}`;
    toggle.setAttribute('aria-label', toggle.title);
    toggle.setAttribute('aria-keyshortcuts', 'H');
    toggle.addEventListener('click', () => api.toggle());
    head.append(title);

    const main = document.createElement('div');
    main.className = 'coach__main';
    const headline = document.createElement('div');
    headline.className = 'coach__headline';
    const reason = document.createElement('div');
    reason.className = 'coach__reason';
    const reasonOther = document.createElement('div');
    reasonOther.className = 'coach__reason coach__reason--other';
    main.append(headline, reason, reasonOther);

    const locale = getLocale();
    const other: Locale = locale === 'en' ? 'zh-Hant' : 'en';
    reasonOther.lang = other === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
    const extra: HTMLElement[] = [];

    if (v.mode === 'challenge') {
      const c = v.challenge;
      if (c?.done) {
        headline.textContent = tf('challenge.done', { score: c.score, acc: pct(c.decisions ? c.correct / c.decisions : 0), ev: formatNumber(c.evLost, { maximumFractionDigits: 2 }) });
        const again = document.createElement('button');
        again.type = 'button';
        again.className = 'btn btn--small';
        again.textContent = t('challenge.again');
        again.addEventListener('click', () => coach.resetChallenge());
        extra.push(again);
      } else if (c) {
        headline.textContent = tf('challenge.progress', { n: Math.min(c.hand + 1, c.total), total: c.total, score: c.score });
      }
      reason.textContent = t('challenge.noHints');
      const best = coach.stats.bestChallenge;
      if (best !== null) reasonOther.textContent = tf('challenge.best', { best });
    } else if (v.verdict) {
      const vd = v.verdict;
      const credits = formatNumber(vd.evLost * v.ante, { maximumFractionDigits: 0 });
      headline.className = `coach__headline ${vd.correct ? 'is-good' : vd.evLost > 0 ? 'is-bad' : 'is-close'}`;
      headline.textContent = `${t(`street.${vd.spot.street}`)} · ` + (vd.correct
        ? `✓ ${t('coach.correct')} · ${decisionLabel(vd.chosen)}`
        : `${vd.evLost > 0 ? '✕' : '≈'} ${t(vd.evLost > 0 ? 'coach.mistake' : 'coach.closeCall')} · ${tf('coach.yourPlay', { action: decisionLabel(vd.chosen) })} · ${tf('coach.best', { action: decisionLabel(vd.spot.advice.best) })}${vd.evLost > 0 ? ` · ${tf('coach.evLost', { ev: formatNumber(vd.evLost, { maximumFractionDigits: 2, minimumFractionDigits: 2 }), credits })}` : ''}`);
      reason.textContent = reasonText(vd.spot.advice.reason, locale);
      reasonOther.textContent = reasonText(vd.spot.advice.reason, other);
      const judged = { ...v, spot: vd.spot };
      extra.push(equityBar(judged), evTable(judged, vd.chosen));
    } else if (v.spot && v.mode === 'drill') {
      headline.className = 'coach__headline is-hint';
      headline.textContent = tf('coach.hintLine', { street: t(`street.${v.spot.street}`), action: decisionLabel(v.spot.advice.best) });
      reason.textContent = reasonText(v.spot.advice.reason, locale);
      reasonOther.textContent = reasonText(v.spot.advice.reason, other);
      extra.push(equityBar(v), evTable(v, null));
    } else {
      headline.textContent = v.mode === 'drill' ? t('coach.drillWaiting') : t('coach.waiting');
    }

    el.append(head, main, ...(collapsed ? [] : extra), toggle);
  };

  const api = {
    element: el,
    toggle: () => {
      collapsed = !collapsed;
      render();
    },
  };
  coach.onChange((v) => {
    view = v;
    render();
  });
  onLocaleChange(render);
  return api;
}
