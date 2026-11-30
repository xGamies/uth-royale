// Dev-only legibility capture. From the browser console: `await __capture('ultra')`.
// Renders one frame from the default seat camera at the canvas's full drawing-buffer size, saves it,
// and saves unscaled crops of the hole cards, board, dealer cards and both pay tables.
import * as THREE from 'three';
import { BOARD_CARDS, DEALER_CARDS, FELT_Y, PAY_TABLES, PLAYER_CARDS, TABLE_RADIUS, DEALER_EDGE_Z } from '../scene/layout';
import type { Stage } from '../scene/stage';
import { captureFrame, frameReport, project } from './stage-tools';
import { CARD_HEIGHT, CARD_THICKNESS } from '../scene/layout';
import { CARD_TEX_H, rankGlyphBounds } from '../scene/cards';

interface Box {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly lift?: number;
}

const CROPS: Record<string, Box> = {
  hole: { x0: PLAYER_CARDS[0]!.x - 0.07, x1: PLAYER_CARDS[1]!.x + 0.07, z0: PLAYER_CARDS[0]!.z - 0.08, z1: PLAYER_CARDS[0]!.z + 0.07, lift: 0.035 },
  board: { x0: BOARD_CARDS[0]!.x - 0.055, x1: BOARD_CARDS[4]!.x + 0.055, z0: BOARD_CARDS[0]!.z - 0.065, z1: BOARD_CARDS[0]!.z + 0.065 },
  dealer: { x0: DEALER_CARDS[0]!.x - 0.06, x1: DEALER_CARDS[1]!.x + 0.06, z0: DEALER_CARDS[0]!.z - 0.065, z1: DEALER_CARDS[0]!.z + 0.065 },
  paytableBlind: { x0: PAY_TABLES.blind.x - PAY_TABLES.width / 2 - 0.02, x1: PAY_TABLES.blind.x + PAY_TABLES.width / 2 + 0.02, z0: PAY_TABLES.blind.z - 0.15, z1: PAY_TABLES.blind.z + 0.12 },
  paytableTrips: { x0: PAY_TABLES.trips.x - PAY_TABLES.width / 2 - 0.02, x1: PAY_TABLES.trips.x + PAY_TABLES.width / 2 + 0.02, z0: PAY_TABLES.trips.z - 0.15, z1: PAY_TABLES.trips.z + 0.12 },
};

