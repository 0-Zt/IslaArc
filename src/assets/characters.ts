import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, type Rng } from '../core/random';
import { cbox, shade, MAT } from './voxel';

/* Clay figures sculpted from small voxels, rigged as hips / arms / head groups. */

const QC = 1 / 26;
type ColorFn = (nx: number, ny: number, nz: number, r: Rng, wx: number, wy: number, wz: number) => THREE.Color | null | undefined;

/** Hollow voxel ellipsoid: only surface voxels are emitted. */
function vsphere(list: THREE.BufferGeometry[], cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, colorFn: ColorFn, r: Rng, q = QC) {
  const nx = Math.ceil(rx / q), ny = Math.ceil(ry / q), nz = Math.ceil(rz / q);
  const inside = (i: number, j: number, k: number) => ((i * q) / rx) ** 2 + ((j * q) / ry) ** 2 + ((k * q) / rz) ** 2 <= 1.02;
  for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) for (let k = -nz; k <= nz; k++) {
    if (!inside(i, j, k)) continue;
    if (inside(i + 1, j, k) && inside(i - 1, j, k) && inside(i, j + 1, k) && inside(i, j - 1, k) && inside(i, j, k + 1) && inside(i, j, k - 1)) continue;
    const c = colorFn(i * q / rx, j * q / ry, k * q / rz, r, cx + i * q, cy + j * q, cz + k * q);
    if (c) cbox(list, cx + i * q, cy + j * q, cz + k * q, q, q, q, c);
  }
}
function vring(list: THREE.BufferGeometry[], cy: number, rx: number, rz: number, h: number, hex: string, r: Rng, q = QC) {
  const n = Math.ceil(2 * Math.PI * Math.max(rx, rz) / q);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cbox(list, Math.cos(a) * rx, cy, Math.sin(a) * rz, q * 1.1, h, q * 1.1, shade(hex, 1 + (r() - 0.5) * 0.12)); }
}
const clay = (hex: THREE.ColorRepresentation, extra?: ColorFn | null): ColorFn => (nx, ny, nz, r, wx, wy, wz) => {
  const k = (0.9 + 0.1 * (ny + 1) / 2) * (1 + (r() - 0.5) * 0.1);
  const e = extra && extra(nx, ny, nz, r, wx, wy, wz);
  return e == null ? shade(hex, k) : e;
};

export type CharId = 'arci' | 'musgo' | 'brasa' | 'marea' | 'bruma';
export const CHAR_DEFS: Record<CharId, { name: string; color: string; glow?: boolean }> = {
  arci: { name: 'Arci', color: '#c98655' },
  musgo: { name: 'Musgo', color: '#7e9c58' },
  brasa: { name: 'Brasa', color: '#5c3d31', glow: true },
  marea: { name: 'Marea', color: '#4a86c0' },
  bruma: { name: 'Bruma', color: '#a7b3ea' },
};

export function part(list: THREE.BufferGeometry[], mat: THREE.Material = MAT.clay) {
  const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = true; m.receiveShadow = true; return m;
}

export type ToolKey = 'axe' | 'axeM' | 'pick' | 'pickM' | 'shovel' | 'hammer' | 'rod' | 'paddle';
const TOOL_PARTS: Record<ToolKey, (L: THREE.BufferGeometry[]) => void> = {
  axe: L => { cbox(L, 0, -0.1, 0.04, 0.04, 0.36, 0.04, '#8a5a2e'); cbox(L, 0, -0.25, 0.1, 0.05, 0.1, 0.12, '#8a847a'); cbox(L, 0, -0.24, 0.05, 0.055, 0.05, 0.04, '#6b4a2a'); },
  axeM: L => { cbox(L, 0, -0.1, 0.04, 0.04, 0.36, 0.04, '#8a5a2e'); cbox(L, 0, -0.25, 0.1, 0.045, 0.12, 0.14, '#b9c2cc'); cbox(L, 0, -0.25, 0.18, 0.05, 0.17, 0.035, '#eef2f6'); cbox(L, 0, -0.25, 0.04, 0.05, 0.05, 0.05, '#6b4a2a'); },
  hammer: L => { cbox(L, 0, -0.1, 0.04, 0.035, 0.32, 0.035, '#8a5a2e'); cbox(L, 0, -0.26, 0.06, 0.07, 0.08, 0.16, '#8a847a'); cbox(L, 0, -0.26, 0.15, 0.075, 0.085, 0.03, '#a8a29a'); },
  pick: L => { cbox(L, 0, -0.1, 0.04, 0.04, 0.36, 0.04, '#8a5a2e'); cbox(L, 0, -0.26, 0.06, 0.05, 0.05, 0.28, '#8a847a'); },
  pickM: L => { cbox(L, 0, -0.1, 0.04, 0.04, 0.36, 0.04, '#8a5a2e'); cbox(L, 0, -0.26, 0.06, 0.05, 0.05, 0.32, '#b9c2cc'); cbox(L, 0, -0.27, 0.21, 0.035, 0.035, 0.06, '#eef2f6'); cbox(L, 0, -0.27, -0.09, 0.035, 0.035, 0.06, '#eef2f6'); },
  rod: L => { cbox(L, 0, -0.42, 0.04, 0.03, 0.9, 0.03, '#8a5a2e'); cbox(L, 0, -0.86, 0.04, 0.018, 0.12, 0.018, '#c8a070'); cbox(L, 0.03, -0.08, 0.06, 0.06, 0.07, 0.07, '#8a847a'); },
  paddle: L => { cbox(L, 0, -0.3, 0.04, 0.035, 0.75, 0.035, '#8a5a2e'); cbox(L, 0, -0.72, 0.04, 0.1, 0.22, 0.03, '#b08450'); },
  shovel: L => { cbox(L, 0, -0.12, 0.04, 0.035, 0.42, 0.035, '#8a5a2e'); cbox(L, 0, -0.35, 0.07, 0.13, 0.14, 0.03, '#a0a8b2'); cbox(L, 0, 0.1, 0.04, 0.1, 0.03, 0.04, '#6b4a2a'); },
};

