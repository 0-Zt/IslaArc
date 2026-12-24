import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { vbox, blockMeshes } from '../assets/voxel';
import { hash } from '../core/random';
import { golemModel, type FloorView, type Golem } from './cavebuild';

/* The city of clay (v0.30): streets, houses without a roof (so the rooms stay in sight), a square with
   a long low table, and the bell tower. Every window and street lamp belongs to one neighbourhood
   (the nearest bed): they are one mesh each, that changes from sleeping blue to warm when it wakes. */
type L = THREE.BufferGeometry[];
type Parts = { stone: L; brick: L; plank: L; bark: L; thatch: L };
const P = (): Parts => ({ stone: [], brick: [], plank: [], bark: [], thatch: [] });
const H = (x: number, z: number, s = 0) => hash(x * 13 + s, z * 7 + s * 3, 91 + s);
const pick = <T>(a: T[], x: number, z: number, s = 0) => a[Math.floor(H(x, z, s) * a.length) % a.length];
const flat = (p: Parts, to: THREE.Group) => { for (const m of blockMeshes(p as unknown as Record<string, L>, true)) to.add(m); };

/** Drops the faces nobody can see: the ones underneath and, on floors, everything but the top. */
function lean(p: Parts, top: boolean) {
  for (const l of Object.values(p)) for (const g of l) {
    const n = g.getAttribute('normal'), ix = g.index; if (!ix) continue; const keep: number[] = [];
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), y = n.getY(a); if (top ? y > 0.5 : y > -0.5) keep.push(a, ix.getX(i + 1), ix.getX(i + 2)); }
    g.setIndex(keep);
  }
  return p as unknown as Record<string, L>;
}
export interface Room { who: string; name: string; r: number[] }
export interface CityDef { rooms: Room[]; beds: Record<string, string>; props: Record<string, string> }
export interface CityView { zones: Map<string, THREE.Mesh>; cats: Map<string, { g: THREE.Group; tail: THREE.Group; head: THREE.Group }>; keeper: Golem | null; rope: THREE.Mesh | null; pot: THREE.Vector3 | null }
export const ASLEEP = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.52, 1.15) }), AWAKE = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.5, 0.55) });
export const roomAt = (d: CityDef, x: number, z: number) => d.rooms.find(q => x >= q.r[0] && z >= q.r[1] && x <= q.r[2] && z <= q.r[3]);
/** The neighbourhood of a cell: the figure whose house it is, or the nearest one ('' for the school and the tower). */
export function zoneOf(d: CityDef, x: number, z: number): string {
  const q = roomAt(d, x, z); if (q) return q.who;
  let best = '', m = 1e9; for (const [k, w] of Object.entries(d.beds)) { const [a, b] = k.split(',').map(Number), n = Math.hypot(a - x, b - z); if (n < m) { m = n; best = w; } }
  return best;
}
const WALL: Record<string, string[]> = { arci: ['#c08a62', '#b67f58'], musgo: ['#93a26c', '#889862'], brasa: ['#c06a50', '#b46048'], marea: ['#7294ba', '#688aae'], bruma: ['#a49ac4', '#988eb8'], '': ['#b8a488', '#ac987c'] };
const WOOD: Record<string, string[]> = { arci: ['#94683e', '#8a6038'], musgo: ['#7c6a40', '#746238'], brasa: ['#7a4a38', '#724432'], marea: ['#6c7480', '#646c78'], bruma: ['#746a8c', '#6c6284'], '': ['#8a7050', '#826848'] };
const CLOTH: Record<string, string> = { arci: '#d8925c', musgo: '#7fae4e', brasa: '#d8603a', marea: '#4f8fd0', bruma: '#b4bcf0' };
const FRONT = ['#a8745a', '#b98466', '#94644e', '#a88a74', '#8e7488'], ROOF = ['#7c4a3c', '#6e4238', '#5e5468', '#80543f', '#4e566e'];
const dim = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();

