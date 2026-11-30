// Dealer's side of the table: the discard holder (the shuffler lives in shuffler.ts).
import * as THREE from 'three';
import { CARD_HEIGHT, CARD_WIDTH, DISCARD, FELT_Y } from './layout';
import { materials } from './materials';

export interface DealerStation {
  readonly group: THREE.Group;
  /** World point where used cards are dropped. */
  readonly discardPoint: THREE.Vector3;
}

export function buildDealerStation(): DealerStation {
  const mats = materials();
  const group = new THREE.Group();
  group.name = 'dealer-station';

  // Discard holder on the dealer's left: a low acrylic-and-brass box.
  const holder = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.9, roughness: 0.08, thickness: 0.004, ior: 1.49, transparent: true, opacity: 0.6 });
  const hw = CARD_WIDTH * 1.32 + 0.012;
  const hd = CARD_HEIGHT * 1.32 + 0.012;
  for (const [x, z, sx, sz] of [
    [0, hd / 2, hw, 0.003],
    [0, -hd / 2, hw, 0.003],
    [hw / 2, 0, 0.003, hd],
    [-hw / 2, 0, 0.003, hd],
  ] as const) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.04, sz), glass);
    wall.position.set(x, 0.02, z);
    holder.add(wall);
  }
  const base = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.006, 0.004, hd + 0.006), mats.brass);
  base.position.y = 0.002;
  base.receiveShadow = true;
  holder.add(base);
  holder.position.set(DISCARD.x, FELT_Y, DISCARD.z);
  holder.rotation.y = 0.35;
  group.add(holder);

  return { group, discardPoint: new THREE.Vector3(DISCARD.x, FELT_Y + 0.006, DISCARD.z) };
}
