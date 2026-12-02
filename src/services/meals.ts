import type { Prefs } from '../types/app';

export const DEFAULT_MEALS = [
  { id: 'sarapan', label: 'Sarapan' },
  { id: 'camilan-pagi', label: 'Camilan pagi' },
  { id: 'makan-siang', label: 'Makan siang' },
  { id: 'camilan-sore', label: 'Camilan sore' },
  { id: 'makan-malam', label: 'Makan malam' },
  { id: 'camilan-malam', label: 'Camilan malam' },
] as const;

export const allMeals = (prefs: Prefs): { id: string; label: string }[] => [...DEFAULT_MEALS, ...prefs.customMeals];

export function mealLabel(id: string, prefs: Prefs): string {
  return allMeals(prefs).find((m) => m.id === id)?.label ?? id.replace(/-/g, ' ');
}

export function suggestMeal(time: string): string {
  const h = Number(time.slice(0, 2));
  if (h < 10) return 'sarapan';
  if (h < 11) return 'camilan-pagi';
  if (h < 14) return 'makan-siang';
  if (h < 17) return 'camilan-sore';
  if (h < 20) return 'makan-malam';
  return 'camilan-malam';
}
