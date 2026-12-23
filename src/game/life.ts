import { on } from '../core/events';
import { nightK } from '../render/daynight';
import { landTiles, tileAt, walkable, DIRS, topY, type Tile } from '../world/island';
import { puff } from '../world/particles';
import { buildings, isDone, has, type Building } from './buildings';
import { crew, order, selected, tileOf, halt, isFree, nextBuild, nextSite, setFigureAnim, type Crew, type JobKind, type Life } from './crew';
import { growing, tendGrowth } from './forest';
import { marks, nearestMark } from './marks';
import { sites } from './expansion';
import { itemAt } from './beach';
import { drops } from './weather';
import { now as sky } from '../render/skyfx';
import { S, capOf, type ResKey } from './state';
import { hasPerk, worksAlone } from './growth';
import LINES from '../data/lines.json';

/* The figures' own life. Nothing here needs the internet or a language model: a free figure looks
   around, gives a score to everything it could do (its trade, what the island lacks, the hour, how
   tired it is, a pinch of chance) and does the best one. Rules:
   - The player always wins: any order replaces what a figure chose (Job.own / Crew.life).
   - Work the player asked for (sites, marks, plots) goes at full speed; gathering on their own is slower.
   - By themselves they never spend materials, never open a story and never cut a planted tree.
   - They only look for work once there is a house: the first steps belong to the player. */

const rnd = (n: number) => Math.random() * n;
const any = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const dist = (a: Tile, b: Tile) => Math.abs(a.i - b.i) + Math.abs(a.j - b.j);
export function speak(c: Crew, text: string, left = 2.8) { c.say = { text, left }; }

/* ---------- places ---------- */
const reserved = (t: Tile, me: Crew) => crew.some(o => o !== me && (o.life?.at === t || tileOf(o) === t));
const stand = (t: Tile, me: Crew) => walkable(t) && !t.ruin && !t.mark && !t.sprout && !reserved(t, me);
/** A free tile touching a building, near the figure. */
function beside(c: Crew, b: Building): Tile | null {
  const here = tileOf(c); if (!here) return null;
  const out: Tile[] = [];
  for (const q of b.tiles) for (const [a, d] of DIRS) { const t = tileAt(q.i + a, q.j + d); if (t && !b.tiles.includes(t) && t.h === q.h && stand(t, c)) out.push(t); }
  return out.length ? out.sort((p, q) => dist(p, here) - dist(q, here))[Math.floor(rnd(Math.min(3, out.length)))] : null;
}
const nearBuilding = (c: Crew, types: string[], max = 22) => {
  const here = tileOf(c); if (!here) return null;
  return buildings.filter(b => types.includes(b.type) && isDone(b) && dist(b.tiles[0], here) <= max && !b.tiles[0].ruin).sort((a, b) => dist(a.tiles[0], here) - dist(b.tiles[0], here))[0] || null;
};
const faceTo = (from: Tile, x: number, z: number) => Math.atan2(x - from.wx, z - from.wz);

/** Walk to a tile and do something there for a while. */
function go(c: Crew, t: Tile, life: Omit<Life, 'going' | 'at'>): boolean {
  if (order(c, t, 'walk', true) !== true) return false;
  c.life = { ...life, going: c.path.length > 0, at: t };
  if (!c.path.length) begin(c);
  return true;
}
function begin(c: Crew) {
  const l = c.life!; l.going = false;
  if (l.dir !== undefined) c.dir = l.dir;
  setFigureAnim(c, l.anim);
  if (l.line) speak(c, l.line);
}

/* ---------- what a figure can do ---------- */
interface Option { act: string; score: number; run: () => boolean }
const NEED: [JobKind, ResKey][] = [['tree', 'madera'], ['rock', 'piedra'], ['sand', 'arena'], ['soil', 'tierra']];
/* how much each one likes each thing */
const LIKES: Record<string, Record<string, number>> = {
  arci: { build: 1.5, rock: 1.15, soil: 1.1, charlar: 1.1 },
  musgo: { tree: 1.2, plant: 1.5, cuidar: 2.4, rock: 0.8, sentarse: 1.1 },
  brasa: { rock: 1.25, avivar: 1.5, sentarse: 1.3, sand: 0.7, mar: 0.3, dormir: 0.7 },
  bruma: { recoger: 1.6, soil: 1.3, mar: 1.8, charlar: 0.8, sentarse: 0.9, tree: 0.7 },
  marea: { sand: 1.4, recoger: 1.4, mar: 2.6, rock: 0.7, cuidar: 1.3 },
};
const GATHERS = NEED.map(([k]) => k);   // work that can wait for a chat
const lastChat = new Map<string, number>();
const recent = new Map<Crew, string>();

