import './style.css';
import { on, emit } from './core/events';
import {
  renderer, scene, camera, controls, resize, render, flyTo, cancelFly, lockPixelRatio, benchRender, setGfx, sun, placeSun, applyTime, adaptResolution, tickShadows, pixelRatio, focusOn, gfx, tickFly,
} from './render/renderer';
import { N, setMap, generate, buildTerrain, setGroundStage, rebuildDeco, worldGroup, tileAt, tileUnder, landTiles, walkable, grove, terrainDrawCalls, type Tile } from './world/island';
import { plantIsland, clearTrees, tickTrees, tickLeaves, treeDrawCalls, trees } from './world/trees';
import { placeRocks, tickRocks, rocks } from './world/rocks';
import { tickParticles, puff } from './world/particles';
import { updateWater, tickWater } from './world/water';
import { islandLight } from './render/lightmap';
import { worldU } from './render/shading';
import { buildIslet, spawnRuins, clearRuins, tickRuins, prepareBrazier, fixBrazierModels, brasaSpot, checkReach, rebuildBrazier, lightFlame, center as ruinCenter, slots as ruinSlots, archTap, archTile } from './game/ruins';
import { buildHit , startUpgrade, levelOf } from './game/buildings';
import { openFlame, openSheet } from './ui/sheets';
import { unlockAudio, setSound, sfx, tickAmbience } from './audio/sfx';
import { lampK, nightK } from './render/daynight';
import { tickDay, refreshDay, phaseName, minutesToNight, isNight, waitForNight, waitingNight } from './render/daynight';
import { tickNeighbors, clearNeighbors, neighbors, greet, NEIGHBORS } from './game/neighbors';
import { islandStage, STAGES } from './game/stage';
import { tickSky } from './render/skyfx';
import { tickWeather, tickDrops, clearDrops, restoreWeather, startWeather, weather, WEATHER_NAME, drops } from './game/weather';
import { tickVisits, clearVisits, startVisit, visitTap, visitState } from './game/visits';
import { tickLife, clearLife, speak } from './game/life';
import { seedXp, addXp, figLevel, figProgress, lookOf, perkOf } from './game/growth';
import { S, setState, freshState, loadSave, save, hasSave, clearSave, DATA } from './game/state';
import { crew, spawnCrew, clearCrew, updateCrew, bfs, occupied, order, selected, select, cheer, regrow, makeFigure, animFigure } from './game/crew';
import * as THREE from 'three';
import { buildings, createBuilding, clearBuildings, tickBuildings, cancelPlace, refreshStage, saved, startPlace, movePlace, confirmPlace, smelt, footprint, footprintValid, place } from './game/buildings';
import { spawnGrove, tickGrove, ancients, mound } from './game/grove';
import { onTreeFallen, tickForest, clearForest, setOccupiedTest, restoreForest, markForestZone, buildForestEdge, forestStats, growing } from './game/forest';
import { restorePaths, restoreMarks, clearMarks, exitMarkMode, marks } from './game/marks';
import { restoreExpansions, restoreSites, clearSites, exitExpandMode, pulseMarkers, sites, startSite } from './game/expansion';
import { startInvention, hasFigurine } from './game/production';
import { checkGoals } from './game/goals';
import { initProgress, checkAchievements, addStars } from './game/progress';
import { fillBoard } from './game/board';
import { restoreBeach, clearBeach, tickBeach } from './game/beach';
import { $, initHUD, refreshHUD, toast, chapterCard, banner } from './ui/hud';
import { initSheets, initSheetEvents, refreshSheet, closeSheet, openMessage, sheetOpen, openStory } from './ui/sheets';
import { tickRaft, clearRaft, sailingActive, startSailing, fishHere, goBack, sailState, sailTap, blowShell } from './game/raft';
import { battleState, battleChoose, battleMoves } from './game/battle';
import { tickSea, DEEP } from './world/sea';
import { tickFishing, clearFishing, startFishing, stopFishing, castAt, fishState, useBait, shadows as fishShadows, bestShadow } from './game/fishing';
import { initInput, centreTile, tickMarker, onTap, debugPick } from './ui/input';
import { tickLabels, clearLabels } from './ui/labels';
import { tickPointer, pointerTarget } from './ui/pointer';
import './game/economy';
import { capOf } from './game/state';
import { caveDebugMap } from './game/cave';
import { tickCave, caveActive, enterCave, exitCave, caveAct, caveState, caveDebugFloor, switchLeader, tapCell, caveStepDir, caveFace, caveHold } from './game/cave';
import { buildPeak, openPath, placeCaveMouth, tickCaveMouth, mouth, mouthTap } from './game/cavemouth';
import { tickIslandLife } from './world/zonelife';
import { keeperState } from './game/keeper';
import { setExitPoint, enterZone, zoneId, ardSave, caveWarp, hondoSave } from './game/cave';
import { tickTrader, trade, offers, traderHere } from './game/trader';
import { GOALS, CHAPTERS, currentChapter } from './game/goals';
import { portrait } from './ui/portraits';
import { setVolumes } from './audio/sfx';
import { CHAR_DEFS, type CharId } from './assets/characters';

