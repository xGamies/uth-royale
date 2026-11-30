// Top bar: brand, the "EN | 繁" language toggle and the settings button.
import { getLocale, onLocaleChange, t, type Locale } from '../i18n/i18n';
import { MODES, type Mode } from '../storage/stats';

export interface TopBarHandlers {
  readonly onLocale: (locale: Locale) => void;
  readonly onOpenSettings: () => void;
  readonly onOpenStats: () => void;
  readonly onMode: (mode: Mode) => void;
  readonly getMode: () => Mode;
}

const GEAR =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';

export function mountTopBar(root: HTMLElement, handlers: TopBarHandlers): { element: HTMLElement; settingsButton: HTMLButtonElement; statsButton: HTMLButtonElement; render: () => void } {
  const bar = document.createElement('header');
  bar.className = 'topbar glass';
  root.appendChild(bar);

  const brand = document.createElement('div');
  brand.className = 'topbar__brand';

  const lang = document.createElement('div');
  lang.className = 'segmented';
  lang.setAttribute('role', 'group');
  const langButtons = (['en', 'zh-Hant'] as const).map((code) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.lang = code === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
    b.addEventListener('click', () => handlers.onLocale(code));
    lang.appendChild(b);
    return [code, b] as const;
  });

  const settingsButton = document.createElement('button');
  settingsButton.type = 'button';
  settingsButton.className = 'iconbtn';
  settingsButton.setAttribute('aria-haspopup', 'dialog');
  settingsButton.addEventListener('click', () => handlers.onOpenSettings());

  // Mode: Free / Coach / Drill / Challenge.
  const modes = document.createElement('div');
  modes.className = 'segmented';
  modes.setAttribute('role', 'group');
  const modeButtons = MODES.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.addEventListener('click', () => handlers.onMode(m));
    modes.appendChild(b);
    return [m, b] as const;
  });

  const statsButton = document.createElement('button');
  statsButton.type = 'button';
  statsButton.className = 'iconbtn';
  statsButton.setAttribute('aria-haspopup', 'dialog');
  statsButton.setAttribute('aria-controls', 'stats-panel');
  statsButton.addEventListener('click', () => handlers.onOpenStats());

  bar.append(brand, lang, modes, statsButton, settingsButton);

  const render = () => {
    const locale = getLocale();
    brand.textContent = t('app.title');
    lang.setAttribute('aria-label', t('settings.language'));
    for (const [code, b] of langButtons) {
      b.textContent = t(code === 'en' ? 'lang.en' : 'lang.zhHant');
      b.setAttribute('aria-pressed', String(locale === code));
      b.title = `${t('settings.language')} (L)`;
    }
    modes.setAttribute('aria-label', t('mode.label'));
    for (const [m, b] of modeButtons) {
      b.textContent = t(`mode.${m}`);
      b.setAttribute('aria-pressed', String(handlers.getMode() === m));
      b.title = t(`mode.${m}.hint`);
    }
    statsButton.textContent = t('stats.open');
    statsButton.title = t('stats.title');
    settingsButton.innerHTML = `${GEAR}<span>${t('settings.title')}</span>`;
    settingsButton.title = t('settings.title');
  };
  render();
  onLocaleChange(render);
  return { element: bar, settingsButton, statsButton, render };
}
