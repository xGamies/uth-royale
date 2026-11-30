// Dev-only truncation check (no button may truncate in either language).
// `__uiCheck()` lists every HUD text element whose content overflows its box or the viewport.

export interface Overflow {
  readonly text: string;
  readonly where: string;
  readonly kind: 'clipped' | 'offscreen' | 'wrapped';
  readonly by: number;
}

export function checkOverflow(root: ParentNode = document): Overflow[] {
  const out: Overflow[] = [];
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const nodes = root.querySelectorAll<HTMLElement>(
    '.topbar *, .actionbar *, .settings *, .banner *, .splash *, .coach *, .statspage *',
  );
  for (const el of nodes) {
    if (el instanceof SVGElement) continue; // SVG text has no scroll box; charts are checked by eye
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue; // hidden
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) continue;
    const where = `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
    const text = (el.textContent ?? '').trim().slice(0, 40);
    const dx = el.scrollWidth - el.clientWidth;
    const dy = el.scrollHeight - el.clientHeight;
    if (el.clientWidth > 0 && (dx > 1 || dy > 1)) out.push({ text, where, kind: 'clipped', by: Math.max(dx, dy) });
    // Labels, headings and buttons must stay on one line in both languages.
    if (el.matches('button:not(.chip), button:not(.chip) *, h2, .settings__label, .topbar__brand, .actionbar__bank *')) {
      const lh = Number.parseFloat(getComputedStyle(el).lineHeight) || Number.parseFloat(getComputedStyle(el).fontSize) * 1.4;
      const target = el.closest('button') ?? el;
      // Rects include CSS zoom (large-screen HUD); line-height doesn't, so compare in unzoomed units.
      const zoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
      const h = el.getBoundingClientRect().height / zoom;
      if (h > lh * 1.5 + (target === el ? 12 : 0)) out.push({ text, where, kind: 'wrapped', by: Math.round(h) });
    }
    // Content scrolled inside a scrollable panel is reachable, not off-screen: judge the panel instead.
    const scroller = el.closest<HTMLElement>('.settings, .statspage__card');
    const box = scroller && scroller.scrollHeight > scroller.clientHeight + 1 ? scroller : el;
    const r = box.getBoundingClientRect();
    const off = Math.max(-r.left, r.right - vw, -r.top, r.bottom - vh);
    if (r.width > 0 && off > 1) out.push({ text, where, kind: 'offscreen', by: Math.round(off) });
  }
  return out;
}

export function installUiCheck(): void {
  (window as unknown as { __uiCheck: typeof checkOverflow }).__uiCheck = checkOverflow;
}