export class CityMaker {
  private win = new Map<string, L>(); private tower: [number, number] | null = null; private table: [number, number] | null = null;
  /** The city is big and only a few streets fit on the screen: it is built in blocks of 8 cells, so the ones out of sight are not drawn. */
  private S = P(); private floor = P(); private blocks = new Map<string, { s: Parts; f: Parts }>();
  private use(x: number, z: number) { const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`, b = this.blocks.get(k) || this.blocks.set(k, { s: P(), f: P() }).get(k)!; this.S = b.s; this.floor = b.f; }
  constructor(private at: (x: number, z: number) => string, private d: CityDef, private W: number, private Hh: number) {
    for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { if (at(x, z) === 'D') this.tower = [x, z]; if (at(x, z) === '+' && at(x - 1, z) === '+' && at(x + 1, z) === '+' && at(x, z - 1) === '+' && at(x, z + 1) === '+') this.table = [x, z]; }
  }
  private lit(zone: string, x: number, y: number, z: number, w: number, h: number, d: number) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); (this.win.get(zone) || this.win.set(zone, []).get(zone)!).push(g); }
  /** Floor, walls and furniture of one cell. Returns false when the shared builder should draw it (water, embers). */
  cell(x: number, z: number): boolean {
    this.use(x, z);
    const { S, at, d } = this, c = at(x, z), cx = x + 0.5, cz = z + 0.5, room = roomAt(d, x, z);
    const open = (a: number, b: number) => { const q = at(a, b); return q !== '#' && q !== '%'; };
    if (c === 'w' || c === 'b') return false;
    if (this.tower && z <= this.tower[1] && Math.abs(x - this.tower[0]) <= 2 && c === '#') { vbox(S.stone, cx, -0.15, cz, 1, 0.3, 1, '#6a6068'); return true; }
    if (c === '#') { this.house(x, z, open); return true; }
    if (c === '%') {
      const who = room?.who || '', w = WALL[who], low = open(x, z - 1), back = !low && open(x, z + 1), h = low ? 0.42 : back ? 1.45 : 0.85;
      if (!this.d.beds || !Object.keys(this.d.beds).length) { const t = low ? 0.42 : back ? 2.3 : 1.3; for (let k = 0; k * 0.42 < t - 0.05; k++) vbox(S.stone, cx + (k % 2 - 0.5) * 0.03, 0.21 + k * 0.42, cz, 1, 0.41, 1, pick(['#9a8478', '#8e7a70', '#a48e80'], x, z, k)); vbox(S.stone, cx, t + 0.06, cz, 1.02, 0.1, 1.02, '#b8a290'); if (back && x % 2 === 0) { this.lit('', cx, 1.4, cz + 0.52, 0.26, 0.6, 0.02); } return true; }
      vbox(S.brick, cx, h / 2, cz, 1, h, 1, pick(w, x, z)); vbox(S.stone, cx, 0.09, cz, 1.03, 0.18, 1.03, '#6e625e'); vbox(S.brick, cx, h + 0.03, cz, 0.98, 0.06, 0.98, dim(w[0], low ? 0.86 : 0.66)); for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (at(x + a, z + b) !== '%') vbox(S.plank, cx + a * 0.44, h + 0.07, cz + b * 0.44, a ? 0.16 : 1.02, 0.1, b ? 0.16 : 1.02, '#d8c0a0');
      if (back && (x + z) % 2 === 0) { vbox(S.plank, cx, 0.92, cz + 0.51, 0.52, 0.52, 0.04, '#6a4a34'); this.lit(who, cx, 0.92, cz + 0.535, 0.4, 0.4, 0.02); vbox(S.plank, cx, 0.92, cz + 0.55, 0.04, 0.4, 0.02, '#6a4a34'); vbox(S.plank, cx, 0.62, cz + 0.58, 0.6, 0.06, 0.14, '#8a6446'); }
      return true;
    }
    // floors: boards inside, cobbles outside, big slabs in the square
    const fl = this.floor;
    if (room) for (let k = 0; k < 2; k++) vbox(fl.plank, cx, -0.15, cz - 0.25 + k * 0.5, 1, 0.3, 0.485, this.d.rooms.length > 1 ? pick(WOOD[room.who], x + k * 5, z, k) : pick(['#7e706e', '#867876', '#766866'], x, z, k));
    else {
      const sq = this.table && Math.abs(x - this.table[0]) <= 5 && Math.abs(z - this.table[1]) <= 4;
      vbox(fl.stone, cx, -0.15, cz, 1, 0.3, 1, sq ? ((x + z) % 2 ? '#948684' : '#8a7c7c') : pick(['#6e6468', '#74686c', '#686064'], x, z));
      if (!sq) for (let k = 0; k < 4; k++) vbox(fl.stone, cx - 0.25 + (k % 2) * 0.5 + (H(x, z, k) - 0.5) * 0.08, 0.008, cz - 0.25 + (k >> 1) * 0.5, 0.4, 0.03, 0.38, pick(['#7e7276', '#867a7c', '#766a70'], x, z, k + 3));
    }
    if (c === '/') {
      vbox(S.stone, cx, 0.07, cz, 0.34, 0.14, 0.34, '#5a5058'); vbox(S.bark, cx, 0.7, cz, 0.1, 1.2, 0.1, '#4a4450'); vbox(S.bark, cx, 1.32, cz, 0.3, 0.06, 0.3, '#4a4450'); vbox(S.bark, cx, 1.68, cz, 0.34, 0.07, 0.34, '#4a4450'); vbox(S.bark, cx, 1.75, cz, 0.16, 0.08, 0.16, '#4a4450');
      this.lit(zoneOf(d, x, z), cx, 1.5, cz, 0.22, 0.28, 0.22);
    } else if (c === 'S' && d.rooms.length > 1) for (let k = 0; k < 4; k++) vbox(S.stone, cx, 0.04 + k * 0.13, cz + 0.05 + k * 0.24, 0.96, 0.14 + k * 0.26, 0.24, k % 2 ? '#a89890' : '#9c8c86');
    else if (c === 'S') { vbox(S.stone, cx, 0.02, cz + 0.2, 0.9, 0.06, 0.5, '#4a4048'); vbox(S.stone, cx, 0.02, cz + 0.4, 0.9, 0.08, 0.2, '#241e26'); }
    else if (c === '>') for (let k = 0; k < 4; k++) vbox(S.stone, cx, 0.06 + k * 0.12, cz + 0.32 - k * 0.22, 0.9, 0.12 + k * 0.24, 0.22, k % 2 ? '#b0a098' : '#a4948c');
    else if (c === 'L') {
      const board = room && room.who === '';
      if (board) { vbox(S.plank, cx, 0.75, cz - 0.1, 0.98, 0.8, 0.08, '#6a4a34'); vbox(S.stone, cx, 0.77, cz - 0.05, 0.86, 0.66, 0.02, '#2e4038'); for (let k = 0; k < 3; k++) vbox(S.stone, cx - 0.06 + k * 0.04, 0.95 - k * 0.16, cz - 0.035, 0.6 - k * 0.1, 0.04, 0.01, '#dfe8e0'); for (const s of [-1, 1]) vbox(S.plank, cx + s * 0.36, 0.2, cz - 0.1, 0.07, 0.4, 0.07, '#6a4a34'); }
      else { vbox(S.stone, cx, 0.4, cz, 0.7, 0.8, 0.2, '#a89890'); vbox(S.stone, cx, 0.83, cz, 0.78, 0.08, 0.26, '#8a7c78'); for (let k = 0; k < 4; k++) vbox(S.stone, cx - 0.04 + (k % 2) * 0.08, 0.24 + k * 0.13, cz + 0.105, 0.44 - (k % 2) * 0.12, 0.035, 0.01, '#5a4e50'); }
    } else if (c === 'y') this.bed(cx, cz, d.beds[`${x},${z}`]);
    else if (c === 'z') this.prop(d.props[`${x},${z}`], cx, cz, room?.who || '');
    else if (c === 'e' && at(x - 1, z) === 'e' && at(x + 1, z) === 'e') {
      vbox(S.stone, cx, 0.16, cz, 2.9, 0.32, 0.92, '#b0a29c'); vbox(S.stone, cx, 0.34, cz, 3, 0.06, 1, '#c4b6ae'); vbox(S.thatch, cx, 0.36, cz, 2.6, 0.04, 0.66, '#4a90b8'); for (const s of [-0.8, 0.3, 0.9]) vbox(S.thatch, cx + s, 0.385, cz + s * 0.15, 0.4, 0.01, 0.05, '#bfe6f6');
      vbox(S.stone, cx, 0.6, cz, 0.3, 0.6, 0.3, '#a4968f'); vbox(S.stone, cx, 0.92, cz, 0.62, 0.1, 0.5, '#c4b6ae'); vbox(S.brick, cx, 1.06, cz, 0.18, 0.2, 0.16, '#c98655'); vbox(S.brick, cx, 1.24, cz, 0.22, 0.18, 0.2, '#d49a6a');
    }
    if (this.table && x === this.table[0] && z === this.table[1]) {
      vbox(S.plank, cx, 0.38, cz, 2.9, 0.1, 1.7, '#a87848'); vbox(S.thatch, cx, 0.44, cz, 2.94, 0.02, 0.6, '#e8d8b8'); for (const a of [-1.25, 1.25]) for (const b of [-0.65, 0.65]) vbox(S.bark, cx + a, 0.18, cz + b, 0.14, 0.36, 0.14, '#7a5432');
      [[-0.95, 0.58], [0, 0.62], [0.95, 0.58], [-0.5, -0.6], [0.5, -0.6]].forEach(([a, b], k) => { const col = Object.values(CLOTH)[k], out = b > 0 ? 1.12 : -1.12; vbox(S.stone, cx + a, 0.46, cz + b, 0.34, 0.05, 0.3, '#f0e6d8'); vbox(S.stone, cx + a, 0.49, cz + b, 0.22, 0.02, 0.2, col); vbox(S.bark, cx + a + 0.23, 0.46, cz + b, 0.05, 0.03, 0.24, '#8a6a42'); vbox(S.plank, cx + a, 0.2, cz + out, 0.4, 0.07, 0.36, '#94683e'); vbox(S.thatch, cx + a, 0.25, cz + out, 0.34, 0.04, 0.3, col); vbox(S.bark, cx + a, 0.09, cz + out, 0.26, 0.18, 0.22, '#7a5432'); });
      vbox(S.bark, cx, 0.6, cz, 0.56, 0.3, 0.5, '#5a4c50'); vbox(S.bark, cx, 0.76, cz, 0.64, 0.05, 0.56, '#6e5e62'); vbox(S.thatch, cx, 0.785, cz, 0.46, 0.02, 0.4, '#e09a48'); for (const s of [-1, 1]) vbox(S.bark, cx + s * 0.35, 0.66, cz, 0.1, 0.06, 0.16, '#6e5e62');
    }
    return true;
  }
  private house(x: number, z: number, open: (a: number, b: number) => boolean) {
    const { S, at } = this, big = this.d.rooms.length > 1, cx = x + 0.5, cz = z + 0.5, zone = zoneOf(this.d, x, z), near = [-1, 0, 1].some(a => [-1, 0, 1].some(b => open(x + a, z + b)));
    if (!near || !big) {
      // roofs seen from above, some with a chimney
      const h = 0.75 + H(x >> 1, z >> 1, 3) * 0.5, r = pick(ROOF, x >> 1, z >> 1, 4);
      if (!big) { vbox(S.stone, cx, 0.5, cz, 1, 1, 1, '#2a2226'); return; }
      if ([-1, 0, 1].some(a => at(x + a, z - 1) === '%')) { vbox(S.brick, cx, 0.15, cz, 1, 0.3, 1, '#4e6a42'); if (H(x, z, 6) < 0.5) vbox(S.thatch, cx, 0.38, cz, 0.6, 0.2, 0.5, '#5f8a4a'); return; }
      this.roof(x, z, h, r);
      if (H(x, z, 5) < 0.14) { vbox(S.stone, cx, h + 0.42, cz, 0.26, 0.5, 0.26, '#8a7672'); vbox(S.stone, cx, h + 0.68, cz, 0.34, 0.06, 0.34, '#a08c86'); }
      return;
    }
    if (open(x, z - 1)) {   // in front of a street: a garden wall with plants
      vbox(S.stone, cx, 0.17, cz, 1, 0.34, 1, pick(['#86787a', '#7e7074'], x, z)); vbox(S.stone, cx, 0.36, cz - 0.3, 1, 0.07, 0.34, '#a49690');
      for (let k = 0; k < 3; k++) vbox(S.thatch, cx - 0.3 + k * 0.3, 0.42 + H(x, z, k) * 0.12, cz + 0.12, 0.28, 0.24, 0.42, pick(['#5f8a4a', '#6a9850', '#547c42'], x, z, k)); if (H(x, z, 9) < 0.5) vbox(S.thatch, cx + 0.1, 0.62, cz + 0.16, 0.12, 0.1, 0.12, pick(['#f0a0b8', '#ffd86a', '#ffffff'], x, z)); return;
    }
    const face = open(x, z + 1), h = face ? 1.4 + H(x >> 1, z, 7) * 0.35 : 1.0, col = pick(FRONT, x >> 1, z, 8), r = pick(ROOF, x >> 1, z, 4);
    vbox(S.brick, cx, h / 2, cz, 1, h, 1, col); vbox(S.stone, cx, 0.1, cz, 1.02, 0.2, 1.02, '#665a5c'); for (let k = 0; k < 3; k++) vbox(S.brick, cx, h + 0.05 + k * 0.15, cz + 0.3 - k * 0.3, 1.02, 0.16, face ? 0.6 : 0.42, dim(r, 0.92 + k * 0.12 + H(x, z, k) * 0.06));
    if (!face) { for (const s of [-1, 1]) if (open(x + s, z) && z % 3 === 0) { vbox(S.plank, cx + s * 0.51, 0.62, cz, 0.04, 0.4, 0.4, '#5a3e30'); this.lit(zone, cx + s * 0.535, 0.62, cz, 0.02, 0.24, 0.24); } return; }
    if (x % 2) { vbox(S.plank, cx, 0.36, cz + 0.51, 0.46, 0.66, 0.04, '#6a4432'); vbox(S.plank, cx, 0.36, cz + 0.53, 0.36, 0.58, 0.02, pick(['#8a5a3c', '#5a7a8a', '#7a8a52', '#9a5a4a'], x, z)); vbox(S.bark, cx + 0.12, 0.34, cz + 0.55, 0.05, 0.05, 0.03, '#f2c14e'); vbox(S.stone, cx, 0.05, cz + 0.62, 0.56, 0.08, 0.22, '#a49690'); this.lit(zone, cx, 0.86, cz + 0.52, 0.3, 0.12, 0.02); }
    else { vbox(S.plank, cx, 0.8, cz + 0.51, 0.5, 0.5, 0.04, '#5a3e30'); this.lit(zone, cx, 0.8, cz + 0.535, 0.38, 0.38, 0.02); vbox(S.plank, cx, 0.8, cz + 0.55, 0.04, 0.38, 0.02, '#5a3e30'); vbox(S.plank, cx, 0.5, cz + 0.6, 0.56, 0.1, 0.18, '#8a6446'); for (let k = 0; k < 3; k++) vbox(S.thatch, cx - 0.16 + k * 0.16, 0.6, cz + 0.6, 0.12, 0.12, 0.12, pick(['#6a9850', '#f0a0b8', '#ffd86a'], x, z, k)); }
  }
  /** A gable roof over a block of two by two cells: two slopes of tiles in steps, with the eaves in shade. */
  private roof(x: number, z: number, h: number, c: string) {
    const { S } = this, cx = x + 0.5, back = (z & 1) === 0, sg = back ? 1 : -1, cz = z + 0.5;
    vbox(S.brick, cx, h / 2, cz, 1, h, 0.96, '#4c3a38');
    for (let k = 0; k < 3; k++) vbox(S.brick, cx + ((x & 1) ? -0.02 : 0.02), h + 0.05 + k * 0.17, cz + sg * (-0.36 + k * 0.33), 0.96, 0.17, 0.36, dim(c, (back ? 0.72 : 1) * (0.86 + k * 0.08 + H(x, z, k) * 0.07)));
    if (!back) vbox(S.brick, cx + ((x & 1) ? -0.02 : 0.02), h + 0.5, z, 0.98, 0.08, 0.22, dim(c, 1.25));
  }
  private bed(cx: number, cz: number, who: string) {
    const { S } = this, col = CLOTH[who] || '#c8a070';
    vbox(S.plank, cx, 0.14, cz, 0.78, 0.2, 0.98, '#8a6240'); vbox(S.plank, cx, 0.36, cz - 0.46, 0.84, 0.5, 0.08, '#a07448'); vbox(S.plank, cx, 0.24, cz + 0.46, 0.84, 0.26, 0.08, '#a07448');
    vbox(S.thatch, cx, 0.29, cz, 0.7, 0.12, 0.86, '#efe6d6'); vbox(S.thatch, cx, 0.38, cz - 0.28, 0.48, 0.1, 0.24, '#ffffff'); vbox(S.thatch, cx, 0.35, cz + 0.14, 0.76, 0.1, 0.56, col); vbox(S.thatch, cx, 0.41, cz - 0.1, 0.77, 0.03, 0.12, '#fff4e0'); if (who === 'brasa') for (let k = 0; k < 2; k++) vbox(S.thatch, cx, 0.45 + k * 0.09, cz + 0.16, 0.74, 0.08, 0.5, k ? '#e8a050' : '#a84030');
  }
  private prop(kind: string, cx: number, cz: number, who: string) {
    const { S } = this, W1 = '#94683e', W2 = '#7a5432', b = (l: L, x: number, y: number, z: number, w: number, h: number, d: number, c: string) => vbox(l, cx + x, y, cz + z, w, h, d, c);
    const legs = (h: number, w: number, d: number) => { for (const a of [-1, 1]) for (const e of [-1, 1]) b(S.bark, a * w, h / 2, e * d, 0.08, h, 0.08, W2); };
    const chair = (x: number, z: number, s: number) => { b(S.plank, x, 0.24 * s, z, 0.4 * s, 0.07 * s, 0.38 * s, W1); b(S.plank, x, 0.48 * s, z - 0.17 * s, 0.4 * s, 0.44 * s, 0.06 * s, '#a07448'); for (const a of [-1, 1]) for (const e of [-1, 1]) b(S.bark, x + a * 0.16 * s, 0.11 * s, z + e * 0.15 * s, 0.06 * s, 0.22 * s, 0.06 * s, W2); };
    switch (kind) {
      case 'banco': b(S.plank, 0, 0.44, 0, 0.92, 0.08, 0.56, W1); legs(0.4, 0.38, 0.2); b(S.bark, -0.2, 0.52, 0, 0.3, 0.06, 0.06, W2); b(S.stone, -0.34, 0.53, 0, 0.1, 0.1, 0.16, '#9aa3ad'); b(S.stone, 0.2, 0.5, 0.05, 0.28, 0.03, 0.1, '#b8c0c8'); b(S.brick, 0.3, 0.54, -0.14, 0.14, 0.12, 0.14, who === 'brasa' ? '#e8c890' : '#c98655'); break;
      case 'perchero': b(S.plank, 0, 0.75, -0.3, 0.94, 0.12, 0.06, W1); for (let k = 0; k < 5; k++) { b(S.bark, -0.36 + k * 0.18, 0.7, -0.24, 0.04, 0.04, 0.1, W2); } b(S.thatch, -0.36, 0.52, -0.22, 0.14, 0.34, 0.06, '#d8925c'); for (const a of [-0.42, 0.42]) b(S.bark, a, 0.4, -0.3, 0.07, 0.8, 0.07, W2); break;
      case 'repisa': for (const y of [0.3, 0.66]) b(S.plank, 0, y, -0.2, 0.94, 0.06, 0.34, W1); for (const a of [-0.44, 0.44]) b(S.plank, a, 0.42, -0.2, 0.06, 0.84, 0.34, W2); Object.values(CLOTH).forEach((c, k) => { b(S.brick, -0.32 + k * 0.16, 0.75, -0.16, 0.11, 0.12, 0.11, '#e8d4bc'); b(S.brick, -0.32 + k * 0.16, 0.75, -0.1, 0.05, 0.05, 0.02, c); }); b(S.brick, 0.1, 0.4, -0.16, 0.24, 0.14, 0.2, '#b87850'); break;
      case 'silla': chair(0, 0, 1.15); break;
      case 'sillas': chair(-0.05, -0.2, 2.1); for (let k = 0; k < 5; k++) chair(-1.2 + k * 0.42 - 0.6, 1.3, 0.8); break;
      case 'macetas': for (const [x, z, h] of [[-0.26, -0.1, 0.3], [0.2, -0.16, 0.38], [0.02, 0.26, 0.24]]) { b(S.brick, x, h / 2, z, 0.3, h, 0.3, '#c0704a'); b(S.brick, x, h, z, 0.36, 0.07, 0.36, '#d08458'); b(S.stone, x, h + 0.04, z, 0.26, 0.02, 0.26, '#4a3424'); b(S.plank, x + 0.05, h + 0.14, z, 0.14, 0.1, 0.02, '#f0e6d8'); } break;
      case 'regadera': b(S.stone, 0, 0.18, 0, 0.34, 0.32, 0.3, '#7a98a8'); b(S.stone, 0.26, 0.26, 0, 0.24, 0.07, 0.07, '#7a98a8'); b(S.stone, 0.38, 0.32, 0, 0.08, 0.16, 0.16, '#90aebc'); b(S.stone, -0.22, 0.26, 0, 0.06, 0.26, 0.07, '#90aebc'); b(S.thatch, 0, 0.345, 0, 0.26, 0.01, 0.22, '#7ec8f0'); break;
      case 'lena': for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) { b(S.bark, -0.33 + k * 0.22 + r * 0.11, 0.1 + r * 0.19, 0, 0.2, 0.18, 0.44, k % 2 ? '#7a5432' : '#6a4828'); b(S.plank, -0.33 + k * 0.22 + r * 0.11, 0.1 + r * 0.19, 0.225, 0.14, 0.12, 0.01, '#d8b080'); } break;
      case 'ventana': b(S.plank, 0, 0.6, -0.3, 0.9, 0.8, 0.06, '#8a6446'); b(S.thatch, 0, 0.6, -0.26, 0.76, 0.66, 0.02, '#8ecbea'); b(S.thatch, 0, 0.36, -0.245, 0.76, 0.18, 0.02, '#7fae4e'); b(S.thatch, 0.16, 0.74, -0.245, 0.2, 0.2, 0.02, '#ffd84a'); for (const [x, y] of [[0, 0.16], [0, -0.16], [0.16, 0], [-0.16, 0]]) b(S.thatch, 0.16 + x, 0.74 + y, -0.245, 0.05, 0.05, 0.02, '#ffd84a'); break;
      case 'red': for (let k = 0; k < 4; k++) b(S.thatch, (k % 2 - 0.5) * 0.08, 0.06 + k * 0.09, 0, 0.62 - k * 0.08, 0.08, 0.5 - k * 0.06, k % 2 ? '#c8b890' : '#b8a880'); for (const a of [-0.24, 0, 0.24]) b(S.brick, a, 0.4, 0.1, 0.1, 0.1, 0.1, '#e0683c'); b(S.plank, 0.2, 0.42, -0.1, 0.16, 0.02, 0.1, '#ffffff'); break;
      case 'tina': b(S.plank, 0, 0.12, 0, 0.9, 0.24, 0.6, W2); for (const s of [-1, 1]) { b(S.plank, 0, 0.32, s * 0.3, 0.96, 0.24, 0.08, W1); b(S.plank, s * 0.45, 0.34, 0, 0.08, 0.28, 0.6, W1); } b(S.thatch, 0, 0.32, 0, 0.8, 0.04, 0.52, '#5aa8d8'); b(S.bark, 0.5, 0.5, 0, 0.1, 0.1, 0.1, W2); break;
      case 'frasco': b(S.plank, 0, 0.22, 0, 0.5, 0.44, 0.44, W1); b(S.stone, 0, 0.62, 0, 0.3, 0.36, 0.26, '#c8ecf4'); b(S.thatch, 0, 0.56, 0, 0.31, 0.2, 0.27, '#4f8fd0'); b(S.bark, 0, 0.83, 0, 0.18, 0.07, 0.16, '#b08850'); break;
      case 'espejo': b(S.plank, 0, 0.62, -0.2, 0.6, 1.1, 0.08, '#8a7ab0'); b(S.stone, 0, 0.64, -0.15, 0.46, 0.92, 0.02, '#cfe0f4'); b(S.stone, 0.08, 0.8, -0.135, 0.06, 0.4, 0.01, '#ffffff'); b(S.plank, 0, 0.05, -0.15, 0.66, 0.1, 0.3, '#746a9c'); break;
      case 'farol': b(S.plank, 0, 0.2, 0, 0.44, 0.4, 0.4, W1); b(S.bark, 0, 0.43, 0, 0.26, 0.05, 0.26, '#4a4450'); b(S.stone, 0, 0.56, 0, 0.18, 0.22, 0.18, '#8a94a8'); b(S.bark, 0, 0.7, 0, 0.26, 0.06, 0.26, '#4a4450'); b(S.thatch, 0.1, 0.5, 0.15, 0.14, 0.12, 0.01, '#fff4e0'); break;
      case 'pupitre': b(S.plank, 0, 0.38, -0.1, 0.8, 0.07, 0.44, W1); legs(0.34, 0.32, 0.1); b(S.thatch, -0.1, 0.42, -0.1, 0.26, 0.02, 0.2, '#fff8ea'); b(S.bark, 0.2, 0.43, -0.1, 0.18, 0.03, 0.03, '#2a2624'); b(S.plank, 0, 0.2, 0.34, 0.5, 0.07, 0.24, '#a07448'); break;
      case 'globo': b(S.bark, 0, 0.12, 0, 0.36, 0.08, 0.36, W2); b(S.bark, 0, 0.24, 0, 0.08, 0.2, 0.08, W2); b(S.brick, 0, 0.54, 0, 0.4, 0.4, 0.4, '#5a90b8'); b(S.brick, 0, 0.54, 0, 0.46, 0.24, 0.3, '#5a90b8'); b(S.brick, 0.06, 0.6, 0.205, 0.16, 0.12, 0.02, '#7fae4e'); b(S.brick, -0.12, 0.46, 0.205, 0.1, 0.08, 0.02, '#d8b070'); b(S.brick, 0.08, 0.62, 0.22, 0.05, 0.05, 0.01, '#ffd84a'); break;
      case 'pan': b(S.plank, 0, 0.4, 0, 0.94, 0.08, 0.6, W1); legs(0.36, 0.4, 0.22); for (const a of [-0.44, 0.44]) b(S.bark, a, 0.8, -0.22, 0.06, 0.8, 0.06, W2); for (let k = 0; k < 5; k++) b(S.thatch, -0.4 + k * 0.2, 1.2, 0, 0.2, 0.06, 0.7, k % 2 ? '#fff4e0' : '#d8603a'); for (let k = 0; k < 4; k++) b(S.brick, -0.3 + k * 0.2, 0.5, 0.05 + (k % 2) * 0.1, 0.16, 0.12, 0.24, k === 2 ? '#e8b060' : '#b87850'); break;
      case 'carretilla': b(S.plank, 0, 0.32, 0, 0.56, 0.24, 0.7, W1); b(S.bark, 0, 0.14, -0.4, 0.1, 0.28, 0.28, W2); for (const s of [-1, 1]) b(S.bark, s * 0.24, 0.34, 0.46, 0.06, 0.06, 0.4, W2); for (let k = 0; k < 6; k++) b(S.brick, -0.14 + (k % 2) * 0.28, 0.48 + (k > 3 ? 0.13 : 0), -0.2 + ((k >> 1) % 2) * 0.24, 0.24, 0.12, 0.2, k % 2 ? '#c0623e' : '#b05838'); break;
      case 'tablon': for (const a of [-0.36, 0.36]) b(S.bark, a, 0.5, 0, 0.08, 1, 0.08, W2); b(S.plank, 0, 0.72, 0, 0.9, 0.6, 0.06, W1); b(S.plank, 0, 1.06, 0, 1, 0.08, 0.2, '#a8553c'); b(S.thatch, 0, 0.72, 0.04, 0.32, 0.36, 0.01, '#fff8ea'); b(S.bark, 0, 0.87, 0.05, 0.04, 0.04, 0.02, '#d9463c'); break;
      case 'baldes': for (const [x, z] of [[-0.22, 0.05], [0.16, 0.14]]) { b(S.plank, x, 0.17, z, 0.3, 0.34, 0.3, W1); b(S.bark, x, 0.24, z, 0.32, 0.04, 0.32, '#5a5a62'); b(S.thatch, x, 0.345, z, 0.24, 0.01, 0.24, '#7ec8f0'); } b(S.bark, 0.36, 0.6, -0.26, 0.05, 1.1, 0.05, W2); b(S.thatch, 0.36, 0.12, -0.26, 0.24, 0.24, 0.12, '#d8b860'); break;
      case 'platos': b(S.plank, 0, 0.3, 0, 0.6, 0.6, 0.5, W1); for (let k = 0; k < 6; k++) b(S.stone, (k % 2) * 0.02, 0.63 + k * 0.05, 0, 0.36, 0.04, 0.34, k % 2 ? '#f0e6d8' : '#e0d2c0'); break;
      default: b(S.plank, 0, 0.3, 0, 0.6, 0.6, 0.6, W1);
    }
  }
  /** What lies beyond the map (more roofs), the tower, the cats and the keeper. */
  finish(root: THREE.Group, v: FloorView): CityView {
    const { at, W, Hh } = this, out: CityView = { zones: new Map(), cats: new Map(), keeper: null, rope: null, pot: null };
    const big = this.d.rooms.length > 1;
    if (big) for (let z = -7; z < Hh + 9; z++) for (let x = -5; x < W + 5; x++) {
      if (x >= 0 && z >= 0 && x < W && z < Hh || this.tower && z < 0 && Math.abs(x - this.tower[0]) <= 3) continue;
      this.use(x, z); const h = 0.7 + H(x >> 1, z >> 1, 3) * 0.6, r = pick(ROOF, x >> 1, z >> 1, 4); this.roof(x, z, h, r);
    }
    if (this.table) out.pot = new THREE.Vector3(this.table[0] + 0.5, 0.85, this.table[1] + 0.5);
    const bellAt = (x: number, y: number, z: number, s: number) => { const g = new THREE.Group(), p = P(); vbox(p.bark, 0, -0.14, 0, 0.3, 0.2, 0.3, '#c89a3c'); vbox(p.bark, 0, -0.4, 0, 0.5, 0.34, 0.5, '#dcae48'); vbox(p.bark, 0, -0.62, 0, 0.7, 0.14, 0.7, '#e8c060'); vbox(p.bark, 0, -0.74, 0, 0.14, 0.14, 0.14, '#7a5a2a'); flat(p, g); g.scale.setScalar(s); g.position.set(x, y, z); root.add(g); v.bell = g; };
    if (this.tower) {
      const [tx, tz] = this.tower; this.use(tx, tz); const S = this.S, cx = tx + 0.5, T = ['#c0957a', '#b68a70'];
      for (const s of [-1, 1]) { for (let a = 1; a <= 2; a++) { vbox(S.brick, cx + s * a, 0.75, tz + 0.5, 1, 1.5, 0.9, T[a % 2]); vbox(S.stone, cx + s * a, 1.54, tz + 0.5, 1.04, 0.1, 1, '#d8c0a8'); } this.lit('', cx + s * 1.5, 0.85, tz + 0.96, 0.3, 0.5, 0.02); for (let z = 0; z < tz; z++) { vbox(S.brick, cx + s * 2, 0.75, z + 0.5, 1, 1.5, 1, T[z % 2]); vbox(S.stone, cx + s * 2, 1.54, z + 0.5, 1.04, 0.1, 1.02, '#d8c0a8'); } }
      vbox(S.brick, cx, 1.75, tz + 0.5, 1.1, 0.24, 1, '#d8c0a8');
      for (let k = 0; k < 9; k++) { const w = 3.7 - k * 0.09; vbox(S.brick, cx, 0.45 + k * 0.9, -1.6, w, 0.9, 3.1, T[k % 2]); if (k > 1 && k % 2 === 0) for (const s of [-0.9, 0.9]) this.lit('', cx + s, 0.45 + k * 0.9, -0.04, 0.34, 0.5, 0.02); }
      vbox(S.stone, cx, 8.2, -1.6, 4, 0.2, 3.5, '#d8c0a8'); for (const a of [-1.5, 1.5]) for (const b of [-1.2, 1.2]) vbox(S.brick, cx + a, 9, -1.6 + b, 0.4, 1.6, 0.4, T[0]); for (let k = 0; k < 4; k++) vbox(S.brick, cx, 9.9 + k * 0.3, -1.6, 4.1 - k * 1, 0.3, 3.6 - k * 0.9, '#566894'); bellAt(cx, 9.75, -1.6, 1.5);
    } else if (!big) {
      const W2 = W / 2; this.use(5, 4); const S = this.S; bellAt(W2, 5.3, 1.6, 1.5); vbox(S.bark, W2, 5.45, 1.6, 4.4, 0.24, 0.3, '#6a4a34');
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.4, 0.06), new THREE.MeshLambertMaterial({ color: '#d8c090' })); r.position.set(W2 + 0.95, 3.2, 2.75); root.add(r); out.rope = r;
      vbox(S.stone, W2, 0.012, 4.4, 2.6, 0.02, 2.2, '#8a7a7a'); vbox(S.stone, W2, 0.02, 4.4, 1.2, 0.02, 1, '#3a2c30'); for (let k = 0; k < 4; k++) vbox(S.bark, W2 - 0.45 + k * 0.3, 0.04, 4.4, 0.08, 0.05, 1, '#5a5a62');   // the grate over the great oven
    }
    for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) {
      const c = at(x, z); if (c !== 'v' && c !== '@') continue;
      const G = new THREE.Group(); G.position.set(x + 0.5, 0, z + 0.5); root.add(G);
      if (c === '@') { out.keeper = keeper(G); continue; }
      const cat = catModel(pick(CATS, x, z, 11)); G.add(cat.g); G.rotation.y = (H(x, z, 12) - 0.5) * 1.6; out.cats.set(`${x},${z}`, cat);
    }
    for (const b of this.blocks.values()) { for (const m of blockMeshes(lean(b.s, false), true)) root.add(m); for (const m of blockMeshes(lean(b.f, true), true)) { m.castShadow = false; root.add(m); } }
    for (const [k, l] of this.win) { const m = new THREE.Mesh(mergeGeometries(l), ASLEEP); root.add(m); out.zones.set(k, m); }
    return out;
  }
}
export const CATS: [string, string][] = [['#d08a50', '#f0d0a0'], ['#8a6a5a', '#e8dcd0'], ['#c8bcb0', '#ffffff'], ['#6a5e68', '#b8a8b0'], ['#b8603c', '#f0c090']];
/** A small clay cat, sitting. The tail and the head are apart so they can move. */
export function catModel([c, l]: [string, string]) {
  const g = new THREE.Group(), p = P(), tail = new THREE.Group(), head = new THREE.Group();
  vbox(p.brick, 0, 0.15, -0.04, 0.22, 0.26, 0.28, c); vbox(p.brick, 0, 0.16, 0.1, 0.14, 0.22, 0.06, l); for (const s of [-1, 1]) { vbox(p.brick, s * 0.06, 0.05, 0.13, 0.07, 0.1, 0.08, l); vbox(p.brick, s * 0.12, 0.08, -0.06, 0.07, 0.14, 0.2, c); } flat(p, g);
  const h = P(); vbox(h.brick, 0, 0.09, 0, 0.25, 0.19, 0.2, c); vbox(h.brick, 0, 0.05, 0.1, 0.12, 0.08, 0.04, l); vbox(h.brick, 0, 0.08, 0.125, 0.04, 0.03, 0.02, '#c86a6a'); for (const s of [-1, 1]) { vbox(h.brick, s * 0.085, 0.22, -0.01, 0.07, 0.09, 0.05, c); vbox(h.brick, s * 0.07, 0.11, 0.105, 0.045, 0.05, 0.02, '#2a201c'); vbox(h.brick, s * 0.06, 0.125, 0.115, 0.018, 0.018, 0.015, '#ffffff'); } flat(h, head); head.position.set(0, 0.27, 0.05); g.add(head);
  const t = P(); vbox(t.brick, 0, 0.02, -0.1, 0.06, 0.06, 0.2, c); vbox(t.brick, 0, 0.09, -0.19, 0.06, 0.16, 0.06, c); vbox(t.brick, 0, 0.18, -0.19, 0.055, 0.06, 0.055, l); flat(t, tail); tail.position.set(0, 0.04, -0.16); g.add(tail);
  return { g, tail, head };
}
const GOLD = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.82, 0.36) });
/** The one who rings the bell: taller than a door, old clay with its cracks filled, an empty hollow in the chest. */
export function keeper(G: THREE.Group): Golem {
  const m = golemModel(G, { base: '#a87a5c', body: '#b98a68', light: '#c89a76', dark: '#946a50', crack: GOLD });
  G.scale.setScalar(1.45); m.torso.rotation.x = 0.06; m.head.rotation.x = 0.1; m.armL.rotation.x = m.armR.rotation.x = -0.1;
  const p = P(); vbox(p.stone, 0, 0.34, 0.415, 0.34, 0.34, 0.02, '#5a4038'); vbox(p.stone, 0, 0.34, 0.428, 0.26, 0.26, 0.02, '#120c0c'); flat(p, m.torso);
  for (const e of m.eyes) e.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 0.62, 0.5) });
  return m;
}
