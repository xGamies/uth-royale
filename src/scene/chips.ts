// Clay-style chips with edge inserts and an embossed inlay, drawn with InstancedMesh.
import * as THREE from 'three';
import { CHIP_HEIGHT as CH, CHIP_RADIUS as CR, CHIP_TRAY, FELT_Y, type Spot } from './layout';
import { canvasTexture, makeCanvas, mulberry32 } from './textures';

export const DENOMINATIONS = [1000, 500, 100, 25, 5, 1] as const;
export type Denomination = (typeof DENOMINATIONS)[number];

interface ChipStyle {
  readonly base: string;
  readonly insert: string;
  readonly inlay: string;
  readonly ink: string;
}

/** Colours by value: 1 white, 5 red, 25 green, 100 black, 500 purple, 1000 gold. */
const STYLES: Record<Denomination, ChipStyle> = {
  1: { base: '#e9e3d6', insert: '#2b4f8e', inlay: '#f7f2e6', ink: '#2b4f8e' },
  5: { base: '#a51d26', insert: '#f3ede0', inlay: '#f7f2e6', ink: '#a51d26' },
  25: { base: '#1d6b42', insert: '#f3ede0', inlay: '#f7f2e6', ink: '#1d6b42' },
  100: { base: '#151515', insert: '#f3ede0', inlay: '#f7f2e6', ink: '#151515' },
  500: { base: '#5a2a85', insert: '#f2d58a', inlay: '#f7f2e6', ink: '#5a2a85' },
  1000: { base: '#c9a45c', insert: '#3a1d10', inlay: '#fbf3dc', ink: '#5a3a12' },
};

const INSERTS = 6;

/** Side band: base colour with six rectangular inserts, slightly mottled like clay. */
function sideCanvas(style: ChipStyle, seed: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(512, 32);
  ctx.fillStyle = style.base;
  ctx.fillRect(0, 0, 512, 32);
  ctx.fillStyle = style.insert;
  for (let i = 0; i < INSERTS; i++) {
    const x = (i / INSERTS) * 512 + 512 / INSERTS / 2 - 20;
    ctx.fillRect(x, 0, 40, 32);
  }
  mottle(ctx, 512, 32, seed);
  return c;
}

/** Face: edge inserts continue as wedges, an inlay disc carries the value. */
function faceCanvas(style: ChipStyle, value: Denomination, seed: number): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const m = S / 2;
  ctx.fillStyle = style.base;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = style.insert;
  for (let i = 0; i < INSERTS; i++) {
    const a = ((i + 0.5) / INSERTS) * Math.PI * 2;
    const half = 0.17;
    ctx.beginPath();
    ctx.arc(m, m, m, a - half, a + half);
    ctx.arc(m, m, m * 0.8, a + half * 0.8, a - half * 0.8, true);
    ctx.closePath();
    ctx.fill();
  }
  // Inlay.
  ctx.fillStyle = style.inlay;
  ctx.beginPath();
  ctx.arc(m, m, m * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(m, m, m * 0.54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = style.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = String(value);
  ctx.font = `700 ${label.length > 3 ? 40 : label.length > 2 ? 48 : 60}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(label, m, m + 3);
  mottle(ctx, S, S, seed);
  return c;
}

/** Bump map: inlay recessed, ring raised, slight clay noise. */
function faceBumpCanvas(seed: number): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const m = S / 2;
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#c8c8c8';
  ctx.beginPath();
  ctx.arc(m, m, m * 0.66, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6a6a6a';
  ctx.beginPath();
  ctx.arc(m, m, m * 0.6, 0, Math.PI * 2);
  ctx.fill();
  const rand = mulberry32(seed);
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? 255 : 0},${rand() > 0.5 ? 255 : 0},128,0.05)`;
    ctx.fillRect(rand() * S, rand() * S, 2, 2);
  }
  return c;
}

function mottle(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  const rand = mulberry32(seed);
  for (let i = 0; i < (w * h) / 40; i++) {
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${0.05 * rand()})` : `rgba(0,0,0,${0.07 * rand()})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand(), 1 + rand());
  }
}

/** Greedy breakdown of an amount into chips, largest first. Fractions below 1 are dropped. */
export function breakdown(amount: number): Denomination[] {
  const chips: Denomination[] = [];
  let left = Math.floor(amount);
  for (const d of DENOMINATIONS) {
    while (left >= d) {
      chips.push(d);
      left -= d;
    }
  }
  return chips;
}

const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpMatrix = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

interface PlacedChip {
  readonly d: Denomination;
  /** Transform relative to the stack anchor (or world, for tray chips). */
  readonly m: THREE.Matrix4;
}

/** A stack of chips that animations can move as one (tween `anchor.position`). */
export class ChipStack {
  readonly anchor = new THREE.Object3D();
  constructor(
    readonly amount: number,
    readonly chips: readonly PlacedChip[],
  ) {}

  /** Height of the stack in metres. */
  get height(): number {
    return this.chips.length * CH;
  }
}

/** All chips in the scene: one InstancedMesh per denomination, rebuilt from stacks each frame. */
export class ChipSystem {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<Denomination, THREE.InstancedMesh>();
  private readonly rand = mulberry32(2024);
  private readonly stacks = new Set<ChipStack>();
  private tray: PlacedChip[] = [];

