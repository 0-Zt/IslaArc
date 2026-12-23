import * as THREE from 'three';
import { rng } from '../core/random';
import { worldU, CLOUD_GLSL, LM_GLSL } from '../render/shading';

/* The look of the water (v0.28), shared by the sea of the main island and by the other islands.
   Textures stay pixelated, light does not: the surface has smooth waves, mirrors the colour of the
   sky at low angles, glitters under the sun or the moon, lets the bottom show through where it is
   shallow and carries a lace of foam. No extra passes: it is all in one material. */

/* One tileable texture: R,G = slope of the ripples, B = lace of foam (cell borders), A = height. */
const SZ = 128;
export const waterTex = (() => {
  const r = rng(77), waves = Array.from({ length: 34 }, () => {
    const k = 2 + Math.floor(r() ** 1.6 * 12), a = r() * Math.PI * 2;
    return { x: Math.round(Math.cos(a) * k), y: Math.round(Math.sin(a) * k), p: r() * Math.PI * 2, h: 1 / (k + 1.5) };
  });
  const pts = Array.from({ length: 46 }, () => [r() * SZ, r() * SZ]);
  const d = new Uint8Array(SZ * SZ * 4), W = Math.PI * 2 / SZ;
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
    let sx = 0, sy = 0, h = 0;
    for (const w of waves) { const t = (w.x * x + w.y * y) * W + w.p; h += Math.sin(t) * w.h; const c = Math.cos(t) * w.h; sx += c * w.x; sy += c * w.y; }
    // distance to the two nearest points: where they tie runs a thread of foam
    const wx = x + Math.sin(y * W * 3) * 3, wy = y + Math.cos(x * W * 2) * 3;
    let a = 1e9, b = 1e9;
    for (const [px, py] of pts) { let dx = Math.abs(px - wx) % SZ, dy = Math.abs(py - wy) % SZ; dx = Math.min(dx, SZ - dx); dy = Math.min(dy, SZ - dy); const q = Math.sqrt(dx * dx + dy * dy); if (q < a) { b = a; a = q; } else if (q < b) b = q; }
    const o = (y * SZ + x) * 4, u = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    d[o] = u(0.5 + sx * 0.12); d[o + 1] = u(0.5 + sy * 0.12); d[o + 2] = u(1 - Math.min(1, (b - a) / 9)); d[o + 3] = u(0.5 + h * 0.3);
  }
  const t = new THREE.DataTexture(d, SZ, SZ, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();

export const oceanU = {
  uTime: worldU.wTime, wWater: { value: waterTex },
  uChop: { value: 1 },                                   // how rough: wind and rain raise it
  uLamp: { value: new THREE.Vector4(0, 0, 0, 0) },       // the lighthouse lamp: where, and how strong tonight
};

/* A distance-to-shore map: 0 at the edge of the land, 1 where the sea is fully deep. */
export const MAXD = 4.5;
export function shoreMap(w: number, h: number, res: number) {
  const data = new Uint8Array(w * res * h * res * 4), tex = new THREE.DataTexture(data, w * res, h * res, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  /** `isLand(i, j)` in cells; distances are measured to the cell boxes. */
  const fill = (isLand: (i: number, j: number) => boolean) => {
    const S = w * res, R = Math.ceil(MAXD) + 1;
    for (let y = 0; y < h * res; y++) for (let x = 0; x < S; x++) {
      const px = (x + 0.5) / res, py = (y + 0.5) / res, ci = Math.floor(px), cj = Math.floor(py);
      let best = MAXD * MAXD;
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const dx = Math.max(i - px, 0, px - (i + 1)), dy = Math.max(j - py, 0, py - (j + 1)), q = dx * dx + dy * dy;
        if (q < best && isLand(i, j)) best = q;
      }
      const o = (y * S + x) * 4; data[o] = data[o + 1] = data[o + 2] = Math.round(Math.min(1, Math.sqrt(best) / MAXD) * 255); data[o + 3] = 255;
    }
    tex.needsUpdate = true;
  };
  return { tex, fill, data };
}

export const OCEAN_GLSL = `
uniform sampler2D wWater; uniform float uTime, uChop; uniform vec4 uLamp;
uniform vec3 wSunDir, wSunCol, wSkyTop, wSkyHor; uniform vec2 wView;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }   // colours are written in sRGB
vec3 oN; vec3 oGlow;                               // results: the wavy normal and the light it throws back
/* p: place, d: distance to shore 0..1, N0: slope of the big waves, thin: light through a crest,
   froth: foam asked for by the waves, dark: deep patches */
vec4 ocean(vec2 p, float d, vec3 N0, float thin, float froth, float dark) {
  float t = uTime, open = smoothstep(0.1, 0.9, d);
  // ripples: three layers that cross each other, so no pattern stays still or repeats
  vec2 s = (texture2D(wWater, p * 0.050 + vec2(t * 0.010, t * 0.006)).rg - 0.5) * 1.1
         + (texture2D(wWater, p.yx * 0.093 + vec2(-t * 0.014, t * 0.011)).gr - 0.5) * 0.9
         + (texture2D(wWater, p * 0.210 + vec2(t * 0.021, -t * 0.026)).rg - 0.5) * 0.55;
  s *= mix(0.45, 1.0, open) * uChop;
  oN = normalize(vec3(N0.x - s.x * 0.62, N0.y, N0.z - s.y * 0.62));
  vec3 V = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float n1 = texture2D(wNoise, p * 0.033 + vec2(t * 0.006, t * 0.004)).r;
  // the body: clear over the sand, then green, then the blue of deep water
  vec3 shallow = lin(vec3(0.42, 0.80, 0.74)), mid = lin(vec3(0.10, 0.53, 0.63)), deep = lin(vec3(0.055, 0.31, 0.48));
  float dd = clamp(d + (n1 - 0.5) * 0.16 * d, 0.0, 1.0);
  vec3 col = mix(mix(shallow, mid, smoothstep(0.0, 0.38, dd)), deep, smoothstep(0.28, 0.95, dd));
  col = mix(col, lin(vec3(0.015, 0.10, 0.20)), dark);
  col *= 0.88 + 0.24 * n1;
  col = mix(col, lin(vec3(0.16, 0.74, 0.68)), clamp(thin, 0.0, 1.0) * 0.85);
  // the net of light on the shallow bottom
  if (d < 0.42) {
  float ca = min(texture2D(wWater, p * 0.115 + t * 0.012).b, texture2D(wWater, p * 0.098 - t * 0.014 + 0.4).b);
  col += vec3(0.30, 0.36, 0.26) * smoothstep(0.42, 0.85, ca) * (1.0 - smoothstep(0.03, 0.42, d));
  }
  // the sky in the water: more the flatter you look at it
  float nv = clamp(dot(oN, V), 0.0, 1.0), F = 0.03 + 0.85 * pow(1.0 - nv, 3.0);
  vec3 R = reflect(-V, oN);
  float cl = smoothstep(0.50, 0.72, texture2D(wNoise, p * 0.012 + R.xz * 0.10 + t * 0.002).r);
  vec3 sky = mix(wSkyHor, wSkyTop, clamp(R.y * 1.1, 0.0, 1.0)); sky = mix(sky, wSkyHor * 1.15, cl * 0.55);
  // sun or moon: a path of glints that comes towards whoever looks
  vec3 Lg = normalize(vec3(-V.x * 0.9 + wSunDir.x * 0.25, 0.62, -V.z * 0.9 + wSunDir.z * 0.25)), Hv = normalize(Lg + V);
  float nh = max(dot(oN, Hv), 0.0), sx = gl_FragCoord.x / wView.x - 0.62, lane = 0.22 + 0.78 * exp(-sx * sx * 14.0);
  // the glints are pixels: small grains that light up and go out while the sheen under them stays smooth
  vec2 g = floor(p * 16.0) / 16.0;
  vec2 gs = (texture2D(wWater, g * 0.31 + vec2(t * 0.020, t * 0.013)).rg - 0.5) * 1.2 + (texture2D(wWater, g.yx * 0.47 - vec2(t * 0.017, t * 0.024)).gr - 0.5);
  float gh = max(dot(normalize(oN + vec3(gs.x, 0.0, gs.y) * 0.75), Hv), 0.0);
  float patchy = smoothstep(0.42, 0.66, texture2D(wNoise, p * 0.041 + vec2(-t * 0.006, t * 0.009)).g);
  float spec = smoothstep(0.9975, 0.9995, gh) * 0.55 * patchy + pow(nh, 60.0) * 0.050;
  // foam: a lace that thickens where water breaks; its grain follows the pixels of the world
  vec2 q = floor(p * 16.0) / 16.0;
  float swash = 0.5 + 0.5 * sin(t * 0.8 + n1 * 16.0);
  float edge = 1.0 - smoothstep(0.0, 0.075 + 0.06 * swash, d);
  float wv = fract(d * 2.6 + t * 0.10 + n1 * 0.5), roll = smoothstep(0.80, 0.98, wv) * (1.0 - smoothstep(0.98, 1.0, wv)) * smoothstep(0.55, 0.12, d) * 0.62;
  float cap = open * smoothstep(0.60, 0.74, texture2D(wNoise, p * 0.05 - t * 0.012).g) * 0.42 * (uChop - 0.55);
  float f = clamp(max(max(edge * 1.15, roll), max(froth, cap)), 0.0, 1.3);
  float foam = 0.0;
  if (f > 0.02) {
  float la = texture2D(wWater, q * 0.16 + vec2(t * 0.008, -t * 0.006)).b, lb = texture2D(wWater, q * 0.29 - vec2(t * 0.010, t * 0.004)).b, lace = la * 0.62 + lb * 0.38;
  foam = smoothstep(1.0 - f, 1.22 - f, lace) * smoothstep(0.0, 0.25, f);
  }
  col = mix(col, lin(vec3(0.90, 0.96, 0.97)), foam * 0.92);
  oN = normalize(mix(oN, vec3(0.0, 1.0, 0.0), foam * 0.95)); if (oN.y < 0.25) oN = normalize(vec3(oN.x, 0.25, oN.z));
  float wet = 1.0 - foam * 0.85;
  oGlow = sky * F * 0.75 * wet + wSunCol * spec * lane * wet * (1.0 - 0.6 * cloudAt(p));
  // the lighthouse lamp on the water
  if (uLamp.w > 0.0) { vec2 lv = uLamp.xz - p; float ld = length(lv); oGlow += vec3(1.0, 0.66, 0.28) * uLamp.w * exp(-ld * 0.11) * (0.12 + 1.6 * smoothstep(0.990, 0.999, gh)); }
  float a = mix(0.48, 0.97, smoothstep(0.0, 0.55, d)); a = max(a, max(foam, F * 0.8));
  return vec4(col * (1.0 - 0.35 * cloudAt(p)), max(a, dark));
}`;

/** A Lambert material (so it keeps sun, shadows and fog) painted by `body`, which must call ocean(). */
export function oceanMaterial(uniforms: Record<string, THREE.IUniform>, opts: { decl: string; body: string; vdecl?: string; vertex?: string }) {
  const mat = new THREE.MeshLambertMaterial({ transparent: true });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, worldU, oceanU, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; ${opts.vdecl || ''}`)
      .replace('#include <beginnormal_vertex>', `vec3 oceanP = position; vec3 oceanNrm = vec3(0.0, 1.0, 0.0);\n${opts.vertex || ''}\nvec3 objectNormal = normal;`)
      .replace('#include <begin_vertex>', opts.vertex ? 'vec3 transformed = oceanP;' : 'vec3 transformed = vec3(position);')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;${CLOUD_GLSL}${OCEAN_GLSL}\n${opts.decl}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${opts.body}`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(oN * vec3(0.8, 1.0, 0.8)), 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += oGlow;');
  };
  // two seas with different bodies must not share a compiled program (the default key only sees this function)
  mat.customProgramCacheKey = () => 'ocean:' + opts.body.length + ':' + !!opts.vertex;
  return mat;
}

/** The sea around another island: flat, with its own shore map. `tint` greys it (ash). */
export function zoneSea(tex: THREE.Texture, x0: number, z0: number, w: number, h: number, tint = '#ffffff') {
  const m = oceanMaterial({ uShore: { value: tex }, uBox: { value: new THREE.Vector4(x0, z0, w, h) }, uTint: { value: new THREE.Color(tint) } }, {
    decl: 'uniform sampler2D uShore; uniform vec4 uBox; uniform vec3 uTint;',
    body: `vec2 suv = (vWPos.xz - uBox.xy) / uBox.zw; float d = texture2D(uShore, clamp(suv, 0.0, 1.0)).r;
    diffuseColor = ocean(vWPos.xz, d, vec3(0.0, 1.0, 0.0), 0.0, 0.0, 0.0); diffuseColor.rgb *= uTint; oGlow *= uTint;`,
  });
  m.depthWrite = false;
  return m;
}

/** Still water in a cave or a river: ripples, a lace of light and the colours of the lamps around it. */
export function stillWater(color: string, alpha: number, day = false) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, worldU, oceanU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos; uniform sampler2D wWater; uniform float wTime;${LM_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 p = vWPos.xz, q = floor(p * 16.0) / 16.0; float t = wTime;
  vec2 s = texture2D(wWater, q * 0.11 + vec2(t * 0.012, t * 0.007)).rg + texture2D(wWater, q.yx * 0.19 - vec2(t * 0.010, t * 0.015)).gr - 1.0;
  float ca = min(texture2D(wWater, q * 0.21 + t * 0.010).b, texture2D(wWater, q * 0.17 - t * 0.012 + 0.4).b);
  vec3 lamp = lampAt(p + s * 0.9 - vec2(0.0, 0.35)).rgb * wLMK;                       // lamps mirrored, broken by the ripples
  diffuseColor.rgb *= 0.72 + 0.5 * (s.x + s.y) + lamp * 0.9;
  diffuseColor.rgb += (lamp * 0.22 + ${day ? '0.10' : '0.015'}) * smoothstep(0.50, 0.85, ca) + (lamp * 0.7 + ${day ? '0.5' : '0.05'}) * smoothstep(0.33, 0.40, s.x) * 0.5;`);
  };
  m.customProgramCacheKey = () => 'still:' + day;
  return m;
}
/** Lava: plates of dark crust that drift over a bright melt, in the pixels of the rest of the world. */
export function lavaMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, worldU, oceanU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform sampler2D wWater, wNoise; uniform float wTime;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 q = floor((vWPos.xz + vec2(0.0, vWPos.y)) * 16.0) / 16.0; float t = wTime;
  vec2 w = (texture2D(wWater, q * 0.09 + t * 0.006).rg - 0.5) * 0.5;
  float crack = texture2D(wWater, q * 0.27 + w * 0.5 + vec2(t * 0.012, t * 0.004)).b, heat = texture2D(wNoise, q * 0.075 + vec2(-t * 0.010, t * 0.006)).r;
  float v = crack * 0.80 + smoothstep(0.25, 0.65, heat) * 0.72 + 0.06 * sin(t * 1.3 + heat * 20.0);
  v = floor(v * 9.0 + 0.5) / 9.0;
  diffuseColor.rgb = mix(vec3(0.30, 0.045, 0.014), vec3(1.15, 0.22, 0.02), smoothstep(0.18, 0.48, v)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(2.4, 1.05, 0.18), smoothstep(0.52, 1.05, v));`);
  };
  return m;
}
