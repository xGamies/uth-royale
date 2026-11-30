// The UTH table: lacquer body, padded leather rail, brass inlay and a canvas-printed felt.
import * as THREE from 'three';
import { HAND_NAME_KEYS, HandCategory } from '../engine/evaluator';
import { BLIND_PAYTABLE, TRIPS_PAYTABLE_PRESETS, formatOdds, type PayTable, type TripsPaytablePreset } from '../engine/paytables';
import { getLocale, t } from '../i18n/i18n';
import {
  BET_CIRCLE_RADIUS,
  BET_SPOTS,
  CHIP_TRAY,
  DEALER_EDGE_Z,
  FELT_Y,
  HOLE_CARD_SCALE,
  HOLE_CARD_TILT_DEG,
  CARD_HEIGHT,
  PAY_TABLES,
  PLAYER_CARDS,
  TABLE_RADIUS as R,
} from './layout';
import { materials, PALETTE } from './materials';
import type { QualityPreset } from './quality';
import { canvasTexture, feltNormalCanvas, makeCanvas, mulberry32, type GpuLimits } from './textures';

const SERIF_LATIN = '"Cormorant Garamond", Garamond, Georgia, "Times New Roman", serif';
const SERIF_HAN = '"Noto Serif TC", "Songti TC", PMingLiU, MingLiU, serif';
const SANS = '"Inter", "Noto Sans TC", "Segoe UI", "Microsoft JhengHei", "PingFang TC", sans-serif';
const INK = 'rgba(214, 178, 104, 0.92)';
const INK_SOFT = 'rgba(214, 178, 104, 0.55)';

export interface FeltOptions {
  readonly tripsPreset: TripsPaytablePreset;
}

/** Felt canvas covers x ∈ [−R, R] and z ∈ [dealer edge, dealer edge + R]. */
class FeltPainter {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** Pixels per metre. */
  private readonly s: number;

  constructor(width: number) {
    [this.canvas, this.ctx] = makeCanvas(width, width / 2);
    this.s = width / (2 * R);
  }

  private px(x: number): number {
    return (x + R) * this.s;
  }
  private py(z: number): number {
    return (z - DEALER_EDGE_Z) * this.s;
  }
  private m(metres: number): number {
    return metres * this.s;
  }

