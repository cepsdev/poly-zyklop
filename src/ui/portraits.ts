import * as THREE from 'three';
import { Poly } from '../characters/poly';
import { IP_LOOK, Parrot } from '../characters/parrot';
import { Turtle } from '../characters/turtle';
import { Egon } from '../characters/egon';
import { Oktavia } from '../characters/oktavia';
import { Minusbart } from '../characters/minusbart';
import { Pelican } from '../characters/pelican';
import { Swordfish } from '../characters/swordfish';

export type PortraitId = 'poly' | 'pi' | 'tortuga' | 'polyHat' | 'egon' | 'oktavia' | 'minusbart' | 'ip' | 'penny' | 'espadon';

/** Renders head shots of the real 3D characters into data-URL images for the dialogue box. */
export function renderPortraits(renderer: THREE.WebGLRenderer): Record<PortraitId, string> {
  const S = 320;
  const rt = new THREE.WebGLRenderTarget(S, S);
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#7aa6c2', 1.7));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(2.5, 4, 5);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
  const buf = new Uint8Array(S * S * 4);
  const big = document.createElement('canvas');
  big.width = big.height = S;
  const small = document.createElement('canvas');
  small.width = small.height = S / 2;
  const bctx = big.getContext('2d')!;
  const sctx = small.getContext('2d')!;
  const img = bctx.createImageData(S, S);
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevTarget = renderer.getRenderTarget();

  /** Frames the top `topFrac` of the figure; long-billed ones centre on `focus` (the head) instead of the bounding box. */
  const shoot = (root: THREE.Object3D, topFrac: number, yaw: number, zoom = 1, focus?: THREE.Object3D): string => {
    scene.add(root);
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const h = size.y * topFrac;
    const center = focus
      ? focus.getWorldPosition(new THREE.Vector3())
      : new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y - h * 0.52, (box.min.z + box.max.z) / 2);
    const dist = ((h * 0.62) / Math.tan(THREE.MathUtils.degToRad(15))) * zoom;
    cam.position.set(center.x + dist * 0.18, center.y + dist * 0.06, center.z + dist);
    cam.lookAt(center);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
    for (let y = 0; y < S; y++) {
      const src = (S - 1 - y) * S * 4;
      img.data.set(buf.subarray(src, src + S * 4), y * S * 4);
    }
    bctx.putImageData(img, 0, 0);
    sctx.clearRect(0, 0, S / 2, S / 2);
    sctx.drawImage(big, 0, 0, S / 2, S / 2);
    scene.remove(root);
    return small.toDataURL('image/png');
  };

  const poly = new Poly();
  poly.update(0.016, 0.3);
  const pi = new Parrot(scene);
  pi.update(0.016, 0.3);
  const tortuga = new Turtle();
  tortuga.update(0.016, 0.3);
  const egon = new Egon();
  egon.update(0.016, 0.3);
  const oktavia = new Oktavia();
  oktavia.update(0.016, 0.3);
  const minusbart = new Minusbart();
  minusbart.update(0.016, 0.3);
  const ip = new Parrot(scene, IP_LOOK);
  ip.update(0.016, 0.3);
  const penny = new Pelican();
  penny.update(0.016, 0.3);
  const espadon = new Swordfish();
  espadon.update(0.016, 0.3);

  const out: Record<PortraitId, string> = {
    poly: shoot(poly.root, 0.52, -0.25),
    polyHat: '',
    pi: shoot(pi.root, 1, -0.5, 1.05),
    tortuga: shoot(tortuga.root, 0.36, -0.2),
    egon: shoot(egon.root, 0.68, 0.05),
    oktavia: shoot(oktavia.root, 0.72, -0.25, 0.85),
    minusbart: shoot(minusbart.root, 0.3, -0.25),
    ip: shoot(ip.root, 1, 0.5, 1.05),
    penny: shoot(penny.root, 0.42, -0.3, 1.4, penny.head),
    espadon: shoot(espadon.root, 0.36, -0.35, 1, espadon.head),
  };
  poly.setHat(true);
  out.polyHat = shoot(poly.root, 0.56, -0.25);

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  rt.dispose();
  return out;
}