declare const __VERSION__: string;

const SEED = 4242;
let T = 0; // game clock in seconds (declared early: newGame uses it)
$('scene').appendChild(renderer.domElement);
renderer.info.autoReset = false;
setOccupiedTest(occupied);

let grownUp = false, stageNow = 1;
function newGame(state: typeof S | null) {
  exitCave(true); cancelPlace(); closeSheet(); exitExpandMode(); exitMarkMode(); clearFishing(); clearRaft(); clearSites(); clearMarks(); clearRuins(); clearBeach();
  clearCrew(); clearBuildings(); clearForest(); clearLabels();
  while (worldGroup.children.length) worldGroup.remove(worldGroup.children[0]);
  clearTrees();
  clearLife(); clearNeighbors(); clearVisits(); clearDrops();
  setState(state || freshState());
  grownUp = seedXp();        // older saves: the team already has experience
  setMap(S.map);
  generate(SEED);
  buildIslet(SEED);          // the ruins islet, far out to sea
  buildPeak();               // the volcano, on its own black coast to the north
  plantIsland(SEED);
  spawnGrove();
  placeRocks(SEED, S.map === 2 ? 7 : 5);
  markForestZone(SEED);      // before paths change tile types, so the zone is always the same
  restorePaths();
  restoreForest(T);          // felled trees stay felled, cleared stumps stay cleared
  restoreExpansions();       // land the player added
  setGroundStage(stageNow = islandStage());
  buildTerrain();
  updateWater();
  restoreSites();
  restoreBeach();
  restoreMarks();
  buildForestEdge();
  for (const b of S.buildings) { if (b.type === 'brasero') prepareBrazier(b.i, b.j); createBuilding(b.type, b.i, b.j, b.rot, false, b); }
  spawnRuins(); fixBrazierModels();
  placeCaveMouth();          // the way into the volcano (v0.15)
  rebuildDeco();
  // start near the centre, on open flat ground
  const c0 = tileAt(Math.floor(N / 2), Math.floor(N / 2)) || landTiles()[0];
  const good = (t: Tile) => walkable(t) && t.type !== 'arena' && t.h === 1 && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => walkable(tileAt(t.i + a, t.j + b))).length >= 3;
  const path = bfs(c0, good);
  const start = path === null ? landTiles().find(walkable)! : path.length ? path[path.length - 1] : c0;
  spawnCrew('arci', start);
  if (S.flags.musgoFree && grove) spawnCrew('musgo', grove.center);
  if (S.ruins.awake && brasaSpot()) spawnCrew('brasa', byOven() || brasaSpot()!);   // home, by the fire: in the ruins she would only wait for orders
  if (S.crew.includes('marea')) { const p = pierTile(); if (p) spawnCrew('marea', p); }
  if (S.crew.includes('bruma')) spawnCrew('bruma', byOven() || start);
  else if (S.flags.brumaHorno && !buildings.some(b => b.jobs.includes('bruma'))) S.flags.brumaHorno = false;
  openPath(start, bfs);
  checkReach(start, bfs, true);
  controls.target.set(start.wx, 0.5, start.wz);
  camera.position.set(start.wx + 18, 18, start.wz + 18);
  camera.zoom = innerWidth < innerHeight ? 0.85 : 1.35;
  camera.updateProjectionMatrix(); controls.update(); placeSun();
  refreshDay(); restoreWeather();
  checkGoals(true); checkAchievements(true); fillBoard();   // older saves: recount the route and achievements quietly
  refreshHUD();
}

