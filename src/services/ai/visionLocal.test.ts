import { describe, expect, it } from 'vitest';
import { MIN_LOCAL_PROBABILITY, mapPredictionsToCandidates } from './visionLocal';
import { matchCandidateToDatabase } from './matcher';
import { BUILTIN_FOODS } from '../food-database/builtin';
import { buildIndex } from '../food-database/search';

describe('on-device vision mapping (honest, no invented detail)', () => {
  const index = buildIndex(BUILTIN_FOODS);

  it('uses the model probability as confidence, unscaled, and adds no portion or cooking guess', () => {
    const [c] = mapPredictionsToCandidates([{ className: 'banana', probability: 0.83 }]);
    expect(c?.nameEn).toBe('banana');
    expect(c?.confidence).toBe(0.83);
    expect(c?.cookingMethod).toBe('unspecified');
    expect(c?.estimatedG).toBeUndefined();
    expect(c?.estimatedMl).toBeUndefined();
    expect(c?.hiddenIngredients).toEqual([]);
    expect(c?.uncertaintyNote).toContain('Tebakan');
  });

  it('never turns a generic plate, cup or bowl into a specific dish', () => {
    for (const className of ['plate', 'cup', 'soup bowl', 'coffee mug', 'pitcher', 'water bottle']) {
      expect(mapPredictionsToCandidates([{ className, probability: 0.9 }])).toEqual([]);
    }
  });

  it('ignores weak predictions and returns at most three distinct candidates', () => {
    expect(mapPredictionsToCandidates([{ className: 'banana', probability: MIN_LOCAL_PROBABILITY - 0.01 }])).toEqual([]);
    const many = mapPredictionsToCandidates([
      { className: 'banana', probability: 0.4 }, { className: 'banana', probability: 0.3 }, { className: 'orange', probability: 0.2 },
      { className: 'pineapple, ananas', probability: 0.15 }, { className: 'lemon', probability: 0.12 },
    ]);
    expect(many.map((x) => x.nameEn)).toEqual(['banana', 'orange', 'pineapple']);
  });

  it('only searches the database; it does not decide which record is right', () => {
    const [c] = mapPredictionsToCandidates([{ className: 'banana', probability: 0.8 }]);
    const m = matchCandidateToDatabase(c!, index);
    expect(m.confirmed).toBe(false);
    expect(m.needsConfirmation.join(' ')).toContain('Berat belum diperkirakan');
  });
});
