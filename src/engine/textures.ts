import * as THREE from 'three';

export interface TextTexOpts {
  width?: number;
  height?: number;
  font?: string;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  bg?: string | null;
}

/** Text drawn into a canvas texture (numbers on planks, signs, stones). */
export function textTexture(text: string, o: TextTexOpts = {}): THREE.CanvasTexture {
  const { width = 256, height = 128, font = 'bold 84px Nunito, sans-serif', color = '#fff', stroke, strokeWidth = 8, bg = null } = o;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, width / 2, height / 2 + 4);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2, height / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A flat label lying on (or standing on) a surface. */
export function textPlane(text: string, w: number, h: number, o: TextTexOpts = {}): THREE.Mesh {
  const tex = textTexture(text, { width: Math.round(256 * (w / h) * 0.5) * 2 || 256, height: 128, ...o });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.renderOrder = 2;
  return mesh;
}

/** Billboard sprite with text (always faces the camera). */
export function textSprite(text: string, scale: number, o: TextTexOpts = {}): THREE.Sprite {
  const tex = textTexture(text, o);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const s = new THREE.Sprite(mat);
  const aspect = (o.width ?? 256) / (o.height ?? 128);
  s.scale.set(scale * aspect, scale, 1);
  return s;
}