export interface Figure {
  id: CharId; def: typeof CHAR_DEFS[CharId];
  root: THREE.Group; body: THREE.Group; head: THREE.Group;
  hips: THREE.Group[]; arms: THREE.Group[]; eyes: THREE.Group[];
  tools: Record<ToolKey, THREE.Group>; glowMat: THREE.MeshBasicMaterial; ring: THREE.Mesh;
  flame?: THREE.Group;   // Brasa's little flame on top of the head
}

/* Brasa's ember cracks: a few random walks over the surface of a unit sphere.
   A surface voxel close to one of them glows instead of being clay. */
function crackPaths(seed: number, n: number, steps: number) {
  const r = rng(seed), pts: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const p = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5);
    for (let s = 0; s < steps; s++) {
      d.add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.9)).normalize();
      p.addScaledVector(d, 0.09).normalize(); pts.push(p.clone());
      if (r() < 0.15) { const q = p.clone(); const e = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); for (let b = 0; b < 3; b++) { q.addScaledVector(e, 0.08).normalize(); pts.push(q.clone()); } }
    }
  }
  return (nx: number, ny: number, nz: number, thr: number) => { const v = new THREE.Vector3(nx, ny, nz).normalize(); return pts.some(p => p.distanceToSquared(v) < thr); };
}

/* What each level adds to the body. `T` goes with the torso, `X` with the head (0,0,0 = its centre),
   `A` with each arm (0,0,0 = the shoulder), `L*` are the same places but glowing. */
