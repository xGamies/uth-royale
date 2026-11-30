// Procedural playing cards: original canvas-drawn faces and a gold-foil back.
// Faces are designed to be read from the seat at a glance: jumbo corner indices and one large centre suit.
import * as THREE from 'three';
import { cardToString, parseCard, type Card, type Rank, type Suit } from '../engine/deck';
import { CARD_HEIGHT as H, CARD_THICKNESS as T, CARD_WIDTH as W } from './layout';
import { canvasTexture, makeCanvas, mulberry32 } from './textures';

/** Card textures are at least 1024 × 1434 (legibility rule). */
export const CARD_TEX_W = 1024;
export const CARD_TEX_H = Math.round(CARD_TEX_W * (H / W));
const CORNER = 0.0035;

/** Sturdy serif for indices; thin display serifs fall apart at a distance. */
// Self-hosted serif with lining (cap-height) figures; Georgia's old-style 0/1/2 read too small.
const INDEX_FONT = '"Noto Serif TC", "Times New Roman", serif';
const GOLD = '#a8803a';
const GOLD_LIGHT = '#cfae68';
const PAPER = '#fdfbf6';

const RANK_LABEL: Record<Rank, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

/** High-contrast inks. Four-colour deck: blue diamonds, green clubs. */
export function suitColour(suit: Suit, fourColour: boolean): string {
  if (suit === 'h') return '#a00018'; // deep enough to survive ACES tone mapping
  if (suit === 'd') return fourColour ? '#0a3fa8' : '#a00018';
  if (suit === 'c') return fourColour ? '#087a32' : '#0d0d0d';
  return '#0d0d0d';
}

/** Suit shapes as vector paths in a unit box centred on the origin (y down). */
function suitPath(ctx: CanvasRenderingContext2D, suit: Suit): void {
  ctx.beginPath();
  const stem = () => {
    ctx.moveTo(-0.05, 0.1);
    ctx.quadraticCurveTo(-0.07, 0.42, -0.24, 0.5);
    ctx.lineTo(0.24, 0.5);
    ctx.quadraticCurveTo(0.07, 0.42, 0.05, 0.1);
    ctx.closePath();
  };
  switch (suit) {
    case 'h':
      ctx.moveTo(0, 0.48);
      ctx.bezierCurveTo(-0.64, 0.02, -0.52, -0.58, 0, -0.2);
      ctx.bezierCurveTo(0.52, -0.58, 0.64, 0.02, 0, 0.48);
      break;
    case 'd':
      ctx.moveTo(0, -0.5);
      ctx.quadraticCurveTo(0.15, -0.15, 0.4, 0);
      ctx.quadraticCurveTo(0.15, 0.15, 0, 0.5);
      ctx.quadraticCurveTo(-0.15, 0.15, -0.4, 0);
      ctx.quadraticCurveTo(-0.15, -0.15, 0, -0.5);
      break;
    case 's':
      ctx.moveTo(0, -0.5);
      ctx.bezierCurveTo(0.62, -0.02, 0.54, 0.5, 0, 0.17);
      ctx.bezierCurveTo(-0.54, 0.5, -0.62, -0.02, 0, -0.5);
      stem();
      break;
    case 'c':
      for (const [cx, cy] of [[0, -0.25], [-0.25, 0.06], [0.25, 0.06]] as const) {
        ctx.moveTo(cx + 0.22, cy);
        ctx.arc(cx, cy, 0.22, 0, Math.PI * 2);
      }
      ctx.moveTo(-0.09, 0.02);
      ctx.lineTo(0.09, 0.02);
      ctx.lineTo(0, -0.14);
      ctx.closePath();
      stem();
      break;
  }
}

