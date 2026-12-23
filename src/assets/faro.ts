import * as THREE from 'three';
import { Voxels } from './voxmesh';
import { hash, vnoise } from '../core/random';

/* The lighthouse and its headland, seen across the sea (v0.28). Small voxels: round tower, stone
   foot, gallery with a rail, a glass lantern under a dome, a keeper's cottage and palms. */
const C = (h: string) => new THREE.Color(h);
const pal = (...h: string[]) => { const c = h.map(C); return (x: number, y: number, z: number) => c[Math.floor(hash(x * 7 + y * 3, z * 5 - y, 13) * c.length) % c.length]; };
const WHITE = pal('#f3ecdc', '#ece4d2', '#e6dcc8', '#f3ecdc'), RED = pal('#c9443a', '#bd3c34', '#d04c40', '#b2362f'), STONE = pal('#8d8794', '#7c7684', '#9a94a2', '#6e6876'), DARK = pal('#3c3444', '#453c4e'), WOOD = pal('#8a6238', '#7a5530', '#966c40'), ROOF = pal('#8e3f34', '#9c493b', '#823830');

/** Rounded tower with (0,0,0) at its foot. Returns the voxels and the height of the lamp, in units. */
export function lighthouse(q = 0.13) {
  const v = new Voxels(q), disc = (y: number, r: number, c: (x: number, y: number, z: number) => THREE.Color, hollow = 0) => {
    for (let x = -Math.ceil(r); x <= r; x++) for (let z = -Math.ceil(r); z <= r; z++) { const d = Math.hypot(x, z); if (d <= r && d >= hollow) v.set(x, y, z, c(x, y, z)); }
  };
  const H = 40;
  for (let y = -6; y < 5; y++) disc(y, 9.4 - Math.max(0, y) * 0.35, STONE, 5);
  for (let y = 5; y < H; y++) { const k = (y - 5) / (H - 5), r = 7.2 - 2.5 * k ** 0.85; disc(y, r, Math.floor((y - 5) / 7) % 2 ? RED : WHITE, r - 2.2); }
  // small windows that climb around it, and the door
  const win = C('#ffcf70'), frame = C('#5e4a42');
  for (const [y, a] of [[13, 0.75], [22, 1.5], [31, 0.4]]) { const k = (y - 5) / (H - 5), r = 7.2 - 2.5 * k ** 0.85; for (let h = -2; h <= 2; h++) for (let w = -1; w <= 1; w++) { const b = a + w * 0.17, x = Math.round(Math.cos(b) * (r + 0.2)), z = Math.round(Math.sin(b) * (r + 0.2)); v.set(x, y + h, z, Math.abs(h) === 2 || w ? frame : win); } }
  for (let y = 0; y < 8; y++) for (let w = -2; w <= 2; w++) { const b = 0.95 + w * 0.12, r = y < 5 ? 9 : 7.4; v.set(Math.round(Math.cos(b) * r), y, Math.round(Math.sin(b) * r), Math.abs(w) === 2 || y === 7 ? frame : WOOD(w, y, 1)); }
  // the gallery and its rail
  disc(H, 6.2, DARK); disc(H + 1, 7.4, DARK); disc(H + 5, 7.3, DARK, 6.5);
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; for (let y = 2; y < 5; y++) v.set(Math.round(Math.cos(a) * 6.8), H + y, Math.round(Math.sin(a) * 6.8), DARK(k, y, 0)); }
  // the lantern room: posts around the light, then the dome
  for (let y = 2; y < 10; y++) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.39; v.set(Math.round(Math.cos(a) * 4), H + y, Math.round(Math.sin(a) * 4), DARK(k, y, 0)); }
  disc(H + 2, 4.2, STONE); disc(H + 10, 5.4, DARK);
  for (let y = 0; y < 5; y++) disc(H + 11 + y, 4.9 * Math.sqrt(1 - (y / 5.2) ** 2), RED);
  for (let y = 16; y < 20; y++) v.set(0, H + y, 0, C('#e8c060'));
  return { v, lampY: (H + 6) * q };
}

/** How high the ground of the far island is at (x, z), 0 in the sea. */
export function farTop(x: number, z: number) {
  const n = vnoise(x + 9, z + 4, 2.6, 1) - 0.5, d = Math.hypot(x / 8.6, z / 6.6) + n * 0.42;
  if (d > 1) return 0;
  const g = (cx: number, cz: number, r: number) => { const k = Math.hypot(x - cx, z - cz) / r + n * 0.5; return k < 1 ? Math.min(1, (1 - k) * 3.2) : 0; };   // steep sides, flat top
  return 0.34 + Math.min(0.5, (1 - d) * 1.3) + 1.15 * g(-3.2, -1.0, 4.4) + 1.25 * g(-4.0, -1.8, 2.7) + 1.35 * g(3.4, -0.4, 3.1);
}
export const TOWER = { x: 3.4, z: -0.5 };

