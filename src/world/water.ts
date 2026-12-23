import * as THREE from 'three';
import { scene, sky } from '../render/renderer';
import { N, tileAt } from './island';
import { worldU, CLOUD_GLSL } from '../render/shading';
import { oceanMaterial, oceanU, shoreMap } from './ocean';
import { DEEP, SURGE, reefU, REEF_GLSL, FAR_BOX, farShore } from './sea';

/* The sea of the main island: one mesh for all of it (v0.28). It is a wheel of rings around the
   island, dense where the wild sea is and wide elsewhere, and each vertex really moves: a long low
   swell everywhere and tall breakers over the reef. The look itself lives in ocean.ts. */

const RES = 4, shore = shoreMap(N, N, RES);
/** Rebuilds the shore map; call it whenever the island changes shape. */
export function updateWater() { shore.fill((i, j) => { const t = tileAt(i, j); return !!t && t.type !== 'puente'; }); } // the sea runs under bridges

const uniforms = { uShore: { value: shore.tex }, uN: { value: N }, uFar: { value: farShore }, uFarBox: { value: FAR_BOX }, uDeep: { value: DEEP.map(d => new THREE.Vector3(d.x, d.z, d.r)) }, ...reefU };
const SHORE_GLSL = `
uniform sampler2D uShore, uFar; uniform float uN; uniform vec4 uFarBox;
float shoreDist(vec2 xz) {
  vec2 uv = (xz + uN * 0.5) / uN, fv = (xz - uFarBox.xy) / uFarBox.zw;
  float a = uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ? 1.0 : texture2D(uShore, uv).r;
  if (fv.x > 0.0 && fv.y > 0.0 && fv.x < 1.0 && fv.y < 1.0) a = min(a, texture2D(uFar, fv).r);
  return a;
}`;

const waterMat = oceanMaterial(uniforms, {
  vdecl: `varying vec3 vNw; varying vec2 vRest; varying vec4 vWave; uniform float uTime;${SHORE_GLSL}${REEF_GLSL}
/* Where the point p of the sea is right now. The calm swell only sinks below the level line, never above it,
   so everything that floats stays on top. */
vec3 seaPoint(vec2 p, float sd, out vec4 info) {
  float am = 0.055 * sd, t = uTime;
  float y = sin(dot(p, vec2(0.80, 0.46)) + t * 0.95) * 0.5 + sin(dot(p, vec2(-0.42, 1.02)) - t * 0.75 + 1.3) * 0.3 + sin(dot(p, vec2(1.35, -0.62)) + t * 1.25 + 4.0) * 0.2;
  vec3 b = reefWave(p, info);
  return vec3(p.x + b.x, (y - 1.0) * am * (1.0 - info.w) + b.y, p.y + b.z);
}`,
  vertex: `float sd = shoreDist(position.xz); vec4 inf, tmp;
  oceanP = seaPoint(position.xz, sd, inf);
  // only the breakers need their slope measured; on the calm swell the ripples do all the work
  vNw = vec3(0.0, 1.0, 0.0);
  if (inf.w > 0.001) { vec3 ex = seaPoint(position.xz + vec2(0.14, 0.0), sd, tmp) - oceanP, ez = seaPoint(position.xz + vec2(0.0, 0.14), sd, tmp) - oceanP; vNw = normalize(cross(ez, ex)); } vWave = inf; vRest = position.xz;`,
  decl: `varying vec3 vNw; varying vec2 vRest; varying vec4 vWave; uniform vec3 uDeep[${DEEP.length}];${SHORE_GLSL}`,
  body: `float d = shoreDist(vWPos.xz), dark = 0.0;
  for (int i = 0; i < ${DEEP.length}; i++) dark = max(dark, 1.0 - smoothstep(0.55, 1.25, length(vWPos.xz - uDeep[i].xy) / uDeep[i].z + (texture2D(wNoise, vWPos.xz * 0.06).r - 0.5) * 0.5));
  vec3 Nb = normalize(vNw); if (Nb.y < 0.0) Nb = -Nb;
  diffuseColor = ocean(vRest, d, vec3(Nb.x, max(Nb.y, 0.12), Nb.z), vWave.x, vWave.y, dark * 0.85);
  diffuseColor.a = max(diffuseColor.a, vWave.w);`,
});

function seaWheel() {
  const rs = [0, 4, 8, 10], as: number[] = [];
  for (let r = 11; r < 22; r += 1) rs.push(r);
  for (let r = 22; r < 39.6; r += 0.29) rs.push(r);
  for (let r = 41; r < 62; r += 1.6) rs.push(r);
  rs.push(70, 90, 140);
  const h = SURGE.half + 0.1, n1 = 112, n2 = 60;
  for (let k = 0; k < n1; k++) as.push(SURGE.angle - h + 2 * h * k / n1);
  for (let k = 0; k < n2; k++) as.push(SURGE.angle + h + (Math.PI * 2 - 2 * h) * k / n2);
  const pos: number[] = [], idx: number[] = [], A = as.length;
  for (const r of rs) for (const a of as) pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
  // from the outside in: the camera looks from the near side, and the breakers hide what is behind them
  for (let i = 0; i < rs.length - 1; i++) for (let k = 0; k < A; k++) { const a = i * A + k, b = i * A + (k + 1) % A, c = a + A, e = b + A; idx.push(a, b, c, b, e, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
  return g;
}
export const water = new THREE.Mesh(seaWheel(), waterMat);
water.position.y = 0.14; water.receiveShadow = true; water.renderOrder = 1; water.frustumCulled = false;
scene.add(water);

/* ---------- seabed: sand near the land that sinks into dark blue ---------- */
const bedMat = new THREE.MeshLambertMaterial({});
bedMat.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, worldU, uniforms);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;${CLOUD_GLSL}${SHORE_GLSL}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 cell = floor(vWPos.xz * 12.0) / 12.0; float d = shoreDist(vWPos.xz);
  float n = hash21(cell) * 0.07 + (texture2D(wNoise, vWPos.xz * 0.12).g - 0.5) * 0.22;
  diffuseColor.rgb = mix(lin(vec3(0.84, 0.75, 0.53) - n), lin(vec3(0.06, 0.22, 0.34)), smoothstep(0.02, 0.6, d)) * (1.0 - 0.45 * cloudAt(vWPos.xz));`);
};
const bed = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), bedMat);
bed.rotation.x = -Math.PI / 2; bed.position.y = -0.42; scene.add(bed);

export function tickWater(T: number) { worldU.wTime.value = T; oceanU.uChop.value = 1 + sky.wind * 0.5 + sky.rain * 0.35 - sky.fog * 0.35; }
