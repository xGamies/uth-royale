// Hero spotlight, warm fill, cool rim, the pendant lamp over the table and its haze cone.
import * as THREE from 'three';
import { FELT_Y, PENDANT } from './layout';
import { materials } from './materials';
import type { QualityPreset } from './quality';

const HAZE_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vHeight;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vHeight = uv.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const HAZE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vHeight;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vPosW);
    float facing = abs(dot(normalize(vNormalW), viewDir));
    float body = pow(facing, 2.5);               // dense in the middle, fades at the silhouette
    float fall = smoothstep(0.3, 0.65, vHeight) * smoothstep(1.0, 0.8, vHeight) * vHeight; // none at felt level: keeps card blacks black
    float drift = 0.85 + 0.15 * sin(vPosW.y * 9.0 + uTime * 0.4 + vPosW.x * 5.0);
    gl_FragColor = vec4(uColor * uIntensity * body * fall * drift, 1.0);
  }
`;

export class Lighting {
  readonly group = new THREE.Group();
  readonly hero: THREE.SpotLight;
  private readonly haze: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  private readonly ambientLights: THREE.Light[] = [];
  private dim = 1;
  private readonly rim: THREE.DirectionalLight;

  constructor(quality: QualityPreset) {
    this.group.name = 'lighting';
    const mats = materials();

    // Hero: warm key from the pendant straight down onto the felt.
    this.hero = new THREE.SpotLight(0xffd3a0, 8, 5, 0.74, 0.8, 2);
    this.hero.position.set(PENDANT.x, PENDANT.y - 0.1, PENDANT.z);
    this.hero.target.position.set(0, FELT_Y, 0.08);
    this.hero.castShadow = true;
    this.hero.shadow.camera.near = 0.3;
    this.hero.shadow.camera.far = 3;
    this.hero.shadow.bias = -0.00008;
    this.hero.shadow.normalBias = 0.012;
    this.group.add(this.hero, this.hero.target);

    // Warm fill so the shadows never go black, and a cool teal rim from the far side of the room.
    const hemi = new THREE.HemisphereLight(0x6b4a30, 0x0a0705, 0.12);
    const fill = new THREE.PointLight(0xffc48a, 0.35, 6, 2);
    fill.position.set(-0.6, 1.7, 1.7);
    const rim = new THREE.DirectionalLight(0x58b8c4, 0.35);
    this.rim = rim;
    rim.position.set(0.8, 2.6, -4.5);
    rim.target.position.set(0, FELT_Y, 0);
    this.group.add(hemi, fill, rim, rim.target);
    this.ambientLights.push(hemi, fill, rim);
    for (const l of this.ambientLights) l.userData['base'] = l.intensity;

    // Pendant: brass dome with a glowing diffuser.
    const pendant = new THREE.Group();
    const shadePts = [
      new THREE.Vector2(0.0, 0.16),
      new THREE.Vector2(0.05, 0.155),
      new THREE.Vector2(0.14, 0.1),
      new THREE.Vector2(0.24, 0.02),
      new THREE.Vector2(0.255, 0.0),
    ];
    const shade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, quality.roundSegments), mats.brass);
    shade.material = mats.brass.clone();
    (shade.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
    const diffuser = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, quality.roundSegments),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2b0).multiplyScalar(6) }),
    );
    diffuser.rotation.x = Math.PI / 2;
    diffuser.position.y = 0.012;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    cord.position.y = 0.96;
    pendant.add(shade, diffuser, cord);
    pendant.position.set(PENDANT.x, PENDANT.y, PENDANT.z);
    this.group.add(pendant);

    // Haze: a cheap additive cone under the lamp.
    const height = PENDANT.y - FELT_Y;
    const coneGeo = new THREE.ConeGeometry(1.05, height, 48, 1, true);
    coneGeo.translate(0, -height / 2, 0);
    this.haze = new THREE.Mesh(
      coneGeo,
      new THREE.ShaderMaterial({
        vertexShader: HAZE_VERTEX,
        fragmentShader: HAZE_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0xffcf96) },
          uIntensity: { value: 0.035 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.haze.position.set(PENDANT.x, PENDANT.y - 0.01, PENDANT.z);
    this.haze.renderOrder = 10;
    this.haze.name = 'haze';
    this.group.add(this.haze);

    this.applyQuality(quality);
  }

  applyQuality(q: QualityPreset): void {
    const shadow = this.hero.shadow;
    if (shadow.mapSize.width !== q.shadowMapSize) {
      shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.radius = q.shadowRadius;
    shadow.blurSamples = q.shadowType === 'vsm' ? 16 : 8;
    this.haze.visible = q.haze;
  }

  /** 0..1 ambient dimming for tension beats (turn/river). */
  setAmbientDim(level: number): void {
    this.dim = level;
    for (const l of this.ambientLights) l.intensity = (l.userData['base'] as number) * this.dim;
  }

  /** Vermilion rim for wins; false restores the cool teal. */
  setRimWin(on: boolean): void {
    this.rim.color.set(on ? 0xc8102e : 0x58b8c4);
    this.rim.intensity = (this.rim.userData['base'] as number) * (on ? 2.2 : 1) * this.dim;
  }

  update(time: number): void {
    this.haze.material.uniforms['uTime']!.value = time;
  }
}
