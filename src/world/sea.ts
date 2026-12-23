import * as THREE from 'three';
import { scene } from '../render/renderer';
import { makeCanvas } from '../core/canvas';
import { tileUnder } from './island';
import { puff } from './particles';
import { S } from '../game/state';
import { controls } from '../render/renderer';
import { worldU, CLOUD_GLSL } from '../render/shading';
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

/* ---------- deep zones: dark discs with a soft edge that slowly turn ---------- */
const deepTex = new THREE.CanvasTexture(makeCanvas(128, 128, x => {
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  // a few lighter ripples so it does not read as a flat hole
  x.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 9; k++) { x.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`; x.lineWidth = 2 + Math.random() * 2; x.beginPath(); x.arc(64 + (Math.random() - 0.5) * 30, 64 + (Math.random() - 0.5) * 30, 10 + Math.random() * 40, Math.random() * 6, Math.random() * 6 + 1.5); x.stroke(); }
}));
const deepMeshes: THREE.Mesh[] = [];
for (const d of DEEP) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(d.r * 1.25, 40), new THREE.MeshBasicMaterial({ map: deepTex, color: '#020c1e', transparent: true, opacity: 0.72, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(d.x, WATER_Y + 0.006, d.z); m.renderOrder = 2;
  scene.add(m); deepMeshes.push(m);
}

/* ---------- the reef: a stretch of wild sea that no raft can cross ----------
   One field of water columns, the same size as the texels of the rest of the game. Each column
   takes its height from three things computed on the graphics card: ranks of waves that roll
   towards the island (a steep face in front, a long back behind), a mask that makes the wild sea
   grow out of the calm one and sink again far behind, and the lane that the tuned shell opens.
   Black rocks break the surface here and there: they are the reason for the waves. */
const surge = new THREE.Group(); scene.add(surge);
const REEF = { near: SURGE.r - 1.6, full: SURGE.r + 1.4, back: SURGE.r + 9.5, end: SURGE.r + 13 };
const Q = 0.32;
const reefU = { uT: { value: 0 }, uCalm: { value: 0 }, uOpen: { value: 0 }, uA: { value: SURGE.angle }, uHalf: { value: SURGE.half }, uLane: { value: LANE.half } };
const REEF_GLSL = `
uniform float uT, uCalm, uOpen, uA, uHalf, uLane;
float reefMask(vec2 p, out float lane) {
  float r = length(p), a = atan(p.y, p.x) - uA; a = mod(a + 3.14159, 6.28318) - 3.14159;
  float wob = sin(a * 17.0) * 0.5 + sin(a * 31.0 + 1.0) * 0.3;
  float m = smoothstep(${REEF.near.toFixed(1)}, ${REEF.full.toFixed(1)}, r + wob) * (1.0 - smoothstep(${REEF.back.toFixed(1)}, ${REEF.end.toFixed(1)}, r + wob));
  m *= 1.0 - smoothstep(uHalf - 0.10, uHalf + 0.05, abs(a) + wob * 0.012);
  lane = uOpen * (1.0 - smoothstep(uLane * 0.75, uLane * 1.35, abs(a)));
  return m * (1.0 - lane);
}
/* x: height, y: how close to the crest (0..1), z: how far down the back the foam trails */
vec3 reefWave(vec2 p, float m) {
  float r = length(p), a = atan(p.y, p.x) - uA; a = mod(a + 3.14159, 6.28318) - 3.14159;
  float bend = sin(a * 9.0 + uT * 0.25) * 0.55 + sin(a * 21.0 - uT * 0.4) * 0.22;
  float ph = (r + bend) / 3.1 + uT * 0.34, k = fract(ph), id = floor(ph);
  float face = smoothstep(0.0, 0.13, k), slope = 1.0 - smoothstep(0.13, 1.0, k);
  float tall = 0.62 + 0.38 * sin(a * 13.0 + id * 2.4) * sin(a * 7.0 - id * 1.3 + uT * 0.2);
  float h = face * pow(slope, 1.5) * tall * 2.1 + 0.22 * sin(p.x * 1.3 + uT * 1.8) * cos(p.y * 1.1 - uT * 1.4);
  h *= m * (1.0 - 0.72 * uCalm);
  return vec3(h, face * (1.0 - smoothstep(0.13, 0.30, k)) * tall, face * (1.0 - smoothstep(0.2, 0.75, k)));
}`;
{
  const pos: number[] = [], R = REEF.end + 0.5, cx = Math.cos(SURGE.angle), cz = Math.sin(SURGE.angle);
  for (let i = -Math.ceil(R / Q); i <= Math.ceil(R / Q); i++) for (let j = -Math.ceil(R / Q); j <= Math.ceil(R / Q); j++) {
    const x = i * Q, z = j * Q, r = Math.hypot(x, z);
    if (r < REEF.near - 0.6 || r > R || x * cx + z * cz < 0 || Math.abs(angDiff(Math.atan2(z, x), SURGE.angle)) > SURGE.half + 0.09) continue;
    pos.push(x, z);
  }
  // only the top and the four sides of each column (nobody sees the bottom)
  const box = new THREE.BoxGeometry(Q, 1, Q); box.translate(0, -0.5, 0);
  const idx = Array.from(box.index!.array); idx.splice(18, 6);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', box.attributes.position); geo.setAttribute('normal', box.attributes.normal); geo.setIndex(idx);
  geo.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(pos), 2)); geo.instanceCount = pos.length / 2;
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, reefU, worldU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 cell; varying vec4 vReef; varying vec2 vCell; varying float vDown;${REEF_GLSL}`)
      .replace('#include <begin_vertex>', `float lane; float m = reefMask(cell, lane); vec3 w = reefWave(cell, m);
        float top = floor(w.x / 0.1 + 0.5) * 0.1 - 0.16 * (1.0 - smoothstep(0.0, 0.16, m));
        vReef = vec4(top, w.y, w.z, m); vCell = cell; vDown = -position.y;
        vec3 transformed = vec3(cell.x + position.x, top + (position.y < -0.5 ? -(top + 0.9) : 0.0), cell.y + position.z);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vReef; varying vec2 vCell; varying float vDown; uniform float uT;${CLOUD_GLSL}
        vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hh = vReef.x, n = texture2D(wNoise, vCell * 0.09 + vec2(uT * 0.03, 0.0)).r, n2 = texture2D(wNoise, vCell * 0.21 - uT * 0.02).g;
        // the hollow is as deep as the open sea; the body turns green and lets the light through near the top
        vec3 hollow = lin(vec3(0.15, 0.47, 0.76)), body = lin(vec3(0.13, 0.58, 0.78)), thin = lin(vec3(0.42, 0.86, 0.86)), white = lin(vec3(0.95, 0.99, 1.0));
        float step3 = floor(clamp(hh / 1.7, 0.0, 1.0) * 5.0 + n * 0.9) / 5.0;
        vec3 col = mix(hollow, body, smoothstep(0.0, 0.35, step3)); col = mix(col, thin, smoothstep(0.35, 1.0, step3));
        col *= 1.0 - 0.28 * smoothstep(0.1, 0.9, vDown) * step(0.2, hh);
        float cap = step(0.62 + (n2 - 0.5) * 0.5, vReef.y * smoothstep(0.45, 1.0, hh)) * step(vDown, 0.14 + n * 0.12);                    // the crest
        float trail = step(0.60, n2 + vReef.z * 0.22) * step(0.12, vReef.z) * step(0.3, vReef.w) * 0.6 * step(vDown, 0.02);   // foam left behind on the back
        float seam = step(abs(vReef.w - 0.22 - (n - 0.5) * 0.3), 0.055) * 0.5 * step(vDown, 0.02);                          // where the wild sea meets the calm one
        col = mix(col, white, clamp(max(cap, max(trail, seam)), 0.0, 1.0));
        diffuseColor.rgb = col * (1.0 - 0.45 * cloudAt(vCell));`);
  };
  const wall = new THREE.Mesh(geo, mat); wall.position.y = WATER_Y; wall.frustumCulled = true; wall.renderOrder = 2;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx * (SURGE.r + 6), 0, cz * (SURGE.r + 6)), 26);
  surge.add(wall);
}
/* the reef itself: black rocks with weed on them and foam at the foot */
const ROCKS: [number, number, number][] = [[-0.5, 27.6, 1], [-0.33, 30.4, 1.35], [-0.24, 26.9, 0.8], [0.24, 27.4, 1.2], [0.36, 31.2, 1.1], [0.49, 27.2, 0.9], [-0.44, 33.4, 1.2], [0.27, 34.2, 1.4], [-0.21, 33.2, 0.9]];
{
  const stone: THREE.BufferGeometry[] = [];
  ROCKS.forEach(([da, r, s], n) => {
    const a = SURGE.angle + da, x = Math.cos(a) * r, z = Math.sin(a) * r, h = (k: number) => hash(n * 7 + k, n * 3 + k * 5, 41);
    const g = (dx: number, y: number, dz: number, w: number, hh: number, d: number, c: string) => vbox(stone, x + dx * s, y * s, z + dz * s, w * s, hh * s, d * s, c);
    g(0, 0.2, 0, 1.5, 1.2, 1.3, '#4a4a56'); g(0.1 - h(1) * 0.3, 0.95, 0.05, 1.1, 0.7, 0.9, '#585866'); g(0.05 - h(2) * 0.2, 1.5, -0.05, 0.68, 0.6, 0.6, '#66667a'); g(-h(3) * 0.15, 1.95, -0.05, 0.36, 0.44, 0.36, '#747488');
    g(0.75, 0.1, 0.4, 0.7, 0.8, 0.6, '#42424e'); g(0.72, 0.58, 0.4, 0.4, 0.3, 0.4, '#585866'); g(-0.8, 0.0, 0.3, 0.6, 0.7, 0.6, '#42424e');
    g(0.1, 1.33, 0.1, 0.8, 0.08, 0.66, '#5f8a4a'); g(0.76, 0.75, 0.4, 0.42, 0.06, 0.42, '#4f7a42'); g(0, 0.62, 0.5, 1.2, 0.1, 0.4, '#3f6a4a');
  });
  for (const m of blockMeshes({ stone })) { m.position.y = WATER_Y - 0.15; surge.add(m); }
}