interface Extras { T: THREE.BufferGeometry[]; X: THREE.BufferGeometry[]; A: THREE.BufferGeometry[][]; LX: THREE.BufferGeometry[]; LA: THREE.BufferGeometry[][] ; LT: THREE.BufferGeometry[]}
function levelDetails(id: CharId, lv: number, e: Extras, r: Rng) {
  const { T, X, A, LX, LA, LT } = e, q = QC;
  const lantern = () => { const g: THREE.BufferGeometry[] = []; cbox(g, -0.09, 0.15, 0.215, 0.062, 0.07, 0.062, '#fff'); return g; };
  /** A band that hugs the torso at height y, only where `keep` says so. */
  const wrap = (y: number, grow: number, h: number, hex: string, keep: (x: number, z: number, a: number) => boolean = () => true) => {
    const k = Math.sqrt(Math.max(0.05, 1 - ((y - 0.36) / 0.2) ** 2)), rx = 0.19 * k + grow, rz = 0.165 * k + grow, n = Math.ceil(Math.PI * 2 * rx / q * 1.15);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a) * rx, z = Math.sin(a) * rz; if (keep(x, z, a)) cbox(T, x, y, z, q * 1.15, h, q * 1.15, shade(hex, 1 + (r() - 0.5) * 0.14)); }
  };
  const flower = (x: number, y: number, z: number, hex: string, s = 1) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cbox(X, x + dx * 0.034 * s, y + dy * 0.034 * s, z, 0.036 * s, 0.036 * s, 0.026, shade(hex, 1 + (r() - 0.5) * 0.1));
    cbox(X, x, y, z + 0.006, 0.034 * s, 0.034 * s, 0.034, '#ffd24a');
  };
  if (id === 'arci') {
    if (lv >= 2) { wrap(0.5, 0.035, 0.045, '#d9463c'); wrap(0.475, 0.03, 0.03, '#b8362e'); for (let k = 0; k < 4; k++) cbox(T, 0, 0.45 - k * 0.032, 0.185 + k * 0.004, 0.2 - k * 0.055, 0.034, 0.03, k % 2 ? '#c93e34' : '#e0503f'); cbox(T, -0.035, 0.42, 0.205, 0.02, 0.02, 0.012, '#fff0d8'); cbox(T, 0.04, 0.42, 0.205, 0.02, 0.02, 0.012, '#fff0d8'); }
    if (lv >= 3) {
      for (let y = 0.2; y < 0.44; y += q) wrap(y, 0.018, q * 1.1, y > 0.41 ? '#e8d8b8' : '#f0e4c8', (x, z) => z > 0.03 && Math.abs(x) < (y > 0.34 ? 0.1 : 0.17));
      wrap(0.265, 0.034, 0.045, '#7a4a26'); cbox(T, 0, 0.265, 0.205, 0.05, 0.05, 0.02, '#f0c04a');
      cbox(T, -0.2, 0.235, 0.05, 0.05, 0.1, 0.09, '#8a5a2e'); cbox(T, -0.215, 0.31, 0.03, 0.025, 0.09, 0.025, '#c9a06a'); cbox(T, -0.215, 0.355, 0.03, 0.06, 0.035, 0.035, '#a8b0ba'); cbox(T, -0.2, 0.3, 0.075, 0.02, 0.08, 0.02, '#e0c040');
    }
    if (lv >= 4) for (const [x, y, hex] of [[-0.05, 0.5, '#f4ecd8'], [0.03, 0.54, '#cfe2f4']] as [number, number, string][]) { for (let k = 0; k < 7; k++) cbox(T, x + (k - 3) * 0.035, y - 0.1 + (k - 3) * 0.045, -0.215, 0.062, 0.062, 0.062, k === 0 || k === 6 ? '#b89868' : k === 3 ? '#d9463c' : hex); }
    if (lv >= 5) for (const s of [0, 1]) { const o = s ? -1 : 1; cbox(A[s], 0.012 * o, 0.012, 0, 0.15, 0.06, 0.16, '#a84a2c'); cbox(A[s], 0.02 * o, 0.05, 0, 0.12, 0.035, 0.13, '#c8603a'); cbox(A[s], 0.055 * o, -0.035, 0, 0.055, 0.06, 0.15, '#8e3c24'); cbox(A[s], 0.03 * o, 0.072, 0, 0.05, 0.02, 0.05, '#f0c04a'); }
  }
  if (id === 'musgo') {
    if (lv === 2 || lv === 4 || lv === 5 || lv === 3) flower(0.1, 0.165, 0.225, '#fff4f8', 1.15);
    if (lv >= 3) { const cols = ['#f08ab0', '#fff4f8', '#b88ae8', '#ffb050']; for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2 + 0.25, x = Math.cos(a) * 0.235, z = Math.sin(a) * 0.23; if (z > 0.17 && x > 0) continue; const c = cols[k % 4]; cbox(X, x, 0.15, z, 0.07, 0.06, 0.07, c); cbox(X, x * 1.12, 0.155, z * 1.12, 0.034, 0.034, 0.034, '#ffd24a'); cbox(X, x * 0.97, 0.115, z * 0.97, 0.06, 0.03, 0.05, '#4e8a34'); } }
    if (lv >= 4) for (let row = 0; row < 5; row++) wrap(0.47 - row * 0.065, 0.045 + row * 0.014, 0.07, ['#6fae4a', '#5f9a3e', '#7cba52', '#558a38', '#6fae4a'][row], (_x, z, a) => z < 0.05 && (row < 4 || Math.floor(a * 7) % 2 === 0));
    if (lv >= 5) {
      for (let k = 0; k < 5; k++) cbox(X, k > 2 ? 0.012 : 0, 0.26 + k * 0.045, 0, 0.055 - k * 0.004, 0.05, 0.055 - k * 0.004, '#7a5030');
      vsphere(X, 0.01, 0.57, 0, 0.2, 0.15, 0.19, (_x, y, _z, rr) => { const v = rr(); return v < 0.07 ? shade('#f08ab0', 1) : shade(y > 0.25 ? '#8ad05c' : y > -0.3 ? '#6cb648' : '#549638', 1 + (rr() - 0.5) * 0.16); }, r, 1 / 22);
    }
  }
  if (id === 'brasa') {
    if (lv >= 2) for (const s of [0, 1]) { cbox(A[s], 0, -0.145, 0, 0.115, 0.03, 0.115, '#2a1a18'); cbox(LA[s], 0, -0.165, 0, 0.118, 0.022, 0.118, '#fff'); }
    if (lv >= 4) for (const s of [0, 1]) { const o = s ? -1 : 1; cbox(A[s], 0.015 * o, 0.015, 0, 0.13, 0.05, 0.14, '#241c2c'); for (const [z, h] of [[-0.04, 0.08], [0.035, 0.11]]) { cbox(A[s], 0.03 * o, 0.05 + h / 4, z, 0.055, h * 0.6, 0.05, '#32283e'); cbox(A[s], 0.045 * o, 0.05 + h * 0.75, z, 0.03, h * 0.5, 0.03, '#6a5a88'); } }
    if (lv >= 4) for (let k = 0; k < 3; k++) { cbox(T, 0, 0.5 - k * 0.09, -0.165 - (k === 1 ? 0.03 : 0.015), 0.06, 0.06, 0.07, '#32283e'); cbox(T, 0, 0.52 - k * 0.09, -0.215 - (k === 1 ? 0.03 : 0.015), 0.035, 0.035, 0.05, '#6a5a88'); }
    if (lv >= 5) { vring(X, 0.17, 0.215, 0.205, 0.045, '#241c2c', r); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8, x = Math.cos(a) * 0.215, z = Math.sin(a) * 0.205, h = k % 2 ? 0.07 : 0.11; cbox(LX, x, 0.2 + h / 2, z, 0.05, h, 0.05, '#fff'); cbox(LX, x, 0.215 + h, z, 0.028, 0.045, 0.028, '#fff'); } }
  }
  if (id === 'marea') {
    if (lv >= 2) for (let k = 0; k < 9; k++) { const t = (k - 4) / 4; cbox(T, t * 0.13, 0.315 + t * t * 0.09, 0.19 - t * t * 0.05, k === 4 ? 0.05 : 0.036, k === 4 ? 0.05 : 0.036, 0.036, k === 4 ? '#ffb8d4' : '#fff6e4'); }
    if (lv >= 3) for (let row = 0; row < 7; row++) wrap(0.49 - row * 0.05, 0.04 + row * 0.016, 0.055, row === 6 ? '#ffffff' : row % 2 ? '#d4ecff' : '#eef8ff', (_x, z, a) => z < 0.02 && (row < 6 || Math.floor(a * 6) % 2 === 0));
    if (lv >= 4) {
      for (const [dx, dy] of [[0, 0], [0, 1], [0.95, 0.31], [-0.95, 0.31], [0.6, -0.8], [-0.6, -0.8]]) { cbox(X, 0.17 + dx * 0.04, 0.16 + dy * 0.04, 0.19, 0.045, 0.045, 0.035, '#ff9a5a'); if (dx || dy) cbox(X, 0.17 + dx * 0.066, 0.16 + dy * 0.066, 0.188, 0.026, 0.026, 0.028, '#ffb880'); }
      for (const [x, y, h] of [[-0.13, 0.27, 0.13], [-0.18, 0.25, 0.08], [-0.09, 0.28, 0.08]]) cbox(X, x, y, -0.05, 0.032, h, 0.032, '#f0607a'); cbox(X, -0.155, 0.27, -0.05, 0.08, 0.03, 0.03, '#f0607a'); cbox(X, -0.13, 0.345, -0.05, 0.04, 0.03, 0.04, '#ff9ab0');
    }
    if (lv >= 5) {
      // a big spiral shell on the back, with its pink mouth to one side
      for (const [y, z, s, hex] of [[0.33, -0.29, 0.22, '#f0dcc0'], [0.45, -0.29, 0.17, '#e8c8a0'], [0.54, -0.28, 0.12, '#f0dcc0'], [0.605, -0.27, 0.075, '#e0b888'], [0.65, -0.265, 0.04, '#d09868']] as [number, number, number, string][]) { cbox(T, 0, y, z, s, s * 0.52, s * 0.82, hex); cbox(T, 0, y, z, s * 0.82, s * 0.5, s, shade(hex, 0.96)); }
      cbox(T, 0.09, 0.32, -0.27, 0.07, 0.11, 0.11, '#f8a8b8'); for (const x of [-0.12, 0.13]) cbox(T, x, 0.37, -0.25, 0.04, 0.045, 0.045, '#d09868');
    }
  }
  if (id === 'bruma') {
    // a scarf of fog whose end floats to one side; a little lantern; a cape cut from the ship's sail; a moon
    if (lv >= 2) { wrap(0.5, 0.075, 0.055, '#ffffff'); wrap(0.455, 0.07, 0.04, '#dfe6fb'); for (let k = 0; k < 4; k++) cbox(T, 0.1 + k * 0.012, 0.42 - k * 0.04, 0.2, 0.075, 0.045, 0.045, k % 2 ? '#dfe6fb' : '#ffffff'); for (let k = 0; k < 5; k++) cbox(T, 0.12 + k * 0.045, 0.45 + Math.sin(k * 1.1) * 0.02, -0.15 - k * 0.03, 0.055, 0.06 - k * 0.006, 0.05, k % 2 ? '#d4def4' : '#f2f6ff'); }
    if (lv >= 3) { wrap(0.25, 0.03, 0.035, '#5a5470'); cbox(T, -0.09, 0.2, 0.215, 0.09, 0.02, 0.09, '#4a4460'); cbox(T, -0.09, 0.1, 0.215, 0.09, 0.02, 0.09, '#4a4460'); for (const [a, b] of [[-0.036, -0.036], [0.036, -0.036], [-0.036, 0.036], [0.036, 0.036]]) cbox(T, -0.09 + a, 0.15, 0.215 + b, 0.014, 0.09, 0.014, '#4a4460'); LT.push(...lantern()); }
    if (lv >= 4) for (let row = 0; row < 7; row++) wrap(0.47 - row * 0.052, 0.05 + row * 0.014, 0.056, row % 3 === 1 ? '#5a6488' : '#46507a', (_x, z, a) => z < 0.0 && (row < 5 || Math.floor(a * 5 + row) % 3 !== 0));
    if (lv >= 5) { vring(X, 0.15, 0.245, 0.235, 0.04, '#5a5470', r); for (const [dx, dy] of [[0, 0], [0.035, 0.03], [0.05, 0.075], [0.035, 0.12], [0, 0.15], [-0.045, 0.165]]) cbox(LX, dx - 0.01, 0.2 + dy, 0.235, 0.045, 0.045, 0.035, '#fff'); }
  }
}

