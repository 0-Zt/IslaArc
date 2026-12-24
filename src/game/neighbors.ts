import * as THREE from 'three';
import { on, emit } from '../core/events';
import { scene } from '../render/renderer';
import { angleLerp } from '../core/random';
import { tileUnder, tileAt, topY, walkable, landTiles, DIRS, type Tile } from '../world/island';
import { puff } from '../world/particles';
import { vbox, blockMeshes } from '../assets/voxel';
import { buildings, isDone, levelOf, buildingDef, type Building } from './buildings';
import { bfs } from './crew';
import { itemAt, collectAt } from './beach';
import { traderHere } from './trader';
import { sfx } from '../audio/sfx';
import { nightK } from '../render/daynight';
import { catModel } from '../world/citybuild';
import { S, gain, isFull, type ResKey } from './state';

/* Neighbours with a trade (v0.25): small clay animals that come to live on the island when it has
   something for them. Each one does a single clear job, forever, with the same simple mind as the
   figures: look around, pick what is needed, walk there. They ask for nothing.
   - The carrier ant arrives with three helper posts and a storehouse: it walks from post to post,
     loads what lies around and takes it to the store (a little extra each trip).
   - The guardian crab arrives with the second level of the pier: it opens the crates the sea leaves
     and calls out when there is a bottle or the trading boat. */

export type NeighborId = 'hormiga' | 'cangrejo' | 'gato';
export interface NeighborDef { id: NeighborId; name: string; trade: string; how: string; hello: string; color: string; ready: () => boolean; lines: string[] }
const posts = () => buildings.filter(b => isDone(b) && (buildingDef(b.type) as any).makes);
const store = () => buildings.find(b => b.type === 'almacen' && (isDone(b) || b.up > 0));
const pier = () => buildings.find(b => b.type === 'muelle' && (isDone(b) || b.up > 0));
export const NEIGHBORS: NeighborDef[] = [
  { id: 'hormiga', name: 'Tuca, la hormiga cargadora', trade: 'Recorre los puestos y lleva al almacén lo que quedó en el suelo: 3 materiales más por viaje.', how: 'Llega cuando la isla tiene almacén y tres puestos de ayudantes.', hello: 'Vio tanta carga suelta que se quedó.', color: '#a8482e', ready: () => posts().length >= 3 && !!store(), lines: ['¡Permiso, permiso!', 'Yo llevo eso.', 'Uno más y descanso. O dos.', 'Pesa. Me gusta.'] },
  { id: 'cangrejo', name: 'Pinza, el cangrejo guardián', trade: 'Cuida la playa: abre las cajas que deja el mar y avisa si hay una botella o si llegó el barco de Tito.', how: 'Llega cuando el muelle tiene su segundo nivel, con la balsa.', hello: 'Un muelle así necesita guardián, dice.', color: '#e0683c', ready: () => levelOf('muelle') >= 2, lines: ['¡Alto! Ah, eres tú.', 'Todo en orden por la orilla.', 'De lado se piensa mejor.', 'Hoy no pasó ninguna gaviota.'] },
  { id: 'gato', name: 'Migas, la gata de la ciudad', trade: 'Se pasea, duerme al sol y a veces deja un regalo: algo que encontró por ahí.', how: 'Llega cuando se encuentran los siete gatos de la ciudad de arcilla.', hello: 'Subió sola desde la ciudad. Nadie la invitó, dice, pero tampoco nadie la echó.', color: '#c8945c', ready: () => !!S.flags.gatosTodos, lines: ['Miau.', 'Prrr…', '(te ignora con cariño)', 'Miau. Miau.', '(mira un punto fijo en el aire)'] },
];
export const livesHere = (id: NeighborId) => !!S.flags['vecino_' + id];

