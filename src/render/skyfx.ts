import * as THREE from 'three';
import { scene, sky, relight, controls, camera } from './renderer';
import { worldU } from './shading';
import { nightK } from './daynight';
import { GROUND_MAT } from '../world/tiles';
import { landTiles, topY } from '../world/island';

/* What the weather looks like. Four numbers from 0 to 1 (rain, fog, wind, rainbow) that move
   slowly towards what game/weather.ts asks for; from them come the light, the drops, the wet
   ground, the haze and the leaves in the air. The drops live in the vertex shader: one draw call. */

export const now = { rain: 0, fog: 0, wind: 0, bow: 0 };
export const goal = { rain: 0, fog: 0, wind: 0, bow: 0 };

/* ---------- rain ---------- */
const N = 420, H = 11;
const box = new THREE.BoxGeometry(0.022, 0.62, 0.022);
const geo = new THREE.InstancedBufferGeometry(); geo.index = box.index; geo.setAttribute('position', box.attributes.position);
{ const o = new Float32Array(N * 4); for (let k = 0; k < N * 4; k++) o[k] = Math.random(); geo.setAttribute('seed', new THREE.InstancedBufferAttribute(o, 4)); }
geo.instanceCount = N;
const rainU = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uR: { value: 14 }, uK: { value: 0 }, uW: { value: 0 }, uCol: { value: new THREE.Color('#cfe4ff') } };
const rain = new THREE.Mesh(geo, new THREE.ShaderMaterial({
  uniforms: rainU, transparent: true, depthWrite: false,
  vertexShader: `attribute vec4 seed; uniform float uT, uR, uW; uniform vec3 uC; varying float vA;
void main() {
  float y = ${H.toFixed(1)} * fract(seed.y - uT * (1.15 + seed.w * 0.35));
  float slant = 0.12 + uW * 0.35;
  // the field is fixed to the world and repeats around the view, so drops do not follow the camera
  vec2 c = (vec2(seed.x, seed.z) * 2.0 - 1.0) * uR; c = mod(c - uC.xz + uR, 2.0 * uR) - uR;
  vec3 p = position; p.x += p.y * slant;
  vA = smoothstep(0.0, 1.2, y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p + vec3(uC.x + c.x + y * slant, y, uC.z + c.y), 1.0);
}`,
  fragmentShader: 'uniform float uK; uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, uK * vA); }',
}));
rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 40; scene.add(rain);

/* little crowns of water where the drops land */
const NS = 36, sp = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#dcebff', transparent: true, opacity: 0.55, depthWrite: false }), NS);
sp.frustumCulled = false; sp.count = 0; scene.add(sp);
const drops = Array.from({ length: NS }, (_, k) => ({ x: 0, y: -9, z: 0, t: k / NS }));
const _o = new THREE.Object3D();