/* ---------- the far island with a small light ---------- */
const far = new THREE.Group(); scene.add(far);
{
  const a = SURGE.angle, r = SEA_LIMIT + 9;
  far.position.set(Math.cos(a) * r, WATER_Y, Math.sin(a) * r);
  // a real little island: beach, two green hills, palms and the striped lighthouse
  const v = new Voxels(0.3), C = (h: string) => new THREE.Color(h), sand = ['#ecd49a', '#e2c688'].map(C), grass = ['#5aa844', '#6cb850', '#4e983c'].map(C), rock = ['#8a7a68', '#7a6c5c'].map(C);
  const top = (x: number, z: number) => { const d = Math.hypot(x / 6.4, z / 4.6), w = 0.08 * Math.sin(x * 1.7) + 0.07 * Math.cos(z * 2.1 + x); if (d + w > 1) return 0; return 0.5 + 2.3 * Math.exp(-(((x + 2.4) / 1.9) ** 2 + ((z + 0.8) / 1.7) ** 2)) + 1.3 * Math.exp(-(((x - 2.4) / 1.6) ** 2 + ((z + 0.4) / 1.5) ** 2)); };
  for (let i = -22; i <= 22; i++) for (let j = -16; j <= 16; j++) {
    const x = i * 0.3, z = j * 0.3, h = Math.round(top(x, z) / 0.3), low = Math.min(top(x + 0.3, z), top(x - 0.3, z), top(x, z + 0.3), top(x, z - 0.3)) / 0.3;
    if (h < 1) continue;
    for (let y = Math.max(-1, Math.floor(low) - 1); y < h; y++) { const u = hash(i * 3 + y, j * 5, 7); v.set(i, y, j, y < h - 1 ? rock[u < 0.5 ? 0 : 1] : h <= 2 ? sand[u < 0.6 ? 0 : 1] : grass[Math.floor(u * 3)]); }
  }
  const land = new THREE.Mesh(meshVoxels(v, 0, 0.15, 0, 1), MAT.stone); land.receiveShadow = true; far.add(land);
  const P: THREE.BufferGeometry[] = [];
  for (const [x, z, h] of [[-4.4, 1.6, 1.5], [0.3, 2.3, 1.7], [-1.2, 3.0, 1.3], [4.6, 0.9, 1.4]]) { for (let k = 0; k < 4; k++) vbox(P, x + k * 0.07, 0.6 + (k + 0.5) * h / 4, z, 0.17, h / 4 + 0.02, 0.17, k % 2 ? '#8a6238' : '#7a5530'); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7]]) { vbox(P, x + 0.25 + dx * 0.32, 0.66 + h, z + dz * 0.32, 0.36 + Math.abs(dx) * 0.25, 0.1, 0.36 + Math.abs(dz) * 0.25, '#4fa03c'); vbox(P, x + 0.25 + dx * 0.68, 0.54 + h, z + dz * 0.68, 0.26, 0.1, 0.26, '#6cb850'); } }
  for (let k = 0; k < 5; k++) vbox(P, 2.6, 1.95 + k * 0.36, 0.2, 0.92 - k * 0.07, 0.36, 0.92 - k * 0.07, k % 2 ? '#d9463c' : '#f4ecd8');
  vbox(P, 2.6, 3.72, 0.2, 0.9, 0.1, 0.9, '#5e3b22'); vbox(P, 2.6, 4.42, 0.2, 0.8, 0.14, 0.8, '#b8362e'); vbox(P, 2.6, 4.56, 0.2, 0.5, 0.14, 0.5, '#d9463c');
  for (const m of blockMeshes({ clay: P })) far.add(m);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.1) }));
  lamp.position.set(2.6, 4.06, 0.2); far.add(lamp); (far as any).lamp = lamp;
  // once lit, a beam sweeps the sea at night
  const beam = new THREE.Group(); beam.position.copy(lamp.position);
  for (const sd of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 26), new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending })); b.position.z = sd * 13.3; beam.add(b); }
  beam.visible = false; far.add(beam); (far as any).beam = beam;
}