export function farIsland(q = 0.25) {
  const v = new Voxels(q), sand = pal('#e8cf96', '#dfc488', '#ecd6a2'), grass = pal('#5b9f43', '#66ac4a', '#51923c', '#73b652'), dry = pal('#8aa84e', '#7d9c48'), rock = pal('#7d7480', '#6d6572', '#8b828e', '#5f5864'), wet = pal('#b89f70', '#ab9364');
  const R = 40, hh = (i: number, j: number) => Math.round(farTop(i * q, j * q) / q);
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const h = hh(i, j); if (h < 1) continue;
    const low = Math.min(hh(i + 1, j), hh(i - 1, j), hh(i, j + 1), hh(i, j - 1));
    for (let y = Math.min(low, h - 1); y < h; y++) {
      const top = y === h - 1, near = low === 0;
      v.set(i, y, j, h <= 3 ? (near ? wet : sand)(i, y, j) : top ? (vnoise(i, j, 7, 3) > 0.62 ? dry : grass)(i, y, j) : y === h - 2 && low < h - 2 ? grass(i, y, j) : rock(i, y, j));
    }
    if (low === 0) for (let y = -3; y < Math.min(low, h - 1); y++) v.set(i, y, j, wet(i, y, j));
    // tufts and flowers
    if (h > 4 && low >= h - 1 && hash(i, j, 3) < 0.09) { v.set(i, h, j, hash(i, j, 4) < 0.25 ? C('#f4e080') : C('#7cc258')); }
  }
  return v;
}

export function palm(v: Voxels, x: number, y: number, z: number, h: number, lean: number, seed: number) {
  const bark = pal('#8a6a44', '#7a5c3a', '#96764e'), leaf = [C('#7cc04e'), C('#5ca840'), C('#478c36'), C('#376f2e')];
  let px = x, pz = z;
  for (let k = 0; k < h; k++) { const t = k / h; px = x + Math.round(Math.cos(lean) * t * t * h * 0.3); pz = z + Math.round(Math.sin(lean) * t * t * h * 0.3); v.set(px, y + k, pz, bark(px, k, pz)); if (k < h * 0.35) v.set(px + 1, y + k, pz, bark(px + 1, k, pz)); }
  for (let f = 0; f < 8; f++) {
    const a = f / 8 * Math.PI * 2 + hash(seed, f, 2) * 0.5, L = 5 + Math.floor(hash(seed, f, 5) * 2);
    for (let s = 0; s <= L * 2; s++) { const t = s / 2, dy = Math.round(1.4 + t * 0.7 - t * t * 0.17), cx = px + Math.cos(a) * t, cz = pz + Math.sin(a) * t; for (const w of t > 1 && t < L - 1 ? [-0.8, 0, 0.8] : [0]) v.set(Math.round(cx - Math.sin(a) * w), y + h - 1 + dy - (w ? 1 : 0), Math.round(cz + Math.cos(a) * w), leaf[Math.min(3, Math.floor(t / L * 2.4) + (w ? 1 : 0))]); }
  }
}

export function cottage(v: Voxels, x0: number, y0: number, z0: number) {
  const W = 13, D = 10, H = 8;
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) for (let y = -3; y < H; y++) {
    if (x > 1 && x < W - 2 && z > 1 && z < D - 2) continue;
    const corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1), glass = y >= 3 && y <= 5 && ((z === D - 1 && (x === 2 || x === 3 || x === 9 || x === 10)) || (x === W - 1 && (z === 4 || z === 5))), door = z === D - 1 && x >= 5 && x <= 7 && y < 6 && y >= 0;
    v.set(x0 + x, y0 + y, z0 + z, glass ? C('#ffd27a') : door ? WOOD(x, y, z) : y < 1 ? STONE(x, y, z) : corner ? WOOD(x, y, z) : WHITE(x, y, z));
  }
  for (let k = 0; k <= 6; k++) for (let x = -1; x <= W; x++) for (const z of [k - 1, D - k]) { v.set(x0 + x, y0 + H + k - 1, z0 + z, ROOF(x, k, z)); if (k && x > 0 && x < W - 1) v.set(x0 + x, y0 + H + k - 2, z0 + z, WHITE(x, k, z)); }
  for (let y = H + 2; y < H + 9; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) v.set(x0 + 2 + a, y0 + y, z0 + 2 + b, STONE(a, y, b));
}

/** A sea-worn rock: a lumpy pile of small voxels with weed at the waterline and a pale wet top. */
export function seaRock(s: number, seed: number, q = 0.17) {
  const v = new Voxels(q), dark = pal('#454350', '#3b3945', '#504e5c'), light = pal('#6c6a7a', '#5f5d6c', '#7a7888'), weed = pal('#4a6e3c', '#3e5f36'), R = Math.ceil(1.35 * s / q);
  const peaks = [[0, 0, 0.62, 2.3], [0.62, 0.35, 0.42, 1.25], [-0.6, 0.25, 0.46, 1.0], [0.1 - hash(seed, 1, 2) * 0.4, -0.5, 0.45, 1.6]].map(([x, z, r, h]) => [(x + (hash(seed, x * 9, 4) - 0.5) * 0.3) * s, z * s, r * s, h * s * (0.8 + hash(seed, h * 5, 6) * 0.4)]);
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    let h = 0; const x = i * q, z = j * q, n = vnoise(x, z, 0.62, seed);
    for (const [a, b, r, H] of peaks) { const k = Math.hypot(x - a, z - b) / r + (n - 0.5) * 0.55; if (k < 1.25) h = Math.max(h, H * Math.min(1, (1.25 - k) * 1.35) * (0.86 + n * 0.28)); }
    const t = Math.round(h / q); if (t < 1) continue;
    for (let y = -4; y < t; y++) v.set(i, y, j, y * q < 0.42 + n * 0.3 ? (y * q > 0.12 && n > 0.42 ? weed : dark)(i, y, j) : (y > t - 3 ? light : dark)(i, y, j));
  }
  return v;
}