let running = false;
function startGame(state: typeof S | null) {
  controls.autoRotate = false; document.body.classList.remove('titled');
  newGame(state); $('title').hidden = true; running = true; persist();
  if (S.flags.volcanCrece) { S.flags.volcanCrece = false; setTimeout(() => toast('La montaña creció: el volcán ahora está en la costa norte, con su propia puerta.'), 4600); }
  if (grownUp) setTimeout(() => toast('Tus figuras ya traen experiencia de todo lo vivido. Míralas en el Diario, en Equipo.'), 1200);
}
const persist = () => save(saved());

initHUD(); initSheetEvents(); initInput(); initProgress();
initSheets({ centreTile, onReset: () => { clearSave(); newGame(null); persist(); }, onPersist: () => persist(), onLoaded: () => { newGame(loadSave()); persist(); } });
/* a figure goes up a level: new details on its body, a little party, and what it learned */
let upAt = 0;
on('figureUp', (id: CharId, level: number) => {
  const c = crew.find(q => q.id === id);
  if (c) { regrow(c); c.cheer = 1.8; if (!caveActive()) { const p = c.root.position; for (const col of ['#f2c14e', '#fff0d0', c.def.color]) puff(p.x, p.y + 0.8, p.z, col, 12, 2.6, 2, p.y); } }
  const wait = Math.max(0, upAt - performance.now()); upAt = performance.now() + wait + 3900;   // two at once take turns
  setTimeout(() => { sfx('level'); banner(`¡${CHAR_DEFS[id].name}, nivel ${level}!`, lookOf(id, level), perkOf(id, level) || 'Más vida y manos más rápidas'); }, wait);
  persist(); refreshHUD();
});
/* the island passes to its next stage: camp, village, town, city */
on('levelUp', () => {
  const s = islandStage(); if (s <= stageNow) return;
  stageNow = s; setGroundStage(s); buildTerrain(); rebuildDeco(); refreshStage();
  const wait = Math.max(0, upAt - performance.now()); upAt = performance.now() + wait + 3900;
  setTimeout(() => { sfx('level'); cheer(2.2); banner(`¡Tu isla ya es ${['', 'una aldea', 'un pueblo', 'una ciudad de arcilla'][s - 1]}!`, ['', 'Las figuras ya la llaman casa', 'Faroles dobles y senderos de adoquines', 'Mosaicos en los senderos y faroles dorados'][s - 1], `Etapa ${s} de ${STAGES.length}`); }, wait);
});
on('neighbor', (d: { name: string; hello: string; trade: string }) => {
  const wait = Math.max(0, upAt - performance.now()); upAt = performance.now() + wait + 3900;
  setTimeout(() => { sfx('solve'); banner('¡Llegó un vecino!', d.name, d.hello); }, wait); persist();
});
on('built', () => persist());
on('placed', () => persist());
on('expanded', () => { updateWater(); checkReach(crew[0] ? tileUnder(crew[0].root.position.x, crew[0].root.position.z) : null, bfs); persist(); });
on('flameLit', () => persist());
on('boardChanged', () => persist());
on('beachChanged', () => persist());
on('invented', () => persist());
on('bottleRead', (i: number) => openMessage(i));
/* one story at a time: if another one is being read, the next waits its turn */
const storyQueue: string[] = []; let storyWait = 0;
on('story', (k: string) => {
  if (!storyQueue.length && !(sheetOpen() && document.querySelector('#sheet .story'))) { openStory(k); return; }
  storyQueue.push(k); if (storyWait) return;
  storyWait = window.setInterval(() => { if (sheetOpen()) return; const n = storyQueue.shift(); if (n) openStory(n); if (!storyQueue.length) { clearInterval(storyWait); storyWait = 0; } }, 300);
});
on('fishMode', (f: boolean) => { $('bottom').hidden = f || sailingActive(); });
on('sailMode', (f: boolean) => { $('bottom').hidden = f; });
on('fishCaught', () => persist());
on('levelUp', () => persist());
on('finaleStart', (c: Tile) => { closeSheet(); select(null); flyTo(new THREE.Vector3(c.wx, 1, c.wz), Math.max(camera.zoom, 1.1)); toast('La tierra tiembla en las ruinas…'); });
on('brasaAwake', (c: Tile) => {
  const b = spawnCrew('brasa', c); b.anim = 'wave'; b.t = 0; S.crew.push('brasa');
  setTimeout(() => { if (!b.job) { b.anim = 'idle'; } }, 2800);
  toast('Brasa despierta, se estira y se une al equipo'); persist();
});
on('forestChanged', () => persist());
on('siteChanged', () => persist());
on('marksChanged', () => persist());
on('pathsChanged', () => { buildTerrain(); rebuildDeco(); buildForestEdge(); persist(); });
on('goalAdvanced', () => persist());
on('caveChanged', () => persist());
/* Marea arrives home with the team: she waits by the pier */
function pierTile(): Tile | null {
  const m = buildings.find(b => b.type === 'muelle'); if (!m) return null;
  for (const t of m.tiles) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = tileAt(t.i + a, t.j + b); if (q && walkable(q) && !m.tiles.includes(q)) return q; }
  return null;
}
setExitPoint(() => { const p = pierTile(); return p ? new THREE.Vector3(p.wx, 0.5, p.wz) : null; }, 'faro');
setExitPoint(() => { const t = archTile(); return t ? new THREE.Vector3(t.wx, 0.5, t.wz) : null; }, 'ardiente');
setExitPoint(() => { const p = pierTile(); return p ? new THREE.Vector3(p.wx, 0.5, p.wz) : null; }, 'selva');
/** A free tile next to the furnace. */
function byOven() {
  const h = buildings.find(b => b.type === 'horno'); if (!h) return null;
  for (const q of h.tiles) for (const [a, b] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const t = tileAt(q.i + a, q.j + b); if (t && walkable(t) && !t.ruin && Math.abs(t.h - q.h) <= 1 && !crew.some(c => tileUnder(c.root.position.x, c.root.position.z) === t)) return t; }
  return null;
}
setExitPoint(() => { const p = pierTile(); return p ? new THREE.Vector3(p.wx, 0.5, p.wz) : null; }, 'barco');
on('board', () => enterZone('barco'));
/* the bell of the city, at dusk, once somebody has met who rings it (v0.30) */
on('nightChanged', (night: boolean) => { if (!night || !S.flags.guardianVisto || caveActive()) return; setTimeout(() => { sfx('bell', 0.4); emit('toast', 'A lo lejos, bajo la montaña, suena la campana de la ciudad.'); }, 2500); });
on('brumaNace', () => {
  if (S.crew.includes('bruma')) return;
  // she joins late: she already knows part of what the others learned
  S.crew.push('bruma'); S.xp.bruma = Math.round(Math.min(...S.crew.filter(q => q !== 'bruma').map(q => S.xp[q] || 0)) * 0.6);
  const p = byOven() || tileUnder(crew[0].root.position.x, crew[0].root.position.z); if (!p) return;
  const m = spawnCrew('bruma', p); m.anim = 'wave'; m.t = 0; setTimeout(() => { if (!m.job) m.anim = 'idle'; }, 2600);
  puff(p.wx, 1.2, p.wz, '#eef3ff', 40, 2.2, 2, 0.5); sfx('level'); for (const c of crew) if (c !== m) c.cheer = 2;
  setTimeout(() => emit('story', 'brumaNace'), 1400); emit('changed'); persist();
});
let figurineTold = false;
on('changed', () => { if (!figurineTold && S.flags.brumaVoz && !S.flags.recetaVista && hasFigurine() && !caveActive()) { figurineTold = true; S.flags.recetaVista = true; setTimeout(() => emit('story', 'brumaReceta'), 1200); } });
on('mareaJoins', () => {
  if (crew.some(c => c.id === 'marea')) return;
  const p = pierTile() || tileUnder(crew[0].root.position.x, crew[0].root.position.z); if (!p) return;
  const m = spawnCrew('marea', p); m.anim = 'wave'; m.t = 0;
  setTimeout(() => { if (!m.job) m.anim = 'idle'; }, 2600);
  toast('Marea pisa tu isla por primera vez. Se queda mirando el muelle.'); persist();
});

