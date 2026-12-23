import * as THREE from 'three';
import { scene } from '../render/renderer';
import { makeCanvas } from '../core/canvas';
import { tileUnder } from './island';
import { puff } from './particles';
import { S } from '../game/state';
import { controls } from '../render/renderer';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { oceanU } from './ocean';
import { lighthouse, farIsland, farTop, TOWER, palm, cottage, seaRock } from '../assets/faro';
import { vbox, blockMeshes, MAT } from '../assets/voxel';
import { Voxels, meshVoxels } from '../assets/voxmesh';
import { hash } from '../core/random';
import { nightK } from '../render/daynight';

/* The open sea around the island: patches of deep, dark water (rarer things live there),
   a wall of big waves that the raft cannot cross yet, and far behind it the outline of
   another island with a small light — where Marea went. */

const WATER_Y = 0.14;
/** Deep zones: centre and radius, in world units around the island. */
export const DEEP: { x: number; z: number; r: number; name: string }[] = [
  { x: -18.5, z: 11, r: 3.4, name: 'La fosa del oeste' },
  { x: 6, z: 21.5, r: 3.2, name: 'El bajo de los cofres' },
  { x: 21.5, z: 5, r: 3.3, name: 'La grieta del este' },
];
/** The big waves: a sector of the sea far out, towards the top of the screen. */
export const SURGE = { angle: -2.36, half: 0.62, r: 25 };
export const SEA_LIMIT = 37;

const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const deepAt = (x: number, z: number) => DEEP.find(d => Math.hypot(x - d.x, z - d.z) < d.r) || null;
/** Once the shell has been blown, a lane opens through the middle of the waves, out towards the lighthouse. */
export const LANE = { half: 0.13, far: 40.5 };
export const inLane = (x: number, z: number) => Math.abs(angDiff(Math.atan2(z, x), SURGE.angle)) < LANE.half;
const open = () => !!S.flags.olasAbiertas;
export const surgeAt = (x: number, z: number) => Math.hypot(x, z) > SURGE.r && Math.abs(angDiff(Math.atan2(z, x), SURGE.angle)) < SURGE.half && !(open() && inLane(x, z));
export const outOfSea = (x: number, z: number) => Math.hypot(x, z) > (open() && inLane(x, z) ? LANE.far : SEA_LIMIT);
/** Near enough to the big waves to blow the shell at them. */
export const nearWaves = (x: number, z: number) => { const r = Math.hypot(x, z); return r > SURGE.r - 4 && r < SURGE.r + 2 && Math.abs(angDiff(Math.atan2(z, x), SURGE.angle)) < SURGE.half + 0.08; };
/** Past the waves, in the lane, on the lighthouse side. */
export const pastWaves = (x: number, z: number) => open() && inLane(x, z) && Math.hypot(x, z) > SURGE.r + 5.5;
/** Close enough to the lighthouse island to step ashore. */
export const nearFaro = (x: number, z: number) => open() && inLane(x, z) && Math.hypot(x, z) > LANE.far - 2.2;
let calmPulse = 0, openK = 0;
/** The shell's call: a weak one only makes the waves bow for a moment. */
export function calmWaves() { calmPulse = 1; }
export const isOpenWater = (x: number, z: number) => !tileUnder(x, z);

/* ---------- the reef: a stretch of wild sea that no raft can cross ----------
   Ranks of breakers roll towards the island: a long back, a steep hollow face, a crest that leans
   forward and spills. They are part of the same surface as the rest of the sea (water.ts moves its
   vertices with this function), so they grow out of the calm water and sink into it again. */