  paint(opts: FeltOptions): void {
    const { ctx, canvas } = this;
    const zh = getLocale() === 'zh-Hant';
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Cloth: emerald, darkening toward the rail.
    const cx = this.px(0);
    const cy = this.py(0.15);
    const base = ctx.createRadialGradient(cx, cy, this.m(0.1), cx, cy, this.m(R * 1.05));
    base.addColorStop(0, '#11573f');
    base.addColorStop(0.55, '#0e4d3a');
    base.addColorStop(1, '#06261c');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Fibre fleck.
    const rand = mulberry32(7);
    const flecks = Math.floor((canvas.width * canvas.height) / 90);
    for (let i = 0; i < flecks; i++) {
      const v = rand();
      ctx.fillStyle = v > 0.5 ? `rgba(120, 200, 160, ${0.03 * rand()})` : `rgba(0, 0, 0, ${0.06 * rand()})`;
      ctx.fillRect(rand() * canvas.width, rand() * canvas.height, 1 + rand() * 2, 1);
    }

    // Wear: brushed-down nap where hands and chips go.
    const wear = (x: number, z: number, r: number, a: number) => {
      const g = ctx.createRadialGradient(this.px(x), this.py(z), 0, this.px(x), this.py(z), this.m(r));
      g.addColorStop(0, `rgba(160, 205, 175, ${a})`);
      g.addColorStop(1, 'rgba(160, 205, 175, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(this.px(x - r), this.py(z - r), this.m(2 * r), this.m(2 * r));
    };
    for (const spot of Object.values(BET_SPOTS)) wear(spot.x + (rand() - 0.5) * 0.02, spot.z, 0.09, 0.07);
    for (const c of PLAYER_CARDS) wear(c.x, c.z, 0.07, 0.06);
    wear(0, 0.62, 0.35, 0.05);
    wear(0, -0.2, 0.25, 0.035);

    // Printed layout goes on its own layer so the ink can be worn as one.
    const [inkCanvas, ink] = makeCanvas(canvas.width, canvas.height);
    this.paintLayout(ink, opts, zh);
    ink.globalCompositeOperation = 'destination-out';
    const wearRand = mulberry32(99);
    for (let i = 0; i < flecks / 3; i++) {
      ink.fillStyle = `rgba(0,0,0,${0.35 * wearRand()})`;
      ink.fillRect(wearRand() * canvas.width, wearRand() * canvas.height, 1.5, 1.5);
    }
    ctx.drawImage(inkCanvas, 0, 0);
    ctx.restore();
  }

  private paintLayout(ctx: CanvasRenderingContext2D, opts: FeltOptions, zh: boolean): void {
    const lineW = Math.max(1.5, this.m(0.0016));
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Racetrack lines following the rail.
    ctx.lineWidth = lineW;
    for (const r of [R - 0.075, R - 0.088]) {
      ctx.beginPath();
      ctx.arc(this.px(0), this.py(DEALER_EDGE_Z), this.m(r), 0, Math.PI);
      ctx.stroke();
    }

    // Betting circles.
    const labels: Record<keyof typeof BET_SPOTS, string> = {
      trips: t('felt.trips'),
      ante: t('felt.ante'),
      blind: t('felt.blind'),
      play: t('felt.play'),
    };
    for (const [key, spot] of Object.entries(BET_SPOTS) as [keyof typeof BET_SPOTS, (typeof BET_SPOTS)[keyof typeof BET_SPOTS]][]) {
      const x = this.px(spot.x);
      const y = this.py(spot.z);
      ctx.lineWidth = lineW * 1.6;
      ctx.beginPath();
      ctx.arc(x, y, this.m(BET_CIRCLE_RADIUS), 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = lineW * 0.7;
      ctx.beginPath();
      ctx.arc(x, y, this.m(BET_CIRCLE_RADIUS - 0.006), 0, Math.PI * 2);
      ctx.stroke();
      this.text(ctx, labels[key], x, y + (key === 'play' ? -this.m(0.008) : 0), zh ? 0.019 : 0.0155, zh, BET_CIRCLE_RADIUS * 1.6);
      if (key === 'play') {
        ctx.font = `${this.m(0.0085)}px ${SANS}`;
        ctx.fillStyle = INK_SOFT;
        ctx.fillText('4× 3× 2× 1×', x, y + this.m(0.017));
        ctx.fillStyle = INK;
      }
    }
    // "=" between Ante and Blind: the two bets are always equal.
    ctx.font = `${this.m(0.022)}px ${SERIF_LATIN}`;
    ctx.fillText('=', this.px(0), this.py(BET_SPOTS.ante.z));

    // Branding and emblem.
    this.emblem(ctx, this.px(0), this.py(-0.065), this.m(0.016));
    ctx.font = `600 ${this.m(0.034)}px ${SERIF_LATIN}`;
    this.spaced(ctx, t('felt.brandLatin'), this.px(0), this.py(-0.022), this.m(0.006));
    ctx.font = `${this.m(0.02)}px ${SERIF_HAN}`;
    this.spaced(ctx, t('felt.brandHan'), this.px(0), this.py(0.016), this.m(0.01));
    ctx.lineWidth = lineW * 0.8;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(this.px(dir * 0.16), this.py(-0.022));
      ctx.lineTo(this.px(dir * 0.33), this.py(-0.022));
      ctx.stroke();
    }

    // Dealer qualifying rule between the dealer's cards and the board.
    ctx.fillStyle = INK_SOFT;
    ctx.font = `600 ${this.m(zh ? 0.018 : 0.0145)}px ${zh ? SERIF_HAN : SERIF_LATIN}`;
    this.spaced(ctx, t('felt.dealerQualifies'), this.px(0), this.py(-0.285), this.m(zh ? 0.003 : 0.0025));
    ctx.fillStyle = INK;

    // Pay tables, left (Blind) and right (Trips).
    this.payTable(ctx, t('felt.blindPays'), BLIND_PAYTABLE, PAY_TABLES.blind.x, PAY_TABLES.blind.z, zh);
    this.payTable(ctx, t('felt.tripsPays'), TRIPS_PAYTABLE_PRESETS[opts.tripsPreset], PAY_TABLES.trips.x, PAY_TABLES.trips.z, zh);
  }

  private payTable(ctx: CanvasRenderingContext2D, title: string, table: PayTable, x: number, z: number, zh: boolean): void {
    const rows = [
      HandCategory.RoyalFlush,
      HandCategory.StraightFlush,
      HandCategory.FourOfAKind,
      HandCategory.FullHouse,
      HandCategory.Flush,
      HandCategory.Straight,
      HandCategory.ThreeOfAKind,
    ].filter((c) => table[c]);
    // Sized to read from the seat at 1440p: ~17–19 mm text on 28–30 mm lines.
    const lineH = zh ? 0.03 : 0.028;
    const width = PAY_TABLES.width;
    const top = z - (rows.length * lineH) / 2;
    ctx.font = `700 ${this.m(zh ? 0.024 : 0.022)}px ${zh ? SERIF_HAN : SERIF_LATIN}`;
    ctx.textAlign = 'center';
    this.spaced(ctx, title, this.px(x), this.py(top - lineH * 1.05), this.m(zh ? 0.004 : 0.003));
    ctx.lineWidth = Math.max(1.5, this.m(0.0014));
    ctx.beginPath();
    ctx.moveTo(this.px(x - width / 2), this.py(top - lineH * 0.35));
    ctx.lineTo(this.px(x + width / 2), this.py(top - lineH * 0.35));
    ctx.stroke();
    ctx.font = `600 ${this.m(zh ? 0.019 : 0.0175)}px ${SANS}`;
    rows.forEach((cat, i) => {
      const y = this.py(top + (i + 0.5) * lineH);
      ctx.textAlign = 'left';
      ctx.fillText(t(HAND_NAME_KEYS[cat]), this.px(x - width / 2), y);
      ctx.textAlign = 'right';
      ctx.fillText(formatOdds(table[cat]!), this.px(x + width / 2), y);
    });
    ctx.textAlign = 'center';
  }

  /** Centred text, shrunk to fit `maxWidth` metres. */
  private text(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, zh: boolean, maxWidth: number): void {
    let px = this.m(size);
    const family = zh ? SERIF_HAN : SERIF_LATIN;
    ctx.font = `600 ${px}px ${family}`;
    const limit = this.m(maxWidth);
    const w = ctx.measureText(text).width;
    if (w > limit) {
      px *= limit / w;
      ctx.font = `600 ${px}px ${family}`;
    }
    ctx.fillText(text, x, y);
  }

  /** Letter-spaced centred text (canvas letterSpacing isn't available everywhere). */
  private spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number): void {
    const chars = [...text];
    const widths = chars.map((c) => ctx.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    const align = ctx.textAlign;
    ctx.textAlign = 'left';
    let cursor = x - total / 2;
    chars.forEach((c, i) => {
      ctx.fillText(c, cursor, y);
      cursor += widths[i]! + spacing;
    });
    ctx.textAlign = align;
  }

  /** Original emblem: a lattice diamond inside a ring, flanked by small lozenges. */
  private emblem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    const d = r * 0.72;
    ctx.beginPath();
    ctx.moveTo(0, -d);
    ctx.lineTo(d, 0);
    ctx.lineTo(0, d);
    ctx.lineTo(-d, 0);
    ctx.closePath();
    ctx.stroke();
    for (const k of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(-d / 2 + k * d, -d / 2 - k * d + (k === 0 ? 0 : 0));
      ctx.lineTo(d / 2 + k * d, d / 2 - k * d);
      ctx.stroke();
    }
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * r * 1.45, 0);
      ctx.lineTo(dir * r * 1.75, -r * 0.18);
      ctx.lineTo(dir * r * 2.05, 0);
      ctx.lineTo(dir * r * 1.75, r * 0.18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

export class Table {
  readonly group = new THREE.Group();
  private painter: FeltPainter;
  private feltTexture: THREE.CanvasTexture;
  private readonly feltMaterial: THREE.MeshPhysicalMaterial;
  private feltOptions: FeltOptions;

  constructor(quality: QualityPreset, feltOptions: FeltOptions, private readonly gpu: GpuLimits) {
    this.group.name = 'table';
    this.feltOptions = feltOptions;
    const mats = materials();
    const segs = quality.roundSegments * 3;

    // Felt: a half disc whose UVs map straight onto the felt canvas.
    this.painter = new FeltPainter(this.clampWidth(quality.feltTextureWidth));
    this.painter.paint(feltOptions);
    this.feltTexture = canvasTexture(this.painter.canvas, { anisotropy: gpu.maxAnisotropy });
    const feltGeo = new THREE.CircleGeometry(R + 0.01, segs, Math.PI, Math.PI);
    feltGeo.rotateX(-Math.PI / 2);
    const pos = feltGeo.attributes['position']!;
    const uv = feltGeo.attributes['uv']!;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + R) / (2 * R), 1 - pos.getZ(i) / R);
    }
    const feltMat = new THREE.MeshPhysicalMaterial({
      map: this.feltTexture,
      normalMap: canvasTexture(feltNormalCanvas(512), { srgb: false, repeat: [44, 22], anisotropy: gpu.maxAnisotropy }),
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.94,
      sheen: 1,
      sheenColor: new THREE.Color(0x1b5c45),
      sheenRoughness: 0.6,
    });
    this.feltMaterial = feltMat;
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.position.set(0, FELT_Y, DEALER_EDGE_Z);
    felt.receiveShadow = true;
    felt.name = 'felt';
    this.group.add(felt);

