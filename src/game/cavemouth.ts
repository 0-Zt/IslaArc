import * as THREE from 'three';
import { worldGroup, landTiles, tileAt, topY, island, tileWorld, N, MAP, DIRS, type Tile } from '../world/island';
import { modelVolcano, PEAK_R, DOOR_Z, type Volcano } from '../assets/volcano';
import { removeTree } from '../world/trees';
import { rocks } from '../world/rocks';
import { lampK } from '../render/daynight';
import { S } from './state';
import { emit, on } from '../core/events';
import { puff, smoke } from '../world/particles';
import { sfx } from '../audio/sfx';
import { GOALS } from './goals';
import { crew, selected, select, order, tileOf, isFree, type Crew } from './crew';
import { enterCave, caveSave, setExitPoint } from './cave';
import { lightDecal } from '../world/cavebuild';

/* The volcano and the way into it. Until v0.24 it was a knee-high mound somewhere on the north of
   the island; now it is a mountain that stands on its own piece of black coast, behind everything
   else as the camera sees it. Its ground is added to the sea right after the island is generated
   (like the ruins islet), so nothing the player owns is moved: the spot avoids plots won from the
   sea and is remembered in the save. With the metal pick the blocked door can be opened (a dozen
   blows), and tapping it takes the team down. */

const HITS = 12;
export let mouth: { tile: Tile; group: THREE.Group; shake: number; open: boolean; m: Volcano; fire: THREE.Mesh[] } | null = null;
let centre: [number, number] | null = null;

const own = (i: number, j: number) => { const t = tileAt(i, j); return !!t && !t.peak; };
/** Tiles of the mountain: solid under the slope, open in front of the door. */
function plan(ci: number, cj: number) {
  const out: [number, number, boolean][] = [];
  for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) {
    const court = b >= 3 && Math.abs(a) <= 1; if (Math.hypot(a, b) > PEAK_R + 0.25 && !court) continue;
    if (b > 4) continue;
    out.push([ci + a, cj + b, !court]);
  }
  return out;
}
function pickCentre(): [number, number] | null {
  const taken = new Set([...S.expanded, ...S.sites].map(e => `${e.i},${e.j}`));
  let best: [number, number] | null = null, bs = 1e9;
  for (let ci = N / 2 - 9; ci <= N / 2 + 9; ci++) {
    let j0 = -1; for (let j = 1; j < N && j0 < 0; j++) { const t = tileAt(ci, j); if (t && !t.ruin && !taken.has(`${ci},${j}`)) j0 = j; }
    if (j0 < 0) continue;
    for (let gap = 0; gap <= 6; gap++) {
      const cj = j0 - 5 - gap; if (cj < 6) break;
      const cells = plan(ci, cj);
      if (cells.some(([i, j]) => own(i, j) || taken.has(`${i},${j}`)) || Math.hypot(ci - MAP.islet[0], cj - MAP.islet[1]) < 12) continue;
      const score = Math.abs(ci - N / 2 - 1) + gap * 2; if (score < bs) { bs = score; best = [ci, cj]; }
      break;
    }
  }
  return best;
}
/** Adds the volcano's ground to the sea. Call it before trees and rocks are placed. */
export function buildPeak() {
  const save = caveSave(); centre = null;
  if (!save.peak) { const p = pickCentre(); if (!p) return; if (save.at) S.flags.volcanCrece = true; save.peak = p; }
  const [ci, cj] = centre = save.peak;
  const put = (i: number, j: number, solid: boolean) => {
    if (tileAt(i, j)) return;
    const [wx, wz] = tileWorld(i, j);
    island[j][i] = { i, j, h: 1, type: 'ceniza', variant: Math.abs(i * 7 + j * 3) % 3, rot: (i + j) % 4, wx, wz, peak: true, solid };
  };
  for (const [i, j, solid] of plan(ci, cj)) put(i, j, solid);
  // the neck: three tiles wide, down to the first ground of the island
  for (let a = -1; a <= 1; a++) for (let j = cj + 5; j < N && !tileAt(ci + a, j) && j < cj + 14; j++) put(ci + a, j, false);
}
/** Makes sure one can walk from the island to the door: trees and rocks in the way are gone. */
export function openPath(from: Tile, bfs: (s: Tile, goal: (t: Tile) => boolean) => Tile[] | null) {
  if (!centre) return;
  const [ci, cj] = centre, front = tileAt(ci, cj + 3); if (!front) return;
  // the woods do not hide the door (trees the player planted stay)
  for (let b = 4; b <= 8; b++) for (let a = -1; a <= 3; a++) { const t = tileAt(ci + a, cj + b); if (t?.tree && !S.grown.some(g => g.i === t.i && g.j === t.j)) removeTree(t); }
  for (let j = cj + 4; j < cj + 24 && !bfs(from, t => t === front); j++) {
    const t = tileAt(ci, j); if (!t || t.building) continue;
    if (t.tree) removeTree(t);
    if (t.rock) { worldGroup.remove(t.rock); rocks.splice(rocks.indexOf(t.rock), 1); t.rock = null; }
    for (const [a, b] of DIRS) { const n = tileAt(ci + a, j + b); if (n?.tree && !n.peak && bfs(from, q => q === n || (Math.abs(q.i - n.i) + Math.abs(q.j - n.j) === 1 && Math.abs(q.h - n.h) <= 1))) { removeTree(n); if (bfs(from, q => q === front)) return; } }
  }
}