  constructor(segments: number, anisotropy: number, private readonly capacity = 600) {
    this.group.name = 'chips';
    const geo = new THREE.CylinderGeometry(CR, CR, CH, segments, 1);
    DENOMINATIONS.forEach((d, i) => {
      const style = STYLES[d];
      const side = new THREE.MeshPhysicalMaterial({
        map: canvasTexture(sideCanvas(style, 10 + i), { anisotropy }),
        roughness: 0.62,
        sheen: 0.3,
        sheenRoughness: 0.6,
        sheenColor: new THREE.Color(0xffffff),
        metalness: d === 1000 ? 0.35 : 0,
      });
      const face = new THREE.MeshPhysicalMaterial({
        map: canvasTexture(faceCanvas(style, d, 20 + i), { anisotropy }),
        bumpMap: canvasTexture(faceBumpCanvas(30 + i), { srgb: false, anisotropy }),
        bumpScale: 1.2,
        roughness: 0.58,
        metalness: d === 1000 ? 0.35 : 0,
        clearcoat: 0.1,
      });
      const mesh = new THREE.InstancedMesh(geo, [side, face, face], capacity);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = `chips-${d}`;
      this.meshes.set(d, mesh);
      this.group.add(mesh);
    });
  }

  /** A stack at `spot`, largest value at the bottom, leaning and wandering very slightly. */
  createStack(spot: Spot, amount: number): ChipStack {
    const chips: PlacedChip[] = [];
    const leanX = (this.rand() - 0.5) * 0.02;
    const leanZ = (this.rand() - 0.5) * 0.02;
    let dx = 0;
    let dz = 0;
    breakdown(amount).forEach((d, i) => {
      dx += (this.rand() - 0.5) * 0.0011;
      dz += (this.rand() - 0.5) * 0.0011;
      // A hair of air between chips so neighbouring faces never share a plane.
      tmpPos.set(dx + leanX * i * CH * 8, CH / 2 + i * (CH + 0.00005), dz + leanZ * i * CH * 8);
      tmpEuler.set(leanZ, this.rand() * Math.PI * 2, -leanX);
      chips.push({ d, m: new THREE.Matrix4().compose(tmpPos, tmpQuat.setFromEuler(tmpEuler), ONE) });
    });
    const stack = new ChipStack(amount, chips);
    stack.anchor.position.set(spot.x, FELT_Y, spot.z);
    this.stacks.add(stack);
    return stack;
  }

  /** Several stacks side by side, one column per denomination (≤ 20 chips each), for a bankroll. */
  createBankroll(spot: Spot, amount: number): ChipStack[] {
    const byValue = new Map<Denomination, number>();
    for (const d of breakdown(amount)) byValue.set(d, (byValue.get(d) ?? 0) + 1);
    const out: ChipStack[] = [];
    let column = 0;
    for (const [d, n] of byValue) {
      for (let remaining = n; remaining > 0; remaining -= 20) {
        const x = spot.x - column * (CR * 2 + 0.003);
        out.push(this.createStack({ x, z: spot.z + (column % 2) * 0.004 }, d * Math.min(20, remaining)));
        column++;
      }
    }
    return out;
  }

  removeStack(stack: ChipStack): void {
    this.stacks.delete(stack);
  }

  /** Dealer's tray: chips lying on edge in front-to-back grooves (static). */
  fillTray(): void {
    const grooves: Denomination[] = [1000, 500, 100, 100, 25, 25, 5, 5, 1, 1];
    const pitch = CHIP_TRAY.width / (grooves.length + 0.5);
    this.tray = [];
    grooves.forEach((d, g) => {
      const x = CHIP_TRAY.x - CHIP_TRAY.width / 2 + pitch * (g + 0.75);
      const n = 18 + Math.floor(this.rand() * 6);
      for (let i = 0; i < n; i++) {
        tmpPos.set(x, FELT_Y + 0.006 + CR, CHIP_TRAY.z - CHIP_TRAY.depth / 2 + 0.012 + i * CH * 1.02);
        // Euler XYZ applies Z, then Y (spin about the chip's own axis), then X (lay it on edge).
        tmpEuler.set(Math.PI / 2 + (this.rand() - 0.5) * 0.04, this.rand() * Math.PI * 2, 0);
        this.tray.push({ d, m: new THREE.Matrix4().compose(tmpPos, tmpQuat.setFromEuler(tmpEuler), ONE) });
      }
    });
  }

  /** Where chips leave from and return to: just above the dealer's tray (never over the dealer's cards). */
  trayPoint(): THREE.Vector3 {
    return new THREE.Vector3(CHIP_TRAY.x, FELT_Y + 0.035, CHIP_TRAY.z);
  }

  /** Writes every chip's matrix into the instanced meshes. Cheap (a few hundred instances); runs each frame. */
  update(): void {
    for (const mesh of this.meshes.values()) mesh.count = 0;
    const put = (d: Denomination, m: THREE.Matrix4) => {
      const mesh = this.meshes.get(d)!;
      if (mesh.count >= this.capacity) return;
      mesh.setMatrixAt(mesh.count++, m);
    };
    for (const c of this.tray) put(c.d, c.m);
    for (const s of this.stacks) {
      s.anchor.updateMatrix();
      for (const c of s.chips) put(c.d, tmpMatrix.multiplyMatrices(s.anchor.matrix, c.m));
    }
    for (const mesh of this.meshes.values()) mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.stacks.clear();
  }
}
