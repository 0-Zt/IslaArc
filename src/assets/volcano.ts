import * as THREE from 'three';
import { Voxels, meshVoxels } from './voxmesh';
import { MAT, vbox, blockMeshes } from './voxel';
import { hash, vnoise } from '../core/random';

/* The volcano: a real mountain on the north coast, ten figures tall, with a lit crater, lava that
   runs down to the sea and, at its foot, the door of the Alfareros. Local origin: centre of the
   mountain at ground level; the door looks to +Z. */

export const PEAK_R = 4.3;            // radius of the base, in tiles
export const DOOR_Z = 2.5;            // the cliff where the door is carved
const Q = 0.2, TOP = 5.6, RIM = 1.0;
const C = (h: string) => new THREE.Color(h);

export interface Volcano { group: THREE.Group; lava: THREE.MeshBasicMaterial; glow: THREE.MeshBasicMaterial; crater: THREE.Vector3; seaEnd: THREE.Vector3; fires: THREE.Vector3[] }

/** Height of the slope at a point (without the crater or the door). */
function slope(x: number, z: number) {
  const a = Math.atan2(z, x), d = Math.hypot(x, z);
  const ridge = 1 + 0.13 * Math.sin(a * 5 + 0.6) + 0.07 * Math.sin(a * 11 + 2) + (vnoise(x * 3 + 40, z * 3 + 40, 2.6, 17) - 0.5) * 0.22;
  const R = PEAK_R * 0.97 * (0.9 + 0.1 * ridge);
  if (d >= R) return 0;
  const k = Math.min(1, (R - d) / (R - RIM));
  return TOP * (0.1 * Math.min(1, k * 6) + 0.9 * Math.pow(k, 1.45)) * (d > RIM * 1.2 ? 0.92 + 0.08 * ridge : 1);
}