function drawSuit(ctx: CanvasRenderingContext2D, suit: Suit, x: number, y: number, size: number, colour: string, flip = false): void {
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.rotate(Math.PI);
  ctx.scale(size, size);
  suitPath(ctx, suit);
  ctx.fillStyle = colour;
  ctx.fill('nonzero');
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function paper(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  const rand = mulberry32(seed);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = `rgba(120, 100, 70, ${0.025 * rand()})`;
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
}

/**
 * Corner index block: a jumbo bold rank (~3× a standard index) over a large suit.
 * Drawn top-left; the caller rotates the canvas 180° for the bottom-right copy.
 */
/** Corner index geometry in texture pixels (1024-wide card). */
/**
 * Corner index geometry in texture pixels (1024 × 1434 card).
 * The rank is drawn tall and condensed (~38% of card height). Board cards lie flat and are seen
 * at ~28° from the seat, which squashes them vertically to ~0.47×; a tall index reads with normal
 * proportions from there and reaches ≥ 28 px at 1440p. The suit sits beside it.
 */
const INDEX = { top: 56, height: 590, centreX: 196, maxWidth: 300, suitX: 452, suitY: 160, suitPx: 200 } as const;

/** Rank glyph metrics: drawn at a reference size, then scaled to the index box. */
function rankTransform(ctx: CanvasRenderingContext2D, label: string): { sx: number; sy: number } {
  ctx.font = `bold 300px ${INDEX_FONT}`;
  const ascent = ctx.measureText('8').actualBoundingBoxAscent; // same height for every rank
  const width = ctx.measureText(label).width;
  const sy = INDEX.height / ascent;
  // Keep a sturdy stroke: widen single glyphs a little, condense "10" to fit.
  const sx = Math.min(sy * 0.62, INDEX.maxWidth / width);
  return { sx, sy };
}

function cornerIndex(ctx: CanvasRenderingContext2D, label: string, suit: Suit, colour: string): void {
  ctx.save();
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const { sx, sy } = rankTransform(ctx, label);
  ctx.translate(INDEX.centreX, INDEX.top + INDEX.height);
  ctx.scale(sx, sy);
  ctx.fillText(label, 0, 0);
  // Condensing thins the stems; a same-colour outline restores a bold, high-contrast stroke.
  ctx.strokeStyle = colour;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9 / sx;
  ctx.strokeText(label, 0, 0);
  ctx.restore();
  drawSuit(ctx, suit, INDEX.suitX, INDEX.suitY, INDEX.suitPx, colour);
}

function drawFace(card: Card, fourColour: boolean): HTMLCanvasElement {
  const w = CARD_TEX_W;
  const h = CARD_TEX_H;
  const [canvas, ctx] = makeCanvas(w, h);
  const colour = suitColour(card.suit, fourColour);
  paper(ctx, w, h, card.rank * 7 + card.suit.charCodeAt(0));

  // Fine gold frame.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  roundRect(ctx, 26, 26, w - 52, h - 52, 40);
  ctx.stroke();

  const label = RANK_LABEL[card.rank];
  cornerIndex(ctx, label, card.suit, colour);
  ctx.save();
  ctx.translate(w, h);
  ctx.rotate(Math.PI);
  cornerIndex(ctx, label, card.suit, colour);
  ctx.restore();

  const cx = w / 2;
  const cy = h / 2;
  if (card.rank === 14) {
    // Ace: gold rosette around the largest suit.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      ctx.rotate(Math.PI / 18);
      ctx.beginPath();
      ctx.ellipse(0, 0, 165, 64, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.arc(cx, cy, 135, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 6;
    ctx.stroke();
    drawSuit(ctx, card.suit, cx, cy + 4, 230, colour);
  } else if (card.rank >= 11) {
    // Court cards: a gold medallion carrying a large monogram, with a crown flourish.
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 150, 205, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 136, 191, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 230px ${INDEX_FONT}`;
    ctx.fillText(label, cx, cy - 24);
    drawSuit(ctx, card.suit, cx, cy + 120, 90, colour);
    ctx.fillStyle = GOLD;
    for (const dx of [-60, 0, 60]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * 0.8 - 18, cy - 215);
      ctx.lineTo(cx + dx * 0.8, cy - 255 - (dx === 0 ? 14 : 0));
      ctx.lineTo(cx + dx * 0.8 + 18, cy - 215);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Number cards: one large suit. The jumbo index carries the rank.
    drawSuit(ctx, card.suit, cx, cy + 20, 270, colour);
  }
  return canvas;
}

/**
 * Card back. `mode` 'colour' paints the albedo; 'pbr' paints the metal/rough map
 * (G = roughness, B = metalness) with the same geometry so the gold foil lines up.
 * Drawn in a 512-wide coordinate space and scaled up to the texture size.
 */
function drawBack(mode: 'colour' | 'pbr'): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(CARD_TEX_W, CARD_TEX_H);
  const k = CARD_TEX_W / 512;
  ctx.scale(k, k);
  const BW = 512;
  const BH = CARD_TEX_H / k;
  const pbr = mode === 'pbr';
  const paperFill = pbr ? 'rgb(0, 150, 0)' : PAPER;
  const ground = pbr ? 'rgb(0, 140, 0)' : '#4a1418';
  const foil = pbr ? 'rgb(0, 70, 255)' : '#c9a45c';
  const foilSoft = pbr ? 'rgb(0, 90, 200)' : '#a88444';

  ctx.fillStyle = paperFill;
  ctx.fillRect(0, 0, BW, BH);
  const inset = 30;
  const iw = BW - 2 * inset;
  const ih = BH - 2 * inset;
  roundRect(ctx, inset, inset, iw, ih, 16);
  ctx.fillStyle = ground;
  ctx.fill();

  // Lattice (window-screen) pattern in foil.
  ctx.save();
  roundRect(ctx, inset + 14, inset + 14, iw - 28, ih - 28, 10);
  ctx.clip();
  ctx.strokeStyle = foilSoft;
  ctx.lineWidth = 2.2;
  const cell = 36;
  for (let y = inset; y < BH; y += cell) {
    for (let x = inset; x < BW; x += cell) {
      const mx = x + cell / 2;
      const my = y + cell / 2;
      ctx.strokeRect(x + 4, y + 4, cell - 8, cell - 8);
      ctx.beginPath();
      ctx.moveTo(mx, y + 4);
      ctx.lineTo(x + cell - 4, my);
      ctx.lineTo(mx, y + cell - 4);
      ctx.lineTo(x + 4, my);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.strokeStyle = foil;
  ctx.lineWidth = 5;
  roundRect(ctx, inset + 10, inset + 10, iw - 20, ih - 20, 12);
  ctx.stroke();
  ctx.lineWidth = 2;
  roundRect(ctx, inset + 20, inset + 20, iw - 40, ih - 40, 8);
  ctx.stroke();

  const cx = BW / 2;
  const cy = BH / 2;
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 58);
  ctx.lineTo(cx + 58, cy);
  ctx.lineTo(cx, cy + 58);
  ctx.lineTo(cx - 58, cy);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = foil;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 22);
  ctx.lineTo(cx + 22, cy);
  ctx.lineTo(cx, cy + 22);
  ctx.lineTo(cx - 22, cy);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

function roundedRectShape(): THREE.Shape {
  const s = new THREE.Shape();
  const x = -W / 2;
  const y = -H / 2;
  const r = CORNER;
  s.moveTo(x + r, y);
  s.lineTo(x + W - r, y);
  s.quadraticCurveTo(x + W, y, x + W, y + r);
  s.lineTo(x + W, y + H - r);
  s.quadraticCurveTo(x + W, y + H, x + W - r, y + H);
  s.lineTo(x + r, y + H);
  s.quadraticCurveTo(x, y + H, x, y + H - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Keep at most this many unused face materials cached (each 1024×1434 texture is ~8 MB of VRAM with mips). */
const SPARE_FACES = 8;

/** Shared geometry and textures for every card on the table. */
export class CardFactory {
  private readonly faceGeo: THREE.BufferGeometry;
  private readonly backGeo: THREE.BufferGeometry;
  private readonly edgeGeo: THREE.BufferGeometry;
  readonly backMaterial: THREE.MeshPhysicalMaterial;
  private readonly edgeMats: THREE.Material[];
  private readonly faces = new Map<string, { mat: THREE.MeshPhysicalMaterial; refs: number }>();

  constructor(
    private readonly anisotropy: number,
    private fourColour = false,
  ) {
    const shape = roundedRectShape();
    const face = new THREE.ShapeGeometry(shape, 6);
    const uv = face.attributes['uv']!;
    const pos = face.attributes['position']!;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W + 0.5, pos.getY(i) / H + 0.5);
    const back = face.clone();
    back.rotateY(Math.PI); // mirror; the back pattern is symmetric
    face.translate(0, 0, T / 2);
    back.translate(0, 0, -T / 2);
    const edge = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 6 });
    edge.translate(0, 0, -T / 2);
    // Lay flat: card top points away from the player (−z), face up (+y).
    for (const g of [face, back, edge]) g.rotateX(-Math.PI / 2);
    this.faceGeo = face;
    this.backGeo = back;
    this.edgeGeo = edge;

    const pbr = canvasTexture(drawBack('pbr'), { srgb: false, anisotropy });
    this.backMaterial = new THREE.MeshPhysicalMaterial({
      map: canvasTexture(drawBack('colour'), { anisotropy }),
      metalnessMap: pbr,
      roughnessMap: pbr,
      metalness: 1,
      roughness: 1,
      clearcoat: 0.4,
      clearcoatRoughness: 0.3,
      // Pull cards toward the camera in depth so they never fight the felt or each other's edges.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    this.edgeMats = [hidden, new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.7 })];
  }

  setFourColour(fourColour: boolean): void {
    if (fourColour === this.fourColour) return;
    this.fourColour = fourColour;
    for (const [key, entry] of this.faces) {
      entry.mat.map?.dispose();
      entry.mat.map = canvasTexture(drawFace(parseCard(key), fourColour), { anisotropy: this.anisotropy });
      entry.mat.needsUpdate = true;
    }
  }

  /** Face material for a card; pair every acquire with a release. */
  acquireFace(card: Card): THREE.MeshPhysicalMaterial {
    const key = cardToString(card);
    let entry = this.faces.get(key);
    if (!entry) {
      entry = {
        mat: new THREE.MeshPhysicalMaterial({
          map: canvasTexture(drawFace(card, this.fourColour), { anisotropy: this.anisotropy }),
          roughness: 0.62,
          // Matte, low-sheen face: specular from the pendant and room otherwise lifts the black ink
          // to brown at the seat angle. Verified on 1440p seat captures.
          specularIntensity: 0.15,
          envMapIntensity: 0.3,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        }),
        refs: 0,
      };
      this.faces.set(key, entry);
    }
    entry.refs++;
    return entry.mat;
  }

  releaseFace(card: Card): void {
    const entry = this.faces.get(cardToString(card));
    if (entry) entry.refs = Math.max(0, entry.refs - 1);
    const unused = [...this.faces].filter(([, e]) => e.refs === 0);
    for (const [key, e] of unused.slice(0, Math.max(0, unused.length - SPARE_FACES))) {
      e.mat.map?.dispose();
      e.mat.dispose();
      this.faces.delete(key);
    }
  }

  create(card: Card | null, faceUp = true): CardMesh {
    return new CardMesh(this, this.faceGeo, this.backGeo, this.edgeGeo, this.edgeMats, card, faceUp);
  }
}

export class CardMesh extends THREE.Group {
  private readonly face: THREE.Mesh;
  private card: Card | null = null;

  constructor(
    private readonly factory: CardFactory,
    faceGeo: THREE.BufferGeometry,
    backGeo: THREE.BufferGeometry,
    edgeGeo: THREE.BufferGeometry,
    edgeMats: THREE.Material[],
    card: Card | null,
    faceUp: boolean,
  ) {
    super();
    this.face = new THREE.Mesh(faceGeo, factory.backMaterial);
    const back = new THREE.Mesh(backGeo, factory.backMaterial);
    const edge = new THREE.Mesh(edgeGeo, edgeMats);
    for (const m of [this.face, back, edge]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.add(m);
    }
    this.setCard(card);
    this.setFaceUp(faceUp);
  }

  /** null shows the back on both sides (a card the player hasn't seen). */
  setCard(card: Card | null): void {
    if (this.card) this.factory.releaseFace(this.card);
    this.card = card;
    this.face.material = card ? this.factory.acquireFace(card) : this.factory.backMaterial;
    this.userData['card'] = card;
  }

  setFaceUp(faceUp: boolean): void {
    this.rotation.z = faceUp ? 0 : Math.PI;
  }

  /** Releases the face texture reference and removes the card; call when it leaves the table. */
  release(): void {
    if (this.card) this.factory.releaseFace(this.card);
    this.card = null;
    this.removeFromParent();
  }
}

/** Vertical extent of a corner rank glyph in texture pixels (for legibility measurements). */
export function rankGlyphBounds(): { top: number; bottom: number } {
  const [, ctx] = makeCanvas(8, 8);
  void ctx;
  return { top: INDEX.top, bottom: INDEX.top + INDEX.height };
}
