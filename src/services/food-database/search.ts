import type { FoodRecord, ProcessingState, SourceKind } from '../../types/nutrition';
import { CATEGORY_CHIPS } from './classify';
import { synonymsFor } from './synonyms';

export interface IndexedFood {
  food: FoodRecord;
  hay: string;
  words: string[];
  name: string;
}

export const normalizeText = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function buildIndex(foods: readonly FoodRecord[]): IndexedFood[] {
  return foods.map((food) => {
    const name = normalizeText(food.nameId);
    const hay = normalizeText([food.nameId, food.nameEn, ...(food.altNames ?? []), food.brand, food.barcode].filter(Boolean).join(' '));
    return { food, hay, name, words: hay.split(' ') };
  });
}

export interface SearchFilters {
  category?: string;
  state?: ProcessingState;
  source?: SourceKind;
  ids?: ReadonlySet<string>;
}

/** Bounded Damerau-Levenshtein edit distance for typo-tolerant fuzzy search. */
function editDistance(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;
  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

/** Every query word must match (directly, through a synonym, or via bounded typo tolerance). Better matches rank first. */
export function searchFoods(index: readonly IndexedFood[], query: string, filters: SearchFilters = {}, limit = 60): { total: number; items: FoodRecord[] } {
  const chip = filters.category ? CATEGORY_CHIPS.find((c) => c.id === filters.category) : undefined;
  const pool = index.filter(({ food }) => {
    if (chip && !chip.test(food)) return false;
    if (filters.state && food.state !== filters.state) return false;
    if (filters.source && food.source.kind !== filters.source) return false;
    if (filters.ids && !filters.ids.has(food.id)) return false;
    return true;
  });

  const q = normalizeText(query);
  if (!q) {
    const sorted = [...pool].sort((a, b) => a.food.nameId.localeCompare(b.food.nameId, 'id'));
    return { total: sorted.length, items: sorted.slice(0, limit).map((x) => x.food) };
  }

  const tokens = q.split(' ').map((t) => ({ t, alts: synonymsFor(t).map(normalizeText) }));
  const scored: { x: IndexedFood; score: number }[] = [];
  for (const x of pool) {
    let score = 0;
    let all = true;
    for (const { t, alts } of tokens) {
      let best = 0;
      for (const cand of [t, ...alts]) {
        const isAlt = cand !== t;
        let s = 0;
        if (x.name === cand) s = 100;
        else if (x.name.startsWith(cand)) s = 60;
        else if (x.words.some((w) => w === cand)) s = 45;
        else if (x.words.some((w) => w.startsWith(cand))) s = 30;
        else if (cand.length >= 3 && x.hay.includes(cand)) s = 12;
        else if (!isAlt && cand.length >= 4) {
          const maxDist = cand.length >= 6 ? 2 : 1;
          for (const w of x.words) {
            if (w.length < 3) continue;
            const d = editDistance(cand, w, maxDist);
            if (d <= maxDist) {
              s = Math.max(s, d === 1 ? 10 : 6);
            }
          }
        }
        if (isAlt) s *= 0.8;
        if (s > best) best = s;
      }
      if (best === 0) { all = false; break; }
      score += best;
    }
    if (all) scored.push({ x, score: score - Math.min(x.name.length, 80) * 0.05 });
  }
  scored.sort((a, b) => b.score - a.score || a.x.food.nameId.localeCompare(b.x.food.nameId, 'id'));
  return { total: scored.length, items: scored.slice(0, limit).map((s) => s.x.food) };
}
