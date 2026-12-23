import * as THREE from 'three';
import { emit } from '../core/events';
import { gfx, scene } from '../render/renderer';
import { nightK } from '../render/daynight';
import { now } from '../render/skyfx';
import { angleLerp } from '../core/random';
import { landTiles, tileAt, tileUnder, topY, walkable, DIRS, type Tile } from '../world/island';
import { vbox, blockMeshes, type MatKey } from '../assets/voxel';
import { puff } from '../world/particles';
import { buildings, isDone, has } from './buildings';
import { crew, order, bfs, tileOf, isFree, selected, select, type Crew } from './crew';
import { speak } from './life';
import { S, gain, type ResKey } from './state';
import { addStars } from './progress';
import { STORY } from './fishing';
import { sfx } from '../audio/sfx';
import { addDrop, called, drops, seen, weather } from './weather';
import CLIMA from '../data/clima.json';

/* Visits: small things that happen on the island and ask for a moment of attention.
   - A thieving gull lands with something shiny in its beak (never the player's): scare it three times.
   - A lost turtle looks for the sea: a figure walks it to the shore.
   - On a clear night stars fall, and one of them lands on the island.
   - In the fog, at night, a ship without lights goes by.
   Leaving them alone costs nothing: they go away by themselves. */

STORY.fantasma = { title: 'El barco sin luces', text: 'Un barco largo y azulado pasa entre la niebla, sin hacer ruido. No hay nadie en el timón.\n\nEn la popa, una figura quieta levanta la mano. Está hecha de una arcilla que ninguna de las tuyas conoce: se ve el mar a través de ella.\n\nCuando la niebla se cierra, algo golpea suave contra la orilla.' };

const build = (p: Partial<Record<MatKey, THREE.BufferGeometry[]>>) => { const g = new THREE.Group(); for (const m of blockMeshes(p)) g.add(m); return g; };
const tag = (o: THREE.Object3D, v: string) => o.traverse(q => { q.userData.visit = v; });
export interface Speech { key: object; at: THREE.Vector3; text: string }
export const speeches: Speech[] = [];

