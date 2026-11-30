// Procedural canvas textures shared by the scene. Everything here is generated in code (no files).
import * as THREE from 'three';

export function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [canvas, ctx];
}

/** Deterministic PRNG so procedural textures look the same every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** GPU limits read from the renderer once at start-up. */
export interface GpuLimits {
  readonly maxAnisotropy: number;
  readonly maxTextureSize: number;
}

export interface TextureOptions {
  readonly srgb?: boolean;
  readonly repeat?: readonly [number, number];
  readonly anisotropy?: number;
}

export function canvasTexture(canvas: HTMLCanvasElement, opts: TextureOptions = {}): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.anisotropy = opts.anisotropy ?? 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Tileable height field from summed value noise at a few octaves, returned as 0..1 floats.
 * `fibre` stretches the noise along one axis for a woven/brushed look.
 */
export function tileableNoise(size: number, seed: number, octaves = 4, fibre = 1): Float32Array {
  const rand = mulberry32(seed);
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = 4 << o;
    const grid = new Float32Array(cells * cells).map(() => rand());
    const at = (x: number, y: number) => grid[((y % cells) + cells) % cells * cells + (((x % cells) + cells) % cells)]!;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = ((x / size) * cells) / fibre;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        out[y * size + x]! += (top + (bottom - top) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

/** Tangent-space normal map (tileable) from a height field. */
export function normalMapFromHeight(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const h = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Greyscale canvas from a height field, remapped to [lo, hi]. */
export function greyFromHeight(height: Float32Array, size: number, lo: number, hi: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < height.length; i++) {
    const v = (lo + (hi - lo) * height[i]!) * 255;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Fine woven felt: high-frequency cross-hatched fibres. */
export function feltNormalCanvas(size = 512): HTMLCanvasElement {
  const a = tileableNoise(size, 11, 5, 1);
  const b = tileableNoise(size, 12, 3, 3);
  const mixed = a.map((v, i) => v * 0.75 + b[i]! * 0.25);
  return normalMapFromHeight(mixed, size, 2.2);
}

/** Pebbled leather grain: cell-ish bumps from noise. */
export function leatherNormalCanvas(size = 512): HTMLCanvasElement {
  const n = tileableNoise(size, 21, 5, 1);
  const pebbled = n.map((v) => {
    const s = Math.sin(v * 38);
    return 0.5 + 0.5 * s * s * s;
  });
  return normalMapFromHeight(pebbled, size, 1.6);
}

/** Directional brushed-metal normals. */
export function brushedNormalCanvas(size = 256): HTMLCanvasElement {
  return normalMapFromHeight(tileableNoise(size, 31, 4, 16), size, 1.2);
}