function gatherSpot(c: Crew, kind: JobKind, here: Tile): Tile | null {
  const ok = (t: Tile) => kind === 'tree' ? !!t.tree && !t.tree.falling && !!t.forest && !crew.some(o => o.job?.tile === t)
    : kind === 'rock' ? !!t.rock : (kind === 'sand' ? t.type === 'arena' : t.type === 'tierra') && stand(t, c);
  const list = landTiles().filter(t => !t.ruin && dist(t, here) <= 16 && ok(t)).sort((a, b) => dist(a, here) - dist(b, here));
  return list.length ? list[Math.floor(rnd(Math.min(4, list.length)))] : null;
}

function options(c: Crew, here: Tile): Option[] {
  const out: Option[] = [], night = c.id === 'bruma' ? 0 : nightK,   // Bruma never sleeps: the night is when she works
     tired = 1 - (c.energy ?? 1);
  const add = (act: string, score: number, run: () => boolean) => out.push({ act, score: score * (LIKES[c.id]?.[act] ?? 1) + rnd(0.22) - (recent.get(c) === act ? 0.18 : 0), run });
  const day = 1 - 0.75 * night, fit = day * (1 - 0.5 * tired);

  if (worksAlone(c.id) && has('casa')) {
    const work = (kind: JobKind, t: Tile) => { const r = order(c, t, kind, true) === true; if (r && LINES.work[kind as 'tree'] && Math.random() < 0.6) speak(c, LINES.work[kind as 'tree']); return r; };
    const nobody = (kind: JobKind) => !crew.some(o => o.job?.kind === kind);
    if (buildings.some(b => !isDone(b)) && nobody('build')) add('build', 1.15 * fit, () => { nextBuild(c, true); return c.job?.kind === 'build'; });
    for (const kind of ['plant', 'path'] as const) if (marks.some(m => m.kind === kind) && nobody(kind)) add(kind, 0.95 * fit, () => { const m = nearestMark(here, kind, () => false, 40); return !!m && work(kind, m.tile); });
    if (sites.length && nobody('fill')) add('fill', 0.9 * fit, () => { nextSite(c, true); return c.job?.kind === 'fill'; });
    for (const [kind, res] of NEED) {
      if (kind === 'soil' && !S.got.tierra) continue;
      const k = S.res[res] / capOf(res); if (k >= 0.6) continue;
      const same = crew.filter(o => o !== c && o.job?.kind === kind).length;
      add(kind, (0.85 - k - 0.25 * same) * fit, () => { const t = gatherSpot(c, kind, here); return !!t && work(kind, t); });
    }
    if (c.id === 'brasa' && S.flags.avivado && !hasPerk('brasa', 5)) { const h = buildings.find(b => b.type === 'horno' && isDone(b) && b.jobs.length); if (h) add('avivar', 0.8 * (1 - 0.5 * tired), () => work('avivar', h.tiles[0])); }
    // crates that have been waiting for a while; bottles tell a story, so they are left for the player
    const box = S.beach.items.map(q => tileAt(q.i, q.j)).find(t => { const it = t && itemAt(t); return it && it.kind === 'caja' && performance.now() - it.t0 > 40000; });
    const branch = drops.find(d => d.kind === 'rama' && !d.y && !crew.some(o => o.job?.tile === d.tile)); if (branch) add('recoger', 0.62 * fit, () => order(c, branch.tile, 'recoger', true) === true);
    if (box && nobody('recoger')) add('recoger', 0.85 * fit, () => work('recoger', box));
  }

  // young trees like company
  const baby = [...growing.values()].filter(g => g.stage < 2 && dist(g.tile, here) <= 14).sort((a, b) => dist(a.tile, here) - dist(b.tile, here))[0];
  if (baby) add('cuidar', 0.26 * day, () => {
    for (const [a, d] of DIRS) { const t = tileAt(baby.tile.i + a, baby.tile.j + d); if (t && stand(t, c) && Math.abs(t.h - baby.tile.h) <= 1 && go(c, t, { act: 'cuidar', left: 6 + rnd(4), anim: 'tend', dir: faceTo(t, baby.tile.wx, baby.tile.wz), line: c.id === 'musgo' && Math.random() < 0.5 ? LINES.solo.musgo[0] : undefined, done: () => { tendGrowth(baby.tile.wx, baby.tile.wz, 0.6, 10); puff(baby.tile.wx, topY(baby.tile) + 0.2, baby.tile.wz, '#8ad96b', 8, 0.9, 1, topY(baby.tile)); } })) return true; }
    return false;
  });
  // a chat with someone who is also free
  const mate = crew.filter(o => o !== c && isFree(o) && o.id !== selected && (!o.job || GATHERS.includes(o.job.kind)) && o.anim !== 'walk' && (!o.life || o.life.act === 'pasear' || o.life.act === 'sentarse') && tileOf(o)).sort((a, b) => a.root.position.distanceTo(c.root.position) - b.root.position.distanceTo(c.root.position))[0];
  if (mate) {
    const key = [c.id, mate.id].sort().join('+'), wait = S.time - (lastChat.get(key) ?? -999);
    const since = S.time - Math.max(-999, ...[...lastChat].filter(([k]) => k.split('+').some(q => q === c.id || q === mate.id)).map(([, t]) => t));
    if (wait > 90 && since > 50) add('charlar', (0.5 + Math.min(0.35, wait / 600)) * (1 - 0.8 * night), () => startChat(c, mate, key));
  }
  // rain: whoever does not enjoy it waits by the wall of the house (Brasa, by the furnace)
  if (sky.rain > 0.5 && c.id !== 'marea' && c.id !== 'musgo') { const b = nearBuilding(c, c.id === 'brasa' ? ['horno', 'casa'] : ['casa', 'almacen', 'taller'], 26), t = b && beside(c, b); if (b && t) add('refugio', c.id === 'brasa' ? 1.1 : 0.6, () => go(c, t, { act: 'refugio', left: 14 + rnd(10), anim: 'idle', dir: faceTo(t, b.group.position.x, b.group.position.z) + Math.PI })); }
  // sit down: by the fire, on a bench, under the Ceibo
  add('sentarse', 0.16 + 0.55 * tired + (night > 0.15 && night < 0.8 ? 0.25 : 0), () => {
    const b = nearBuilding(c, c.id === 'brasa' ? ['horno', 'brasero', 'farol'] : c.id === 'musgo' ? ['ceibo', 'banca', 'macetero', 'casa'] : ['banca', 'brasero', 'farol', 'ceibo', 'casa']);
    const t = b ? beside(c, b) : here; if (!t) return false;
    return go(c, t, { act: 'sentarse', left: 12 + rnd(12), anim: 'sit', dir: b && b.type !== 'casa' && b.type !== 'banca' ? faceTo(t, b.group.position.x, b.group.position.z) : b ? faceTo(t, b.group.position.x, b.group.position.z) + Math.PI : undefined, line: tired > 0.5 && Math.random() < 0.6 ? any(LINES.tired) : Math.random() < 0.25 ? any(LINES.solo[c.id]) : undefined });
  });
  if (night > 0.55) add('dormir', 0.75 * night + 0.3 * tired, () => {
    const b = nearBuilding(c, c.id === 'brasa' ? ['horno', 'casa'] : ['casa'], 40), t = b ? beside(c, b) || here : here;
    return go(c, t, { act: 'dormir', left: 600, anim: 'sleep', dir: Math.round(rnd(4)) * Math.PI / 2, line: Math.random() < 0.6 ? any(LINES.night) : undefined });
  });
  add('mar', 0.22 * (1 - 0.6 * night), () => {
    const shore = landTiles().filter(t => dist(t, here) <= 16 && stand(t, c) && DIRS.some(([a, d]) => !tileAt(t.i + a, t.j + d) && !tileAt(t.i + 2 * a, t.j + 2 * d)));
    if (!shore.length) return false;
    const t = any(shore), [a, d] = DIRS.find(([p, q]) => !tileAt(t.i + p, t.j + q) && !tileAt(t.i + 2 * p, t.j + 2 * q))!;
    return go(c, t, { act: 'mar', left: 10 + rnd(12), anim: Math.random() < 0.6 ? 'sit' : 'idle', dir: Math.atan2(a, d), line: Math.random() < 0.4 ? any(LINES.solo[c.id]) : undefined });
  });
  add('pasear', 0.3 * (1 - 0.5 * night), () => {
    for (let k = 0; k < 4; k++) {
      const t = tileAt(here.i + Math.round(rnd(12) - 6), here.j + Math.round(rnd(12) - 6));
      if (!t || !stand(t, c)) continue;
      const full = NEED.some(([, r]) => S.res[r] >= capOf(r)) && has('almacen');
      if (go(c, t, { act: 'pasear', left: 2 + rnd(4), anim: 'idle', line: Math.random() < 0.2 ? any(full ? LINES.full : LINES.solo[c.id]) : undefined })) return true;
    }
    return false;
  });
  return out;
}

