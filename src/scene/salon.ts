// The room around the table: low-poly salon that the depth of field turns into bokeh.
import * as THREE from 'three';
import { FELT_Y } from './layout';
import { materials } from './materials';
import { canvasTexture, makeCanvas, mulberry32 } from './textures';

const emissive = (hex: number, strength: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(strength) });

function carpetCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1a0a0b';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(160, 120, 60, 0.22)';
  ctx.lineWidth = 2;
  // Interlocking key-fret border motif, repeated.
  for (const o of [16, 144]) {
    ctx.strokeRect(o, o, 96, 96);
    ctx.beginPath();
    ctx.moveTo(o + 48, o + 12);
    ctx.lineTo(o + 84, o + 48);
    ctx.lineTo(o + 48, o + 84);
    ctx.lineTo(o + 12, o + 48);
    ctx.closePath();
    ctx.stroke();
  }
  const rand = mulberry32(5);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.2 * rand()})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1, 1);
  }
  return c;
}

function panelCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 512);
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, '#1b0f0a');
  g.addColorStop(0.5, '#25150d');
  g.addColorStop(1, '#1b0f0a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  const rand = mulberry32(9);
  for (let i = 0; i < 300; i++) {
    ctx.strokeStyle = `rgba(0,0,0,${0.25 * rand()})`;
    ctx.beginPath();
    const x = rand() * 256;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 6, 170, x - 6, 340, x + 3, 512);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(201, 164, 92, 0.5)';
  ctx.fillRect(0, 0, 3, 512);
  ctx.fillRect(0, 380, 256, 3);
  return c;
}

/** Window-lattice screen with alpha cut-outs. */
function latticeCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 248, 504);
  ctx.lineWidth = 4;
  const cell = 42;
  for (let y = 10; y < 500; y += cell) {
    for (let x = 10; x < 246; x += cell) {
      ctx.strokeRect(x + 3, y + 3, cell - 6, cell - 6);
      ctx.beginPath();
      ctx.moveTo(x + cell / 2, y + 3);
      ctx.lineTo(x + cell / 2, y + cell - 3);
      ctx.moveTo(x + 3, y + cell / 2);
      ctx.lineTo(x + cell - 3, y + cell / 2);
      ctx.stroke();
    }
  }
  return c;
}

function otherTable(x: number, z: number, rotY: number, segs: number): THREE.Group {
  const mats = materials();
  const g = new THREE.Group();
  const felt = new THREE.Mesh(new THREE.CircleGeometry(1.1, segs, Math.PI, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0e4d3a, emissive: 0x0b3a2b, emissiveIntensity: 0.9, roughness: 0.9 }));
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = FELT_Y;
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.06, 8, segs, Math.PI), mats.leather);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = FELT_Y + 0.02;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, FELT_Y, 12), mats.lacquer);
  base.position.y = FELT_Y / 2;
  // Its own pendant: shade silhouette + bright diffuser for bokeh.
  const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 16, 1, true), mats.brass);
  lamp.position.set(0, 2.1, 0);
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), emissive(0xffd29a, 5));
  bulb.rotation.x = Math.PI / 2;
  bulb.position.set(0, 2.03, 0);
  // A soft pool of light on its felt.
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.75, segs), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, FELT_Y + 0.002, 0.3);
  g.add(felt, rail, base, lamp, bulb, pool);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

function lantern(): THREE.Group {
  const mats = materials();
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    pts.push(new THREE.Vector2(Math.sin(a) * 0.26 + 0.03, -Math.cos(a) * 0.3));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), emissive(0xc8102e, 3.2));
  const capGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.05, 16);
  const top = new THREE.Mesh(capGeo, mats.brass);
  top.position.y = 0.31;
  const bottom = new THREE.Mesh(capGeo, mats.brass);
  bottom.position.y = -0.31;
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), emissive(0xc8102e, 1.2));
  tassel.position.y = -0.46;
  tassel.rotation.x = Math.PI;
  const glow = new THREE.PointLight(0xff3040, 0.6, 3.5, 2);
  g.add(body, top, bottom, tassel, glow);
  return g;
}

export function buildSalon(segs: number): THREE.Group {
  const room = new THREE.Group();
  room.name = 'salon';
  const mats = materials();

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(12, 48),
    new THREE.MeshStandardMaterial({ map: canvasTexture(carpetCanvas(), { repeat: [14, 14] }), roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  room.add(floor);

  const walls = new THREE.Mesh(
    new THREE.CylinderGeometry(9, 9, 4.2, 64, 1, true),
    new THREE.MeshStandardMaterial({ map: canvasTexture(panelCanvas(), { repeat: [28, 1] }), roughness: 0.6, side: THREE.BackSide }),
  );
  walls.position.y = 2.1;
  room.add(walls);

  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshStandardMaterial({ color: 0x0a0605, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.6;
  room.add(ceiling);

  // Lattice screens with a warm glow behind them.
  const lattice = canvasTexture(latticeCanvas(), { srgb: false });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x2a0c0c, roughness: 0.4, alphaMap: lattice, alphaTest: 0.5, side: THREE.DoubleSide });
  const rand = mulberry32(3);
  for (const [angle, radius] of [[-0.55, 6.2], [-0.25, 6.8], [0.12, 6.5], [0.45, 6.0], [0.95, 5.5], [-1.0, 5.6]] as const) {
    const a = Math.PI + angle; // behind the dealer (−z)
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    for (let p = -1; p <= 1; p++) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 2.3), screenMat);
      const off = p * 0.62;
      panel.position.set(x + Math.cos(a) * off, 1.25, z - Math.sin(a) * off);
      panel.lookAt(0, 1.25, 0);
      panel.rotateY(p * 0.12); // folding-screen zigzag
      room.add(panel);
    }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.1), emissive(0xff9a50, 0.18 + rand() * 0.22));
    glow.position.set(Math.sin(a) * (radius + 0.25), 1.25, Math.cos(a) * (radius + 0.25));
    glow.lookAt(0, 1.25, 0);
    room.add(glow);
  }

  // Other tables, each under its own pendant.
  for (const [x, z, r] of [[-3.6, -3.8, 0.5], [3.4, -4.6, -0.4], [-0.4, -6.4, 0.05], [5.2, -1.6, -1.1], [-5.4, -1.0, 1.2]] as const) {
    room.add(otherTable(x, z, r, segs));
  }

  // Extra warm pendants hanging in the distance for bokeh.
  const bulbGeo = new THREE.SphereGeometry(0.07, 12, 8);
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (rand() - 0.5) * 2.4;
    const r = 3 + rand() * 5;
    const bulb = new THREE.Mesh(bulbGeo, emissive(0xffc98a, 3 + rand() * 5));
    bulb.position.set(Math.sin(a) * r, 2.2 + rand() * 0.9, Math.cos(a) * r);
    room.add(bulb);
  }

  const red = lantern();
  red.position.set(-2.4, 2.35, -3.4);
  room.add(red);
  const red2 = lantern();
  red2.scale.setScalar(0.8);
  red2.position.set(2.9, 2.5, -6.2);
  room.add(red2);

  // A lacquer credenza and a column to break up the walls.
  const credenza = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.5), mats.lacquer);
  credenza.position.set(1.6, 0.425, -7.6);
  room.add(credenza);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 3.6, 24), mats.lacquer);
  column.position.set(-3.1, 1.8, -6.2);
  room.add(column);

  return room;
}