/* ---------- models ---------- */
function gullModel() {
  const L: THREE.BufferGeometry[] = [];
  vbox(L, 0, 0.27, 0, 0.24, 0.2, 0.4, '#f8f8f4'); vbox(L, 0, 0.24, -0.24, 0.16, 0.08, 0.16, '#d8dce0'); vbox(L, 0, 0.44, 0.17, 0.2, 0.2, 0.2, '#ffffff'); vbox(L, 0, 0.42, 0.32, 0.07, 0.06, 0.14, '#f2a030');
  for (const s of [1, -1]) { vbox(L, 0.102 * s, 0.47, 0.21, 0.015, 0.05, 0.05, '#1f140e'); vbox(L, 0.06 * s, 0.08, 0.02, 0.035, 0.16, 0.035, '#f2a030'); vbox(L, 0.06 * s, 0.015, 0.06, 0.08, 0.03, 0.12, '#f2a030'); }
  vbox(L, 0, 0.5, 0.2, 0.21, 0.05, 0.21, '#3a3440');                 // a thief's mask, of course
  const g = build({ clay: L }), wings: THREE.Group[] = [];
  for (const s of [1, -1]) { const W: THREE.BufferGeometry[] = []; vbox(W, 0.2 * s, 0, 0, 0.4, 0.04, 0.24, '#c8ccd4'); vbox(W, 0.42 * s, 0, -0.03, 0.14, 0.035, 0.16, '#4a4a54'); const w = build({ clay: W }); w.position.set(0.11 * s, 0.33, 0); g.add(w); wings.push(w); }
  const gem = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 0.7) })); gem.position.set(0, 0.36, 0.42); gem.rotation.set(0.6, 0.6, 0); g.add(gem);
  tag(g, 'gaviota'); return { g, wings, gem };
}
function turtleModel() {
  const L: THREE.BufferGeometry[] = []; vbox(L, 0, 0.13, 0, 0.44, 0.12, 0.5, '#4f8a5a'); vbox(L, 0, 0.22, 0, 0.36, 0.1, 0.4, '#5fa068'); vbox(L, 0, 0.29, 0, 0.22, 0.06, 0.26, '#74b87a');
  for (const [x, z] of [[-0.1, 0.1], [0.1, -0.02], [-0.06, -0.14], [0.09, 0.16]]) vbox(L, x, 0.275, z, 0.09, 0.02, 0.09, '#3f7048');
  vbox(L, 0, 0.2, 0.34, 0.2, 0.18, 0.2, '#a8d080'); vbox(L, 0, 0.09, 0, 0.36, 0.05, 0.42, '#e0d8a0'); for (const s of [1, -1]) { vbox(L, 0.06 * s, 0.23, 0.445, 0.045, 0.06, 0.015, '#1f140e'); vbox(L, 0.075 * s, 0.17, 0.44, 0.035, 0.025, 0.015, '#f0a0a0'); }
  const g = build({ clay: L }), legs: THREE.Group[] = [];
  for (const [x, z] of [[0.22, 0.17], [-0.22, 0.17], [0.22, -0.17], [-0.22, -0.17]]) { const P: THREE.BufferGeometry[] = []; vbox(P, 0, 0, 0, 0.12, 0.1, 0.14, '#98c472'); const l = build({ clay: P }); l.position.set(x, 0.05, z); g.add(l); legs.push(l); }
  tag(g, 'tortuga'); return { g, legs };
}
function shipModel() {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: '#7ab8d8', transparent: true, opacity: 0, depthWrite: false }), lit = new THREE.MeshBasicMaterial({ color: '#c8f4ff', transparent: true, opacity: 0, depthWrite: false });
  const b = (x: number, y: number, z: number, w: number, h: number, d: number, m = mat) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); g.add(q); };
  b(0, 0.35, 0, 1.3, 0.7, 4.2); b(0, 0.75, 2.2, 0.9, 0.7, 0.7); b(0, 1.1, 2.75, 0.3, 0.3, 0.9); b(0, 1.0, -1.7, 1.4, 1.0, 1.1); b(0, 1.6, -1.8, 1.5, 0.14, 1.3); b(0, 0.76, 0, 1.44, 0.1, 4.3);
  for (const [z, h] of [[1.1, 4.2], [-0.6, 4.8]]) { b(0, 0.7 + h / 2, z, 0.14, h, 0.14); b(0, 0.7 + h * 0.86, z, 2.3, 0.1, 0.1); b(0, 0.7 + h * 0.4, z, 2.6, 0.1, 0.1); b(-0.55, 0.7 + h * 0.63, z + 0.05, 0.9, h * 0.4, 0.04); b(0.55, 0.7 + h * 0.66, z + 0.05, 0.8, h * 0.3, 0.04); }   // torn sails
  b(0, 1.92, -1.9, 0.26, 0.42, 0.22, lit); b(0, 2.26, -1.9, 0.34, 0.3, 0.3, lit); b(0.24, 2.2, -1.9, 0.09, 0.36, 0.09, lit); for (const z of [-1.45, -2.0]) b(0.71, 1.05, z, 0.03, 0.24, 0.24, lit);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6, 5.5), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2.6; g.add(hit);
  g.traverse(o => { o.renderOrder = 44; });   // after the sea, which is transparent too
  tag(g, 'fantasma'); return { g, mat, lit };
}

/* ---------- what is happening now ---------- */
interface Gull { m: ReturnType<typeof gullModel>; mode: 'in' | 'walk' | 'hop' | 'out'; from: THREE.Vector3; to: THREE.Vector3; t: number; d: number; left: number; hits: number; wait: number; dir: number }
interface Turtle { m: ReturnType<typeof turtleModel>; mode: 'lost' | 'call' | 'follow' | 'sea'; path: Tile[]; guide: Crew | null; shore: Tile | null; out: [number, number]; left: number; wait: number; dir: number; say: number; swim: number }
interface Ship { m: ReturnType<typeof shipModel>; a: number; end: number; dir: number; k: number; gone: boolean }
let gull: Gull | null = null, turtle: Turtle | null = null, ship: Ship | null = null, stars = 0, landed = false, shipFog = 0;
const streaks: { m: THREE.Mesh; t: number }[] = [];
export const visitMeshes = () => [gull?.m.g, turtle?.m.g, ship && !ship.gone ? ship.m.g : null].filter(Boolean) as THREE.Object3D[];
export const visitState = () => ({ gull: gull && { mode: gull.mode, hits: gull.hits }, turtle: turtle && turtle.mode, ship: ship && { a: ship.a, k: ship.k }, stars, streaks: streaks.length });
export function clearVisits() {
  for (const o of [gull?.m.g, turtle?.m.g, ship?.m.g, ...streaks.map(s => s.m)]) if (o) scene.remove(o);
  gull = null; turtle = null; ship = null; stars = 0; streaks.length = 0; speeches.length = 0; shipFog = 0;
}
const any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const V = (t: Tile) => new THREE.Vector3(t.wx, topY(t), t.wz);
const open = (t: Tile) => walkable(t) && !t.ruin && !t.sprout && !t.mark && !t.peak && !crew.some(c => tileOf(c) === t);
/** Only ground a figure can reach. */
function ground(near: Tile, r: number) { return landTiles().filter(t => open(t) && Math.abs(t.i - near.i) + Math.abs(t.j - near.j) <= r); }
const home = () => (buildings.find(b => b.type === 'casa' && isDone(b)) || buildings[0])?.tiles[0] || null;
const reached = (t: Tile) => { const s = crew.map(tileOf).find(Boolean); return !!s && !!bfs(s, q => q === t); };

