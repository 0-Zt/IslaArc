import * as THREE from 'three';

/* What every matte block of the world shares (v0.23): cloud shadows that drift over the island,
   wind that bends leaves and grass in waves, and wide patches of warmer and cooler ground.

   It is added once to the Lambert material itself, so each asset gets it without its own shader.
   One small noise texture feeds everything: it costs two texture reads per pixel, no extra pass. */

const SZ = 64;
function noiseTex() {
  // tileable smooth noise: R = wide blobs, G = finer blobs
  const oct = (cells: number, seed: number) => {
    let s = seed; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const g = Array.from({ length: cells * cells }, rnd);
    return (x: number, y: number) => {
      const u = x / SZ * cells, v = y / SZ * cells, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const G = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
      return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b;
    };
  };
  const a = oct(4, 11), b = oct(8, 23), c = oct(16, 37), d = new Uint8Array(SZ * SZ * 4);
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
    const o = (y * SZ + x) * 4;
    d[o] = 255 * (a(x, y) * 0.6 + b(x, y) * 0.28 + c(x, y) * 0.12); d[o + 1] = 255 * (b(x, y) * 0.55 + c(x, y) * 0.45); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, SZ, SZ, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export const worldU = {
  wTime: { value: 0 }, wNoise: { value: noiseTex() },
  wCloud: { value: 0 },    // how dark the cloud shadows are (0 underground)
  wWind: { value: 1 },
  wSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) }, wSunCol: { value: new THREE.Color(1, 1, 1) },   // sun or moon
  wSkyTop: { value: new THREE.Color('#5aa6e6') }, wSkyHor: { value: new THREE.Color('#cfe6f2') },       // what the water mirrors
  wLM: { value: null as THREE.Texture | null }, wLMB: { value: new THREE.Vector4(0, 0, 1, 1) },            // the light map and the ground it covers
  wLMK: { value: 0 }, wGlass: { value: 0 },                                                               // how strong it is now; how lit the windows are
  wView: { value: new THREE.Vector2(1, 1) },                                                            // size of the picture, in pixels
  wBlocks: { value: null as THREE.Texture | null },   // the block textures, one per layer
};

/** Shared by the ground, the assets and the sea, so one cloud crosses all of them. */
export const CLOUD_GLSL = `
uniform sampler2D wNoise; uniform float wTime; uniform float wCloud;
float cloudAt(vec2 p) {
  vec2 q = floor(p * 8.0) / 8.0;                             // the shadow's edge follows the pixel grid
  float n = texture2D(wNoise, q * 0.017 + vec2(wTime * 0.0045, wTime * 0.0022)).r;
  return smoothstep(0.52, 0.64, n) * wCloud;
}`;

/** Reads the light map: rgb light at a place, a = contact shade. */
export const LM_GLSL = `
uniform sampler2D wLM; uniform vec4 wLMB; uniform float wLMK;
vec4 lampAt(vec2 p) { vec2 u = (p - wLMB.xy) * wLMB.zw; return u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0 ? vec4(0.0, 0.0, 0.0, 1.0) : texture2D(wLM, u) * vec4(2.0, 2.0, 2.0, 1.0); }`;

/** Marks a material: 'leaf' and 'grass' move with the wind, 'ground' gets the colour patches,
    'block' takes its detail texture from the layer written in each vertex. */
export function worldFx(m: THREE.Material, kind: 'leaf' | 'grass' | 'ground' | 'block') {
  m.defines = { ...(m.defines || {}), ['W_' + kind.toUpperCase()]: '' };
  if (kind === 'block') m.defines.USE_UV = '';
  return m;
}

