// Automatic card shuffler (original design, no real brand): lacquer body with a brass band, a card
// well on top, a status light bar, and a front output slot that pushes cards onto a sloped tray.
import * as THREE from 'three';
import { CARD_THICKNESS, FELT_Y, SHUFFLER } from './layout';
import { materials } from './materials';

const W = 0.17; // along local x
const D = 0.21; // along local z (front = +z, toward the table centre)
const H = 0.12;

const IDLE = new THREE.Color(0x1fa38a).multiplyScalar(1.4);
const RUN = new THREE.Color(0xffa63d).multiplyScalar(5);

export class Shuffler {
  readonly group = new THREE.Group();
  private readonly led: THREE.MeshBasicMaterial;
  private readonly power: THREE.MeshBasicMaterial;
  private readonly body = new THREE.Group();
  /** 0 = idle, 1 = running; tweened by the choreography. */
  running = 0;

  constructor(segments: number) {
    const mats = materials();
    this.group.name = 'shuffler';

    // Body: a rounded block, slightly narrower at the top.
    const shape = new THREE.Shape();
    const r = 0.018;
    shape.moveTo(-W / 2 + r, -D / 2);
    shape.lineTo(W / 2 - r, -D / 2);
    shape.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + r);
    shape.lineTo(W / 2, D / 2 - r);
    shape.quadraticCurveTo(W / 2, D / 2, W / 2 - r, D / 2);
    shape.lineTo(-W / 2 + r, D / 2);
    shape.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - r);
    shape.lineTo(-W / 2, -D / 2 + r);
    shape.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + r, -D / 2);
    const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3, curveSegments: Math.max(6, segments / 6) });
    bodyGeo.rotateX(-Math.PI / 2); // extrude upward; shape y → −z
    const shell = new THREE.Mesh(bodyGeo, mats.lacquer);
    shell.castShadow = shell.receiveShadow = true;
    this.body.add(shell);

    // Brass band and top trim.
    const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.014, 0.008, D + 0.014), mats.brass);
    band.position.y = 0.035;
    this.body.add(band);

    // Card well on top, with a short stack of backs waiting to be shuffled.
    const well = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.004, 0.11), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 }));
    well.position.set(0, H + 0.005, -0.03);
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.018, 0.092), new THREE.MeshStandardMaterial({ color: 0x4a1418, roughness: 0.6 }));
    stack.position.set(0, H + 0.012, -0.03);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.006, 0.05), mats.brass);
    lid.position.set(0, H + 0.008, 0.06);
    this.body.add(well, stack, lid);

    // Status light bar across the front-top edge, and a small power lamp.
    this.led = new THREE.MeshBasicMaterial({ color: IDLE.clone() });
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.006, 0.004), this.led);
    ledBar.position.set(0, H - 0.012, D / 2 + 0.0065);
    this.power = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3cff9a).multiplyScalar(2) });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.004, 12), this.power);
    lamp.position.set(W / 2 - 0.015, H - 0.03, D / 2 + 0.0068);
    this.body.add(ledBar, lamp);

    // Output slot near the base of the front face, and the sloped tray in front of it.
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.008, 0.004), new THREE.MeshBasicMaterial({ color: 0x020202 }));
    slot.position.set(0, 0.018, D / 2 + 0.0062);
    this.body.add(slot);
    const tray = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.11), mats.lacquer);
    plate.receiveShadow = true;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.012, 0.004), mats.brass);
    lip.position.set(0, 0.004, 0.055);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.01, 0.11), mats.brass);
      rail.position.set(side * 0.051, 0.004, 0);
      tray.add(rail);
    }
    tray.add(plate, lip);
    tray.position.set(0, 0.008, D / 2 + 0.056);
    tray.rotation.x = 0.06; // gently sloped toward the dealer
    this.body.add(tray);

    this.group.add(this.body);
    this.group.position.set(SHUFFLER.x, FELT_Y, SHUFFLER.z);
    this.group.rotation.y = SHUFFLER.yaw;
    this.group.updateMatrixWorld(true);
  }

  /** World point just inside the output slot, where a dispensed card starts. */
  slotPoint(): THREE.Vector3 {
    return this.group.localToWorld(new THREE.Vector3(0, 0.02, D / 2 - 0.02));
  }

  /** World point of the i-th card stacked in the output tray. */
  trayPoint(i: number): THREE.Vector3 {
    return this.group.localToWorld(new THREE.Vector3(0, 0.014 + i * CARD_THICKNESS * 1.6, D / 2 + 0.058));
  }

  /** Yaw of cards lying in the tray, in world space. */
  get trayYaw(): number {
    return SHUFFLER.yaw;
  }

  update(time: number): void {
    const k = this.running;
    this.led.color.copy(IDLE).lerp(RUN, k * (0.75 + 0.25 * Math.sin(time * 18)));
    // A faint motor buzz while running.
    this.body.position.set(Math.sin(time * 91) * 0.00035 * k, 0, Math.cos(time * 77) * 0.0003 * k);
  }
}
