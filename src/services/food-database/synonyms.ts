/**
 * Indonesian ⇄ English search vocabulary. This only widens search ("ayam" also finds "chicken");
 * it carries no nutrition data.
 */
const PAIRS: readonly [string, string][] = [
  ['ayam', 'chicken'], ['bebek', 'duck'], ['sapi', 'beef'], ['daging sapi', 'beef'], ['kambing', 'lamb'], ['babi', 'pork'],
  ['ikan', 'fish'], ['udang', 'shrimp'], ['cumi', 'squid'], ['kepiting', 'crab'], ['kerang', 'clam'], ['telur', 'egg'],
  ['susu', 'milk'], ['keju', 'cheese'], ['mentega', 'butter'], ['yogurt', 'yogurt'], ['krim', 'cream'],
  ['nasi', 'rice'], ['beras', 'rice'], ['mie', 'noodle'], ['mi', 'noodle'], ['roti', 'bread'], ['tepung', 'flour'], ['jagung', 'corn'],
  ['gandum', 'wheat'], ['oat', 'oat'], ['singkong', 'cassava'], ['ubi', 'sweet potato'], ['kentang', 'potato'],
  ['tempe', 'tempeh'], ['tahu', 'tofu'], ['kacang tanah', 'peanut'], ['kacang hijau', 'mung bean'], ['kacang merah', 'kidney bean'],
  ['kacang kedelai', 'soybean'], ['kedelai', 'soybean'], ['kacang', 'bean'], ['almond', 'almond'], ['kemiri', 'candlenut'],
  ['bayam', 'spinach'], ['kangkung', 'water spinach'], ['wortel', 'carrot'], ['tomat', 'tomato'], ['bawang merah', 'onion'],
  ['bawang putih', 'garlic'], ['bawang', 'onion'], ['cabai', 'chili'], ['cabe', 'chili'], ['timun', 'cucumber'], ['mentimun', 'cucumber'],
  ['kol', 'cabbage'], ['kubis', 'cabbage'], ['sawi', 'mustard greens'], ['brokoli', 'broccoli'], ['terong', 'eggplant'],
  ['labu', 'pumpkin'], ['jamur', 'mushroom'], ['buncis', 'green bean'], ['kecambah', 'sprout'], ['tauge', 'sprout'],
  ['pisang', 'banana'], ['apel', 'apple'], ['jeruk', 'orange'], ['mangga', 'mango'], ['pepaya', 'papaya'], ['nanas', 'pineapple'],
  ['semangka', 'watermelon'], ['melon', 'melon'], ['anggur', 'grape'], ['alpukat', 'avocado'], ['jambu', 'guava'], ['durian', 'durian'],
  ['salak', 'snake fruit'], ['rambutan', 'rambutan'], ['stroberi', 'strawberry'], ['kelapa', 'coconut'], ['santan', 'coconut milk'],
  ['gula', 'sugar'], ['madu', 'honey'], ['garam', 'salt'], ['minyak', 'oil'], ['kecap', 'soy sauce'], ['cokelat', 'chocolate'],
  ['coklat', 'chocolate'], ['kopi', 'coffee'], ['teh', 'tea'], ['jus', 'juice'], ['sirup', 'syrup'], ['sirop', 'syrup'],
  ['krimer', 'creamer'], ['susu kental manis', 'condensed milk'], ['kental manis', 'condensed milk'], ['kakao', 'cocoa'],
  ['goreng', 'fried'], ['rebus', 'boiled'], ['kukus', 'steamed'], ['bakar', 'grilled'], ['panggang', 'roasted'], ['mentah', 'raw'],
  ['tumis', 'sauteed'], ['oseng', 'stir fry'], ['ungkep', 'braised'], ['presto', 'pressure cooked'], ['tepung', 'breaded'],
  ['kering', 'dried'], ['segar', 'fresh'], ['biskuit', 'biscuit'], ['kerupuk', 'cracker'], ['sosis', 'sausage'], ['bakso', 'meatball'],
  ['hati', 'liver'], ['usus', 'intestine'], ['dada', 'breast'], ['paha', 'thigh'], ['sayap', 'wing'],
  ['nasi goreng', 'fried rice'], ['mie goreng', 'fried noodle'], ['ayam goreng', 'fried chicken'], ['ikan goreng', 'fried fish'],
  ['es teh', 'iced tea'], ['es kopi', 'iced coffee'], ['latte', 'milk coffee'], ['bubur', 'porridge'], ['soto', 'soup'], ['sop', 'soup'],
  ['sambal', 'chili sauce'], ['mayones', 'mayonnaise'], ['margarin', 'margarine'], ['keju cheddar', 'cheddar cheese'],
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const MAP = new Map<string, Set<string>>();
function link(a: string, b: string) {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const set = MAP.get(x) ?? new Set<string>();
    set.add(y);
    MAP.set(x, set);
  }
}
for (const [id, en] of PAIRS) link(norm(id), norm(en));

/** Alternative words for one search word (never includes the word itself). */
export function synonymsFor(word: string): string[] {
  return [...(MAP.get(norm(word)) ?? [])];
}