/* ---------- models ---------- */
interface Body { root: THREE.Group; tail?: THREE.Object3D; legs: THREE.Object3D[]; load?: THREE.Mesh; claws?: THREE.Object3D[] }
const V = (L: THREE.BufferGeometry[]) => { const g = new THREE.Group(); for (const m of blockMeshes({ clay: L })) g.add(m); return g; };
function ant(): Body {
  const root = new THREE.Group(), L: THREE.BufferGeometry[] = [], c = '#a8482e', d = '#8a3822';
  vbox(L, 0, 0.17, -0.2, 0.22, 0.2, 0.26, c); vbox(L, 0, 0.2, -0.2, 0.18, 0.22, 0.2, c); vbox(L, 0, 0.17, -0.27, 0.23, 0.04, 0.06, d);
  vbox(L, 0, 0.16, 0, 0.14, 0.13, 0.16, d); vbox(L, 0, 0.21, 0.17, 0.22, 0.2, 0.19, c);
  for (const s of [1, -1]) { vbox(L, 0.065 * s, 0.24, 0.27, 0.05, 0.07, 0.02, '#1f140e'); vbox(L, 0.055 * s, 0.26, 0.28, 0.02, 0.02, 0.02, '#ffffff'); vbox(L, 0.06 * s, 0.35, 0.2, 0.025, 0.12, 0.025, d); vbox(L, 0.08 * s, 0.41, 0.24, 0.05, 0.04, 0.07, '#f2c14e'); }
  vbox(L, 0, 0.32, 0.15, 0.24, 0.03, 0.2, '#f2c14e'); vbox(L, 0, 0.35, 0.13, 0.15, 0.05, 0.13, '#e0a838');   // a little porter's cap
  root.add(V(L));
  const legs: THREE.Object3D[] = [];
  for (const s of [1, -1]) for (const z of [-0.07, 0.0, 0.08]) { const P: THREE.BufferGeometry[] = []; vbox(P, 0.06 * s, -0.01, 0, 0.12, 0.035, 0.035, d); vbox(P, 0.12 * s, -0.06, 0, 0.035, 0.12, 0.035, d); const g = V(P); g.position.set(0.06 * s, 0.13, z); root.add(g); legs.push(g); }
  const load = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.26), new THREE.MeshLambertMaterial({ color: '#c08a50' })); load.position.set(0, 0.44, -0.13); load.castShadow = true; load.visible = false; root.add(load);
  return { root, legs, load };
}
function crab(): Body {
  const root = new THREE.Group(), L: THREE.BufferGeometry[] = [], c = '#e0683c', d = '#b84c2a';
  vbox(L, 0, 0.17, 0, 0.42, 0.14, 0.28, c); vbox(L, 0, 0.25, 0, 0.34, 0.06, 0.22, '#f08050'); vbox(L, 0, 0.12, 0, 0.36, 0.05, 0.24, '#f0c8a0');
  for (const [x, z] of [[-0.09, -0.04], [0.08, 0.02], [0.01, -0.07]]) vbox(L, x, 0.285, z, 0.05, 0.02, 0.05, '#ffd0a8');
  for (const s of [1, -1]) { vbox(L, 0.08 * s, 0.33, 0.1, 0.035, 0.12, 0.035, d); vbox(L, 0.08 * s, 0.41, 0.11, 0.075, 0.08, 0.07, '#fffaf0'); vbox(L, 0.08 * s, 0.41, 0.15, 0.04, 0.05, 0.02, '#1f140e'); }
  vbox(L, 0, 0.3, 0.02, 0.05, 0.02, 0.1, '#4a86c0'); vbox(L, 0, 0.36, -0.06, 0.2, 0.05, 0.16, '#3a5a8a'); vbox(L, 0, 0.4, -0.07, 0.14, 0.05, 0.12, '#4a86c0'); vbox(L, 0, 0.375, 0.03, 0.05, 0.05, 0.02, '#f2c14e');   // a guard's hat
  root.add(V(L));
  const legs: THREE.Object3D[] = [], claws: THREE.Object3D[] = [];
  for (const s of [1, -1]) {
    for (const z of [-0.1, 0, 0.1]) { const P: THREE.BufferGeometry[] = []; vbox(P, 0.06 * s, 0, 0, 0.12, 0.04, 0.04, d); vbox(P, 0.12 * s, -0.06, 0, 0.04, 0.13, 0.04, d); const g = V(P); g.position.set(0.18 * s, 0.14, z); root.add(g); legs.push(g); }
    const P: THREE.BufferGeometry[] = []; vbox(P, 0.05 * s, 0, 0.05, 0.06, 0.06, 0.14, d); vbox(P, 0.07 * s, 0.03, 0.17, 0.15, 0.14, 0.13, c); vbox(P, 0.02 * s, 0.05, 0.26, 0.05, 0.08, 0.09, '#f08050'); vbox(P, 0.12 * s, 0.05, 0.26, 0.05, 0.1, 0.1, '#f08050');
    const g = V(P); g.position.set(0.19 * s, 0.19, 0.08); root.add(g); claws.push(g);
  }
  return { root, legs, claws };
}