export function buildFigure(id: CharId, blob: THREE.Texture, level = 1): Figure {
  const d = CHAR_DEFS[id], r = rng(id.length * 977 + 13), base = d.color, INK = '#1f140e';
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1, 0.25) });
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.55) }), moonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.9, 2.6) });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // legs
  const hips: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const hp = new THREE.Group(); hp.position.set(0.085 * s, 0.2, 0); body.add(hp); const L: THREE.BufferGeometry[] = [];
    vsphere(L, 0, -0.06, 0, 0.055, 0.09, 0.055, clay('#' + shade(base, 0.82).getHexString()), r);
    cbox(L, 0, -0.165, 0.02, 0.12, 0.06, 0.15, shade(base, 0.72)); cbox(L, 0, -0.16, 0.09, 0.08, 0.05, 0.05, shade(base, 0.72));
    hp.add(part(L)); hips.push(hp);
  }
  // torso
  const T: THREE.BufferGeometry[] = [], TG: THREE.BufferGeometry[] = [];
  const bodyCrack = crackPaths(71, 6, 10), headCrack = crackPaths(59, 8, 12);
  const torsoExtra: ColorFn | null = id === 'bruma' ? (_nx, ny, _nz, rr) => { const w = Math.sin(ny * 9 + rr() * 0.8); return ny < -0.35 && rr() < 0.55 ? shade('#eef2ff', 1) : w > 0.8 ? shade('#bfc9f4', 1 + (rr() - 0.5) * 0.06) : undefined; } : id === 'musgo' ? (_nx, ny, _nz, rr) => (ny > 0.45 && rr() < 0.55 ? shade('#5f8a3a', 1 + (rr() - 0.5) * 0.2) : undefined)
    : id === 'marea' ? (_nx, ny, _nz, rr) => { const w = Math.sin(ny * 22 + rr() * 0.6); return w > 0.82 ? shade('#d8f0ff', 1 + (rr() - 0.5) * 0.1) : rr() < 0.1 ? shade('#3a6ea8', 1) : undefined; }
    : id === 'brasa' ? (nx, ny, nz, rr, wx, wy, wz) => { if (bodyCrack(nx, ny, nz, level >= 3 ? 0.05 : 0.02)) { cbox(TG, wx, wy, wz, QC * 1.08, QC * 1.08, QC * 1.08, '#fff'); return shade('#2a1410', 1); } return rr() < 0.12 ? shade('#4a3028', 1 + (rr() - 0.5) * 0.2) : undefined; } : null;
  const ex: Extras = { T, X: [], A: [[], []], LX: [], LA: [[], []], LT: [] };
  if (level > 1) levelDetails(id, level, ex, rng(level * 31 + 7));
  vsphere(T, 0, 0.36, 0, 0.19, 0.2, 0.16, clay(base, torsoExtra), r);
  vsphere(T, 0, 0.29, 0.03, 0.16, 0.12, 0.14, clay(base), r);
  if (id === 'arci') {
    for (let k = 0; k < 8; k++) { const t = k / 7; cbox(T, -0.15 + 0.31 * t, 0.5 - 0.22 * t, 0.15 - 0.02 * t + (t > 0.85 ? -0.03 : 0), 0.05, 0.05, 0.03, '#6b4a2a'); }
    cbox(T, 0.2, 0.26, 0.03, 0.08, 0.11, 0.14, '#6b4a2a'); cbox(T, 0.2, 0.3, 0.03, 0.085, 0.04, 0.145, '#8a6238'); cbox(T, 0.24, 0.27, 0.03, 0.02, 0.02, 0.02, '#e0b050');
  }
  body.add(part(T));
  if (id === 'bruma') {
    // the rune on her back, the same Arci carries: hers never went out
    const R: THREE.BufferGeometry[] = []; for (const [x, y] of [[0, 0.44], [0, 0.4], [0, 0.36], [0, 0.32], [-0.04, 0.42], [0.04, 0.42], [-0.05, 0.36], [0.05, 0.34]]) cbox(R, x, y, -0.166, 0.034, 0.034, 0.02, '#fff');
    if (level < 4) body.add(part([...R, ...ex.LT], moonMat)); else if (ex.LT.length) body.add(part(ex.LT, moonMat));
  }
  if (TG.length) body.add(part(TG, glowMat));
  // arms
  const arms: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const sh = new THREE.Group(); sh.position.set(0.2 * s, 0.47, 0); body.add(sh); const A: THREE.BufferGeometry[] = [];
    cbox(A, 0, -0.09, 0, 0.085, 0.18, 0.085, shade(base, 0.95)); cbox(A, 0, -0.2, 0, 0.1, 0.09, 0.1, shade(base, 0.9)); cbox(A, 0, -0.235, 0.03, 0.07, 0.04, 0.06, shade(base, 0.85));
    const k = s > 0 ? 0 : 1;
    sh.add(part([...A, ...ex.A[k]])); arms.push(sh);
    if (ex.LA[k].length) sh.add(part(ex.LA[k], glowMat));
  }
  // head
  const head = new THREE.Group(); head.position.set(0, 0.66, 0); body.add(head);
  const H: THREE.BufferGeometry[] = [], G: THREE.BufferGeometry[] = [];
  const headExtra: ColorFn | null = id === 'bruma' ? (_nx, ny, nz, rr) => { const e = ny + (rr() - 0.5) * 0.16 + (nz > 0 ? 0 : 0.35); return e > 0.5 ? shade(rr() < 0.25 ? '#ffffff' : '#eaf0ff', 1) : rr() < 0.06 ? shade('#98a4de', 1) : undefined; } : id === 'marea' ? (_nx, ny, _nz, rr) => (ny > 0.55 + (rr() - 0.5) * 0.1 ? shade(rr() < 0.3 ? '#d8f0ff' : '#2f6aa8', 1) : undefined)
    : id === 'musgo' ? (_nx, ny, _nz, rr) => { const edge = ny + (rr() - 0.5) * 0.22; return edge > 0.3 ? shade(rr() < 0.2 ? '#79a84a' : '#5f8a3a', 1 + (rr() - 0.5) * 0.18) : undefined; }
    : id === 'brasa' ? (nx, ny, nz, rr, wx, wy, wz) => {
      const face = nz > 0.55 && Math.abs(nx) < 0.6 && ny > -0.55 && ny < 0.45;
      if (!face && headCrack(nx, ny, nz, level >= 3 ? 0.04 : 0.016)) { cbox(G, wx, wy, wz, QC * 1.08, QC * 1.08, QC * 1.08, '#fff'); return shade('#2a1410', 1); }
      const q = rr(); return q < 0.14 ? shade(q < 0.07 ? '#4a3028' : '#6e4a3c', 1 + (rr() - 0.5) * 0.15) : undefined;
    } : null;
  vsphere(H, 0, 0, 0, 0.27, 0.25, 0.26, clay(base, headExtra), r);
  // face
  const eyes: THREE.Group[] = [], F: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.set(0.09 * s, 0.02, 0.252); head.add(e); const E: THREE.BufferGeometry[] = [];
    if (id === 'brasa') { cbox(E, 0, 0, 0, 0.095, 0.1, 0.03, '#2a1410'); e.add(part(E)); const gl: THREE.BufferGeometry[] = []; cbox(gl, 0, 0, 0.008, 0.07, 0.08, 0.03, '#fff'); e.add(part(gl, eyeMat)); }
    else if (id === 'bruma') { cbox(E, 0, 0, 0, 0.088, 0.11, 0.03, '#23234a'); cbox(E, 0.012 * s, -0.036, 0.01, 0.05, 0.03, 0.02, '#6a78d8'); e.add(part(E)); const gl: THREE.BufferGeometry[] = []; cbox(gl, -0.018 * s, 0.026, 0.012, 0.036, 0.036, 0.024, '#fff'); e.add(part(gl, moonMat)); }
    else if (id === 'musgo') { cbox(E, 0, -0.01, 0, 0.075, 0.07, 0.03, INK); cbox(E, -0.018 * s, 0, 0.012, 0.026, 0.026, 0.02, '#fff'); cbox(E, 0, 0.03, 0.004, 0.085, 0.035, 0.036, shade(base, 0.9)); e.add(part(E)); }
    else { cbox(E, 0, 0, 0, 0.075, 0.09, 0.03, INK); cbox(E, -0.02 * s, 0.025, 0.012, 0.028, 0.028, 0.02, '#fff'); e.add(part(E)); }
    eyes.push(e);
  }
  if (id === 'arci') { cbox(F, 0, -0.085, 0.25, 0.09, 0.028, 0.02, INK); cbox(F, -0.045, -0.07, 0.245, 0.025, 0.025, 0.02, INK); cbox(F, 0.045, -0.07, 0.245, 0.025, 0.025, 0.02, INK); for (const s of [1, -1]) cbox(F, 0.165 * s, -0.045, 0.19, 0.05, 0.03, 0.03, '#e39a7a'); }
  if (id === 'brasa') { cbox(F, 0, -0.095, 0.25, 0.06, 0.025, 0.02, '#1a0c08'); cbox(F, -0.04, -0.08, 0.248, 0.025, 0.025, 0.02, '#1a0c08'); cbox(F, 0.04, -0.08, 0.248, 0.025, 0.025, 0.02, '#1a0c08'); }
  if (id === 'marea') { cbox(F, 0, -0.085, 0.25, 0.07, 0.025, 0.02, INK); cbox(F, -0.035, -0.072, 0.247, 0.02, 0.02, 0.02, INK); cbox(F, 0.035, -0.072, 0.247, 0.02, 0.02, 0.02, INK); for (const s of [1, -1]) cbox(F, 0.165 * s, -0.045, 0.19, 0.05, 0.03, 0.03, '#9ac8f0'); }
  if (id === 'musgo') { cbox(F, 0, -0.09, 0.25, 0.05, 0.025, 0.02, INK); for (const s of [1, -1]) cbox(F, 0.165 * s, -0.05, 0.19, 0.05, 0.03, 0.03, '#a8b86a'); }
  if (id === 'bruma') { cbox(F, 0, -0.095, 0.25, 0.05, 0.025, 0.02, '#23234a'); cbox(F, -0.03, -0.083, 0.248, 0.02, 0.02, 0.02, '#23234a'); cbox(F, 0.03, -0.083, 0.248, 0.02, 0.02, 0.02, '#23234a'); for (const s of [1, -1]) cbox(F, 0.165 * s, -0.05, 0.19, 0.055, 0.035, 0.03, '#f0a8d0'); }
  // accessories
  const X: THREE.BufferGeometry[] = [];
  if (id === 'arci') {
    vring(X, 0.09, 0.255, 0.245, 0.055, '#e0b050', r);
    cbox(X, 0.03, 0.09, -0.255, 0.06, 0.06, 0.05, '#e0b050'); cbox(X, -0.03, 0.08, -0.255, 0.06, 0.06, 0.05, '#d0a040'); cbox(X, 0.045, 0, -0.265, 0.035, 0.12, 0.03, '#e0b050'); cbox(X, -0.02, -0.02, -0.27, 0.035, 0.14, 0.03, '#d0a040');
    cbox(X, -0.08, 0.26, 0.02, 0.06, 0.05, 0.06, shade(base, 1.05)); cbox(X, 0.06, 0.27, -0.02, 0.05, 0.06, 0.05, shade(base, 1.05));
  }
  let flame: THREE.Group | undefined;
  if (id === 'brasa') {
    // a pixel flame: orange outside, yellow core, a couple of loose sparks
    const O: THREE.BufferGeometry[] = [], Y: THREE.BufferGeometry[] = [];
    [[0, 0.02, 0.15, 0.06], [0, 0.07, 0.12, 0.06], [0.01, 0.12, 0.08, 0.06], [0.02, 0.165, 0.05, 0.05]].forEach(([x, y, w, h]) => cbox(O, x, y, 0, w, h, w, '#fff'));
    [[0, 0.03, 0.08, 0.05], [0.005, 0.08, 0.05, 0.05]].forEach(([x, y, w, h]) => cbox(Y, x, y, 0.035, w, h, 0.02, '#fff'));
    cbox(O, -0.07, 0.19, 0.01, 0.025, 0.025, 0.025, '#fff'); cbox(O, 0.07, 0.24, -0.01, 0.022, 0.022, 0.022, '#fff');
    flame = new THREE.Group(); flame.position.set(0, 0.23, 0);
    flame.add(part(O, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.9, 0.15) })));
    flame.add(part(Y, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.6) })));
    flame.traverse(o => { (o as THREE.Mesh).castShadow = false; });
    head.add(flame);
  }
  if (id === 'musgo') {
    if (level < 5) {   // the sprout; at level 5 it has become a little tree
    cbox(X, 0, 0.3, 0, 0.03, 0.1, 0.03, '#4f7a34'); cbox(X, 0.07, 0.36, 0, 0.1, 0.03, 0.05, '#8ccf5a'); cbox(X, -0.07, 0.36, 0, 0.1, 0.03, 0.05, '#8ccf5a'); cbox(X, 0, 0.39, 0, 0.03, 0.03, 0.03, '#a8e070');
    }
    cbox(X, -0.21, 0.13, 0.08, 0.04, 0.07, 0.04, '#f0e6d0'); cbox(X, -0.21, 0.185, 0.08, 0.1, 0.045, 0.1, '#d9463c'); cbox(X, -0.23, 0.21, 0.1, 0.025, 0.02, 0.025, '#fff'); cbox(X, -0.19, 0.205, 0.05, 0.02, 0.02, 0.02, '#fff');
    cbox(X, 0.2, 0.17, -0.04, 0.03, 0.05, 0.03, '#f0e6d0'); cbox(X, 0.2, 0.205, -0.04, 0.07, 0.035, 0.07, '#e8a040'); cbox(X, 0.21, 0.225, -0.03, 0.02, 0.02, 0.02, '#fff');
  }
  if (id === 'bruma') {
    // a wisp of fog that curls up from the head and two loose tufts
    for (const [x, y, z, w] of [[0.0, 0.26, -0.02, 0.17], [0.04, 0.31, -0.03, 0.13], [0.09, 0.355, -0.03, 0.095], [0.13, 0.39, -0.02, 0.07], [0.115, 0.43, -0.01, 0.05], [0.075, 0.44, 0, 0.04]]) cbox(X, x, y, z, w, 0.06, w * 0.9, y > 0.34 ? '#ffffff' : '#eef3ff');
    for (const s of [1, -1]) { cbox(X, 0.235 * s, 0.02, -0.05, 0.08, 0.1, 0.12, '#eef3ff'); cbox(X, 0.255 * s, -0.06, -0.07, 0.06, 0.09, 0.08, '#dfe8fa'); }
  }
  if (id === 'marea') {
    // a curl of wave on top and a small shell tucked over the ear
    cbox(X, 0.02, 0.27, -0.02, 0.16, 0.06, 0.12, '#e8f6ff'); cbox(X, 0.09, 0.31, 0, 0.08, 0.06, 0.08, '#cfeaff'); cbox(X, 0.12, 0.27, 0.05, 0.05, 0.04, 0.05, '#e8f6ff');
    cbox(X, -0.24, 0.1, 0.04, 0.07, 0.08, 0.05, '#f0d8c8'); cbox(X, -0.255, 0.13, 0.05, 0.05, 0.04, 0.04, '#e8c0b0');
    // a scarf in the colour of foam
    cbox(X, 0, -0.24, 0.02, 0.36, 0.05, 0.3, '#e8f6ff'); cbox(X, 0.1, -0.31, 0.16, 0.06, 0.12, 0.03, '#e8f6ff');
  }
  head.add(part([...H, ...F, ...X, ...ex.X]));   // the skull, the face and the hat move together: one mesh
  if (G.length) head.add(part(G, glowMat));
  if (ex.LX.length) { const m = part(ex.LX, id === 'bruma' ? moonMat : new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1, 0.18) })); m.castShadow = false; head.add(m); }
  // tools, shown one at a time while working
  const tools = {} as Record<ToolKey, THREE.Group>;
  for (const k of Object.keys(TOOL_PARTS) as ToolKey[]) {
    const L: THREE.BufferGeometry[] = []; TOOL_PARTS[k](L);
    const g = new THREE.Group(); g.position.set(0, -0.2, 0); g.rotation.x = 0.15; g.add(part(L)); g.visible = false;
    if (k === 'rod') { const tip = new THREE.Object3D(); tip.name = 'tip'; tip.position.set(0, -0.92, 0.04); g.add(tip); }
    arms[1].add(g); tools[k] = g;
  }
  // selection ring + soft contact shadow
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.34, 24), new THREE.MeshBasicMaterial({ color: '#f2c14e', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; root.add(ring);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; root.add(shadow);
  // eyes and tools fall inside the shadow the body already casts
  for (const o of [...eyes, ...arms.flatMap(a => a.children.slice(1))]) o.traverse(q => { q.castShadow = false; });
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.userData.char = id; });
  root.scale.setScalar(1 + 0.022 * (level - 1));   // a hair taller each time
  return { id, def: d, root, body, head, hips, arms, eyes, tools, glowMat, ring, flame };
}
