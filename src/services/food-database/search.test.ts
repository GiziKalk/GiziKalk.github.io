import { describe, expect, it } from 'vitest';
import { buildIndex, searchFoods } from './search';
import { makeFood as f } from '../../test/fixtures';

describe('searchFoods fuzzy and synonym search', () => {
  const foods = [
    f({ id: '1', nameId: 'Tempe goreng', state: 'fried' }),
    f({ id: '2', nameId: 'Tempe kedelai mentah', state: 'raw' }),
    f({ id: '3', nameId: 'Nasi goreng kampung', state: 'fried' }),
    f({ id: '4', nameId: 'Ayam bakar dada', nameEn: 'Grilled chicken breast', state: 'grilled' }),
  ];
  const index = buildIndex(foods);

  it('matches typos via bounded Damerau-Levenshtein distance', () => {
    const res = searchFoods(index, 'temep gorng');
    expect(res.items[0]?.id).toBe('1');
  });

  it('matches Indonesian and English culinary synonyms', () => {
    const res = searchFoods(index, 'chicken');
    expect(res.items.some((x) => x.id === '4')).toBe(true);
  });

  it('filters by cooking state accurately', () => {
    const res = searchFoods(index, 'tempe', { state: 'raw' });
    expect(res.items.map((x) => x.id)).toEqual(['2']);
  });
});
