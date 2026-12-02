import type { AiFoodAnalysisResult, AiFoodCandidate, OcrPackageExtraction } from './types';
import { uid } from '../../utils/id';

export class AiClientError extends Error {
  constructor(
    public kind: 'unconfigured' | 'consent' | 'network' | 'http' | 'timeout' | 'invalid',
    message: string,
  ) {
    super(message);
    this.name = 'AiClientError';
  }
}

const SESSION_KEY_STORAGE = 'gizikalk.session.gemini_key';

export function getSessionGeminiKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setSessionGeminiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) sessionStorage.setItem(SESSION_KEY_STORAGE, clean);
    else sessionStorage.removeItem(SESSION_KEY_STORAGE);
  } catch { /* ignore */ }
}

export function resolveAiProxyUrl(customProxyUrl?: string): string | undefined {
  const fromPrefs = customProxyUrl?.trim();
  if (fromPrefs && /^https?:\/\/.+/.test(fromPrefs)) return fromPrefs.replace(/\/+$/, '');
  const fromEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_AI_PROXY_URL?.trim();
  if (fromEnv && /^https?:\/\/.+/.test(fromEnv)) return fromEnv.replace(/\/+$/, '');
  return undefined;
}

/**
 * Compresses & resizes an image file/blob client-side before sending to the AI proxy,
 * reducing mobile bandwidth and latency while keeping food/label details crisp.
 */
export async function compressImageForAi(
  source: Blob,
  maxDim = 1280,
  quality = 0.85,
): Promise<{ base64: string; mimeType: 'image/jpeg'; width: number; height: number; approxBytes: number }> {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new AiClientError('invalid', 'Canvas 2D tidak tersedia untuk memproses gambar.');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] ?? '';
  const approxBytes = Math.ceil((base64.length * 3) / 4);
  return { base64, mimeType: 'image/jpeg', width, height, approxBytes };
}

const FOOD_PROMPT = `Anda adalah sistem Computer Vision GiziKalk yang ahli mengenali makanan Indonesia, Asia, internasional, minuman, dan porsi makanan dari foto.
ATURAN KETAT (WAJIB DIPATUHI):
1. JANGAN PERNAH mengarang atau mengembalikan angka nutrisi (kalori, protein, karbo, lemak).
2. Pisahkan SETIAP item makanan/minuman di piring/mangkuk/gelas menjadi objek terpisah (contoh: piring berisi nasi putih, ayam goreng, tempe goreng, sambal, lalapan timun = 5 objek terpisah).
3. BEDAKAN metode pengolahan secara teliti:
   - tempe mentah != tempe kukus != tempe goreng != tempe orek
   - ayam rebus/kukus != ayam bakar != ayam goreng tradisional != ayam goreng tepung crispy
   - kopi hitam != es kopi susu gula aren != butterscotch/caramel latte
   - nasi putih != nasi goreng
4. Kalibrasi ukuran porsi menggunakan objek referensi di foto (piring makan standar ~24 cm, sendok makan ~15 cm, mangkuk bakso ~16 cm, gelas standar ~250 mL). Berikan estimatedG / estimatedMl beserta minG dan maxG yang realistis.
5. Identifikasi bahan tambahan tersembunyi yang mungkin ada (minyak goreng terserap, santan, mentega, gula, sirup, saus, mayones, keju).

Kembalikan HANYA JSON valid:
{
  "sceneSummary": "deskripsi singkat isi foto dan referensi ukuran yang terlihat",
  "items": [
    {
      "nameId": "nama makanan spesifik Bahasa Indonesia",
      "nameEn": "English name",
      "category": "indonesian|grains|vegetables|fruits|meat|seafood|eggs|dairy|legumes|fried|snacks|beverages|packaged|cooking|other",
      "cookingMethod": "raw|boiled|fried|grilled|steamed|baked|dried|prepared|packaged|beverage|unspecified",
      "estimatedG": 150,
      "minG": 120,
      "maxG": 180,
      "estimatedMl": null,
      "portionLabel": "mis. 1 porsi sedang (1 centong penuh)",
      "confidence": 0.9,
      "visibleIngredients": ["bahan terlihat"],
      "hiddenIngredients": ["minyak goreng terserap"],
      "uncertaintyNote": "penjelasan jujur ketidakpastian porsi atau bahan tersembunyi"
    }
  ]
}`;