/* the gull */
function gullIn(): boolean {
  const h = home(); if (!h) return false; const t = any(ground(h, 7)); if (!t) return false;
  const m = gullModel(); const to = V(t), from = to.clone().add(new THREE.Vector3(-9, 7, -9));
  m.g.position.copy(from); scene.add(m.g); gull = { m, mode: 'in', from, to, t: 0, d: 3, left: 75, hits: 0, wait: 1, dir: Math.PI / 4 };
  emit('toast', 'Una gaviota trae algo brillante en el pico. Tócala para asustarla.'); return true;
}
function gullFly(to: THREE.Vector3, d: number, mode: Gull['mode']) { const g = gull!; g.from.copy(g.m.g.position); g.to.copy(to); g.t = 0; g.d = d; g.mode = mode; g.dir = Math.atan2(to.x - g.from.x, to.z - g.from.z); }
function gullTap() {
  const g = gull!; if (g.mode === 'in' || g.mode === 'out') return;
  if (g.mode === 'hop') return;
  g.hits++; sfx('squeak'); sfx('flap'); const p = g.m.g.position; puff(p.x, p.y + 0.4, p.z, '#ffffff', 8, 1.6, 1.4, p.y);
  if (g.hits >= 3) {
    g.m.gem.visible = false; const at = p.clone().setY(p.y + 0.8);
    const loot: [ResKey, number][] = [['lingote', 3], ['vidrio', 3], ['mineral', 6]]; if (S.got.cuarzo) loot.push(['cuarzo', 4]); if (S.got.cobre) loot.push(['cobre', 2]);
    const [r, n] = any(loot); gain(r, n, at); addStars(1, 'La gaviota soltó su botín'); seen('gaviota'); S.stats.gaviotas = (S.stats.gaviotas || 0) + 1; puff(p.x, p.y + 0.4, p.z, '#f2c14e', 16, 2, 1.6, p.y);
    gullFly(p.clone().add(new THREE.Vector3(10, 8, -9)), 3, 'out'); emit('changed'); return;
  }
  const u = tileUnder(p.x, p.z), t = u && any(ground(u, 5).filter(q => q !== u)); if (t) gullFly(V(t), 0.9, 'hop');
}
function tickGull(dt: number, T: number) {
  const g = gull!; const o = g.m.g, fly = g.mode !== 'walk'; g.left -= dt;
  if (fly) {
    g.t = Math.min(1, g.t + dt / g.d); const e = g.mode === 'in' ? 1 - (1 - g.t) ** 2 : g.mode === 'out' ? g.t * g.t : g.t;
    o.position.lerpVectors(g.from, g.to, e); if (g.mode === 'hop') o.position.y += Math.sin(g.t * Math.PI) * 1.3;
    if (g.t >= 1) { if (g.mode === 'out') { scene.remove(o); gull = null; return; } g.mode = 'walk'; g.wait = 1; }
  } else {
    if (g.left <= 0) { emit('toast', 'La gaviota se fue con su tesoro.'); gullFly(o.position.clone().add(new THREE.Vector3(10, 8, -9)), 3, 'out'); return; }
    g.wait -= dt; if (g.wait <= 0) { g.wait = 0.8 + Math.random() * 2; g.dir += (Math.random() - 0.5) * 2.4; }
    const nx = o.position.x + Math.sin(g.dir) * dt * 0.35, nz = o.position.z + Math.cos(g.dir) * dt * 0.35, t = tileUnder(nx, nz); if (g.wait < 1 && t && walkable(t) && Math.abs(topY(t) - o.position.y) < 0.1) { o.position.x = nx; o.position.z = nz; }
  }
  o.rotation.y = angleLerp(o.rotation.y, g.dir, Math.min(1, dt * 8));
  g.m.wings.forEach((w, k) => { const s = k ? -1 : 1; w.rotation.z = fly ? Math.sin(T * 17) * 0.75 * s : -1.25 * s; });
  if (g.m.gem.visible) { g.m.gem.rotation.y = T * 2; if (Math.random() < dt * 3) { const p = g.m.gem.getWorldPosition(new THREE.Vector3()); puff(p.x, p.y, p.z, '#fff0a0', 1, 0.8, 0.5); } }
}