let spray = 0;
let bub = 0;
export function tickSea(dt: number, T: number) {
  deepMeshes.forEach((m, k) => { m.rotation.z += dt * (k % 2 ? 0.02 : -0.025); (m.material as THREE.MeshBasicMaterial).opacity = 0.68 + 0.05 * Math.sin(T * 0.6 + k); });
  // bubbles rising from the deep
  bub -= dt;
  if (bub <= 0) { bub = 0.25; for (const d of DEEP) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * d.r * 0.9; puff(d.x + Math.cos(a) * r, WATER_Y + 0.02, d.z + Math.sin(a) * r, Math.random() < 0.5 ? '#8fd0f0' : '#c8ecff', 1, 0.6, 0.15, WATER_Y); } }
  // the shell: a weak call makes every wave bow for a moment; the tuned one opens a lane for good
  calmPulse = Math.max(0, calmPulse - dt * 0.35); openK += ((open() ? 1 : 0) - openK) * Math.min(1, dt * 0.8);
  reefU.uT.value = T; reefU.uCalm.value = Math.sin(Math.min(1, calmPulse) * Math.PI); reefU.uOpen.value = openK;
  // the waves break against the rocks: spray, and a haze that hangs over the reef
  spray -= dt;
  if (spray <= 0 && Math.hypot(controls.target.x - Math.cos(SURGE.angle) * SURGE.r, controls.target.z - Math.sin(SURGE.angle) * SURGE.r) < 26) {
    spray = 0.16; const [da, r, sz] = ROCKS[Math.floor(Math.random() * ROCKS.length)], a = SURGE.angle + da, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.sin(T * 2.1 + r * 2) > 0) puff(x + (Math.random() - 0.5) * sz, WATER_Y + 0.7 * sz, z + 0.6 * sz, '#ffffff', 5, 1.5, 2.6, WATER_Y);
  }
  const lamp = (far as any).lamp as THREE.Mesh, beam = (far as any).beam as THREE.Group, lit = !!S.flags.faroEncendido;
  const f = lit ? 1.4 + 0.2 * Math.sin(T * 4) : 0.6 + 0.4 * Math.max(0, Math.sin(T * 1.3));
  (lamp.material as THREE.MeshBasicMaterial).color.setRGB(3 * f, 2.4 * f, 1.1 * f);
  beam.visible = lit && nightK > 0.2; beam.rotation.y = T * 0.6;
  for (const b of beam.children) ((b as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.14 * nightK;
}
