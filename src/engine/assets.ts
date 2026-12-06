import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ModelTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<ModelTemplate>>();
const base = import.meta.env.BASE_URL + 'assets/kenney/';

/** Load a Kenney CC0 model once; returns the shared template. */
export function loadModel(name: string): Promise<ModelTemplate> {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(`${base}${name}.glb`).then((gltf) => {
      // clones copy it, so the world can tell which model a placed group is (gulls look for palms and masts)
      gltf.scene.userData.model = name;
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat && 'metalness' in mat) {
            mat.metalness = 0;
            mat.roughness = Math.max(mat.roughness, 0.75);
          }
        }
      });
      return { scene: gltf.scene, animations: gltf.animations };
    });
    cache.set(name, p);
  }
  return p;
}

export async function preloadModels(names: string[], onProgress?: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    names.map((n) =>
      loadModel(n).then(() => {
        done++;
        onProgress?.(done, names.length);
      }),
    ),
  );
}

export interface PlaceOpts {
  x: number;
  z: number;
  y?: number;
  rotY?: number;
  scale?: number;
  parent?: THREE.Object3D;
}

/** Synchronous clone of an already loaded model (call preloadModels first). */
export function cloneModel(t: ModelTemplate, o: PlaceOpts): THREE.Group {
  const g = t.scene.clone(true);
  g.position.set(o.x, o.y ?? 0, o.z);
  g.rotation.y = o.rotY ?? 0;
  g.scale.setScalar(o.scale ?? 1);
  o.parent?.add(g);
  return g;
}

const resolved = new Map<string, ModelTemplate>();

export async function getModels(names: string[]): Promise<Map<string, ModelTemplate>> {
  for (const n of names) if (!resolved.has(n)) resolved.set(n, await loadModel(n));
  return resolved;
}

export function model(name: string): ModelTemplate {
  const m = resolved.get(name);
  if (!m) throw new Error(`Model not preloaded: ${name}`);
  return m;
}

export async function preload(names: string[], onProgress?: (done: number, total: number) => void): Promise<void> {
  await preloadModels(names, onProgress);
  await getModels(names);
}
