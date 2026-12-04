import * as THREE from 'three';

const matCache = new Map<string, THREE.MeshStandardMaterial>();

/** Shared matte material per colour. */
export function mat(color: string, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts });
    matCache.set(key, m);
  }
  return m;
}

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function ball(r: number, material: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 20): THREE.Mesh {
  const m = mesh(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), material, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

export function capsule(r: number, len: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.CapsuleGeometry(r, len, 4, 12), material, x, y, z);
}

const UP = new THREE.Vector3(0, 1, 0);

/** Capsule from point `a` to point `b` (rounded ends overlap the joints). */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, material: THREE.Material): THREE.Mesh {
  const d = b.clone().sub(a);
  const m = capsule(r, Math.max(0.001, d.length()), material, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

export function pivot(x = 0, y = 0, z = 0, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (children.length) g.add(...children);
  return g;
}

/** Points the iris group of an eye at a world position, within limits. */
export function aimEye(eye: THREE.Object3D, target: THREE.Vector3 | null, maxYaw: number, maxPitch: number, dt: number, idle = { x: 0, y: 0 }): void {
  let yaw = idle.y;
  let pitch = idle.x;
  if (target && eye.parent) {
    const local = eye.parent.worldToLocal(target.clone());
    local.sub(eye.position);
    yaw = Math.atan2(local.x, Math.max(0.05, local.z));
    pitch = -Math.atan2(local.y, Math.hypot(local.x, local.z));
  }
  yaw = THREE.MathUtils.clamp(yaw, -maxYaw, maxYaw);
  pitch = THREE.MathUtils.clamp(pitch, -maxPitch, maxPitch);
  const k = 1 - Math.exp(-12 * dt);
  eye.rotation.y += (yaw - eye.rotation.y) * k;
  eye.rotation.x += (pitch - eye.rotation.x) * k;
}
