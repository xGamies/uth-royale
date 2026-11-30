// Shared PBR materials. Created once and reused.
import * as THREE from 'three';
import { brushedNormalCanvas, canvasTexture, leatherNormalCanvas } from './textures';

export const PALETTE = {
  felt: 0x0e4d3a,
  feltShadow: 0x06261c,
  lacquer: 0x0b0b0d,
  leather: 0x4a1418,
  brass: 0xc9a45c,
  brassHighlight: 0xf2d58a,
  vermilion: 0xc8102e,
} as const;

let cache: ReturnType<typeof build> | null = null;

function build() {
  const brushed = canvasTexture(brushedNormalCanvas(256), { srgb: false, repeat: [6, 1] });
  const leatherNormal = canvasTexture(leatherNormalCanvas(512), { srgb: false, repeat: [28, 2] });

  return {
    brass: new THREE.MeshPhysicalMaterial({
      color: PALETTE.brass,
      metalness: 1,
      roughness: 0.32,
      normalMap: brushed,
      normalScale: new THREE.Vector2(0.25, 0.25),
      clearcoat: 0.2,
      clearcoatRoughness: 0.3,
    }),
    lacquer: new THREE.MeshPhysicalMaterial({
      color: PALETTE.lacquer,
      roughness: 0.32,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
    }),
    leather: new THREE.MeshPhysicalMaterial({
      color: PALETTE.leather,
      roughness: 0.58,
      normalMap: leatherNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      sheen: 0.6,
      sheenColor: new THREE.Color(0x8a3a3a),
      sheenRoughness: 0.5,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
    }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x1a0f0a, roughness: 0.55 }),
  };
}

export type Materials = ReturnType<typeof build>;

export function materials(): Materials {
  cache ??= build();
  return cache;
}
