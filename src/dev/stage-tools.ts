// Dev-only stage and camera helpers, kept out of Stage/SeatCamera so production builds don't contain them.
// They read private fields with bracket access, which TypeScript allows on purpose.
import * as THREE from 'three';
import type { SeatCamera } from '../scene/camera';
import { SEAT } from '../scene/layout';
import type { Stage } from '../scene/stage';

/** stats.js FPS meter. */
export async function installStats(stage: Stage): Promise<void> {
  const { default: Stats } = await import('three/addons/libs/stats.module.js');
  const stats = new Stats() as unknown as { dom: HTMLElement; update(): void };
  stats.dom.classList.add('dev-stats');
  stats.dom.style.cssText = 'position:fixed;left:8px;bottom:8px;top:auto;z-index:50;opacity:0.85';
  document.body.appendChild(stats.dom);
  stage.frameListeners.add(() => stats.update());
}

/** Drops any look-around offset and returns to the default seat view. */
function recenter(seat: SeatCamera): void {
  seat['target'].set(0, 0);
  seat['current'].set(0, 0);
  seat['dragging'] = null;
}

/**
 * Renders one frame from the default seat camera (look-around re-centred) and returns it as PNG.
 * The image is the full drawing buffer, i.e. CSS size × pixel ratio.
 */
export async function captureFrame(stage: Stage): Promise<Blob> {
  recenter(stage.seat);
  stage.seat.update(0, stage['elapsed']);
  stage.post.focus.copy(stage['focusGoal']);
  stage.chips.update(); // instance matrices must reflect this exact moment
  stage.post.render(0);
  return new Promise((resolve, reject) =>
    stage.renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  );
}

/** Projects a world point to drawing-buffer pixels (for cropping captures). */
export function project(stage: Stage, point: THREE.Vector3): { x: number; y: number } {
  const v = point.clone().project(stage.seat.camera);
  const canvas = stage.renderer.domElement;
  return { x: ((v.x + 1) / 2) * canvas.width, y: ((1 - v.y) / 2) * canvas.height };
}

/** Where every frame target lands in NDC with the current seat pose. */
export function frameReport(seat: SeatCamera) {
  const lim = seat['limits'](0); // true safe-area edges; ≥ 0 means fully visible
  let worst = Infinity;
  const v = new THREE.Vector3();
  for (const p of seat['targets']) {
    v.copy(p).project(seat.camera);
    worst = Math.min(worst, lim.x - Math.abs(v.x), lim.top - v.y, v.y - lim.bottom);
  }
  const base = new THREE.Vector3(SEAT.eye.x, SEAT.eye.y, SEAT.eye.z);
  return {
    ok: worst >= -1e-6,
    worst: Number(worst.toFixed(3)),
    safe: seat['safe'],
    fov: seat.camera.fov,
    pitch: seat['pitchDeg'],
    pullBack: Number(seat['eye'].distanceTo(base).toFixed(2)),
  };
}