export function placeCaveMouth() {
  mouth = null; if (!centre) return;
  const [ci, cj] = centre, save = caveSave(), t = tileAt(ci, cj + 2); if (!t) return;
  save.at = [t.i, t.j];
  const group = new THREE.Group(); group.position.set(t.wx, topY(t), t.wz - 2); group.userData.caveMouth = true;
  worldGroup.add(group);
  mouth = { tile: t, group, shake: 0, open: !!S.flags.cuevaAbierta, m: null!, fire: [] };
  buildModel();
}
const FLAME = new THREE.BoxGeometry(0.16, 0.26, 0.16);
function buildModel() {
  if (!mouth) return;
  const g = mouth.group; while (g.children.length) g.remove(g.children[0]);
  const m = mouth.m = modelVolcano(mouth.open); g.add(m.group);
  mouth.fire = m.fires.map(p => { const f = new THREE.Mesh(FLAME, m.glow); f.position.copy(p); g.add(f); return f; });
  const d = lightDecal(3.4, '#ff9a50'); d.position.set(0, 0.03, DOOR_Z + 0.9); g.add(d);
}

/** Taps on the rock: open it with the pick, or go down once it is open. */
export function mouthTap() {
  if (!mouth) return;
  if (!mouth.open) {
    const gi = GOALS.findIndex(g => g.id === 'grieta');
    if (gi < 0 || S.goal < gi) { emit('toast', 'Una puerta antigua al pie del volcán, tapada por rocas. Entre las piedras sale aire tibio… algo respira ahí abajo.'); return; }
    if (!S.tools.pico) { emit('toast', 'La roca volcánica es muy dura: hace falta el pico de metal (en la casa)'); return; }
    const t = mouth.tile;
    const sel: Crew | null | undefined = selected ? crew.find(q => q.id === selected) : null;
    const who = sel || crew.filter(isFree).sort((a, b) => dist(a, t) - dist(b, t))[0] || [...crew].sort((a, b) => dist(a, t) - dist(b, t))[0];
    if (!who) return;
    const r = order(who, t, 'cueva');
    if (r !== true) { emit('toast', r); return; }
    select(null); emit('toast', `${who.def.name} va a despejar la puerta del volcán`);
    return;
  }
  if (!S.inv.linterna) { emit('toast', 'Adentro está muy oscuro: primero inventa la linterna en el taller'); return; }
  if (S.flags.ciudadVisitada) { emit('dondeBajar'); return; }
  enterCave();
}
const dist = (c: Crew, t: Tile) => { const h = tileOf(c); return h ? Math.abs(h.i - t.i) + Math.abs(h.j - t.j) : 999; };

on('caveHit', (c: Crew) => {
  if (!mouth || mouth.open) return;
  const s = caveSave(); s.hits++;
  mouth.shake = 1;
  const p = doorAt();
  puff(p.x, p.y + 0.5, p.z + 0.5, '#5a4e44', 6, 1.6, 1.2, p.y); puff(p.x, p.y + 0.4, p.z + 0.55, '#ffb040', 3, 2, 1, p.y);
  if (s.hits === Math.floor(HITS / 2)) emit('toast', 'Las rocas ceden. Sale más calor.');
  if (s.hits >= HITS) {
    S.flags.cuevaAbierta = true; mouth.open = true; buildModel();
    sfx('fall'); puff(p.x, p.y + 0.6, p.z + 0.4, '#3b322c', 22, 2.4, 2, p.y);
    for (let k = 0; k < 8; k++) smoke(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.6, p.z + 0.5, '#b8b0a8', 0.12, 2.2);
    emit('story', 'cueva'); emit('changed'); emit('caveChanged');
  }
  void c;
});

const doorAt = () => mouth!.group.position.clone().add(new THREE.Vector3(0, 0, DOOR_Z));

let smokeAcc = 0, seaAcc = 0;
export function tickCaveMouth(dt: number, T: number) {
  if (!mouth) return;
  const p = mouth.group.position, m = mouth.m;
  if (mouth.shake > 0) { mouth.shake = Math.max(0, mouth.shake - dt * 4); m.group.position.x = Math.sin(T * 60) * 0.03 * mouth.shake; }
  const k = 0.8 + 0.2 * Math.sin(T * 1.7) + 0.08 * Math.sin(T * 7.1), n = 1 + 0.35 * lampK;
  m.lava.color.setRGB(2.3 * k * n, 0.7 * k * n, 0.14 * k); m.glow.color.setRGB(2.6 * k * n, 0.95 * k * n, 0.2 * k);
  mouth.fire.forEach((f, q) => { const s = 1 + 0.22 * Math.sin(T * 11 + q * 2) + 0.12 * Math.sin(T * 23 + q); f.scale.set(1, s, 1); f.position.y = m.fires[q].y + 0.13 * s; });
  smokeAcc -= dt;
  if (smokeAcc <= 0) { smokeAcc = 0.28; const c = m.crater; smoke(p.x + c.x + (Math.random() - 0.5) * 0.9, p.y + c.y + 0.4, p.z + (Math.random() - 0.5) * 0.9, Math.random() < 0.5 ? '#8a8078' : '#b0a69c', 0.14, 4); if (Math.random() < 0.12) puff(p.x, p.y + c.y + 0.2, p.z, '#ffb040', 4, 1.6, 2.6, p.y + c.y); }
  seaAcc -= dt;
  if (seaAcc <= 0) { seaAcc = 0.55; const e = m.seaEnd; smoke(p.x + e.x + (Math.random() - 0.5) * 0.5, 0.25, p.z + e.z + (Math.random() - 0.5) * 0.5, '#f0f0ea', 0.1, 1.8); }
}
export const mouthTarget = () => mouth ? doorAt().setY(mouth.group.position.y + 2.7) : null;
setExitPoint(() => mouth ? new THREE.Vector3(mouth.tile.wx, topY(mouth.tile) + 0.5, mouth.tile.wz + 1.5) : null);