/* ---------- rainbow: a flat arc far behind the island, facing the camera ---------- */
const BAND = ['#ff6a5a', '#ffa850', '#ffe060', '#7ad868', '#58b8f0', '#7a7af0', '#b478e0'];
const bow = new THREE.Group();
BAND.forEach((c, k) => { const m = new THREE.Mesh(new THREE.RingGeometry(1 - k * 0.036, 1.036 - k * 0.036, 64, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.renderOrder = 45; bow.add(m); });
bow.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(1, 1, 1), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
bow.visible = false; scene.add(bow);

/* ---------- leaves carried by the wind ---------- */
const NL = 80, leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(0.21, 0.035, 0.14), new THREE.MeshLambertMaterial({ color: '#ffffff' }), NL);
leaves.frustumCulled = false; leaves.count = 0; scene.add(leaves);
{ const c = ['#e8f07a', '#f2b040', '#ffb8d0', '#f0803a', '#ffffff'].map(h => new THREE.Color(h)); for (let k = 0; k < NL; k++) leaves.setColorAt(k, c[k % c.length]); }
const lv = Array.from({ length: NL }, () => ({ x: 0, y: 1, z: 0, s: 3 + Math.random() * 3, p: Math.random() * 9, set: false }));

let acc = 0, tiles: ReturnType<typeof landTiles> = [], tilesAt = 0;
export const windSpeed = () => 1 + now.wind * 1.9 + now.rain * 0.4;
/** `hidden`: a cave or another island is on screen. */
export function tickSky(dt: number, T: number, hidden: boolean) {
  let moved = false;
  for (const k of ['rain', 'fog', 'wind', 'bow'] as const) { const d = goal[k] - now[k]; if (d) { now[k] = Math.abs(d) < 0.004 ? goal[k] : now[k] + Math.sign(d) * Math.min(Math.abs(d), dt / (k === 'bow' ? 6 : 5)); moved = true; } }
  acc += dt;
  if (moved && acc > 0.15 && !hidden) { acc = 0; sky.rain = now.rain; sky.fog = now.fog; sky.wind = now.wind; relight(); }
  worldU.wWind.value = hidden ? 1 : windSpeed();
  const wet = now.rain; GROUND_MAT.color.setRGB(1 - 0.2 * wet, 1 - 0.16 * wet, 1 - 0.08 * wet);
  const c = controls.target;
  rain.visible = !hidden && now.rain > 0.02;
  if (rain.visible) { rainU.uT.value = T; rainU.uC.value.copy(c); rainU.uK.value = now.rain * (0.62 - 0.25 * nightK); rainU.uW.value = now.wind; }
  if (rain.visible && now.rain > 0.3) {
    if (T > tilesAt) { tilesAt = T + 1; tiles = landTiles().filter(t => Math.abs(t.wx - c.x) < 10 && Math.abs(t.wz - c.z) < 10 && !t.building && !t.tree && !t.solid); }
    drops.forEach((d, k) => {
      d.t += dt * 3.4; if (d.t > 1 && tiles.length) { d.t = 0; const t = tiles[Math.floor(Math.random() * tiles.length)]; d.x = t.wx + Math.random() - 0.5; d.z = t.wz + Math.random() - 0.5; d.y = topY(t) + 0.02; }
      const s = 0.05 + d.t * 0.14; _o.position.set(d.x, d.y, d.z); _o.rotation.set(0, 0, 0); _o.scale.set(s, 0.05 * (1 - d.t) + 0.004, s); _o.updateMatrix(); sp.setMatrixAt(k, _o.matrix);
    });
    sp.count = NS; sp.instanceMatrix.needsUpdate = true;
  } else sp.count = 0;
  bow.visible = !hidden && now.bow > 0.02;
  if (bow.visible) {
    // like a real one it moves with whoever looks: it always stands on the far shore, as wide as the view
    const side = (c.x - c.z) / 2, half = camera.right / camera.zoom; bow.position.set(-8.5 + side, 0, -8.5 - side); bow.scale.setScalar(Math.max(4.5, Math.min(14, half * 0.86)));
  }
  if (bow.visible) bow.children.forEach(m => { ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.42 * now.bow * (1 - nightK); });
  if (!hidden && now.wind > 0.15) {
    lv.forEach((l, k) => {
      if (!l.set || l.x > c.x + 11 || Math.abs(l.z - c.z) > 11 || l.x < c.x - 13) { l.x = l.set ? c.x - 11 : c.x + (Math.random() - 0.5) * 22; l.z = c.z + (Math.random() - 0.5) * 20; l.y = 0.9 + Math.random() * 3; l.set = true; }
      l.x += dt * l.s * (0.4 + now.wind); l.z += Math.sin(T * 1.4 + l.p) * dt * 0.9 + dt * 0.7;
      _o.position.set(l.x, l.y + Math.sin(T * 2.2 + l.p) * 0.35, l.z); const line = k % 5 === 4;   // one in five is a streak of air
      if (line) { _o.rotation.set(0, -0.12, 0); _o.scale.set(9, 0.45, 0.22).multiplyScalar(Math.min(1, now.wind)); } else { _o.rotation.set(T * 5 + l.p, l.p, T * 3.4 + l.p); _o.scale.setScalar(Math.min(1, now.wind * 1.3)); } _o.updateMatrix(); leaves.setMatrixAt(k, _o.matrix);
    });
    leaves.count = NL; leaves.instanceMatrix.needsUpdate = true;
  } else leaves.count = 0;
}
/** Jumps to the wanted weather at once (a save was loaded). */
export function snapSky() { Object.assign(now, goal); sky.rain = now.rain; sky.fog = now.fog; sky.wind = now.wind; relight(); }
