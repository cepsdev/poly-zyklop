import * as THREE from 'three';

/**
 * How much of the screen a docked puzzle panel covers: docked at the bottom, its share of the screen height; docked
 * at the right side (short landscape screens), its share of the width. A camera that frames a scene beside the panel
 * fits it into the rest of the screen and moves it into the middle of the free part.
 */
export interface Cover {
  bottom: number;
  right: number;
}

export function dockCover(panel: HTMLElement | null): Cover {
  const r = panel?.getBoundingClientRect();
  if (!r || r.height === 0) return { bottom: 0, right: 0 };
  const share = (v: number) => THREE.MathUtils.clamp(v, 0, 0.7);
  // at the side the panel reaches up to the top of the screen
  if (r.top < innerHeight * 0.25 && r.left > innerWidth * 0.25) return { bottom: 0, right: share((innerWidth - r.left) / innerWidth) };
  return { bottom: share((innerHeight - r.top) / innerHeight), right: 0 };
}
