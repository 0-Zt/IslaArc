import * as THREE from 'three';
import { emit, on } from '../core/events';
import { gfx } from '../render/renderer';
import { nightK } from '../render/daynight';
import { goal, now, snapSky } from '../render/skyfx';
import { trees, spawnLeaf } from '../world/trees';
import { tileAt, topY, walkable, worldGroup, DIRS, type Tile } from '../world/island';
import { vbox, blockMeshes } from '../assets/voxel';
import { puff } from '../world/particles';
import { crew, isFree, selected } from './crew';
import { tendGrowth } from './forest';
import { speak } from './life';
import { S, gain } from './state';
import { has } from './buildings';
import { addStars } from './progress';
import { setRainSound } from '../audio/sfx';
import CLIMA from '../data/clima.json';

/* The weather, decided on the game clock and saved. Every few minutes something comes and goes:
   rain (young trees grow twice as fast, and by day it leaves a rainbow), strong wind (branches
   fall: wood for whoever picks them up) and fog (at night, in the fog, a ship with no lights).
   Nothing here takes anything from the player. */

export type Weather = 'claro' | 'lluvia' | 'viento' | 'niebla';
const KINDS = CLIMA.kinds as Record<string, { weight: number; seconds: number[]; start: string; end: string }>;
const between = ([a, b]: number[]) => a + Math.random() * (b - a);
const st = () => S.weather ||= { kind: 'claro', until: 0, next: S.time + CLIMA.firstAfter, bow: 0 };
/** Something calls the fog, whatever the sky was doing (the ship, in chapter 14). */
export const called = { fog: false };
export const weather = (): Weather => called.fog ? 'niebla' : gfx.weather ? st().kind as Weather : 'claro';
export const WEATHER_NAME: Record<Weather, string> = { claro: 'Despejado', lluvia: 'Lluvia', viento: 'Viento fuerte', niebla: 'Niebla' };

/** Something of the sky or a visitor was seen for the first time: it goes to the diary. */
export function seen(id: string) {
  if (S.flags['vio_' + id]) return;
  S.flags['vio_' + id] = true; const d = CLIMA.seen.find(q => q.id === id);
  emit('toast', `Nuevo en Hallazgos: ${d?.name.toLowerCase()}`);
  if (CLIMA.seen.every(q => S.flags['vio_' + q.id]) && !S.flags.cieloCompleto) { S.flags.cieloCompleto = true; addStars(6, 'Viste todo lo que trae el cielo'); }
  emit('changed');
}
export function startWeather(kind: Weather, seconds?: number) {
  const w = st(), was = w.kind as Weather;
  if (kind === 'claro') { w.kind = 'claro'; w.next = S.time + between(CLIMA.gap); if (KINDS[was]) emit('toast', KINDS[was].end); if (was === 'lluvia' && nightK < 0.35) { w.bow = S.time + 45; seen('arco'); someone(CLIMA.lines.arco); } }
  else { w.kind = kind; w.until = S.time + (seconds || between(KINDS[kind].seconds)); w.bow = 0; emit('toast', KINDS[kind].start); seen(kind); chat = 6; }
  emit('weather', w.kind);
}
function someone(lines: string[]) { const c = crew.filter(q => isFree(q) && q.anim !== 'sleep')[0]; if (c) speak(c, lines[Math.floor(Math.random() * lines.length)], 3); }
function pickNext(): Weather {
  // at dusk and by night the fog is likelier: it is what brings the ship
  const list = Object.entries(KINDS).map(([k, d]) => [k, d.weight * (k === 'niebla' && nightK > 0.2 ? 2.2 : 1)] as const);
  let r = Math.random() * list.reduce((a, [, w]) => a + w, 0); for (const [k, w] of list) if ((r -= w) <= 0) return k as Weather;
  return 'lluvia';
}

/* ---------- things on the ground: branches and fallen stars ---------- */
interface Drop { tile: Tile; kind: 'rama' | 'estrella'; group: THREE.Group; until: number; y: number }
export const drops: Drop[] = [];
export const dropMeshes = () => drops.map(d => d.group);
export const dropAt = (t: Tile) => drops.find(d => d.tile === t) || null;
const freeTile = (t: Tile | null): t is Tile => !!t && walkable(t) && !t.sprout && !t.mark && !t.ruin && !t.solid && !dropAt(t);
export function addDrop(tile: Tile, kind: Drop['kind'], life: number, from = 0) {
  const g = new THREE.Group();
  if (kind === 'rama') {
    const L: THREE.BufferGeometry[] = []; vbox(L, 0, 0.06, 0, 0.62, 0.09, 0.09, '#7a5030'); vbox(L, 0.14, 0.09, 0.12, 0.07, 0.07, 0.2, '#8a5a34'); vbox(L, -0.2, 0.09, -0.1, 0.06, 0.06, 0.16, '#6a4428');
    const F: THREE.BufferGeometry[] = []; for (const [x, z] of [[0.3, 0.02], [0.17, 0.24], [-0.22, -0.2], [0.36, -0.08]]) vbox(F, x, 0.12, z, 0.15, 0.1, 0.13, '#6cb648');
    for (const m of blockMeshes({ bark: L, thatch: F })) g.add(m);
  } else {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.1, 2.8) }); for (const [w, h, d] of [[0.3, 0.12, 0.12], [0.12, 0.3, 0.12], [0.12, 0.12, 0.3], [0.2, 0.2, 0.2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.y = 0.28; g.add(b); }
  }
  g.position.set(tile.wx, topY(tile) + from, tile.wz); g.rotation.y = Math.random() * 6.28; g.traverse(o => { o.userData.dropItem = tile; });
  worldGroup.add(g); const d = { tile, kind, group: g, until: S.time + life, y: from }; drops.push(d); return d;
}
function removeDrop(d: Drop) { worldGroup.remove(d.group); drops.splice(drops.indexOf(d), 1); }
export function clearDrops() { while (drops.length) removeDrop(drops[0]); }
on('pickAt', (t: Tile) => {
  const d = dropAt(t); if (!d) return; removeDrop(d);
  const at = new THREE.Vector3(t.wx, topY(t) + 0.8, t.wz);
  if (d.kind === 'rama') { gain('madera', 3 + Math.floor(Math.random() * 3), at); if (Math.random() < 0.35) gain('semilla', 1, at.clone().setY(at.y + 0.35)); puff(at.x, at.y - 0.6, at.z, '#7a5030', 8, 1.4, 1, topY(t)); }
  else { addStars(1, 'Una estrella caída'); gain(S.got.cuarzo ? 'cuarzo' : 'vidrio', 3, at); puff(at.x, at.y - 0.4, at.z, '#bfe0ff', 18, 2.4, 1.6, topY(t)); S.stats.estrellas = (S.stats.estrellas || 0) + 1; }
  emit('changed');
});