/* the turtle */
function turtleIn(): boolean {
  const h = home(); if (!h) return false;
  const inland = ground(h, 9).filter(t => !DIRS.some(([a, b]) => !tileAt(t.i + a, t.j + b)) && t.type !== 'arena'); const t = any(inland); if (!t || !reached(t)) return false;
  const m = turtleModel(); m.g.position.copy(V(t)); scene.add(m.g); puff(t.wx, topY(t) + 0.2, t.wz, '#7a5030', 8, 1.2, 1, topY(t));
  turtle = { m, mode: 'lost', path: [], guide: null, shore: null, out: [0, 1], left: 160, wait: 1, dir: 0, say: 0.5, swim: 0 };
  emit('toast', 'Una tortuguita se perdió tierra adentro. Tócala y una figura la llevará al mar.'); return true;
}
function turtleTap() {
  const q = turtle!; if (q.mode === 'follow' || q.mode === 'sea') return;
  const t = tileUnder(q.m.g.position.x, q.m.g.position.z); if (!t) return;
  // the chosen figure, or the nearest free one that can get there
  const far = (c: Crew) => c.root.position.distanceTo(q.m.g.position), sel = selected && crew.find(c => c.id === selected);
  const near = DIRS.map(([a, b]) => tileAt(t.i + a, t.j + b)).filter((s): s is Tile => !!s && walkable(s) && Math.abs(s.h - t.h) <= 1);
  const who = [...(sel ? [sel] : []), ...crew.filter(isFree).sort((a, b) => far(a) - far(b)), ...crew].find(c => near.some(s => order(c, s, 'walk') === true));
  if (!who) { emit('toast', 'Nadie llega hasta la tortuga'); return; }
  select(null); q.guide = who; q.mode = 'call'; sfx('tap'); emit('toast', `${who.def.name} va a buscar a la tortuga`);
}
function toShore(q: Turtle): boolean {
  const s = tileUnder(q.m.g.position.x, q.m.g.position.z); if (!s) return false;
  const sea = (t: Tile) => DIRS.find(([a, b]) => !tileAt(t.i + a, t.j + b) && !tileAt(t.i + 2 * a, t.j + 2 * b));
  const p = bfs(s, t => t.h === 1 && !t.peak && !!sea(t)); if (!p) return false;
  const end = p.length ? p[p.length - 1] : s; q.shore = end; q.out = sea(end)!; q.path = p; return true;
}
function tickTurtle(dt: number, T: number) {
  const q = turtle!, o = q.m.g, p = o.position; let moving = false;
  const step = (sp: number) => { const t = q.path[0]; if (!t) return; if (!walkable(t)) { q.path = []; return; } const dx = t.wx - p.x, dz = t.wz - p.z, d = Math.hypot(dx, dz); if (d <= sp * dt) { p.x = t.wx; p.z = t.wz; q.path.shift(); } else { p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; q.dir = Math.atan2(dx, dz); } moving = true; };
  q.left -= dt; q.say -= dt;
  if (q.mode === 'lost') {
    if (q.path.length) step(0.35); else if ((q.wait -= dt) <= 0) { q.wait = 2 + Math.random() * 3; const s = tileUnder(p.x, p.z); const n = s && any(DIRS.map(([a, b]) => tileAt(s.i + a, s.j + b)).filter((t): t is Tile => !!t && open(t) && t.h === s.h)); if (n) q.path = [n]; }
    if (q.say <= 0) q.say = 9; if (q.say > 5.5) speeches.push({ key: q, at: p.clone().setY(p.y + 0.6), text: '¿Y el mar?' });
    if (q.left <= 0) { if (toShore(q)) { q.mode = 'follow'; q.guide = null; } else { scene.remove(o); turtle = null; return; } }
  } else if (q.mode === 'call') {
    const g = q.guide!; if (g.root.position.distanceTo(p) < 1.5 && !g.path.length) { if (toShore(q)) { q.mode = 'follow'; speak(g, 'Ven, es por aquí.', 2.6); if (q.shore) order(g, q.shore, 'walk'); } else { q.mode = 'lost'; emit('toast', 'No hay camino hasta la orilla'); } }
    else if (!g.path.length && !g.job) q.mode = 'lost';   // it was sent somewhere else
  } else if (q.mode === 'follow') {
    if (q.path.length) step(1.15);
    else { q.mode = 'sea'; q.swim = 0; q.dir = Math.atan2(q.out[0], q.out[1]); if (q.guide) { q.guide.cheer = 1.8; speak(q.guide, '¡Buen viaje!', 3); addStars(2, 'La tortuga volvió al mar'); if (Math.random() < 0.6) gain(S.got.algas ? 'algas' : 'arena', 6, p.clone().setY(p.y + 0.8)); S.stats.tortugas = (S.stats.tortugas || 0) + 1; seen('tortuga'); emit('changed'); } }
  } else {
    q.swim += dt; moving = true; p.x += q.out[0] * dt * 0.8; p.z += q.out[1] * dt * 0.8; p.y += ((q.swim > 0.6 ? 0.02 - Math.max(0, q.swim - 5) * 0.2 : p.y) - p.y) * Math.min(1, dt * 5);
    if (q.swim > 0.7 && Math.random() < dt * 8) puff(p.x, 0.16, p.z, '#e0f2ff', 2, 0.7, 0.8, 0.12); if (q.swim > 7) { scene.remove(o); turtle = null; return; }
  }
  if (q.mode !== 'sea') { const u = tileUnder(p.x, p.z); if (u) p.y += (topY(u) - p.y) * Math.min(1, dt * 10); }
  o.rotation.y = angleLerp(o.rotation.y, q.dir, Math.min(1, dt * 5)); o.rotation.z = moving ? Math.sin(T * 9) * 0.05 : 0;
  q.m.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(T * 12 + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.6 : 0; });
}

