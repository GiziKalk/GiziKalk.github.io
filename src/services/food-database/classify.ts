import type { CategoryId, FoodRecord, ProcessingState } from '../../types/nutrition';

export function detectState(name: string): ProcessingState {
  const n = name.toLowerCase();
  if (/\b(goreng|fried|deep[- ]fat|pan[- ]fried|stir[- ]fried)\b/.test(n)) return 'fried';
  if (/\b(rebus|direbus|boiled|simmered|poached)\b/.test(n)) return 'boiled';
  if (/\b(kukus|dikukus|steamed|tim)\b/.test(n)) return 'steamed';
  if (/\b(bakar|dibakar|panggang|grilled|broiled|barbecued?|charbroiled)\b/.test(n)) return 'grilled';
  if (/\b(roasted|baked|oven)\b/.test(n)) return 'baked';
  if (/\b(dried|dehydrated|kering|dendeng)\b/.test(n)) return 'dried';
  if (/\b(raw|mentah|segar|fresh)\b/.test(n)) return 'raw';
  if (/\b(cooked|masak|matang)\b/.test(n)) return 'prepared';
  return 'unspecified';
}

/** Order matters: eggs and dairy come before meat so "Telur ayam" and "Susu sapi" are not read as meat. */
const RULES: readonly [RegExp, CategoryId][] = [
  [/serealia|biji-bijian|cereal grain|pasta|breakfast cereal|baked product|\bberas\b|\bnasi\b|\bmie\b|\bmi\b|\broti\b|\bbubur\b|\bterigu\b|tepung|umbi|tuber|\brice\b|\bbread\b|\bnoodles?\b/, 'grains'],
  [/kacang|legume|nut and seed|polong|kedelai|soy|\btempe\b|\btempeh\b|\btahu\b|\btofu\b|\bbeans?\b|\bpeanuts?\b/, 'legumes'],
  [/sayur|vegetable|jamur|mushroom/, 'vegetables'],
  [/buah|fruit/, 'fruits'],
  [/ikan|kerang|udang|seafood|shellfish|finfish|crustacean|moluska|cumi/, 'seafood'],
  [/\btelur\b|\begg\b/, 'eggs'],
  [/susu|dairy|milk|keju|cheese|yogurt|yoghurt/, 'dairy'],
  [/daging|unggas|poultry|beef|pork|lamb|veal|\bgame\b|sausage|luncheon|jeroan|offal|\bayam\b|\bbebek\b|\bsapi\b|\bchicken\b/, 'meat'],
  [/minuman|beverage|juice|\bjus\b|\bteh\b|\bkopi\b/, 'beverages'],
  [/minyak|fats and oils|bumbu|spice|herb|\bgula\b|sweets|sugar|saus|sauce|\bsoup|\bsop\b|kecap|condiment|gravies/, 'cooking'],
  [/makanan jadi|jajanan|\bkue\b|snack|fast food|restaurant|meals|entree|makanan olahan|\bkerupuk\b|\bbiskuit\b/, 'snacks'],
];

export function mapCategory(group: string | undefined, name: string): CategoryId {
  const g = (group ?? '').toLowerCase();
  const n = name.toLowerCase().trim();
  if (g.includes('dairy and egg')) return /\begg\b|telur/.test(n) ? 'eggs' : 'dairy';
  for (const [re, id] of RULES) if (g && re.test(g)) return id;
  // Without a usable group, trust the head noun: names put it first ("Susu sapi", "Telur ayam", "Milk, whole").
  const firstWord = n.split(/[\s,(]+/)[0] ?? '';
  const firstSegment = n.split(/[,(]/)[0] ?? '';
  for (const text of [firstWord, firstSegment, n]) {
    for (const [re, id] of RULES) if (text && re.test(text)) return id;
  }
  return 'other';
}

const INDONESIAN_RE =
  /\b(rendang|gado-?gado|soto|nasi goreng|pecel|opor|sate|satay|bakso|lontong|ketupat|gudeg|rawon|pepes|lemper|onde-?onde|klepon|dadar|sambal|gulai|semur|lodeh|sayur asem|tempe|tempeh|tahu|kerupuk|krupuk|bubur|capcay|cap cai|mie goreng|mi goreng|ayam goreng|bakwan|perkedel|batagor|siomay|martabak|serabi|cendol|es teler|kolak|dodol|wajik|getuk|nagasari|risoles|pastel|kue)\b/i;

export interface CategoryChip {
  id: string;
  label: string;
  test: (f: FoodRecord) => boolean;
}

/** "Views" over the data: group chips use the record category; a few use name, state or source. */
export const CATEGORY_CHIPS: readonly CategoryChip[] = [
  { id: 'grains', label: 'Nasi dan serealia', test: (f) => f.category === 'grains' },
  { id: 'vegetables', label: 'Sayuran', test: (f) => f.category === 'vegetables' },
  { id: 'fruits', label: 'Buah', test: (f) => f.category === 'fruits' },
  { id: 'meat', label: 'Daging', test: (f) => f.category === 'meat' },
  { id: 'seafood', label: 'Ikan dan seafood', test: (f) => f.category === 'seafood' },
  { id: 'eggs', label: 'Telur', test: (f) => f.category === 'eggs' },
  { id: 'dairy', label: 'Susu dan olahan', test: (f) => f.category === 'dairy' },
  { id: 'legumes', label: 'Kacang-kacangan', test: (f) => f.category === 'legumes' },
  { id: 'indonesian', label: 'Makanan khas Indonesia', test: (f) => f.category === 'indonesian' || INDONESIAN_RE.test(f.nameId) },
  { id: 'fried', label: 'Gorengan', test: (f) => f.state === 'fried' || f.category === 'fried' },
  { id: 'snacks', label: 'Camilan', test: (f) => f.category === 'snacks' },
  { id: 'beverages', label: 'Minuman', test: (f) => f.category === 'beverages' || f.state === 'beverage' },
  { id: 'packaged', label: 'Produk kemasan', test: (f) => f.quality === 'packaged' || f.category === 'packaged' },
  { id: 'cooking', label: 'Bahan masak', test: (f) => f.category === 'cooking' },
];

export const STATE_LABEL: Record<ProcessingState, string> = {
  raw: 'Mentah', boiled: 'Direbus', fried: 'Digoreng', grilled: 'Dibakar', steamed: 'Dikukus', baked: 'Dipanggang/oven',
  dried: 'Dikeringkan', prepared: 'Sudah dimasak', packaged: 'Kemasan', beverage: 'Minuman', unspecified: 'Tidak dinyatakan',
};