function cat(): Body { const m = catModel(['#d8a068', '#fff0d8']); m.g.scale.setScalar(1.15); const root = new THREE.Group(); root.add(m.g); return { root, legs: [], tail: m.tail }; }

/* ---------- lives ---------- */
export interface Neighbor { def: NeighborDef; body: Body; path: Tile[]; dir: number; wait: number; then: (() => void) | null; say?: { text: string; left: number }; carry: ResKey | null; from: Building | null; hop: number; ph: number; told: string }
export const neighbors: Neighbor[] = [];
export function clearNeighbors() { for (const n of neighbors) scene.remove(n.body.root); neighbors.length = 0; }
const here = (n: Neighbor) => tileUnder(n.body.root.position.x, n.body.root.position.z);
function settle(def: NeighborDef, at: Tile) {
  const body = def.id === 'hormiga' ? ant() : def.id === 'gato' ? cat() : crab();
  body.root.position.set(at.wx, topY(at), at.wz); body.root.traverse(o => { o.userData.neighbor = def.id; });
  scene.add(body.root);
  const n: Neighbor = { def, body, path: [], dir: 0.6, wait: 1.5, then: null, carry: null, from: null, hop: 0, ph: Math.random() * 6, told: '' };
  neighbors.push(n); return n;
}
const nextTo = (b: Building) => (t: Tile) => !b.tiles.includes(t) && b.tiles.some(q => Math.abs(q.i - t.i) + Math.abs(q.j - t.j) === 1 && Math.abs(q.h - t.h) <= 1);
function go(n: Neighbor, goal: (t: Tile) => boolean, then: () => void): boolean {
  const s = here(n); if (!s) return false;
  const p = bfs(s, goal); if (!p) return false;
  n.path = p; n.then = then; return true;
}
const COLOR = (r: ResKey) => ({ madera: '#8a5a2e', piedra: '#9a948a', mineral: '#5a8ab8', arena: '#ecd49a', tierra: '#8b5632' } as Record<string, string>)[r] || '#c08a50';
function thinkAnt(n: Neighbor) {
  if (n.carry) {
    const a = store(); if (!a) { n.wait = 5; return; }
    if (!go(n, nextTo(a), () => {
      const r = n.carry!; n.carry = null; n.body.load!.visible = false;
      const p = n.body.root.position; gain(r, 3, new THREE.Vector3(p.x, p.y + 0.8, p.z)); S.stats.cargas = (S.stats.cargas || 0) + 1; n.hop = 1; n.wait = 2.5;
    })) n.wait = 6;
    return;
  }
  // the post whose material is scarcest, never the same twice in a row if there is another
  const list = posts().filter(b => b !== n.from || posts().length < 2).map(b => { const rs = (Object.keys((buildingDef(b.type) as any).makes.gives) as ResKey[]).filter(r => !isFull(r)); return { b, r: rs.sort((x, y) => S.res[x] - S.res[y])[0] }; }).filter(q => q.r).sort((x, y) => S.res[x.r] - S.res[y.r]);
  for (const q of list) if (go(n, nextTo(q.b), () => {
    n.carry = q.r; n.from = q.b; n.wait = 2; const l = n.body.load!; (l.material as THREE.MeshLambertMaterial).color.set(COLOR(q.r)); l.visible = true;
    const p = n.body.root.position; puff(p.x, p.y + 0.4, p.z, COLOR(q.r), 6, 1, 0.8, p.y); if (Math.random() < 0.3) talk(n);
  })) return;
  stroll(n, posts()[0]?.tiles[0]); n.wait = 6;
}
function thinkCrab(n: Neighbor) {
  const boat = traderHere(), bottle = S.beach.items.find(q => q.kind === 'botella');
  const news = boat && n.told !== 'barco' ? 'barco' : !boat && bottle && n.told !== 'botella' + bottle.i ? 'botella' + bottle.i : '';
  if (!boat && n.told === 'barco') n.told = '';
  if (news) { n.told = news; n.hop = 1.6; n.say = { text: news === 'barco' ? '¡Barco a la vista! ¡Es Tito!' : '¡Una botella en la playa!', left: 5 }; n.wait = 5; return; }
  const box = S.beach.items.filter(q => q.kind === 'caja').map(q => tileAt(q.i, q.j)).find(t => { const it = t && itemAt(t); return it && performance.now() - it.t0 > 15000; });
  if (box && go(n, t => t === box, () => { collectAt(box); n.hop = 1.4; n.wait = 4; n.say = { text: '¡A ver qué trae!', left: 2.5 }; })) return;
  stroll(n, pier()?.tiles[0], true); if (Math.random() < 0.3) talk(n); n.wait = 3 + Math.random() * 5;
}
/** The cat strolls, naps, and once in a while leaves something it found. */
function thinkCat(n: Neighbor) {
  const r = Math.random();
  if (r < 0.12 && nightK < 0.6) { const k = (['cuarzo', 'semilla', 'algas', 'carbon'] as ResKey[]).filter(q => !isFull(q)); if (k.length) { const p = n.body.root.position; gain(k[Math.floor(Math.random() * k.length)], 1, new THREE.Vector3(p.x, p.y + 0.6, p.z)); n.hop = 1; n.say = { text: '(te deja un regalo)', left: 3 }; n.wait = 40; return; } }
  if (r < 0.5) { n.wait = 8 + Math.random() * 14; if (r < 0.2) n.say = { text: 'Zzz…', left: 4 }; return; }
  const home = buildings.filter(isDone); stroll(n, home[Math.floor(Math.random() * home.length)]?.tiles[0]); n.wait = 4 + Math.random() * 6;
}
function talk(n: Neighbor) { n.say = { text: n.def.lines[Math.floor(Math.random() * n.def.lines.length)], left: 3 }; }
function stroll(n: Neighbor, home?: Tile, shore = false) {
  const near = home || here(n); if (!near) return;
  const list = landTiles().filter(t => walkable(t) && !t.ruin && !t.sprout && Math.abs(t.i - near.i) + Math.abs(t.j - near.j) <= 8 && (!shore || DIRS.some(([a, b]) => !tileAt(t.i + a, t.j + b))));
  for (let k = 0; k < 3 && list.length; k++) { const t = list[Math.floor(Math.random() * list.length)]; if (go(n, q => q === t, () => {})) return; }
}
/** A tap on a neighbour: it says something and hops. */
export function greet(id: NeighborId) { const n = neighbors.find(q => q.def.id === id); if (n) { talk(n); n.hop = 1; sfx('tap'); } }

