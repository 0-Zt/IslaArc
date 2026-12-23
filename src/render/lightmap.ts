import * as THREE from 'three';
import { worldU } from './shading';

/* The light of every lantern, window, crystal and river of lava, drawn once into one small texture
   seen from above (v0.29). Everything matte in the world reads it with a single lookup, so a hundred
   lights cost the same as one. It is redrawn only when something is lit, built or broken.
   RGB: light (half of its value, so it can go up to 2). A: soft contact shade at the foot of walls. */
export interface Lamp { x: number; z: number; r: number; color: string; k: number }
export interface Plan { x0: number; z0: number; w: number; h: number; blocked: (i: number, j: number) => boolean }   // cells of one unit

const RES = 4, _c = new THREE.Color();
export class LightMap {
  tex: THREE.DataTexture; private data = new Uint8Array(4); private sig = '';
  private box = new THREE.Vector4(0, 0, 1, 1);
  constructor() { this.tex = this.make(1, 1); }
  private make(w: number, h: number) {
    this.data = new Uint8Array(w * h * 4); const t = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; return t;
  }
  /** Redraws it if `sig` changed. */
  bake(sig: string, plan: Plan, lamps: Lamp[]) {
    if (sig === this.sig) return false; this.sig = sig;
    const { x0, z0, w, h, blocked } = plan, W = w * RES, H = h * RES;
    if (this.tex.image.width !== W || this.tex.image.height !== H) { this.tex.dispose(); this.tex = this.make(W, H); }
    this.box.set(x0, z0, 1 / w, 1 / h);
    const wall = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) wall[j * w + i] = blocked(i, j) ? 1 : 0;
    const L = new Float32Array(W * H * 3);
    for (const l of lamps) {
      if (l.k <= 0) continue;
      _c.set(l.color); const lx = l.x - x0, lz = l.z - z0, own = Math.floor(lz) * w + Math.floor(lx);
      for (let y = Math.max(0, Math.floor((lz - l.r) * RES)); y < Math.min(H, (lz + l.r) * RES); y++) for (let x = Math.max(0, Math.floor((lx - l.r) * RES)); x < Math.min(W, (lx + l.r) * RES); x++) {
        const px = (x + 0.5) / RES, pz = (y + 0.5) / RES, d = Math.hypot(px - lx, pz - lz); if (d >= l.r) continue;
        const q = 1 - (d / l.r) ** 2; let f = q * q * l.k / (1 + d * d * 0.22);
        // walls in between hold the light back
        const me = Math.floor(pz) * w + Math.floor(px), n = Math.ceil(d * 3); let last = -1;
        for (let s = 1; s < n && f > 0.004; s++) { const t = s / n, c = Math.floor(lz + (pz - lz) * t) * w + Math.floor(lx + (px - lx) * t); if (c !== last && c !== me && c !== own && wall[c]) f *= 0.22; last = c; }
        const o = (y * W + x) * 3; L[o] += _c.r * f; L[o + 1] += _c.g * f; L[o + 2] += _c.b * f;
      }
    }
    const at = (x: number, y: number, k: number) => L[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 3 + k];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) this.data[o + k] = Math.min(255, 127.5 * (at(x, y, k) * 0.4 + (at(x - 1, y, k) + at(x + 1, y, k) + at(x, y - 1, k) + at(x, y + 1, k)) * 0.15));   // a pinch of blur softens the shadows
      const px = (x + 0.5) / RES, pz = (y + 0.5) / RES, ci = Math.floor(px), cj = Math.floor(pz); let near = 1;
      if (!wall[cj * w + ci]) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const i = ci + a, j = cj + b; if (i < 0 || j < 0 || i >= w || j >= h || !wall[j * w + i]) continue; near = Math.min(near, Math.hypot(Math.max(i - px, 0, px - i - 1), Math.max(j - pz, 0, pz - j - 1))); }
      this.data[o + 3] = 255 * (0.58 + 0.42 * Math.min(1, near / 0.7));
    }
    this.tex.needsUpdate = true; return true;
  }
  /** Makes this the map the world reads. */
  use() { worldU.wLM.value = this.tex; worldU.wLMB.value.copy(this.box); }
}
export const islandLight = new LightMap(), zoneLight = new LightMap();
