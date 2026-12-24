import * as THREE from 'three';
import { keeper } from '../world/citybuild';
import { lightDecal, type Golem } from '../world/cavebuild';
import { puff } from '../world/particles';

/* The big figure with a lantern seen from afar in the streets (v0.30). It sweeps a corner until somebody
   comes near; then it walks away to another one. If it is caught up, its lantern goes out and it is gone. */
const POSTS = [[3, 15], [29, 15], [2, 22], [29, 24], [16, 12], [8, 28], [16, 5], [24, 14], [20, 28]];
let G: THREE.Group | null = null, m: Golem | null = null, light: THREE.Group | null = null, path: number[][] = [], at = [0, 0], gone = 0, wait = 0, ok: (x: number, z: number) => boolean = () => false;
export function keeperStop() { G?.removeFromParent(); G = null; m = null; }
export function keeperStart(root: THREE.Group, walk: (x: number, z: number) => boolean) {
  keeperStop(); ok = walk; G = new THREE.Group(); root.add(G); m = keeper(G); path = []; gone = 0; wait = 0;
  light = new THREE.Group(); const cage = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.22, 0.17), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.8, 0.7) })); light.add(cage);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.22), new THREE.MeshLambertMaterial({ color: '#4a4450' })); cap.position.y = 0.13; light.add(cap); light.position.set(0, -0.85, 0.12); m.armR.add(light);
  const d = lightDecal(3.4, '#ffc070'); d.position.y = 0.03; G.add(d); put([16, 12]);
}
function put(p: number[]) { at = [...p]; G!.position.set(p[0] + 0.5, 0, p[1] + 0.5); G!.visible = true; }
const far = (lx: number, lz: number) => [...POSTS].sort((a, b) => Math.hypot(b[0] - lx, b[1] - lz) - Math.hypot(a[0] - lx, a[1] - lz));
function walkTo(to: number[], lx: number, lz: number) {
  const k = (a: number[]) => a.join(), prev = new Map<string, number[] | null>([[k(at), null]]), q = [at];
  while (q.length) {
    const c = q.shift()!; if (c[0] === to[0] && c[1] === to[1]) { const o: number[][] = []; let p: number[] | null = c; while (p) { o.unshift(p); p = prev.get(k(p)) ?? null; } o.shift(); return o; }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [c[0] + a, c[1] + b]; if (prev.has(k(n)) || !ok(n[0], n[1]) || Math.hypot(n[0] - lx, n[1] - lz) < 3.2) continue; prev.set(k(n), c); q.push(n); }
  }
  return null;
}
/** One frame. (lx, lz): the leader, in cells of the floor; (ox, oz): where the floor is. True the moment it is startled. */
export function tickKeeper(dt: number, T: number, lx: number, lz: number, ox: number, oz: number): boolean {
  if (!G || !m) return false;
  if (gone > 0) { gone -= dt; if (gone <= 0) put(far(lx, lz)[Math.floor(Math.random() * 3)]); return false; }
  const x = G.position.x - 0.5, z = G.position.z - 0.5, d = Math.hypot(x - lx, z - lz); let startled = false; wait -= dt;
  if (d < 2.4) { puff(ox + x + 0.5, 1, oz + z + 0.5, '#c8a888', 18, 1.6, 1.4, 0); G.visible = false; path = []; gone = 12 + Math.random() * 8; return false; }
  if (!path.length && d < 6.2 && wait <= 0) { wait = 1; at = [Math.round(x), Math.round(z)]; for (const p of far(lx, lz).slice(0, 5).sort(() => Math.random() - 0.5)) { const r = walkTo(p, lx, lz); if (r?.length) { path = r; startled = true; break; } } }
  const go = path.length > 0;
  if (go) { const [a, b] = path[0], dx = a - x, dz = b - z, n = Math.hypot(dx, dz), s = 2.9 * dt; if (n <= s) { G.position.set(a + 0.5, 0, b + 0.5); path.shift(); } else { G.position.x += dx / n * s; G.position.z += dz / n * s; let t = Math.atan2(dx, dz) - G.rotation.y; t = Math.atan2(Math.sin(t), Math.cos(t)); G.rotation.y += t * Math.min(1, dt * 6); } }
  G.position.y = go ? Math.abs(Math.sin(T * 6)) * 0.05 : 0; m.torso.rotation.z = go ? Math.sin(T * 6) * 0.05 : 0;
  m.armL.rotation.x = go ? Math.sin(T * 6) * 0.4 : -0.5 + Math.sin(T * 2.4) * 0.25; m.armR.rotation.x = -0.35 + Math.sin(T * 3) * 0.05; m.head.rotation.y = go ? 0 : Math.sin(T * 0.5) * 0.3;
  return startled;
}
export const keeperState = () => G ? { x: G.position.x - 0.5, z: G.position.z - 0.5, visible: G.visible, walking: path.length } : null;
