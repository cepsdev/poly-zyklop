import * as THREE from 'three';
import { DEPTH_BOUNDS, DEPTH_RANGE } from './terrain';

/** Same wave formula as the shader – used to let floating things bob along. */
export function waveHeight(x: number, z: number, t: number): number {
  return 0.12 * Math.sin(x * 0.32 + t * 1.1) + 0.09 * Math.sin(z * 0.41 - t * 0.85) + 0.05 * Math.sin((x + z) * 0.7 + t * 1.6);
}

const vertex = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform vec3 uCam;
varying vec3 vWorld;
#include <fog_pars_vertex>
float wave(vec2 p, float t) {
  return 0.12 * sin(p.x * 0.32 + t * 1.1) + 0.09 * sin(p.y * 0.41 - t * 0.85) + 0.05 * sin((p.x + p.y) * 0.7 + t * 1.6);
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float fade = 1.0 - smoothstep(110.0, 185.0, distance(wp.xz, uCam.xz));
  wp.y += wave(wp.xz, uTime) * uAmp * fade;
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform sampler2D uDepth;
uniform vec4 uBounds;
uniform vec2 uRange;
uniform vec3 uSun;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uShallow;
uniform vec3 uFoam;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  vec2 uv = (vWorld.xz - uBounds.xy) / uBounds.zw;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float ground = mix(uRange.x + 2.0, texture2D(uDepth, clamp(uv, 0.0, 1.0)).r * (uRange.y - uRange.x) + uRange.x, inside);
  float depth = max(0.0, vWorld.y - ground);
  vec3 col = mix(uShallow, uMid, smoothstep(0.2, 2.6, depth));
  col = mix(col, uDeep, smoothstep(2.6, 6.5, depth));
  // foam bands along the shore
  float band = 1.0 - smoothstep(0.05, 0.75, depth);
  float ripple = 0.5 + 0.5 * sin(depth * 14.0 - uTime * 2.2 + sin(vWorld.x * 0.4) * 1.5 + vWorld.z * 0.15);
  float foam = clamp(band * smoothstep(0.35, 0.75, ripple) + smoothstep(0.32, 0.0, depth), 0.0, 1.0);
  col = mix(col, uFoam, foam * 0.85);
  float diff = clamp(dot(n, uSun), 0.0, 1.0);
  col *= 0.72 + 0.38 * diff;
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 h = normalize(uSun + v);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, h), 0.0), 90.0) * 0.55;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class Ocean {
  readonly group = new THREE.Group();
  private near: THREE.Mesh;
  private far: THREE.Mesh;
  private uniforms: Record<string, THREE.IUniform>;

  constructor(depthTex: THREE.Texture, sunDir: THREE.Vector3, segments = 160) {
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uAmp: { value: 1 },
      uCam: { value: new THREE.Vector3() },
      uDepth: { value: depthTex },
      uBounds: { value: new THREE.Vector4(DEPTH_BOUNDS.minX, DEPTH_BOUNDS.minZ, DEPTH_BOUNDS.size, DEPTH_BOUNDS.size) },
      uRange: { value: new THREE.Vector2(DEPTH_RANGE.min, DEPTH_RANGE.max) },
      uSun: { value: sunDir.clone().normalize() },
      uDeep: { value: new THREE.Color('#0b5f86') },
      uMid: { value: new THREE.Color('#1597a8') },
      uShallow: { value: new THREE.Color('#5fdccb') },
      uFoam: { value: new THREE.Color('#f4fbff') },
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, fog: true });
    const nearGeo = new THREE.PlaneGeometry(400, 400, segments, segments).rotateX(-Math.PI / 2);
    this.near = new THREE.Mesh(nearGeo, mat);
    this.near.receiveShadow = false;
    this.near.frustumCulled = false;

    // Flat far plane slightly below the wave troughs so it never shows through the near plane.
    const farGeo = new THREE.PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2);
    this.far = new THREE.Mesh(farGeo, mat);
    this.far.position.y = -0.4;
    this.far.frustumCulled = false;
    this.far.renderOrder = -1;
    this.near.name = 'ocean';
    this.group.add(this.far, this.near);
  }

  update(time: number, cam: THREE.Vector3): void {
    this.uniforms.uTime.value = time;
    (this.uniforms.uCam.value as THREE.Vector3).copy(cam);
    const step = 400 / 160;
    this.near.position.set(Math.round(cam.x / step) * step, 0, Math.round(cam.z / step) * step);
    this.far.position.x = cam.x;
    this.far.position.z = cam.z;
  }

  /** From day (0) to dusk (1): deeper, darker water. */
  setDusk(k: number): void {
    for (const [name, day, dusk] of WATER) (this.uniforms[name].value as THREE.Color).lerpColors(day, dusk, k);
  }
}

/** The water's colours by day and at dusk. */
const WATER: [string, THREE.Color, THREE.Color][] = [
  ['uDeep', new THREE.Color('#0b5f86'), new THREE.Color('#0d2c52')],
  ['uMid', new THREE.Color('#1597a8'), new THREE.Color('#1f4e72')],
  ['uShallow', new THREE.Color('#5fdccb'), new THREE.Color('#4f8890')],
  ['uFoam', new THREE.Color('#f4fbff'), new THREE.Color('#f3c9b0')],
];