/* ---------- a big leaf as an umbrella ---------- */
const leafGeo = (() => { const L: THREE.BufferGeometry[] = []; for (let k = 0; k < 5; k++) vbox(L, 0, 0.02 * k, 0, 0.72 - k * 0.14, 0.03, 0.62 - k * 0.12, k % 2 ? '#7cc850' : '#5fae3c'); vbox(L, 0, -0.28, 0.02, 0.03, 0.56, 0.03, '#4a8a30'); return blockMeshes({ thatch: L })[0]; })();
const umbrella = new Map<string, THREE.Mesh>();

let gust = 8, chat = 0;
export function tickWeather(dt: number, active: boolean) {
  const w = st(), on_ = gfx.weather;
  if (active && on_ && has('casa')) {
    if (w.kind === 'claro') { if (S.time >= w.next) startWeather(pickNext()); }
    else if (S.time >= w.until) startWeather('claro');
  } else if (w.kind === 'claro' && w.next < S.time + 20) w.next = S.time + 40;
  const k = called.fog ? 'niebla' : on_ ? w.kind : 'claro';
  goal.rain = k === 'lluvia' ? 1 : 0; goal.fog = k === 'niebla' ? 1 : 0; goal.wind = k === 'viento' ? 1 : 0; goal.bow = on_ && w.bow > S.time ? 1 : 0;
  setRainSound(active ? now.rain : 0, active ? now.wind : 0);
  // the figures: a leaf over the head, a word about the weather
  for (const c of crew) {
    const need = now.rain > 0.35 && c.id !== 'marea' && c.id !== 'musgo' && c.anim !== 'sleep' && c.anim !== 'fish';
    let u = umbrella.get(c.id);
    if (need && !u) { u = leafGeo.clone(); u.userData.char = c.id; umbrella.set(c.id, u); }
    if (u) { u.visible = need; if (need && u.parent !== c.root) { c.root.add(u); u.position.set(-0.12, 1.3, 0); } }
  }
  if (!active) return;
  if (k !== 'claro' && (chat -= dt) <= 0) {
    chat = 14 + Math.random() * 16; const c = crew.filter(q => isFree(q) && !q.say && q.anim !== 'sleep' && q.anim !== 'talk' && q.id !== selected); const who = c[Math.floor(Math.random() * c.length)];
    if (who) { const l = (CLIMA.lines as unknown as Record<string, Record<string, string[]>>)[k][who.id]; speak(who, l[Math.floor(Math.random() * l.length)], 3); if (k === 'lluvia' && who.id === 'marea' && !who.job) who.cheer = 2.4; }
  }
  if (now.rain > 0.5) tendGrowth(0, 0, 99, dt);   // the clock already gives one second: this is the second one
  if (now.wind > 0.5) {
    for (const t of trees) if (Math.random() < dt * 0.05) spawnLeaf(t);
    if ((gust -= dt) <= 0) {
      gust = 13 + Math.random() * 10; const t = trees[Math.floor(Math.random() * trees.length)];
      if (t && drops.filter(d => d.kind === 'rama').length < 4 && !t.falling) { const q = DIRS.map(([a, b]) => tileAt(t.tile.i + a, t.tile.j + b)).find(freeTile); if (q) { t.shake = 1; spawnLeaf(t); spawnLeaf(t); addDrop(q, 'rama', 170, 1.6); } }
    }
  }
}
/** Falling and glowing of what is on the ground. */
export function tickDrops(dt: number, T: number) {
  for (const d of [...drops]) {
    if (S.time > d.until) { removeDrop(d); continue; }
    if (d.y > 0) { d.y = Math.max(0, d.y - dt * (d.kind === 'rama' ? 3.4 : 9)); if (!d.y) puff(d.tile.wx, topY(d.tile) + 0.1, d.tile.wz, d.kind === 'rama' ? '#6cb648' : '#bfe0ff', 8, 1.4, 1.2, topY(d.tile)); }
    d.group.position.y = topY(d.tile) + d.y + (d.kind === 'estrella' && !d.y ? 0.06 + Math.sin(T * 2.4) * 0.05 : 0);
    if (d.kind === 'estrella') { d.group.rotation.y = T * 1.2; if (Math.random() < dt * 5) puff(d.tile.wx, topY(d.tile) + 0.35, d.tile.wz, '#dcecff', 1, 0.9, 0.5); }
  }
}
/** A save was loaded: the sky is already as it was left. */
export function restoreWeather() { clearDrops(); const w = st(); if (w.kind === 'claro' && w.next < S.time + 30) w.next = S.time + CLIMA.firstAfter; tickWeather(0, false); snapSky(); }
