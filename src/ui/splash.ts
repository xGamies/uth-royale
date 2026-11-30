// "Tap to take your seat / 點擊入座": browsers only start audio after a user gesture,
// so the first tap, click or key both seats the player and unlocks sound.
import { getLocale, onLocaleChange, t, tIn } from '../i18n/i18n';

export function showSplash(root: HTMLElement, onEnter: () => Promise<void> | void): Promise<void> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'splash';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'splash-title');

    const card = document.createElement('div');
    card.className = 'splash__card glass';
    const title = document.createElement('h1');
    title.id = 'splash-title';
    title.className = 'splash__title';
    const subtitle = document.createElement('div');
    subtitle.className = 'splash__subtitle';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn--primary splash__button';
    const primary = document.createElement('span');
    primary.className = 'btn__label';
    const secondary = document.createElement('span');
    secondary.className = 'splash__secondary';
    button.append(primary, secondary);
    const note = document.createElement('p');
    note.className = 'splash__note';
    card.append(title, subtitle, button, note);
    el.appendChild(card);
    root.appendChild(el);

    // Both languages on the button: the active one large, the other beneath it.
    const render = () => {
      const other = getLocale() === 'en' ? 'zh-Hant' : 'en';
      title.textContent = t('felt.brandLatin');
      subtitle.textContent = t('felt.brandHan');
      primary.textContent = t('splash.tap');
      secondary.textContent = tIn(other, 'splash.tap');
      secondary.lang = other === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
      note.textContent = `${t('splash.sound')} · ${t('hud.practice')}`;
    };
    render();
    const off = onLocaleChange(render);
    button.focus();

    let done = false;
    const enter = async () => {
      if (done) return;
      done = true;
      off();
      await onEnter();
      el.classList.add('splash--out');
      window.setTimeout(() => el.remove(), 450);
      resolve();
    };
    button.addEventListener('click', () => void enter());
    el.addEventListener('pointerdown', (e) => {
      if (e.target === el) void enter();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        void enter();
      }
    });
  });
}
