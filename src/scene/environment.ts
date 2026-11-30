// Image-based lighting for reflections: Poly Haven "Wooden Lounge" (CC0, see ASSETS.md), 2k on Ultra and
// 1k otherwise. If the file can't be loaded, a warm procedural "room" is prefiltered with PMREM instead.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/** HDRI per resolution tier. */
export function hdriPathFor(highRes: boolean): string {
  return highRes ? 'hdri/wooden_lounge_2k.hdr' : 'hdri/wooden_lounge_1k.hdr';
}

function proceduralRoom(): THREE.Scene {
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 10), new THREE.MeshBasicMaterial({ color: 0x140c08, side: THREE.BackSide }));
  box.position.y = 2;
  scene.add(box);
  const panel = (hex: number, strength: number, w: number, h: number, pos: [number, number, number], lookAt: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(strength), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...lookAt);
    scene.add(m);
  };
  // Warm pendant overhead, warm lamps around the walls, a cool teal window behind the dealer, a red lantern.
  panel(0xffd7a8, 12, 1.2, 1.2, [0, 3.2, 0], [0, 0, 0]);
  for (const [x, z] of [[-4, -3], [4, -3], [-4, 3], [4, 3]] as const) panel(0xffb070, 3, 1, 1.6, [x, 2, z], [0, 1, 0]);
  panel(0x3a9aa8, 2.2, 4, 1.4, [0, 2, -4.9], [0, 1.5, 0]);
  panel(0xc8102e, 3, 0.6, 0.8, [-3, 2.3, -3], [0, 1, 0]);
  panel(0x2a1a12, 1, 10, 10, [0, -0.9, 0], [0, 1, 0]);
  return scene;
}

async function hdrAvailable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    // Dev servers answer missing files with index.html, so check the type too.
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

export async function createEnvironment(renderer: THREE.WebGLRenderer, highRes = false): Promise<THREE.Texture> {
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const url = import.meta.env.BASE_URL + hdriPathFor(highRes);
    if (await hdrAvailable(url)) {
      const hdr = await new HDRLoader().loadAsync(url);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const env = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
      return env;
    }
  } catch (err) {
    console.warn('HDRI failed to load, using the procedural environment', err);
  }
  const room = proceduralRoom();
  const env = pmrem.fromScene(room, 0.03).texture;
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return env;
}