export function modelVolcano(open: boolean): Volcano {
  const group = new THREE.Group(), v = new Voxels(Q), hot = new Voxels(Q);
  const rock = ['#54463f', '#4a3d37', '#5f5049', '#43372f'].map(C), ash = ['#786a62', '#85766c', '#6c5f57'].map(C);
  const red = ['#8a4a36', '#7a4032', '#99583e'].map(C), moss = ['#5f8a42', '#527a3a', '#6c9a4c'].map(C);
  const n = Math.ceil(PEAK_R / Q), H = new Map<string, number>(), key = (i: number, j: number) => `${i},${j}`;
  const tall = (i: number, j: number) => H.get(key(i, j)) || 0;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const x = i * Q, z = j * Q, d = Math.hypot(x, z);
    let h = slope(x, z);
    if (d < RIM) h = TOP - 0.25 - Math.min(1, (RIM - d) * 2.2) * 1.0;             // the bowl of the crater
    else if (d < RIM + 0.35) h += (hash(i, j, 5) - 0.5) * 0.5;                        // a jagged rim
    const ax = Math.abs(x);
    if (z > DOOR_Z && ax < 1.55) h = 0;                                                // the forecourt
    else if (z > DOOR_Z - 0.9 && ax < 1.7) h = Math.max(h, 2.5 - ax * 0.25 + (hash(i, 3, 8) - 0.5) * 0.35);   // the cliff around the door
    // the side towards the camera stays low, so the door is seen from the island
    if (x > 1.5 && z > DOOR_Z - 0.35) h = Math.min(h, 0.35 + hash(i, j, 21) * 0.35 + Math.max(0, x - 2.6) * 0.15);
    if (h > 0.05) H.set(key(i, j), Math.max(1, Math.round(h / Q)));
  }
  // the lava finds its way down: from a notch of the rim to the sea, always the lowest neighbour ahead
  const flow = new Set<string>();
  const run = (a0: number, bend: number) => {
    let x = 0, z = 0, a = a0;
    for (let s = 0; s < 90; s++) {
      a += Math.sin(s * 0.33 + a0) * 0.05 + bend; x += Math.cos(a) * Q * 0.6; z += Math.sin(a) * Q * 0.6;
      const d = Math.hypot(x, z); if (d > PEAK_R + 0.3) break; if (d < RIM * 0.6) continue;
      const w = d < 1.6 ? 1 : d > 3.2 ? 2 : 1;
      for (let b = 0; b <= w; b++) { const i = Math.round((x - Math.sin(a) * b * Q) / Q), j = Math.round((z + Math.cos(a) * b * Q) / Q); flow.add(key(i, j)); }
    }
    return new THREE.Vector3(Math.cos(a) * 0.3 + x, 0, z);
  };
  const seaEnd = run(0.12, 0.003); run(2.72, -0.004);
  const inDoor = (x: number, y: number, z: number) => Math.abs(x) < 0.68 && y < 1.55 && z > DOOR_Z - 1.1;
  for (const [k, h0] of H) {
    const [i, j] = k.split(',').map(Number), x = i * Q, z = j * Q, d = Math.hypot(x, z);
    const f = flow.has(k), h = f ? h0 - 1 : h0;
    if (f && h > 0) { for (let y = Math.max(0, Math.min(tall(i + 1, j), tall(i, j + 1), h) - 1); y <= h; y++) hot.set(i, y, j, C(y === h ? '#ffffff' : '#e8c0a0')); }
    // only what can be seen: from a bit under the lowest neighbour up
    const low = Math.min(tall(i + 1, j), tall(i - 1, j), tall(i, j + 1), tall(i, j - 1));
    const from = Math.abs(x) < 1 && z > DOOR_Z - 1.4 ? 0 : Math.max(0, low - 2);
    for (let y = from; y < h; y++) {
      const wy = y * Q; if (inDoor(x, wy, z)) continue;
      const u = hash(i * 3 + y, j * 5 - y, 11), band = Math.sin(wy * 5.2 + vnoise(i + 60, j + 60, 6, 3) * 5);
      let c = band > 0.72 ? ash[Math.floor(u * 3)] : rock[Math.floor(u * 4)];
      if (d < RIM + 0.5 && wy > TOP - 1.1) c = red[Math.floor(u * 3)];
      else if (y === h - 1 && wy < 1.9 && vnoise(i + 90, j + 20, 5, 9) > 0.45 + wy * 0.14) c = moss[Math.floor(u * 3)];
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => flow.has(key(i + a, j + b))) && u < 0.7) c = C(u < 0.35 ? '#2a201c' : '#7a3a22');
      v.set(i, y, j, c);
    }
  }
  const body = new THREE.Mesh(meshVoxels(v, 0, Q / 2, 0, 1), MAT.stone); body.castShadow = body.receiveShadow = true; group.add(body);
  const lava = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 0.75, 0.16) });
  group.add(new THREE.Mesh(meshVoxels(hot, 0, Q / 2, 0, 1), lava));
  const pool = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.5), lava);
  { const c = new Float32Array(72).fill(1); pool.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); } pool.position.y = TOP - 0.62; group.add(pool);

  /* the door of the Alfareros: pale carved stone, so it reads as a way in from far away */
  const S: THREE.BufferGeometry[] = [], P: THREE.BufferGeometry[] = [], z = DOOR_Z, pale = '#cdbb9a', pale2 = '#b8a585', dark = '#8f7f66';
  for (const s of [1, -1]) {
    vbox(S, 0.86 * s, 0.1, z + 0.12, 0.5, 0.2, 0.5, dark);
    for (let k = 0; k < 4; k++) vbox(S, 0.86 * s, 0.38 + k * 0.34, z + 0.1, 0.38 - (k % 2) * 0.04, 0.34, 0.4 - (k % 2) * 0.04, k % 2 ? pale2 : pale);
  }
  vbox(S, 0, 1.72, z + 0.1, 2.3, 0.32, 0.5, pale); vbox(S, 0, 1.93, z + 0.06, 1.8, 0.14, 0.42, pale2); vbox(S, 0, 2.08, z + 0.02, 1.1, 0.18, 0.36, pale);
  for (let k = 0; k < 3; k++) vbox(S, 0, 0.04 + k * 0.0, z + 0.35 + k * 0.3, 1.5 + k * 0.26, 0.08 - k * 0.02, 0.28, k % 2 ? pale2 : dark);
  const fires: THREE.Vector3[] = [];
  for (const s of [1, -1]) {
    const x = 1.38 * s, zz = z + 0.62;
    vbox(S, x, 0.08, zz, 0.4, 0.16, 0.4, dark); vbox(S, x, 0.42, zz, 0.2, 0.55, 0.2, pale2); vbox(S, x, 0.74, zz, 0.42, 0.14, 0.42, pale);
    vbox(P, x, 0.83, zz, 0.28, 0.06, 0.28, '#3a2a20'); fires.push(new THREE.Vector3(x, 0.9, zz));
  }
  if (!open) {
    // blocked by fallen rock, with the fire showing between the stones
    for (const [x, y, w, h, c] of [[-0.42, 0.28, 0.5, 0.56, '#4a3d37'], [0.18, 0.24, 0.66, 0.48, '#5f5049'], [0.52, 0.66, 0.36, 0.5, '#4a3d37'], [-0.1, 0.72, 0.62, 0.46, '#54463f'], [-0.5, 0.86, 0.34, 0.6, '#5f5049'], [0.24, 1.18, 0.7, 0.42, '#4a3d37'], [-0.32, 1.32, 0.56, 0.36, '#54463f']] as [number, number, number, number, string][]) vbox(S, x, y, z - 0.12 + (x * 7 % 1) * 0.06, w, h, 0.4, c);
  } else for (const [x, zz, s] of [[1.0, 0.95, 0.2], [-0.95, 1.2, 0.16], [-1.15, 0.9, 0.12]]) vbox(S, x, s / 2, z + zz, s, s, s, '#54463f');
  // loose rocks and pines of stone at the foot
  for (const [x, zz, s] of [[2.1, 3.1, 0.5], [2.5, 2.7, 0.34], [-2.2, 3.0, 0.42], [-2.6, 2.6, 0.3], [3.5, 1.6, 0.4], [-3.6, 1.3, 0.36]]) { vbox(S, x, s * 0.35, zz, s, s * 0.7, s * 0.9, '#5f5049'); vbox(S, x + s * 0.2, s * 0.75, zz, s * 0.6, s * 0.3, s * 0.6, '#786a62'); }
  for (const m of blockMeshes({ stone: S, bark: P })) group.add(m);

  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.9, 0.2) });
  const lit = (x: number, y: number, zz: number, w: number, h: number, d = 0.03) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glow); m.position.set(x, y, zz); group.add(m); };
  if (open) {
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.7, 0.1), new THREE.MeshBasicMaterial({ color: '#0a0504' })); hole.position.set(0, 0.85, z - 1.05); group.add(hole);
    for (let k = 0; k < 3; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.02, 0.3), new THREE.MeshBasicMaterial({ color: ['#7a4426', '#4e2816', '#28120a'][k] })); st.position.set(0, 0.03, z - 0.12 - k * 0.32); group.add(st); }
    lit(0, 0.2, z - 0.98, 0.9, 0.22); lit(0.1, 0.42, z - 0.98, 0.4, 0.14);
  } else for (const [x, y, w, h] of [[-0.13, 0.5, 0.07, 0.5], [0.02, 0.98, 0.5, 0.06], [0.3, 0.74, 0.07, 0.42], [-0.3, 0.62, 0.3, 0.06], [-0.02, 1.2, 0.07, 0.4], [0.5, 0.38, 0.3, 0.06]]) lit(x, y, z + 0.075, w, h);
  // runes on the lintel: a mountain between two flames
  for (const [x, y] of [[0, 1.78], [-0.07, 1.71], [0.07, 1.71], [-0.14, 1.64], [0.14, 1.64], [-0.62, 1.76], [-0.62, 1.69], [-0.69, 1.66], [0.62, 1.76], [0.62, 1.69], [0.69, 1.66]]) lit(x, y, z + 0.36, 0.06, 0.06);
  return { group, lava, glow, crater: new THREE.Vector3(0, TOP - 0.4, 0), seaEnd, fires };
}
