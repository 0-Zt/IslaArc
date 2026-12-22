import * as THREE from 'three';
import { scene } from '../render/renderer';
import { N, tileAt } from './island';
import { worldU, CLOUD_GLSL } from '../render/shading';

/* Stylised water: a see-through turquoise shelf around the island that deepens to blue,
   pixel-stepped colour bands, foam that laps at the shore and a few twinkling highlights.
   A sandy seabed underneath shows through the shallows. One draw call each, no extra passes.

   A small texture stores, for each spot of the sea, how far it is from the nearest land.
   It is rebuilt whenever the island changes shape. */

const RES = 4;                // texels per tile
const MAXD = 4.5;             // distance (in tiles) where the sea is fully deep
const S = N * RES;
const shoreData = new Uint8Array(S * S * 4);
const shoreTex = new THREE.DataTexture(shoreData, S, S, THREE.RGBAFormat);
shoreTex.magFilter = THREE.LinearFilter; shoreTex.minFilter = THREE.LinearFilter;
shoreTex.wrapS = shoreTex.wrapT = THREE.ClampToEdgeWrapping;

export function updateWater() {
  // land cells, then distance from every texel to the nearest land cell (as a box)
  const isLand = (i: number, j: number) => { const t = tileAt(i, j); return !!t && t.type !== 'puente'; }; // the sea runs under bridges
  const W = Math.ceil(MAXD) + 1;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = (x + 0.5) / RES, py = (y + 0.5) / RES;
    let best = MAXD * MAXD;
    const ci = Math.floor(px), cj = Math.floor(py);
    for (let j = cj - W; j <= cj + W; j++) for (let i = ci - W; i <= ci + W; i++) {
      if (!isLand(i, j)) continue;
      const dx = Math.max(i - px, 0, px - (i + 1)), dy = Math.max(j - py, 0, py - (j + 1));
      const d = dx * dx + dy * dy; if (d < best) best = d;
    }
    const v = Math.min(1, Math.sqrt(best) / MAXD);
    const o = (y * S + x) * 4;
    shoreData[o] = shoreData[o + 1] = shoreData[o + 2] = Math.round(v * 255); shoreData[o + 3] = 255;
  }
  shoreTex.needsUpdate = true;
}

const uniforms = { uTime: { value: 0 }, uShore: { value: shoreTex }, uN: { value: N } };

/** Adds the world position and the shore-distance lookup to a Lambert material. */
function withShore(mat: THREE.MeshLambertMaterial, fragment: string, emissive = '') {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms, worldU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform float uTime; uniform sampler2D uShore; uniform float uN;${CLOUD_GLSL}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); } // colours below are written in sRGB
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float shoreDist(vec2 xz) {
  vec2 uv = (xz + uN * 0.5) / uN;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return texture2D(uShore, uv).r;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragment}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`);
  };
  return mat;
}

/* ---------- surface ---------- */
const waterMat = withShore(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false }), `
  vec2 cell = floor(vWPos.xz * 12.0) / 12.0;                 // pixel grid: 12 texels per tile
  float d = shoreDist(cell + 0.04);
  float open = smoothstep(0.75, 1.0, d);                      // 0 by the island, 1 out at sea
  float n1 = texture2D(wNoise, cell * 0.045 + vec2(uTime * 0.012, uTime * 0.007)).r;
  float n2 = texture2D(wNoise, cell * 0.052 - vec2(uTime * 0.010, uTime * 0.013) + 0.4).r;
  // stepped colour from the lagoon to the deep; soft noise bends the edge of each step
  float dd = clamp(d + (n1 - 0.5) * 0.28 * (1.0 - open), 0.0, 1.0);
  float band = floor(dd * 8.0 + 0.5) / 8.0;
  vec3 shallow = lin(vec3(0.50, 0.90, 0.84)), mid = lin(vec3(0.22, 0.72, 0.86)), deep = lin(vec3(0.15, 0.47, 0.76));
  vec3 col = band < 0.4 ? mix(shallow, mid, band * 2.5) : mix(mid, deep, (band - 0.4) / 0.6);
  // the swell: long crossing waves, lighter on their crests
  float sw = sin(dot(cell, vec2(0.62, 0.36)) + uTime * 0.7 + n1 * 5.0) * 0.6 + sin(dot(cell, vec2(-0.30, 0.85)) - uTime * 0.5 + n2 * 4.0) * 0.4;
  col *= 1.0 + 0.10 * floor(sw * 3.0 + 0.5) / 3.0;
  // the net of light that moves over the shallow bottom
  float net = 1.0 - abs(texture2D(wNoise, cell * 0.11 + uTime * 0.016).g - texture2D(wNoise, cell * 0.10 - uTime * 0.014 + 0.6).g) * 7.0;
  col += vec3(0.16, 0.22, 0.18) * step(0.62, net) * (1.0 - smoothstep(0.05, 0.45, d));
  // foam: a rim on the shore that breathes, and broken lines rolling in towards it
  float rim = step(d, 0.030 + 0.012 * sin(uTime * 1.1 + n1 * 14.0));
  float wave = fract(d * 3.0 + uTime * 0.16 + n1 * 0.35);
  float roll = step(wave, 0.075) * step(d, 0.42) * step(0.40, n2) * (1.0 - d * 2.0) * 0.75;
  float crest = open * step(0.93, sw) * step(0.55, n2) * 0.30;      // a little white on the open sea
  float foam = clamp(rim + roll + crest, 0.0, 1.0);
  // sparkles: they gather where the swell faces the light
  float tw = step(0.9965 - 0.003 * max(0.0, sw), hash21(cell + floor(uTime * 1.6))) * (0.35 + 0.5 * d);
  col = mix(col, lin(vec3(0.93, 0.98, 1.0)), max(foam * 0.85, tw * 0.8));
  diffuseColor.rgb = col * (1.0 - 0.45 * cloudAt(vWPos.xz));
  diffuseColor.a = max(mix(0.62, 0.96, smoothstep(0.0, 0.55, d)), foam * 0.9);
  float glowW = max(foam * 0.6, tw) * 0.1;
`, 'totalEmissiveRadiance += vec3(glowW);');

export const water = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = 0.14;
water.receiveShadow = true;
water.renderOrder = 1;
scene.add(water);

/* ---------- seabed: sand near the island that sinks into dark blue ---------- */
const bedMat = withShore(new THREE.MeshLambertMaterial({}), `
  vec2 cell = floor(vWPos.xz * 8.0) / 8.0;
  float d = shoreDist(cell + 0.0625);
  float n = hash21(cell) * 0.08;
  vec3 sand = lin(vec3(0.80, 0.72, 0.50) - n), dark = lin(vec3(0.10, 0.30, 0.55));
  diffuseColor.rgb = mix(sand, dark, smoothstep(0.0, 0.5, d)) * (1.0 - 0.45 * cloudAt(vWPos.xz));
`);
const bed = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), bedMat);
bed.rotation.x = -Math.PI / 2;
bed.position.y = -0.42;
scene.add(bed);

export function tickWater(T: number) { uniforms.uTime.value = T; worldU.wTime.value = T; }
