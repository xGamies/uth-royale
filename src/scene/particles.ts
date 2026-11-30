// Gold particle bursts and gold-leaf confetti for big wins.
import * as THREE from 'three';
import { makeCanvas } from './textures';

function sprite(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,230,170,0.85)');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class GoldBurst {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private next = 0;
  private active = 0;

  constructor(private readonly capacity = 900) {
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.012,
        map: sprite(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.points.frustumCulled = false;
    this.points.name = 'gold-burst';
    this.points.renderOrder = 20;
  }

  /** Throws `count` sparks up from `origin`; `confetti` makes slower, longer-lived gold leaf. */
  burst(origin: THREE.Vector3, count: number, confetti = false): void {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const a = Math.random() * Math.PI * 2;
      const up = confetti ? 0.6 + Math.random() * 0.9 : 0.9 + Math.random() * 1.4;
      const out = confetti ? 0.25 + Math.random() * 0.5 : 0.3 + Math.random() * 0.9;
      this.pos.set([origin.x, origin.y, origin.z], i * 3);
      this.vel.set([Math.cos(a) * out, up, Math.sin(a) * out], i * 3);
      this.maxLife[i] = this.life[i] = confetti ? 2.6 + Math.random() * 1.4 : 1.1 + Math.random() * 0.8;
    }
    this.active = Math.min(this.capacity, this.active + count);
  }

  update(dt: number): void {
    if (this.active === 0) return;
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        continue;
      }
      alive++;
      this.life[i]! -= dt;
      const drag = Math.exp(-dt * 1.6);
      this.vel[i * 3]! *= drag;
      this.vel[i * 3 + 2]! *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1]! * drag - 2.2 * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k]! += this.vel[i * 3 + k]! * dt;
      const t = Math.max(0, this.life[i]! / this.maxLife[i]!);
      const glow = 2.2 * t; // > 1 so bloom catches it
      this.col.set([glow, glow * 0.8, glow * 0.45], i * 3);
    }
    this.active = alive;
    this.points.geometry.attributes['position']!.needsUpdate = true;
    this.points.geometry.attributes['color']!.needsUpdate = true;
  }
}