const REEF = { near: SURGE.r - 1.8, full: SURGE.r + 2.0, back: SURGE.r + 8.5, end: SURGE.r + 12.5 };
export const reefU = { uCalm: { value: 0 }, uOpen: { value: 0 }, uA: { value: SURGE.angle }, uHalf: { value: SURGE.half }, uLane: { value: LANE.half } };
export const REEF_GLSL = `
uniform float uCalm, uOpen, uA, uHalf, uLane;
/* returns how far the point moves; info: x light through the crest, y foam, w how wild the sea is here */
vec3 reefWave(vec2 p, out vec4 info) {
  info = vec4(0.0);
  float r = length(p), a = atan(p.y, p.x) - uA; a = mod(a + 3.14159, 6.28318) - 3.14159;
  if (r < ${(REEF.near - 1.5).toFixed(1)} || r > ${(REEF.end + 1.5).toFixed(1)} || abs(a) > uHalf + 0.09) return vec3(0.0);
  float wob = sin(a * 17.0 + uTime * 0.15) * 0.6 + sin(a * 31.0 + 1.0) * 0.35;
  float m = smoothstep(${REEF.near.toFixed(1)}, ${REEF.full.toFixed(1)}, r + wob) * (1.0 - smoothstep(${REEF.back.toFixed(1)}, ${REEF.end.toFixed(1)}, r + wob)) * (1.0 - smoothstep(uHalf - 0.16, uHalf + 0.05, abs(a) + wob * 0.012));
  float lane = uOpen * (1.0 - smoothstep(uLane * 0.85, uLane * 1.7, abs(a)));
  m *= 1.0 - lane;
  float bend = sin(a * 8.0 + uTime * 0.22) * 0.75 + sin(a * 19.0 - uTime * 0.35) * 0.28;
  float ph = (r + bend) / 4.1 + uTime * 0.21, k = fract(ph), id = floor(ph);
  float s = k < 0.27 ? smoothstep(0.0, 0.27, k) : pow(1.0 - smoothstep(0.27, 1.0, k), 1.25);
  float tall = 0.66 + 0.34 * sin(a * 11.0 + id * 2.4) * sin(a * 6.0 - id * 1.3 + uTime * 0.17);
  float low = 1.0 - 0.74 * uCalm, h = s * tall * 1.95 * m * low;
  float chop = 0.10 * m * sin(p.x * 1.7 + uTime * 1.9) * cos(p.y * 1.4 - uTime * 1.5);
  vec2 dir = p / max(r, 0.01);
  float lean = s * s * tall * m * low * 0.78;
  float crest = smoothstep(0.72, 0.98, s) * smoothstep(0.35, 0.75, tall);
  float back = k > 0.27 ? 1.0 - smoothstep(0.27, 0.85, k) : 0.0, front = k < 0.27 ? smoothstep(0.02, 0.27, k) : 0.0;
  info.x = smoothstep(0.35, 1.0, s) * front * tall * m * low;
  info.y = m * low * max(crest * 1.25, max(back * 0.72 * tall, front * front * 0.28)) + smoothstep(0.05, 0.2, m) * (1.0 - smoothstep(0.2, 0.5, m)) * 0.42;
  info.w = clamp(m, 0.0, 1.0);
  return vec3(-dir.x * lean, h + chop, -dir.y * lean);
}`;

/* the reef itself: black rocks, worn by the sea */
const ROCKS: [number, number, number][] = [[-0.5, 27.6, 1], [-0.33, 30.4, 1.35], [-0.24, 26.9, 0.8], [0.24, 27.4, 1.2], [0.36, 31.2, 1.1], [0.49, 27.2, 0.9], [-0.44, 33.4, 1.2], [0.27, 34.2, 1.4], [-0.21, 33.2, 0.9]];
const rockAt = ([da, r]: [number, number, number]) => [Math.cos(SURGE.angle + da) * r, Math.sin(SURGE.angle + da) * r];
{
  const gs = ROCKS.map((k, n) => { const [x, z] = rockAt(k), g = meshVoxels(seaRock(k[2] * 1.15, n + 1), 0, 0, 0, 2); g.rotateY(n * 1.7); g.translate(x, 0, z); return g; });
  const m = new THREE.Mesh(mergeGeometries(gs), MAT.stone); m.position.y = WATER_Y - 0.05; m.receiveShadow = m.castShadow = true; scene.add(m);
}

