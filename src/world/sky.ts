import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.45, 0.75, 0.5).normalize();
export const HORIZON = new THREE.Color('#cdeffc');

const DAY = {
  top: new THREE.Color('#2f8fd8'),
  sky: new THREE.Color('#d4f0ff'),
  ground: new THREE.Color('#e3c99a'),
  sun: new THREE.Color('#fff2dc'),
  cloud: new THREE.Color('#dfefff'),
  white: new THREE.Color('#ffffff'),
};
const DUSK = {
  top: new THREE.Color('#1c2a5e'),
  sky: new THREE.Color('#8f96d8'),
  ground: new THREE.Color('#8a5a44'),
  sun: new THREE.Color('#ffaa66'),
  cloud: new THREE.Color('#e89a84'),
};
/** The horizon (and fog) at dusk. */
export const DUSK_HORIZON = new THREE.Color('#f0a27a');

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

const skyFrag = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSun;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.92, 0.7) * (pow(s, 900.0) * 1.5 + pow(s, 24.0) * 0.18);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sky {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private dome: THREE.Mesh;
  private clouds: THREE.Group;
  private cloudMat: THREE.MeshStandardMaterial;

  constructor(shadowSize: number) {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1000, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color('#2f8fd8') },
          uHorizon: { value: HORIZON.clone() },
          uSun: { value: SUN_DIR.clone() },
        },
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    this.hemi = new THREE.HemisphereLight('#d4f0ff', '#e3c99a', 1.25);
    this.sun = new THREE.DirectionalLight('#fff2dc', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = this.sun.shadow.camera;
    cam.left = -32;
    cam.right = 32;
    cam.top = 32;
    cam.bottom = -32;
    cam.near = 1;
    cam.far = 140;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;

    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#dfefff', emissiveIntensity: 0.45, flatShading: true, roughness: 1, fog: false });
    this.cloudMat = cloudMat;
    const blob = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Group();
      const parts = 3 + (i % 3);
      for (let k = 0; k < parts; k++) {
        const m = new THREE.Mesh(blob, cloudMat);
        const s = 9 + ((i * 7 + k * 13) % 9);
        m.scale.set(s * 1.4, s * 0.6, s);
        m.position.set((k - parts / 2) * s * 1.3, ((k * 5) % 3) * 1.5, ((k * 3) % 4) - 2);
        c.add(m);
      }
      const a = (i / 16) * Math.PI * 2 + i * 0.37;
      const r = 260 + ((i * 53) % 240);
      c.position.set(Math.cos(a) * r, 70 + ((i * 17) % 40), Math.sin(a) * r - 60);
      c.rotation.y = a;
      this.clouds.add(c);
    }
    this.group.add(this.dome, this.hemi, this.sun, this.sun.target, this.clouds);
  }

  update(dt: number, focus: THREE.Vector3, cam: THREE.Vector3): void {
    this.dome.position.copy(cam);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, 70);
    this.sun.target.position.copy(focus);
    for (const c of this.clouds.children) {
      c.position.x += dt * 1.6;
      if (c.position.x > 520) c.position.x -= 1040;
    }
  }

  /** From day (0) to dusk (1): a deep blue sky with an orange horizon, dimmer and warmer light. */
  setDusk(k: number): void {
    const u = (this.dome.material as THREE.ShaderMaterial).uniforms;
    (u.uTop.value as THREE.Color).lerpColors(DAY.top, DUSK.top, k);
    (u.uHorizon.value as THREE.Color).lerpColors(HORIZON, DUSK_HORIZON, k);
    this.hemi.color.lerpColors(DAY.sky, DUSK.sky, k);
    this.hemi.groundColor.lerpColors(DAY.ground, DUSK.ground, k);
    this.hemi.intensity = THREE.MathUtils.lerp(1.25, 0.7, k);
    this.sun.color.lerpColors(DAY.sun, DUSK.sun, k);
    this.sun.intensity = THREE.MathUtils.lerp(2.6, 1.3, k);
    this.cloudMat.emissive.lerpColors(DAY.cloud, DUSK.cloud, k);
    this.cloudMat.color.lerpColors(DAY.white, DUSK.cloud, k);
  }
}

