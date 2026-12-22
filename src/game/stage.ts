import { S, DATA } from './state';

/* The stage of the island, read from its level: it changes how the lanterns and the paths look,
   and the diary shows its name. Kept apart so the models and the ground can ask without loops. */
export const STAGES = ['Campamento', 'Aldea', 'Pueblo', 'Ciudad de arcilla'];
const FROM = [1, 4, 7, 10];   // island level where each stage begins
export function islandStage() {
  const L = DATA.LEVELS as { stars: number }[]; let l = 1; while (l < L.length && S.stars >= L[l].stars) l++;
  let s = 1; while (s < FROM.length && l >= FROM[s]) s++;
  return s;
}
export const nextStageLevel = () => FROM[islandStage()] ?? null;