/* ---------- the far island and its lighthouse ---------- */
const far = new THREE.Group(); scene.add(far);
const FAR = { x: Math.cos(SURGE.angle) * (SEA_LIMIT + 11.5), z: Math.sin(SURGE.angle) * (SEA_LIMIT + 11.5) };
let lamp: THREE.Mesh, halo: THREE.Sprite, beam: THREE.Group;
{
  far.position.set(FAR.x, WATER_Y - 0.12, FAR.z);
  const q = 0.25, v = farIsland(q), top = (x: number, z: number) => Math.round(farTop(x, z) / q);
  const PALMS: [number, number, number, number][] = [[-0.8, 4.3, 10, 1.2], [6.6, 1.6, 9, 0.2], [-6.6, 1.8, 9, 2.6], [-5.2, 3.2, 11, 2.0], [0.4, -4.4, 9, -1.2]];
  PALMS.forEach(([x, z, h, l], n) => { const t = top(x, z); if (t > 0) palm(v, Math.round(x / q), t, Math.round(z / q), h, l, n + 3); });
  // bushes on the hill
  const leaf = ['#79c254', '#58a43e', '#458a34', '#35702c'].map(c => new THREE.Color(c));
  for (const [x, z, r] of [[-4.6, -2.2, 3.4], [-3.2, -2.8, 2.8], [-5.4, -0.8, 2.6], [-2.2, -1.4, 2.2], [1.6, -1.6, 2.2], [5.2, -1.2, 2]]) { const t = top(x, z); if (t > 0) v.ellipsoid(Math.round(x / q), t + r * 0.6, Math.round(z / q), r, r * 0.95, r, (nx, ny, nz) => Math.abs(nx * nx + ny * ny + nz * nz) > 1 ? null : leaf[Math.max(0, Math.min(3, Math.floor((1 - ny) * 1.7 + hash(nx * 90, nz * 90, 3) * 0.9)))]); }
  const ch = new Voxels(0.15), cx = -2.6, cz = 0.3; cottage(ch, Math.round(cx / 0.15) - 6, Math.round(top(cx, cz) * q / 0.15), Math.round(cz / 0.15) - 5);
  // a small jetty on the side the raft arrives from
  const dock: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 15; k++) { const t = 4.4 + k * 0.24; vbox(dock, 2.0, 0.42, t, 0.95, 0.07, 0.21, k % 3 ? '#9a7044' : '#86603a'); } for (const z of [5.4, 6.6, 7.7]) for (const x of [1.55, 2.45]) vbox(dock, x, 0.15, z, 0.13, 1.0, 0.13, '#5e432a');
  const tw = lighthouse(0.13), ty = top(TOWER.x, TOWER.z) * q;
  for (const g of [meshVoxels(v, 0, q / 2, 0, 1.4), meshVoxels(ch, 0, 0.075, 0, 2), (() => { const g = meshVoxels(tw.v, 0, 0.065, 0, 2); g.translate(TOWER.x, ty, TOWER.z); return g; })()]) { const m = new THREE.Mesh(g, MAT.stone); m.receiveShadow = m.castShadow = true; far.add(m); }
  for (const m of blockMeshes({ clay: dock })) far.add(m);
  lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.66, 0.42), new THREE.MeshBasicMaterial({ color: '#fff' })); lamp.position.set(TOWER.x, ty + tw.lampY + 0.05, TOWER.z); far.add(lamp);
  const glowTex = new THREE.CanvasTexture(makeCanvas(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
  halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffc870', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false })); halo.position.copy(lamp.position); halo.scale.setScalar(7); halo.renderOrder = 30; far.add(halo);
  // once lit, a beam sweeps the sea at night: it opens and fades with distance
  const beamTex = new THREE.CanvasTexture(makeCanvas(128, 32, x => { const im = x.createImageData(128, 32); for (let j = 0; j < 32; j++) for (let i = 0; i < 128; i++) { const u = i / 127, w = 0.1 + 0.9 * u, e = Math.max(0, 1 - Math.abs((j - 15.5) / 15.5) / w), o = (j * 128 + i) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = 255 * e ** 1.4 * (1 - u) ** 1.3; } x.putImageData(im, 0, 0); }));
  beam = new THREE.Group(); beam.position.copy(lamp.position);
  for (const sd of [0, Math.PI]) for (const tilt of [0, Math.PI / 2]) { const g = new THREE.PlaneGeometry(30, 5.5); g.translate(15, 0, 0); g.rotateX(tilt); const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: beamTex, color: '#ffe9b0', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); b.rotation.y = sd; b.renderOrder = 29; beam.add(b); }
  beam.visible = false; far.add(beam);
}