const OCR_PROMPT = `Anda adalah asisten OCR kemasan produk GiziKalk.
Ekstrak teks informasi kemasan dan tabel Informasi Nilai Gizi dari foto secara akurat.
JANGAN mengarang nilai yang tidak terbaca di foto. Pertahankan angka & satuan persis (kkal, kJ, g, mg, µg, %AKG).
Kembalikan HANYA JSON valid:
{
  "productName": "nama produk atau null",
  "brand": "merek atau null",
  "variant": "varian/rasa atau null",
  "netQuantity": "mis. 250 mL atau 80 g atau null",
  "servingSize": "mis. 200 mL atau 30 g atau null",
  "servingsPerPackage": 1,
  "ingredientsText": "daftar komposisi atau null",
  "allergens": ["susu", "kacang"],
  "expiryDate": "tanggal kedaluwarsa atau null",
  "nutritionText": "salinan lengkap tabel informasi nilai gizi baris demi baris"
}`;

function validateFoodResult(raw: unknown, model?: string): AiFoodAnalysisResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(r.items) ? r.items : [];
  const items: AiFoodCandidate[] = rawItems
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      id: uid(),
      nameId: typeof x.nameId === 'string' && x.nameId.trim() ? x.nameId.trim() : 'Makanan tidak dikenal',
      nameEn: typeof x.nameEn === 'string' && x.nameEn.trim() ? x.nameEn.trim() : undefined,
      category: typeof x.category === 'string' ? x.category : 'other',
      cookingMethod: (typeof x.cookingMethod === 'string' ? x.cookingMethod : 'unspecified') as AiFoodCandidate['cookingMethod'],
      estimatedG: typeof x.estimatedG === 'number' && Number.isFinite(x.estimatedG) && x.estimatedG > 0 ? Math.round(x.estimatedG) : undefined,
      minG: typeof x.minG === 'number' && Number.isFinite(x.minG) && x.minG > 0 ? Math.round(x.minG) : undefined,
      maxG: typeof x.maxG === 'number' && Number.isFinite(x.maxG) && x.maxG > 0 ? Math.round(x.maxG) : undefined,
      estimatedMl: typeof x.estimatedMl === 'number' && Number.isFinite(x.estimatedMl) && x.estimatedMl > 0 ? Math.round(x.estimatedMl) : undefined,
      portionLabel: typeof x.portionLabel === 'string' ? x.portionLabel : undefined,
      confidence: typeof x.confidence === 'number' && Number.isFinite(x.confidence) ? Math.max(0, Math.min(1, x.confidence)) : 0.6,
      visibleIngredients: Array.isArray(x.visibleIngredients) ? x.visibleIngredients.filter((s): s is string => typeof s === 'string') : [],
      hiddenIngredients: Array.isArray(x.hiddenIngredients) ? x.hiddenIngredients.filter((s): s is string => typeof s === 'string') : [],
      uncertaintyNote: typeof x.uncertaintyNote === 'string' ? x.uncertaintyNote : undefined,
    }));

  return {
    engine: 'cloud-vision',
    sceneSummary: typeof r.sceneSummary === 'string' ? r.sceneSummary : 'Hasil analisis foto makanan (Cloud Vision AI)',
    model,
    items,
  };
}

async function callDirectGemini(params: {
  apiKey: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
  signal: AbortSignal;
}): Promise<{ model: string; data: unknown }> {
  const model = 'gemini-2.5-flash';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: params.prompt }, { inline_data: { mime_type: params.mimeType, data: params.imageBase64 } }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AiClientError('http', `Gemini API membalas status ${res.status}. ${errText.slice(0, 120)}`);
  }
  const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new AiClientError('invalid', 'Respons Gemini Vision kosong.');
  return { model, data: JSON.parse(text) as unknown };
}