$('clock').addEventListener('click', () => {
  const m = Math.max(1, Math.round(minutesToNight())), sky = weather() === 'claro' ? '' : `${WEATHER_NAME[weather()]} · `;
  toast(isNight() ? `${sky}${phaseName()}: algunas cosas solo pasan de noche` : `${sky}${phaseName()} · la noche llega en ${m === 1 ? 'un minuto' : `unos ${m} minutos`}`);
});
/* the title: the island turns slowly behind the logo; the figures you have wave from below */
function fillTitle() {
  const saved = hasSave();
  $('tContinue').hidden = !saved;
  $('tVer').textContent = `Versión ${__VERSION__} · se guarda en este navegador`;
  const ids = (saved ? S.crew : ['arci']).filter(id => id in CHAR_DEFS) as CharId[];
  $('tFigs').innerHTML = ids.map(id => { const u = portrait(id); return u ? `<span class="face" style="--c:${CHAR_DEFS[id].color}"><img src="${u}" alt=""></span>` : ''; }).join('');
  if (saved) {
    const m = Math.max(1, Math.round(S.time / 60)), ch = currentChapter(), c = CHAPTERS[ch];
    $('tSum').textContent = `Cap. ${ch + 1}${c ? ` · ${c.title}` : ''} · ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`}`;
  }
  controls.autoRotate = true; controls.autoRotateSpeed = 0.35;
  document.body.classList.add('titled');
}
$('tContinue').addEventListener('click', () => startGame(loadSave()));
let newArmed = 0;
$('tNew').addEventListener('click', () => {
  // with a saved island, starting over asks twice
  if (hasSave() && performance.now() - newArmed > 4000) {
    newArmed = performance.now(); const b = $('tNew'); b.classList.add('warn'); b.innerHTML = '¿Borrar tu isla?<small>Toca otra vez para empezar de cero</small>';
    setTimeout(() => { if (performance.now() - newArmed >= 3900) { b.classList.remove('warn'); b.textContent = 'Nueva partida'; } }, 4000);
    return;
  }
  clearSave(); startGame(null);
});
document.documentElement.classList.toggle('bigtext', !!gfx.bigtext);
setVolumes((gfx.vfx ?? 80) / 100, (gfx.vamb ?? 80) / 100);

resize(); addEventListener('resize', resize);
/* sound: browsers only allow it after the first tap */
setSound(gfx.sound);
addEventListener('pointerdown', () => unlockAudio(), { capture: true });
on('treeFelled', () => sfx('fall'));
on('gain', () => sfx('pop'));
on('levelUp', () => sfx('level'));
on('chapterDone', () => { sfx('level'); cheer(2.6); });
on('stageDone', () => { sfx('solve'); cheer(); });
on('achievement', () => sfx('coin'));
on('obraDone', () => sfx('coin', 0.7));
on('flameLit', () => sfx('solve'));
on('expanded', () => sfx('splash'));
on('boardChanged', () => sfx('tap'));
on('invented', () => sfx('solve'));
on('beachChanged', () => sfx('tap'));
newGame(loadSave());
fillTitle();

/* the sharp band of the miniature effect follows what matters: the ghost, the selected figure, or the figure nearest the view */
const _f = new THREE.Vector3();
function focusTarget(): THREE.Vector3 | null {
  if (place) return _f.copy(place.ghost.position);
  const sel = selected && crew.find(c => c.id === selected);
  if (sel) return _f.copy(sel.root.position);
  let best: THREE.Object3D | null = null, bd = 1e9;
  for (const c of crew) { const d = c.root.position.distanceTo(controls.target); if (d < bd) { bd = d; best = c.root; } }
  return best && bd < 9 / camera.zoom ? _f.copy(best.position) : null;
}
/** Weather and visits: they go on while at sea, and stop inside a cave or on another island. */
function tickOutdoors(dt: number, T: number) {
  const away = caveActive() || !!zoneId(), on_ = running && !away;
  tickWeather(dt, on_); tickSky(dt, T, away); tickDrops(dt, T);
  if (!away) tickVisits(dt, T, on_, !!place || sailingActive() || !!fishState() || sheetOpen(), controls.target);
}
let fpsAcc = 0, fpsFrames = 0;

/* keep the camera over the island */
function clampCamera() {
  if (caveActive()) return;
  const t = controls.target, lim = sailingActive() ? 36 : N / 2 - 1;
  const cx = Math.max(-lim, Math.min(lim, t.x)), cz = Math.max(-lim, Math.min(lim, t.z));
  if (cx !== t.x || cz !== t.z) { camera.position.x += cx - t.x; camera.position.z += cz - t.z; t.x = cx; t.z = cz; }
}

let last = performance.now(), saveAcc = 0, uiAcc = 0, sunAcc = 0, due = 0;
function frame(now: number) {
  // 60 fps cap: on 120 Hz screens every other refresh is skipped, which keeps phones cool and steady
  if (gfx.cap60) {
    if (now < due - 2) { requestAnimationFrame(frame); return; }
    due = Math.max(due + 1000 / 60, now);
  }
  const raw = Math.max(0, Math.min(0.25, (now - last) / 1000)); last = now;   // the first frame's timestamp can be older than the load time
  const dt = Math.min(0.05, raw); T += dt;
  if (running) { tickDay(dt); S.time += dt; saveAcc += dt; if (saveAcc > DATA.BALANCE.saveEverySeconds) { saveAcc = 0; persist(); } }
  tickLife(dt, running && !caveActive());
  if (running && !caveActive()) tickNeighbors(dt, T);
  tickOutdoors(dt, T);
  updateCrew(dt, T);
  tickTrees(dt, T, t => onTreeFallen(t, T));
  tickForest(T);
  tickRuins(dt);
  if (running) tickBeach(T);
  tickGrove(dt, T);
  tickRocks(dt, T);
  tickBuildings(dt);
  tickParticles(dt);
  tickLeaves(dt);
  tickMarker(dt);
  pulseMarkers(T);
  tickLabels();
  tickFishing(dt, T);
  tickRaft(dt, T);
  tickSea(dt, T);
  tickCaveMouth(dt, T);
  tickCave(dt, T);
  if (!caveActive()) { islandLight.use(); worldU.wLMK.value = lampK * (1 + 0.04 * Math.sin(T * 7)); worldU.wGlass.value = lampK; }
  tickTrader(dt, T);
  tickIslandLife(dt, T, controls.target, !!zoneId() || sailingActive());
  tickPointer(dt, T, sheetOpen());
  uiAcc += dt; if (uiAcc > 0.25) { refreshHUD(uiAcc); refreshSheet(); uiAcc = 0; }
  tickWater(T);
  tickAmbience(raw, nightK);
  tickFly(raw); controls.update(); clampCamera();
  sunAcc += dt; if (sunAcc > 0.5) { sunAcc = 0; placeSun(); }
  const ft = focusTarget(); focusOn(ft ? ft.setY(ft.y + 0.5).project(camera).y : null, raw, !!place || caveActive());
  fpsAcc += raw; fpsFrames++;
  if (fpsAcc > 0.5) { const el = $('fps'); el.hidden = !gfx.fps; if (gfx.fps) el.textContent = `${Math.round(fpsFrames / fpsAcc)} fps · ${pixelRatio().toFixed(2)}x`; fpsAcc = 0; fpsFrames = 0; }
  adaptResolution(raw); // resizing clears the canvas, so it must happen before drawing
  tickShadows();
  renderer.info.reset(); render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* debug hook for automated checks: open with #debug */
if (location.hash === '#debug') {
  (window as any).__isla = {
    keeperState, emit,
    get S() { return S; }, crew, buildings, trees, rocks, ancients, get mound() { return mound; }, grove: () => grove,
    renderer, camera, controls, order, tileAt, landTiles, checkGoals, pixelRatio,
    drawCalls: () => ({ terrain: terrainDrawCalls(), trees: treeDrawCalls(), frame: renderer.info.render.calls }),
    step: (n: number) => { for (let k = 0; k < n; k++) { T += 0.05; S.time += 0.05; if (running) tickDay(0.05); tickLife(0.05, running && !caveActive()); if (running && !caveActive()) tickNeighbors(0.05, T); tickOutdoors(0.05, T); updateCrew(0.05, T); tickTrees(0.05, T, t => onTreeFallen(t, T)); tickForest(T); tickRuins(0.05); tickBeach(T); tickGrove(0.05, T); tickRocks(0.05, T); tickBuildings(0.05); tickFishing(0.05, T); tickRaft(0.05, T); tickCaveMouth(0.05, T); tickCave(0.05, T); tickTrader(0.05, T); tickParticles(0.05); tickLeaves(0.05); } refreshHUD(); },
    screen: (x: number, y: number, z: number) => { scene.updateMatrixWorld(); camera.updateMatrixWorld(); const v = camera.position.clone().set(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    scene, sites, marks, refreshDay, ruinCenter: () => ruinCenter, fillBoard, spawnCrew, rebuildBrazier, lightFlame, buildHit, openFlame, lockPixelRatio, benchRender, setGfx, sun, updateCrew, tickTrees, tickLabelsFn: tickLabels, growing, forestStats, onTap, debugPick, tickLabels, startPlace, movePlace, confirmPlace, smelt, footprint, footprintValid, openSheet, cheer, select, pointerTarget, sheetOpen, isNight, startSite, startInvention, ruinSlots, persist, cancelFly, startSailing, fishHere, goBack, sailState, DEEP, sailTo: (x: number, z: number) => { const r = new THREE.Raycaster(); r.ray.origin.set(x, 5, z); r.ray.direction.set(0, -1, 0); return sailTap(r); }, startFishing, stopFishing, castAt, fishState, useBait, fishShadows, bestShadow, waitForNight, waitingNight, startUpgrade, levelOf, capOf, nextGoal: () => GOALS[S.goal]?.id || null, achs: () => S.ach,
    startWeather, weather, startVisit, visitTap, visitState, drops, neighbors, greet, NEIGHBORS, islandStage, addStars, addXp, figLevel, figProgress, speak, regrow, makeFigure, animFigure,
    enterCave, exitCave, caveAct, caveState, caveDebugFloor, tapCell, caveStepDir, caveFace, caveHold, caveActive, mouthTap, blowShell, switchLeader, enterZone, zoneId, battleState, battleChoose, battleMoves, archTap, ardSave, caveWarp, hondoSave, caveDebugMap, trade, offers, traderHere, chapterCard, banner, toast, mouth: () => mouth && { i: mouth.tile.i, j: mouth.tile.j, open: mouth.open, x: mouth.tile.wx, z: mouth.tile.wz },
  };
}