    // Lacquer body under the felt.
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-(R + 0.09), 0);
    bodyShape.absarc(0, 0, R + 0.09, Math.PI, 2 * Math.PI, false);
    bodyShape.lineTo(-(R + 0.09), 0);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: segs });
    bodyGeo.rotateX(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, mats.lacquer);
    body.position.set(0, FELT_Y - 0.1, DEALER_EDGE_Z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);

    // Padded leather rail along the curved edge.
    const railGeo = new THREE.TorusGeometry(R + 0.035, 0.058, Math.max(16, quality.roundSegments / 2), segs, Math.PI);
    railGeo.rotateX(Math.PI / 2);
    railGeo.scale(1, 0.72, 1);
    const rail = new THREE.Mesh(railGeo, mats.leather);
    rail.position.set(0, FELT_Y + 0.024, DEALER_EDGE_Z);
    rail.castShadow = true;
    rail.receiveShadow = true;
    rail.name = 'rail';
    this.group.add(rail);
    for (const dir of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 24, 16), mats.leather);
      cap.scale.set(1, 0.72, 1);
      cap.position.set(dir * (R + 0.035), FELT_Y + 0.024, DEALER_EDGE_Z);
      this.group.add(cap);
    }

    // Brass inlay where felt meets rail.
    const inlayGeo = new THREE.TorusGeometry(R - 0.03, 0.0035, 8, segs, Math.PI);
    inlayGeo.rotateX(Math.PI / 2);
    inlayGeo.scale(1, 0.5, 1);
    const inlay = new THREE.Mesh(inlayGeo, mats.brass);
    inlay.position.set(0, FELT_Y + 0.0006, DEALER_EDGE_Z);
    this.group.add(inlay);

    // Dealer's straight edge: lacquer bar with a brass trim strip.
    const edge = new THREE.Mesh(new THREE.BoxGeometry(2 * (R + 0.1), 0.06, 0.12), mats.lacquer);
    edge.position.set(0, FELT_Y + 0.005, DEALER_EDGE_Z - 0.06);
    edge.castShadow = edge.receiveShadow = true;
    this.group.add(edge);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2 * (R + 0.1), 0.006, 0.006), mats.brass);
    trim.position.set(0, FELT_Y + 0.036, DEALER_EDGE_Z + 0.001);
    this.group.add(trim);

    this.group.add(buildChipTray(), buildCardGuard());
  }

  /** Repaints the printed felt (after a language or pay table change). */
  /** Felt canvas is 2:1, so its width must fit the GPU's max texture size. */
  private clampWidth(width: number): number {
    return Math.min(width, this.gpu.maxTextureSize);
  }

  /** Re-renders the felt at a new resolution (quality change). */
  setFeltResolution(width: number): void {
    const w = this.clampWidth(width);
    if (w === this.painter.canvas.width) return;
    this.painter = new FeltPainter(w);
    this.painter.paint(this.feltOptions);
    this.feltTexture.dispose();
    this.feltTexture = canvasTexture(this.painter.canvas, { anisotropy: this.gpu.maxAnisotropy });
    this.feltMaterial.map = this.feltTexture;
    this.feltMaterial.needsUpdate = true;
  }

  repaint(options: Partial<FeltOptions> = {}): void {
    this.feltOptions = { ...this.feltOptions, ...options };
    this.painter.paint(this.feltOptions);
    this.feltTexture.needsUpdate = true;
  }
}

