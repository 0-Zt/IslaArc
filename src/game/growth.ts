import { emit } from '../core/events';
import { S } from './state';
import DATA from '../data/growth.json';
import type { CharId } from '../assets/characters';

/* The figures grow. Each one earns experience for what it does (its own trade counts double, work
   it chose by itself counts half) and has five levels. A level means more life and strength in the
   fights, faster hands and one more detail on its body; levels 3 and 5 also bring an ability.
   All the numbers and texts live in data/growth.json. */

const FIG = DATA.figures as Record<string, { looks: string[]; perks: Record<string, string> }>;
export const MAX_LEVEL = DATA.xp.length;
export const levelFor = (xp: number) => { let l = 1; while (l < MAX_LEVEL && xp >= DATA.xp[l]) l++; return l; };
export const figLevel = (id: string) => levelFor(S.xp[id] || 0);
export function figProgress(id: string) {
  const xp = Math.floor(S.xp[id] || 0), level = levelFor(xp), from = DATA.xp[level - 1], to = DATA.xp[level] ?? null;
  return { xp, level, to, k: to ? (xp - from) / (to - from) : 1 };
}
export const lookOf = (id: string, level: number) => FIG[id]?.looks[level - 1] || '';
export const perkOf = (id: string, level: number) => FIG[id]?.perks[level] || '';
export const hasPerk = (id: string, level: 3 | 5) => figLevel(id) >= level;

export const bonusHp = (id: string) => (figLevel(id) - 1) * DATA.hpPerLevel;
export const power = (id: string) => 1 + (figLevel(id) - 1) * DATA.powerPerLevel;
export const handSpeed = (id: string) => 1 + (figLevel(id) - 1) * DATA.speedPerLevel;
export const OWN_SPEED = DATA.ownGatherSpeed;

export function addXp(id: string, n: number) {
  if (!FIG[id] || n <= 0) return;
  const before = figLevel(id);
  S.xp[id] = (S.xp[id] || 0) + n;
  const after = figLevel(id);
  if (after > before) emit('figureUp', id as CharId, after);
}
/** Experience for one swing or one finished task of a kind. */
export function workXp(id: string, kind: string, own = false, n = 1) {
  const sp = (DATA.special as Record<string, string[]>)[id]?.includes(kind) ? 2 : 1;
  addXp(id, n * sp * (own ? DATA.ownXp : 1));
}
/** Saves from before v0.24: the figures already lived all those chapters, so they do not start from zero. */
export function seedXp() {
  if (S.flags.crecen) return false;
  S.flags.crecen = true;
  const xp = S.chDone.length * DATA.perChapter;
  for (const id of S.crew) if (!S.xp[id]) S.xp[id] = xp;
  return S.crew.some(id => figLevel(id) > 1);
}

/** Whether a figure looks for work on its own (a switch in the diary). */
export const worksAlone = (id: string) => S.auto[id] !== false;
export function setWorksAlone(id: string, v: boolean) { S.auto[id] = v; emit('changed'); }
