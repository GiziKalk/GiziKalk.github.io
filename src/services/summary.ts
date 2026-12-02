import type { NutrientKey, NutrientValues } from '../types/nutrition';
import type { Totals } from './nutrition/engine';
import { NUTRIENT_BY_KEY } from './nutrition/nutrients';
import { fmtNum } from '../utils/format';

const KEYS: NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];

export const valuesToTotals = (v: NutrientValues): Totals => {
  const t: Totals = {};
  for (const k of KEYS) if (v[k] !== undefined) t[k] = { value: v[k] as number, partial: false };
  return t;
};

export function summaryText(title: string, subtitle: string, totals: Totals, notes: string[]): string {
  const lines = [title, subtitle];
  for (const k of KEYS) {
    const def = NUTRIENT_BY_KEY[k];
    const t = totals[k];
    const text = t ? `${t.partial ? '≥ ' : ''}${fmtNum(t.value, def.decimals)} ${def.unit === 'kcal' ? 'kkal' : def.unit}` : 'data tidak tersedia';
    lines.push(`${def.label}: ${text}`);
  }
  for (const n of notes) lines.push(n);
  lines.push('Dihitung dengan GiziKalk');
  return lines.join('\n');
}