/* ---------- conversations ---------- */
interface Talk { a: Crew; b: Crew; lines: string[]; k: number; t: number }
const talks: Talk[] = [];
function startChat(a: Crew, b: Crew, key: string): boolean {
  const bt = tileOf(b); if (!bt) return false;
  for (const [i, j] of DIRS) {
    const t = tileAt(bt.i + i, bt.j + j); if (!t || !stand(t, a) || Math.abs(t.h - bt.h) > 1) continue;
    halt(b); b.life = { act: 'charlar', going: false, left: 25, anim: 'idle', mate: a };
    if (!go(a, t, { act: 'charlar', left: 30, anim: 'talk', mate: b })) { halt(b); continue; }
    lastChat.set(key, S.time);
    return true;
  }
  return false;
}
function openTalk(a: Crew, b: Crew) {
  const key = [a.id, b.id].sort(), own = (LINES.pairs as Record<string, string[][]>)[key.join('+')];
  const special = own && Math.random() < 0.55;
  const lines = any(special ? own : LINES.chat);
  // the pair's lines are written in alphabetical order: the first name opens
  const first = special && a.id !== key[0] ? b : a, second = first === a ? b : a;
  const pa = a.root.position, pb = b.root.position;
  a.dir = Math.atan2(pb.x - pa.x, pb.z - pa.z); b.dir = a.dir + Math.PI;
  setFigureAnim(a, 'talk'); setFigureAnim(b, 'talk');
  talks.push({ a: first, b: second, lines, k: 0, t: 0.5 });
}
function tickTalks(dt: number) {
  for (let n = talks.length - 1; n >= 0; n--) {
    const q = talks[n];
    if (q.a.life?.mate !== q.b || q.b.life?.mate !== q.a) { talks.splice(n, 1); continue; }
    q.t -= dt; if (q.t > 0) continue;
    if (q.k < q.lines.length) { speak(q.k % 2 ? q.b : q.a, q.lines[q.k], 2.7); q.k++; q.t = 2.9; }
    else { talks.splice(n, 1); for (const c of [q.a, q.b]) { halt(c); c.rest = 1 + rnd(3); c.energy = Math.min(1, (c.energy ?? 1) + 0.1); } }
  }
}

