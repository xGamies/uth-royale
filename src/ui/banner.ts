// Hand-name banner shown in both languages for big wins. Glass panel, brass border.
import { getLocale, onLocaleChange, tIn } from '../i18n/i18n';

export class Banner {
  private readonly el: HTMLDivElement;
  private hideTimer = 0;
  private current: { key: string; royal: boolean } | null = null;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'banner glass';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    this.el.hidden = true;
    root.appendChild(this.el);
    // Switching language while the banner is up re-renders it in the new order.
    onLocaleChange(() => {
      if (this.current && !this.el.hidden) this.paint(this.current.key, this.current.royal);
    });
  }

  /** Shows `key` in the active language (large) and the other language (small). */
  show(key: string, seconds: number, royal = false): void {
    this.current = { key, royal };
    this.paint(key, royal);
    this.el.hidden = false;
    this.el.classList.remove('banner--out');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), seconds * 1000);
  }

  private paint(key: string, royal: boolean): void {
    const primary = getLocale();
    const secondary = primary === 'en' ? 'zh-Hant' : 'en';
    this.el.innerHTML = '';
    const a = document.createElement('div');
    a.className = 'banner__primary';
    a.lang = primary === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
    a.textContent = tIn(primary, key);
    const b = document.createElement('div');
    b.className = 'banner__secondary';
    b.lang = secondary === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
    b.textContent = tIn(secondary, key);
    this.el.append(a, b);
    this.el.classList.toggle('banner--royal', royal);
  }

  hide(): void {
    this.el.classList.add('banner--out');
    window.setTimeout(() => (this.el.hidden = true), 400);
  }
}