async function save(name: string, blob: Blob): Promise<void> {
  const res = await fetch(`/__capture?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  if (!res.ok) throw new Error(`capture upload failed: ${res.status}`);
}

function screenBox(stage: Stage, box: Box, width: number, height: number) {
  const pts: THREE.Vector3[] = [];
  for (const x of [box.x0, box.x1]) for (const z of [box.z0, box.z1]) for (const y of [0, box.lift ?? 0]) pts.push(new THREE.Vector3(x, FELT_Y + y, z));
  const px = pts.map((p) => project(stage, p));
  const pad = 8;
  const x0 = Math.max(0, Math.floor(Math.min(...px.map((p) => p.x)) - pad));
  const y0 = Math.max(0, Math.floor(Math.min(...px.map((p) => p.y)) - pad));
  const x1 = Math.min(width, Math.ceil(Math.max(...px.map((p) => p.x)) + pad));
  const y1 = Math.min(height, Math.ceil(Math.max(...px.map((p) => p.y)) + pad));
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

export function installCapture(stage: Stage): void {
  const capture = async (label = 'seat') => {
    const blob = await captureFrame(stage);
    await save(`${label}-full`, blob);
    const bmp = await createImageBitmap(blob);
    const result: Record<string, unknown> = { width: bmp.width, height: bmp.height, pixelRatio: stage.renderer.getPixelRatio(), quality: stage.quality };
    for (const [name, box] of Object.entries(CROPS)) {
      const r = screenBox(stage, box, bmp.width, bmp.height);
      const canvas = document.createElement('canvas');
      canvas.width = r.w;
      canvas.height = r.h;
      canvas.getContext('2d')!.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      const crop = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/png'));
      await save(`${label}-${name}`, crop);
      result[name] = r;
    }
    // On-screen height of the corner rank glyph on every face-up card (board ≥ 28 px at 1440p).
    const glyph = rankGlyphBounds();
    const indexPx: Record<string, number[]> = { hole: [], board: [] };
    stage.scene.traverse((o) => {
      if (!o.userData['card'] || Math.abs(o.rotation.z) > 0.1) return;
      const at = (ty: number) => {
        const local = new THREE.Vector3(0, CARD_THICKNESS / 2, -CARD_HEIGHT / 2 + (ty / CARD_TEX_H) * CARD_HEIGHT);
        return project(stage, o.localToWorld(local));
      };
      const px = Math.abs(at(glyph.bottom).y - at(glyph.top).y);
      const world = o.getWorldPosition(new THREE.Vector3());
      (world.z > 0.3 ? indexPx['hole']! : indexPx['board']!).push(Number(px.toFixed(1)));
    });
    result['indexPx'] = indexPx;
    // Framing: every required element inside the HUD-safe area (worst margin in NDC, ≥ 0 is OK).
    result['frame'] = frameReport(stage.seat);
    // Card meshes in the scene (leak check: never more than the 9 of one hand).
    let cards = 0;
    stage.scene.traverse((o) => void (o.userData['card'] !== undefined && cards++));
    result['cardMeshes'] = cards;
    // Rail share of frame height: everything below the rail's inner edge straight ahead.
    const railInner = project(stage, new THREE.Vector3(0, FELT_Y + 0.03, DEALER_EDGE_Z + TABLE_RADIUS - 0.03));
    result['railFraction'] = Number(((bmp.height - railInner.y) / bmp.height).toFixed(3));
    return result;
  };
  (window as unknown as { __capture: typeof capture }).__capture = capture;
}

/** Deep clone with every computed style inlined, so the clone renders the same inside an SVG image. */
function cloneWithStyles(el: Element, root = false): Node {
  const copy = el.cloneNode(false) as Element;
  if (copy instanceof HTMLElement || copy instanceof SVGElement) {
    const cs = getComputedStyle(el);
    let css = '';
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]!;
      // The root's box is placed explicitly below; drop every property that could move or size it.
      if (root && /^(inset|left|right|top|bottom|transform|translate|scale|rotate|margin|width|height|position)/.test(p)) continue;
      css += `${p}:${cs.getPropertyValue(p)};`;
    }
    copy.setAttribute('style', css);
  }
  for (const child of el.childNodes) {
    if (child.nodeType === Node.ELEMENT_NODE) copy.appendChild(cloneWithStyles(child as Element));
    else if (child.nodeType === Node.TEXT_NODE) copy.appendChild(child.cloneNode());
  }
  return copy;
}

/** Does a CSS unicode-range (e.g. "U+4E00-4E2F, U+20") cover any of these code points? */
function rangeHits(range: string, cps: Set<number>): boolean {
  if (!range) return true;
  return range.split(',').some((part) => {
    const m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
    if (!m) return false;
    const lo = Number.parseInt(m[1]!.replace(/\?/g, '0'), 16);
    const hi = m[2] ? Number.parseInt(m[2], 16) : Number.parseInt(m[1]!.replace(/\?/g, 'F'), 16);
    for (const cp of cps) if (cp >= lo && cp <= hi) return true;
    return false;
  });
}

/** @font-face rules for the self-hosted fonts, limited to subsets the HUD text uses, inlined as data URLs. */
async function embeddedFonts(text: string): Promise<string> {
  const cps = new Set([...text].map((c) => c.codePointAt(0)!));
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of list) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const range = rule.style.getPropertyValue('unicode-range');
      if (!rangeHits(range, cps)) continue;
      const url = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (!url) continue;
      const buf = await (await fetch(url)).arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      rules.push(rule.cssText.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${btoa(bin)}) format("woff2");`));
    }
  }
  return rules.join('\n');
}

/** Renders the visible HUD panels into an image at `scale` (SVG foreignObject with the real fonts; no backdrop blur). */
async function hudImage(scale: number): Promise<HTMLImageElement> {
  const w = document.documentElement.clientWidth;
  const h = document.documentElement.clientHeight;
  // Clone the whole HUD layer with computed styles and let the browser lay it out exactly as on screen
  // (positions, transforms and CSS zoom included); only the WebGL stage is left out.
  const app = document.querySelector('#app')!;
  const layer = document.createElement('div');
  layer.setAttribute('style', `position:relative;width:${w}px;height:${h}px;`);
  for (const child of app.children) {
    if (child.classList.contains('stage') || (child as HTMLElement).hidden) continue;
    layer.appendChild(cloneWithStyles(child));
  }
  const fonts = await embeddedFonts(layer.textContent ?? '');
  const style = document.createElement('style');
  style.textContent = fonts;
  layer.prepend(style);
  const xml = new XMLSerializer().serializeToString(layer);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}"><foreignObject x="0" y="0" width="${w}" height="${h}" transform="scale(${scale})">${xml}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

/** Full-resolution seat frame with the HTML HUD composited on top: `await __captureHud('label')`. */
export function installHudCapture(stage: Stage): void {
  const captureHud = async (label = 'hud') => {
    const frame = await createImageBitmap(await captureFrame(stage));
    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(frame, 0, 0);
    const scale = frame.width / document.documentElement.clientWidth;
    ctx.drawImage(await hudImage(scale), 0, 0);
    const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/png'));
    await save(`${label}-hud`, blob);
    return { width: canvas.width, height: canvas.height };
  };
  (window as unknown as { __captureHud: typeof captureHud }).__captureHud = captureHud;
}