/** Low lacquer card guard with a brass cap; the hole cards lean back against it toward the player. */
function buildCardGuard(): THREE.Group {
  const mats = materials();
  const guard = new THREE.Group();
  guard.name = 'card-guard';
  const tilt = THREE.MathUtils.degToRad(HOLE_CARD_TILT_DEG);
  const h = CARD_HEIGHT * HOLE_CARD_SCALE;
  const lift = h * Math.sin(tilt);
  const farEdgeZ = PLAYER_CARDS[0]!.z - (h / 2) * Math.cos(tilt);
  const depth = 0.012;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.21, lift, depth), mats.lacquer);
  body.position.set(0, lift / 2, -depth / 2);
  body.castShadow = body.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(depth * 0.6, depth * 0.6, 0.214, 16), mats.brass);
  cap.rotation.z = Math.PI / 2;
  cap.position.set(0, lift, -depth / 2);
  cap.castShadow = true;
  guard.add(body, cap);
  guard.position.set(0, FELT_Y, farEdgeZ - 0.001);
  return guard;
}

/** Lacquer tray with brass-lined grooves; chips are added by the chip system. */
function buildChipTray(): THREE.Group {
  const mats = materials();
  const tray = new THREE.Group();
  tray.name = 'chip-tray';
  const { width, depth } = CHIP_TRAY;
  const wall = 0.008;
  const h = 0.026;
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.006, depth), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.8 }));
  base.position.y = 0.003;
  base.receiveShadow = true;
  tray.add(base);
  const addWall = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.lacquer);
    m.position.set(x, h / 2, z);
    m.castShadow = m.receiveShadow = true;
    tray.add(m);
  };
  addWall(width, wall, 0, depth / 2);
  addWall(width, wall, 0, -depth / 2);
  addWall(wall, depth, width / 2, 0);
  addWall(wall, depth, -width / 2, 0);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.004, 0.003, 0.004), mats.brass);
  lip.position.set(0, h + 0.0015, depth / 2);
  tray.add(lip);
  tray.position.set(CHIP_TRAY.x, FELT_Y, CHIP_TRAY.z);
  return tray;
}

export { PALETTE };