/* where the far shore and the rocks are, for the water: shallows, foam and sand around them */
export const FAR_BOX = new THREE.Vector4(-66, -66, 64, 64);
export const farShore = (() => {
  const S = 256, d = new Uint8Array(S * S * 4), u = FAR_BOX.z / S, land: [number, number][] = [];
  for (let i = -44; i <= 44; i++) for (let j = -44; j <= 44; j++) { const x = i * 0.25, z = j * 0.25; if (farTop(x, z) > 0.2 && !(farTop(x + 0.25, z) > 0.2 && farTop(x - 0.25, z) > 0.2 && farTop(x, z + 0.25) > 0.2 && farTop(x, z - 0.25) > 0.2)) land.push([x + FAR.x, z + FAR.z]); }
  const rocks = ROCKS.map(k => [...rockAt(k), k[2] * 0.95]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = FAR_BOX.x + (x + 0.5) * u, pz = FAR_BOX.y + (y + 0.5) * u; let b = 1;
    if (Math.hypot(px - FAR.x, pz - FAR.z) < 15) { if (farTop(px - FAR.x, pz - FAR.z) > 0.2) b = 0; else { let q = 1e9; for (const [a, c] of land) q = Math.min(q, (px - a) ** 2 + (pz - c) ** 2); b = Math.min(1, Math.sqrt(q) / 4.2); } }
    for (const [a, c, r] of rocks) b = Math.min(b, Math.max(0, Math.hypot(px - a, pz - c) - r) / 1.5 + 0.02);
    const o = (y * S + x) * 4; d[o] = d[o + 1] = d[o + 2] = Math.min(255, b * 255); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();

let spray = 0;
let bub = 0;
export function tickSea(dt: number, T: number) {
  // bubbles rising from the deep
  bub -= dt;
  if (bub <= 0) { bub = 0.25; for (const d of DEEP) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * d.r * 0.9; puff(d.x + Math.cos(a) * r, WATER_Y + 0.02, d.z + Math.sin(a) * r, Math.random() < 0.5 ? '#8fd0f0' : '#c8ecff', 1, 0.6, 0.15, WATER_Y); } }
  // the shell: a weak call makes every wave bow for a moment; the tuned one opens a lane for good
  calmPulse = Math.max(0, calmPulse - dt * 0.35); openK += ((open() ? 1 : 0) - openK) * Math.min(1, dt * 0.8);
  reefU.uCalm.value = Math.sin(Math.min(1, calmPulse) * Math.PI); reefU.uOpen.value = openK;
  // the waves break against the rocks: spray, and a haze that hangs over the reef
  spray -= dt;
  if (spray <= 0 && Math.hypot(controls.target.x - Math.cos(SURGE.angle) * SURGE.r, controls.target.z - Math.sin(SURGE.angle) * SURGE.r) < 26) {
    spray = 0.16; const [da, r, sz] = ROCKS[Math.floor(Math.random() * ROCKS.length)], a = SURGE.angle + da, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.sin(T * 2.1 + r * 2) > 0) puff(x + (Math.random() - 0.5) * sz, WATER_Y + 0.7 * sz, z + 0.6 * sz, '#ffffff', 5, 1.5, 2.6, WATER_Y);
  }
  const lit = !!S.flags.faroEncendido, f = lit ? 1.4 + 0.2 * Math.sin(T * 4) : 0.5 + 0.35 * Math.max(0, Math.sin(T * 1.3));
  (lamp.material as THREE.MeshBasicMaterial).color.setRGB(3 * f, 2.3 * f, 1.0 * f);
  (halo.material as THREE.SpriteMaterial).opacity = (0.12 + 0.6 * nightK) * Math.min(1, f); halo.scale.setScalar(4 + 4 * nightK * Math.min(1, f));
  oceanU.uLamp.value.set(FAR.x + TOWER.x, 0, FAR.z + TOWER.z, nightK * (lit ? 1.3 : 0.45) * Math.min(1.2, f));
  beam.visible = lit && nightK > 0.05; beam.rotation.y = T * 0.45;
  for (const b of beam.children) ((b as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.34 * nightK;
}
