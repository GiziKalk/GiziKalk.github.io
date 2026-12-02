import { describe, expect, it } from 'vitest';
import { matchCandidateToDatabase } from './matcher';
import { buildIndex } from '../food-database/search';
import { makeFood as f } from '../../test/fixtures';

describe('matchCandidateToDatabase', () => {
  const tempeMentah = f({ id: 'tkpi:tempe-raw', nameId: 'Tempe kedelai murni mentah', state: 'raw', nutrients: { energyKcal: 201, protein: 20.8 } });
  const tempeGoreng = f({ id: 'tkpi:tempe-fried', nameId: 'Tempe goreng', state: 'fried', nutrients: { energyKcal: 336, protein: 18 } });
  const index = buildIndex([tempeMentah, tempeGoreng]);

  it('prioritizes matching cooking method (tempe goreng != tempe mentah)', () => {
    const matched = matchCandidateToDatabase({
      id: 'c1',
      nameId: 'Tempe goreng',
      category: 'indonesian',
      cookingMethod: 'fried',
      estimatedG: 80,
      minG: 60,
      maxG: 100,
      confidence: 0.9,
      visibleIngredients: ['tempe'],
      hiddenIngredients: ['minyak goreng terserap'],
    }, index);

    expect(matched.selectedFood?.id).toBe('tkpi:tempe-fried');
    expect(matched.confirmedG).toBe(80);
    expect(matched.needsConfirmation.some((n) => n.includes('minyak goreng terserap'))).toBe(true);
    expect(matched.needsConfirmation.some((n) => n.includes('60–100'))).toBe(true);
  });

  it('warns when cooking method differs from available database record', () => {
    const onlyRawIndex = buildIndex([tempeMentah]);
    const matched = matchCandidateToDatabase({
      id: 'c2',
      nameId: 'Tempe',
      category: 'indonesian',
      cookingMethod: 'fried',
      estimatedG: 50,
      confidence: 0.6,
      visibleIngredients: [],
      hiddenIngredients: [],
    }, onlyRawIndex);

    expect(matched.selectedFood?.id).toBe('tkpi:tempe-raw');
    expect(matched.needsConfirmation.some((n) => n.includes('berbeda'))).toBe(true);
    expect(matched.needsConfirmation.some((n) => n.includes('keyakinan'))).toBe(true);
  });
});