export async function analyzeFoodPhoto(params: {
  proxyUrl: string | undefined;
  sessionApiKey?: string;
  consentGiven: boolean;
  imageBase64: string;
  mimeType: string;
  referenceHint?: string;
  signal?: AbortSignal;
}): Promise<AiFoodAnalysisResult> {
  const sessionKey = params.sessionApiKey?.trim() || getSessionGeminiKey();
  if (!params.proxyUrl && !sessionKey) {
    throw new AiClientError('unconfigured', 'Cloud Vision AI belum terhubung. Gunakan Deteksi Instan On-Device atau masukkan Proxy URL / Kunci Gemini sesi.');
  }
  if (!params.consentGiven) {
    throw new AiClientError('consent', 'Persetujuan diperlukan sebelum mengirim foto ke layanan Cloud Vision AI.');
  }

  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 30_000);
  const onAbort = () => ctrl.abort();
  params.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (params.proxyUrl) {
      const res = await fetch(params.proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          mode: 'food',
          imageBase64: params.imageBase64,
          mimeType: params.mimeType,
          referenceHint: params.referenceHint,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; model?: string; data?: unknown };
      if (!res.ok || !body.ok) {
        throw new AiClientError('http', body.error ?? `Server AI membalas status ${res.status}.`);
      }
      return validateFoodResult(body.data, body.model);
    }

    const hint = params.referenceHint?.trim() ? `\nReferensi ukuran pengguna: ${params.referenceHint.trim().slice(0, 200)}` : '';
    const direct = await callDirectGemini({
      apiKey: sessionKey,
      prompt: FOOD_PROMPT + hint,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      signal: ctrl.signal,
    });
    return validateFoodResult(direct.data, direct.model);
  } catch (e) {
    if (e instanceof AiClientError) throw e;
    if (timedOut) throw new AiClientError('timeout', 'Analisis Cloud AI melebihi batas waktu. Coba lagi.');
    if (params.signal?.aborted) throw e;
    throw new AiClientError('network', 'Tidak dapat menghubungi layanan Cloud AI. Periksa koneksi internet Anda.');
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', onAbort);
  }
}

export async function analyzePackageOcr(params: {
  proxyUrl: string | undefined;
  sessionApiKey?: string;
  consentGiven: boolean;
  imageBase64: string;
  mimeType: string;
  signal?: AbortSignal;
}): Promise<OcrPackageExtraction> {
  const sessionKey = params.sessionApiKey?.trim() || getSessionGeminiKey();
  if (!params.proxyUrl && !sessionKey) {
    throw new AiClientError('unconfigured', 'Layanan OCR Cloud belum dikonfigurasi. Tempel teks label gizi secara manual atau aktifkan Proxy/Kunci Sesi.');
  }
  if (!params.consentGiven) {
    throw new AiClientError('consent', 'Persetujuan diperlukan sebelum mengirim foto kemasan ke layanan OCR.');
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    if (params.proxyUrl) {
      const res = await fetch(params.proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({ mode: 'ocr', imageBase64: params.imageBase64, mimeType: params.mimeType }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; data?: OcrPackageExtraction };
      if (!res.ok || !body.ok || !body.data) {
        throw new AiClientError('http', body.error ?? `Server OCR membalas status ${res.status}.`);
      }
      return body.data;
    }

    const direct = await callDirectGemini({
      apiKey: sessionKey,
      prompt: OCR_PROMPT,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      signal: ctrl.signal,
    });
    return direct.data as OcrPackageExtraction;
  } catch (e) {
    if (e instanceof AiClientError) throw e;
    throw new AiClientError('network', 'Gagal menghubungi layanan OCR.');
  } finally {
    clearTimeout(timer);
  }
}
