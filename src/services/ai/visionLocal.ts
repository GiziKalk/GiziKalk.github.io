import { uid } from '../../utils/id';
import type { AiFoodAnalysisResult, AiFoodCandidate } from './types';

interface MobilenetModel {
  classify(img: HTMLImageElement | HTMLCanvasElement, topk?: number): Promise<{ className: string; probability: number }[]>;
}

let cachedModel: MobilenetModel | null = null;
let loadingPromise: Promise<MobilenetModel> | null = null;

async function getMobileNet(): Promise<MobilenetModel> {
  if (cachedModel) return cachedModel;
  if (!loadingPromise) {
    loadingPromise = (async () => {
      const tf = await import('@tensorflow/tfjs');
      await tf.ready();
      const mobilenet = await import('@tensorflow-models/mobilenet');
      const model = await mobilenet.load({ version: 2, alpha: 1.0 });
      cachedModel = model;
      return model;
    })();
  }
  return loadingPromise;
}

/** Food-related ImageNet classes → the words used to SEARCH the database. No nutrition, portion or cooking method is implied. */
const IMAGENET_FOOD: readonly { re: RegExp; nameId: string; nameEn: string; category: string }[] = [
  { re: /banana/, nameId: 'Pisang', nameEn: 'banana', category: 'fruits' },
  { re: /\borange\b/, nameId: 'Jeruk', nameEn: 'orange', category: 'fruits' },
  { re: /lemon/, nameId: 'Lemon', nameEn: 'lemon', category: 'fruits' },
  { re: /pineapple|ananas/, nameId: 'Nanas', nameEn: 'pineapple', category: 'fruits' },
  { re: /jackfruit/, nameId: 'Nangka', nameEn: 'jackfruit', category: 'fruits' },
  { re: /strawberr/, nameId: 'Stroberi', nameEn: 'strawberry', category: 'fruits' },
  { re: /granny smith/, nameId: 'Apel', nameEn: 'apple', category: 'fruits' },
  { re: /pomegranate/, nameId: 'Delima', nameEn: 'pomegranate', category: 'fruits' },
  { re: /cucumber/, nameId: 'Mentimun', nameEn: 'cucumber', category: 'vegetables' },
  { re: /broccoli/, nameId: 'Brokoli', nameEn: 'broccoli', category: 'vegetables' },
  { re: /cauliflower/, nameId: 'Kembang kol', nameEn: 'cauliflower', category: 'vegetables' },
  { re: /head cabbage/, nameId: 'Kubis', nameEn: 'cabbage', category: 'vegetables' },
  { re: /mushroom/, nameId: 'Jamur', nameEn: 'mushroom', category: 'vegetables' },
  { re: /bell pepper/, nameId: 'Paprika', nameEn: 'bell pepper', category: 'vegetables' },
  { re: /zucchini/, nameId: 'Zukini', nameEn: 'zucchini', category: 'vegetables' },
  { re: /mashed potato/, nameId: 'Kentang', nameEn: 'potato', category: 'vegetables' },
  { re: /pizza/, nameId: 'Pizza', nameEn: 'pizza', category: 'snacks' },
  { re: /cheeseburger/, nameId: 'Burger', nameEn: 'hamburger', category: 'snacks' },
  { re: /hotdog|hot dog/, nameId: 'Hot dog', nameEn: 'hot dog', category: 'snacks' },
  { re: /burrito/, nameId: 'Burrito', nameEn: 'burrito', category: 'snacks' },
  { re: /french loaf|bagel|pretzel|\bdough\b/, nameId: 'Roti', nameEn: 'bread', category: 'grains' },
  { re: /carbonara/, nameId: 'Pasta', nameEn: 'pasta', category: 'grains' },
  { re: /ice cream|ice lolly/, nameId: 'Es krim', nameEn: 'ice cream', category: 'snacks' },
  { re: /espresso/, nameId: 'Kopi', nameEn: 'coffee', category: 'beverages' },
];

export const MIN_LOCAL_PROBABILITY = 0.1;

/**
 * Turns the model's own top predictions into search candidates. The confidence is the model's real probability for
 * that class (never scaled or boosted), and the result carries no portion, cooking method or hidden-ingredient guess.
 * ImageNet has no Indonesian dishes, so most local food photos legitimately return no candidate.
 */
export function mapPredictionsToCandidates(predictions: { className: string; probability: number }[]): AiFoodCandidate[] {
  const out: AiFoodCandidate[] = [];
  const seen = new Set<string>();
  for (const p of predictions) {
    if (!(p.probability >= MIN_LOCAL_PROBABILITY)) continue;
    const hit = IMAGENET_FOOD.find((x) => x.re.test(p.className.toLowerCase()));
    if (!hit || seen.has(hit.nameEn)) continue;
    seen.add(hit.nameEn);
    out.push({
      id: uid(),
      nameId: hit.nameId,
      nameEn: hit.nameEn,
      category: hit.category,
      cookingMethod: 'unspecified',
      confidence: Math.round(p.probability * 100) / 100,
      visibleIngredients: [],
      hiddenIngredients: [],
      uncertaintyNote: `Tebakan model umum ImageNet: “${p.className}” (${Math.round(p.probability * 100)}%). Model ini tidak dilatih untuk masakan Indonesia dan tidak bisa mengukur porsi atau tahu cara memasaknya. Periksa nama, cara olah, dan berat.`,
    });
    if (out.length >= 3) break;
  }
  return out;
}

export async function analyzePhotoOnDevice(blob: Blob): Promise<AiFoodAnalysisResult> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas tidak tersedia untuk analisis lokal.');
  }
  ctx.drawImage(bitmap, 0, 0, 224, 224);
  bitmap.close();

  const model = await getMobileNet();
  const predictions = await model.classify(canvas, 5);
  const items = mapPredictionsToCandidates(predictions);
  const top = predictions.slice(0, 3).map((p) => `${p.className} (${Math.round(p.probability * 100)}%)`).join(', ');
  return {
    engine: 'on-device-cv',
    model: 'MobileNetV2 ImageNet (berjalan di perangkat)',
    rawLabels: predictions,
    sceneSummary: items.length
      ? `Tebakan model umum di perangkat: ${top}. Pilih yang benar dan konfirmasi berat.`
      : `Model umum di perangkat tidak mengenali makanan di foto ini (label teratas: ${top}). Cari manual, atau pakai Cloud Vision untuk masakan campuran.`,
    items,
  };
}