/* the falling stars */
const streakGeo = new THREE.BoxGeometry(0.06, 0.06, 2.6);
function starsIn() { stars = 42; landed = false; seen('estrellas'); emit('toast', '¡Lluvia de estrellas! Mira el cielo.'); const l = CLIMA.lines.estrellas; crew.filter(c => isFree(c) && c.anim !== 'sleep').slice(0, 2).forEach((c, k) => speak(c, l[k % l.length], 3.5)); return true; }
function tickStars(dt: number, centre: THREE.Vector3) {
  if (stars > 0) {
    stars -= dt;
    if (Math.random() < dt * 1.5) { const m = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 2.2, 3), transparent: true, depthWrite: false, fog: false })); m.renderOrder = 45; m.position.set(centre.x - 14 + Math.random() * 18, 9 + Math.random() * 5, centre.z - 14 + Math.random() * 10); m.lookAt(m.position.clone().add(new THREE.Vector3(1, -0.55, 0.15))); scene.add(m); streaks.push({ m, t: 0 }); }
    if (!landed && stars < 26) { landed = true; const h = home(), t = h && any(ground(h, 8).filter(reached)); if (t) { addDrop(t, 'estrella', 200, 12); emit('toast', 'Una estrella cayó en la isla. Envía a alguien a buscarla.'); sfx('solve', 0.6); } }
  }
  for (let k = streaks.length - 1; k >= 0; k--) { const s = streaks[k]; s.t += dt; s.m.translateZ(dt * 13); (s.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.sin(Math.min(1, s.t / 0.95) * Math.PI)); if (s.t > 0.95) { scene.remove(s.m); (s.m.material as THREE.Material).dispose(); streaks.splice(k, 1); } }
}