/* ---------- every frame ---------- */
let turn = 0, rain = 20;
/** `awake`: the island is on screen and the game is running (not inside a cave). */
export function tickLife(dt: number, awake: boolean) {
  for (const c of crew) if (c.say && (c.say.left -= dt) <= 0) c.say = undefined;
  if (!awake) return;
  // abilities that work by being there
  const musgo = hasPerk('musgo', 5) && crew.find(c => c.id === 'musgo');
  if (musgo) tendGrowth(musgo.root.position.x, musgo.root.position.z, 4.5, dt);
  const marea = hasPerk('marea', 5) && crew.find(c => c.id === 'marea');
  if (marea && (rain -= dt) <= 0) {
    const p = marea.root.position; rain = tendGrowth(p.x, p.z, 5.5, 30, true) ? 45 : 5;
    if (rain === 45) puff(p.x, p.y + 1.1, p.z, '#8ecbf0', 14, 1.6, 1.6, p.y);
  }
  tickTalks(dt);
  const watch = nightK > 0.5 && hasPerk('bruma', 5) && crew.some(c => c.id === 'bruma');
  for (const c of crew) {
    const resting = c.life?.anim === 'sleep' || c.life?.anim === 'sit';
    c.energy = Math.max(0, Math.min(1, (c.energy ?? 0.6 + rnd(0.4)) + dt * (c.anim === 'work' ? -1 / 150 : resting ? (watch ? 1 / 15 : 1 / 30) : 1 / 240)));
    // a figure that the player has just picked waits for the order
    if (selected === c.id) { if (c.life) halt(c); c.rest = 3; continue; }
    if (c.life) { tickOne(c, dt); continue; }
    if (c.job?.own && !c.path.length) { tickOwnJob(c, dt); continue; }
    if (c.job || c.path.length || c.anim !== 'idle' || (c.cheer ?? 0) > 0) continue;
    c.rest = (c.rest ?? 3 + rnd(3)) - dt;
  }
  // one decision per frame at most
  const c = crew[turn++ % Math.max(1, crew.length)];
  if (c && !c.job && !c.life && !c.path.length && c.anim === 'idle' && selected !== c.id && (c.rest ?? 3) <= 0) decide(c);
}
function decide(c: Crew) {
  const here = tileOf(c); c.rest = 2 + rnd(3); if (!here || here.ruin) return;
  for (const o of options(c, here).sort((a, b) => b.score - a.score).slice(0, 5)) if (o.score > 0 && o.run()) { recent.set(c, o.act); ownFor.set(c, 25 + rnd(20)); return; }
  // the woods closed in around it: it cuts its way out
  const wall = DIRS.map(([a, d]) => tileAt(here.i + a, here.j + d)).find(t => t?.tree && !t.tree.falling && t.forest && Math.abs(t.h - here.h) <= 1);
  if (wall && order(c, wall, 'tree', true) === true) { ownFor.set(c, 8); speak(c, '¡Me rodearon los árboles!'); return; }
  go(c, here, { act: 'sentarse', left: 10 + rnd(8), anim: 'sit' });   // shut in, or nothing works out: sit down right there
}
function tickOne(c: Crew, dt: number) {
  const l = c.life!;
  if (l.going) { if (!c.path.length) { if (l.act === 'charlar' && l.mate) { if (l.mate.life?.mate === c) { l.going = false; openTalk(c, l.mate); } else halt(c); } else begin(c); } return; }
  if (l.act === 'charlar' && l.mate && l.mate.life?.mate !== c) { halt(c); c.rest = 2; return; }   // the other one was called away
  l.left -= dt;
  if (l.act === 'dormir' ? nightK < 0.3 : l.left <= 0) { l.done?.(); halt(c); c.rest = 0.5 + rnd(2.5); if (l.act === 'dormir') { c.energy = 1; c.cheer = 0.5; } }
}
const ownFor = new Map<Crew, number>();
const TASKS: JobKind[] = ['build', 'plant', 'path', 'fill', 'recoger'];
/** Gathering by itself: a while, or until there is plenty, and then look around again. */
function tickOwnJob(c: Crew, dt: number) {
  const j = c.job!;
  if (!worksAlone(c.id) && has('casa')) { halt(c); c.rest = 2; return; }
  if (TASKS.includes(j.kind)) return;
  const left = (ownFor.get(c) ?? 30) - dt; ownFor.set(c, left);
  const res = NEED.find(([k]) => k === j.kind)?.[1];
  const over = j.kind === 'avivar' ? !j.tile.building?.jobs.length : !!res && S.res[res] >= capOf(res) * 0.8;
  if (over || (left <= 0 && !j.tile.tree?.falling)) { halt(c); c.rest = 1 + rnd(3); }
}
/** Forgets conversations and habits (another save was loaded). */
export function clearLife() { talks.length = 0; lastChat.clear(); recent.clear(); ownFor.clear(); }

/* the others stop to clap when a building is finished */
on('built', (b: Building) => {
  for (const c of crew) {
    if (c.job || !c.life || c.life.act === 'dormir' || c.id === selected || Math.hypot(c.root.position.x - b.group.position.x, c.root.position.z - b.group.position.z) > 9) continue;
    halt(c); c.dir = Math.atan2(b.group.position.x - c.root.position.x, b.group.position.z - c.root.position.z); c.cheer = 1.6; c.rest = 2.5; speak(c, any(LINES.built));
  }
});