let acc = 1;
function arrivals() {
  for (const d of NEIGHBORS) {
    if (neighbors.some(n => n.def.id === d.id)) continue;
    const old = livesHere(d.id); if (!old && !d.ready()) continue;
    const home = d.id === 'hormiga' ? store() || posts()[0] : d.id === 'gato' ? buildings.find(isDone) : pier() || store();
    const at = (home && bfs(home.tiles[0], nextTo(home))?.pop()) || (home && landTiles().find(nextTo(home))) || null;
    if (!at || !walkable(at)) continue;
    const n = settle(d, at);
    if (!old) {
      S.flags['vecino_' + d.id] = true; n.hop = 2.4; n.wait = 5; n.say = { text: '¡Hola! ¿Hay lugar para mí?', left: 4.5 };
      puff(at.wx, topY(at) + 0.4, at.wz, d.color, 16, 2, 1.8, topY(at)); emit('neighbor', d); emit('changed');
    }
  }
}
export function tickNeighbors(dt: number, T: number) {
  acc -= dt; if (acc <= 0) { acc = 1.5; arrivals(); }
  for (const n of neighbors) {
    const p = n.body.root.position, b = n.body;
    if (n.say && (n.say.left -= dt) <= 0) n.say = undefined;
    const moving = n.path.length > 0;
    if (moving) {
      const t = n.path[0]; if (!walkable(t)) { n.path = []; n.then = null; n.wait = 1; continue; }
      const dx = t.wx - p.x, dz = t.wz - p.z, d = Math.hypot(dx, dz), sp = (n.def.id === 'hormiga' ? (n.carry ? 1.1 : 1.5) : 1.2) * dt;
      if (d <= sp) { p.x = t.wx; p.z = t.wz; n.path.shift(); if (!n.path.length) { const f = n.then; n.then = null; f?.(); } }
      else { p.x += dx / d * sp; p.z += dz / d * sp; n.dir = Math.atan2(dx, dz) + (n.def.id === 'cangrejo' ? Math.PI / 2 : 0); }   // the crab walks sideways
    } else if (n.then) { const f = n.then; n.then = null; f(); }
    else {
      const it = here(n); if (it && !walkable(it)) { const o = bfs(it, walkable); if (o?.length) { const q = o[o.length - 1]; p.set(q.wx, topY(q), q.wz); } }   // something was built on top of it
      n.wait -= dt * (nightK > 0.6 ? 0.25 : 1); if (n.wait <= 0) { n.wait = 1.5; if (n.def.id === 'hormiga') thinkAnt(n); else if (n.def.id === 'gato') thinkCat(n); else thinkCrab(n); }
    }
    const u = here(n), g = u ? topY(u) : p.y; n.hop = Math.max(0, n.hop - dt * 1.6);
    const base = g + Math.abs(Math.sin(n.hop * Math.PI)) * 0.22 * Math.min(1, n.hop); p.y += (base - p.y) * Math.min(1, dt * 14);
    b.root.rotation.y = angleLerp(b.root.rotation.y, n.dir, Math.min(1, dt * 9));
    b.legs.forEach((l, k) => { l.rotation.y = moving ? Math.sin(T * 16 + k * 2.1) * 0.45 : 0; l.rotation.z = moving ? Math.max(0, Math.sin(T * 16 + k * 2.1 + 1.5)) * 0.25 * (k < 3 ? 1 : -1) : 0; });
    if (b.tail) b.tail.rotation.y = Math.sin(T * (moving ? 6 : 1.6) + n.ph) * 0.5;
    b.root.scale.y = 1 + Math.sin(T * 2.6 + n.ph) * 0.025;
    b.claws?.forEach((c, k) => { c.rotation.x = n.hop > 0 || n.say ? -0.9 + Math.sin(T * 9 + k * 2) * 0.35 : Math.sin(T * 1.6 + k) * 0.1; });
  }
}
export const neighborMeshes = () => neighbors.map(n => n.body.root);
on('built', () => { acc = 0; });