/* the ship */
function shipIn() { const m = shipModel(); ship = { m, a: 0.05, end: 1.75, dir: 1, k: 0, gone: false }; scene.add(m.g); emit('toast', 'Algo se mueve entre la niebla, frente a la playa…'); sfx('shell', 0.25); }
/** Chapter 14: the ship comes for the player every night until somebody goes aboard and hears the lamp. */
export const shipCalls = () => !!S.flags.puertaAlfareros && !S.flags.brumaVoz;
export const shipAt = () => ship && !ship.gone && ship.k > 0.25 ? ship.m.g.position.clone().setY(4) : null;
function shipTap() {
  const s = ship!; if (s.gone || s.k < 0.25) return;
  if (shipCalls()) { s.gone = true; seen('fantasma'); sfx('shell', 0.4); emit('board'); return; } s.gone = true; seen('fantasma'); sfx('shell', 0.4);
  const h = home(), beach = h && landTiles().filter(t => open(t) && t.type === 'arena' && reached(t)); if (beach?.length) addDrop(any(beach), 'estrella', 240, 0);
  if (!S.flags.fantasmaLeido) { S.flags.fantasmaLeido = true; emit('story', 'fantasma'); } else emit('toast', 'La figura de la popa levanta la mano. Algo quedó brillando en la playa.');
  S.stats.fantasmas = (S.stats.fantasmas || 0) + 1; emit('changed');
}
function tickShip(dt: number, T: number) {
  const s = ship!; if (!shipCalls() || s.a < 0.78) s.a += dt * 0.034; const over = s.gone || s.a > s.end || now.fog < 0.3;
  s.k = Math.max(0, Math.min(1, s.k + (over ? -dt / 2.5 : dt / 4))); if (over && !s.k) { scene.remove(s.m.g); ship = null; return; }
  const r = 22; s.m.g.position.set(Math.cos(s.a) * r, 0.1 + Math.sin(T * 0.9) * 0.1, Math.sin(s.a) * r); s.m.g.rotation.set(0, Math.atan2(-Math.sin(s.a), Math.cos(s.a)), Math.sin(T * 0.7) * 0.04);
  s.m.mat.opacity = 0.42 * s.k; s.m.lit.opacity = (0.75 + 0.2 * Math.sin(T * 2)) * s.k;
}

/* ---------- when they come ---------- */
export function startVisit(id: string): boolean { return id === 'gaviota' ? !gull && gullIn() : id === 'tortuga' ? !turtle && turtleIn() : id === 'estrellas' ? stars <= 0 && starsIn() : id === 'fantasma' ? (ship ? false : (shipIn(), true)) : false; }
const between = ([a, b]: number[]) => a + Math.random() * (b - a);
/** `busy`: the player is placing something, fishing or at sea: nobody comes now. */
export function tickVisits(dt: number, T: number, active: boolean, busy: boolean, centre: THREE.Vector3) {
  speeches.length = 0;
  if (gull) tickGull(dt, T); if (turtle) tickTurtle(dt, T); if (ship) tickShip(dt, T); if (stars > 0 || streaks.length) tickStars(dt, centre);
  if (!active || !has('casa')) return;
  const dark = nightK > 0.6 || !gfx.daycycle; called.fog = shipCalls() && dark && !busy;
  const v = S.visits ||= { next: S.time + CLIMA.visits.firstAfter, last: '' };
  // the ship belongs to the fog of the night, not to the turn of the visits
  if (weather() === 'niebla' && dark && now.fog > 0.8 && !ship && S.flags.zarpo) { shipFog += dt; if (shipFog > (shipCalls() ? 2 : 8)) { shipFog = shipCalls() ? -12 : -1e9; shipIn(); } } else if (weather() !== 'niebla') shipFog = 0;
  if (busy || S.time < v.next || gull || turtle || stars > 0 || drops.some(d => d.kind === 'estrella')) return;
  const sky = weather(), list = [...(nightK < 0.4 && sky !== 'lluvia' ? ['gaviota', 'tortuga'] : []), ...(nightK > 0.8 && sky === 'claro' ? ['estrellas'] : [])], fresh = list.filter(k => k !== v.last);
  const id = any(fresh.length ? fresh : list);
  if (id && startVisit(id)) { v.last = id; v.next = S.time + between(CLIMA.visits.gap); } else v.next = S.time + 20;
}
/** A tap on a visitor. */
export function visitTap(id: string) { if (id === 'gaviota' && gull) gullTap(); else if (id === 'tortuga' && turtle) turtleTap(); else if (id === 'fantasma' && ship) shipTap(); }