THREE.MeshLambertMaterial.prototype.onBeforeCompile = function (sh: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(sh.uniforms, worldU);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWs; uniform float wTime; uniform float wWind;\n#ifdef W_BLOCK\nattribute float layer; varying float vLayer;\n#endif')
    .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef W_BLOCK
    vLayer = layer;
  #endif
  vec4 wsP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wsP = instanceMatrix * wsP;
  #endif
  vWs = (modelMatrix * wsP).xyz;
  #if defined(W_GRASS) || defined(W_LEAF)
    // gusts travel across the island; each spot also trembles a little on its own
    float gust = 0.5 + 0.5 * sin(vWs.x * 0.55 + vWs.z * 0.4 - wTime * 1.5);
    float trem = sin(wTime * 3.1 + vWs.x * 3.0 + vWs.z * 2.3);
    #ifdef W_GRASS
      float up = max(0.0, fract((vWs.y + 0.01) * 2.0) * 0.5 - 0.01);   // height over its own step of ground
      vec2 wOff = vec2(0.30, 0.16) * up * (gust * 1.5 + trem * 0.3);
    #else
      vec2 wOff = vec2(0.022, 0.014) * (gust + trem * 0.5) + 0.007 * sin(wTime * 2.3 + vWs.yz * 6.0);
    #endif
    vec3 wV = vec3(wOff.x, 0.0, wOff.y) * wWind;
    mvPosition.xyz += (viewMatrix * vec4(wV, 0.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
  #endif`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWs;
#ifdef W_BLOCK
varying float vLayer; uniform mediump sampler2DArray wBlocks; uniform float wGlass;
#endif
#if defined(W_LEAF) || defined(W_GRASS)
uniform vec3 wSunDir, wSunCol;
#endif
${CLOUD_GLSL}${LM_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
  #ifdef W_BLOCK
    diffuseColor.rgb *= texture(wBlocks, vec3(vUv, floor(vLayer + 0.5))).rgb;
  #endif
  #ifdef W_GROUND
    float gp = texture2D(wNoise, floor(vWs.xz * 16.0) / 16.0 * 0.031 + 0.37).r;
    diffuseColor.rgb *= mix(vec3(0.80, 0.92, 0.94), vec3(1.16, 1.06, 0.92), smoothstep(0.3, 0.7, gp));
  #endif`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #ifndef W_GROUND
  if (wLMK > 0.001)
  #endif
  {
    // walls look at the light on the ground in front of them, so each face gets its own
    vec3 wn = inverseTransformDirection(normal, viewMatrix);
    vec4 lm = lampAt(vWs.xz + wn.xz * 0.35);
    float hf = exp(-max(0.0, vWs.y - 1.3) * 0.65) * (0.78 + 0.22 * wn.y);
    reflectedLight.directDiffuse += diffuseColor.rgb * lm.rgb * (wLMK * hf);
    #if defined(W_GROUND)
      reflectedLight.indirectDiffuse *= lm.a; reflectedLight.directDiffuse *= mix(1.0, lm.a, 0.5);
    #elif defined(W_BLOCK)
      if (wn.y > 0.5 && vWs.y < 0.12) { reflectedLight.indirectDiffuse *= lm.a; reflectedLight.directDiffuse *= mix(1.0, lm.a, 0.6); }
    #endif
  }
  #ifdef W_BLOCK
    if (wGlass > 0.001 && fract(vLayer + 0.05) > 0.2) totalEmissiveRadiance += diffuseColor.rgb * vec3(2.3, 1.45, 0.62) * wGlass;   // window panes
  #endif
  #if defined(W_LEAF) || defined(W_GRASS)
    // light that comes through the leaves from behind, warmer than the light on them
    float thru = clamp(0.35 - 0.65 * dot(normal, (viewMatrix * vec4(wSunDir, 0.0)).xyz), 0.0, 1.0);
    reflectedLight.directDiffuse += diffuseColor.rgb * wSunCol * vec3(0.085, 0.095, 0.03) * thru;
  #endif
  if (wCloud > 0.0) reflectedLight.directDiffuse *= 1.0 - cloudAt(vWs.xz);`);
};
