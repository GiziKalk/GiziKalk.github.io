import type { DiaryEntry, Prefs } from '../../types/app';
import type { FoodRecord } from '../../types/nutrition';
import { entryNutrients, groupByDate, totalsFor } from './diary';
import { fmtNum } from '../../utils/format';

export interface NutritionInsight {
  id: string;
  tone: 'info' | 'good' | 'warn';
  title: string;
  detail: string;
}

/**
 * Generates insights strictly from actual recorded diary entries.
 * Never fabricates trends or claims when recorded data is insufficient.
 */
export function generateNutritionInsights(
  entries: readonly DiaryEntry[],
  prefs: Prefs,
  today: string,
  last7Days: readonly string[],
): NutritionInsight[] {
  const insights: NutritionInsight[] = [];
  const byDate = groupByDate(entries);
  const todayEntries = byDate.get(today) ?? [];
  const todayTotals = totalsFor(todayEntries);

  // 1. Today's protein vs user target
  if (todayEntries.length > 0 && prefs.targets.protein && todayTotals.protein) {
    const pct = (todayTotals.protein.value / prefs.targets.protein) * 100;
    if (pct < 70) {
      insights.push({
        id: 'protein-low-today',
        tone: 'warn',
        title: 'Asupan protein hari ini masih di bawah target',
        detail: `Tercatat ${fmtNum(todayTotals.protein.value, 1)} g dari target ${fmtNum(prefs.targets.protein, 0)} g (${fmtNum(pct, 0)}%).`,
      });
    } else if (pct >= 95 && pct <= 125) {
      insights.push({
        id: 'protein-on-track',
        tone: 'good',
        title: 'Target protein hari ini hampir/sudah tercapai',
        detail: `Tercatat ${fmtNum(todayTotals.protein.value, 1)} g dari target ${fmtNum(prefs.targets.protein, 0)} g.`,
      });
    }
  }

  // 2. Weekly fiber trend (only if at least 4 recorded days in the last 7 days)
  const fiberDays = last7Days
    .map((d) => ({ d, val: byDate.has(d) ? totalsFor(byDate.get(d)!).fiber?.value : undefined }))
    .filter((x): x is { d: string; val: number } => x.val !== undefined);
  if (fiberDays.length >= 4) {
    const mid = Math.floor(fiberDays.length / 2);
    const firstAvg = fiberDays.slice(0, mid).reduce((s, x) => s + x.val, 0) / mid;
    const secondAvg = fiberDays.slice(mid).reduce((s, x) => s + x.val, 0) / (fiberDays.length - mid);
    if (secondAvg < firstAvg * 0.8 && firstAvg - secondAvg >= 2) {
      insights.push({
        id: 'fiber-trend-down',
        tone: 'warn',
        title: 'Konsumsi serat mingguan cenderung menurun',
        detail: `Rata-rata paruh awal ${fmtNum(firstAvg, 1)} g/hari menjadi ${fmtNum(secondAvg, 1)} g/hari pada paruh akhir minggu.`,
      });
    }
  }

  // 3. Top protein contributor in the last 7 days (requires >= 3 entries with protein)
  const inWeek = last7Days.flatMap((d) => byDate.get(d) ?? []);
  const byFoodProtein = new Map<string, number>();
  let proteinEntries = 0;
  for (const e of inWeek) {
    const p = entryNutrients(e).protein;
    if (p !== undefined && p > 0) {
      proteinEntries += 1;
      byFoodProtein.set(e.name, (byFoodProtein.get(e.name) ?? 0) + p);
    }
  }
  if (proteinEntries >= 3 && byFoodProtein.size > 0) {
    const [topName, topG] = [...byFoodProtein.entries()].sort((a, b) => b[1] - a[1])[0];
    insights.push({
      id: 'top-protein-source',
      tone: 'info',
      title: `Sumber protein terbesar minggu ini: ${topName}`,
      detail: `Menyumbang total ${fmtNum(topG, 1)} g protein dalam catatan 7 hari terakhir.`,
    });
  }

  return insights;
}

export interface MealSuggestion {
  food: FoodRecord;
  reason: string;
}

/**
 * Suggests foods from the user's own local database to help fill remaining protein/fiber gaps.
 * Strictly informational — never labeled as medical advice.
 */
export function suggestMealsForGap(
  todayEntries: readonly DiaryEntry[],
  prefs: Prefs,
  foods: readonly FoodRecord[],
): MealSuggestion[] {
  if (foods.length === 0) return [];
  const totals = totalsFor(todayEntries);
  const needProtein = prefs.targets.protein !== undefined && (totals.protein?.value ?? 0) < prefs.targets.protein * 0.85;
  const needFiber = prefs.targets.fiber !== undefined && (totals.fiber?.value ?? 0) < prefs.targets.fiber * 0.8;

  if (!needProtein && !needFiber) return [];

  const candidates = foods.filter((f) => !f.inert && f.nutrients.energyKcal !== undefined);
  const scored = candidates.map((f) => {
    let score = 0;
    const reasons: string[] = [];
    if (needProtein && (f.nutrients.protein ?? 0) >= 8) {
      score += (f.nutrients.protein ?? 0) * 2;
      reasons.push(`${fmtNum(f.nutrients.protein!, 1)} g protein/100g`);
    }
    if (needFiber && (f.nutrients.fiber ?? 0) >= 3) {
      score += (f.nutrients.fiber ?? 0) * 3;
      reasons.push(`${fmtNum(f.nutrients.fiber!, 1)} g serat/100g`);
    }
    return { food: f, score, reason: reasons.join(' · ') };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ food, reason }) => ({ food, reason }));
}
