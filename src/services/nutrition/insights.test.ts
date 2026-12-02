import { describe, expect, it } from 'vitest';
import { generateNutritionInsights } from './insights';
import { sanitizePrefs } from '../storage/prefs';
import type { DiaryEntry, Prefs } from '../../types/app';

const entry = (overrides: Partial<DiaryEntry>): DiaryEntry => ({
  id: 'e1',
  date: '2026-11-29',
  time: '12:00',
  meal: 'lunch',
  name: 'Ayam panggang',
  kind: 'food',
  basis: { values: { energyKcal: 165, protein: 31 }, unit: 'g', per: 100 },
  amount: 100,
  quality: 'verified',
  estimated: false,
  sourceLabel: 'TKPI',
  createdAt: '2026-11-29T12:00:00Z',
  ...overrides,
});

describe('generateNutritionInsights', () => {
  const basePrefs: Prefs = { targets: { protein: 100 }, cupMl: 250, recentSearches: [], customMeals: [] };

  it('returns empty insights when no entries exist (never fabricates)', () => {
    expect(generateNutritionInsights([], basePrefs, '2026-11-29', ['2026-11-29'])).toEqual([]);
  });

  it('detects low protein vs user target from actual diary entries', () => {
    const insights = generateNutritionInsights([entry({ amount: 100 })], basePrefs, '2026-11-29', ['2026-11-29']);
    expect(insights.some((i) => i.id === 'protein-low-today')).toBe(true);
  });
});

describe('under-18 profile safety guard', () => {
  it('blocks deficit_mild goal when age < 18', () => {
    const p = sanitizePrefs({ profile: { age: 15, goal: 'deficit_mild' } });
    expect(p.profile?.goal).toBe('balanced');
  });

  it('allows deficit_mild goal for adults >= 18', () => {
    const p = sanitizePrefs({ profile: { age: 25, goal: 'deficit_mild' } });
    expect(p.profile?.goal).toBe('deficit_mild');
  });
});
