/**
 * GiziKalk AI Proxy (Cloudflare Worker)
 *
 * Security guarantees:
 * - API keys (GEMINI_API_KEY) live ONLY in Cloudflare Worker Secrets, never in frontend bundles.
 * - Enforces CORS origin allowlist, payload size limit, MIME allowlist, timeout, and per-IP rate limiting.
 * - AI is instructed NEVER to invent nutrition numbers for food photos: it only identifies foods,
 *   cooking methods, portion ranges, and hidden ingredients, or extracts raw label text for OCR.
 */

export interface Env {
  GEMINI_API_KEY: string;
  ALLOWED_ORIGIN?: string;
  GEMINI_MODEL?: string;
  MAX_IMAGE_BYTES?: string;
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 20;
const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQ) return false;
  entry.count += 1;
  return true;
}

function corsHeaders(origin: string | null, allowed: string): Record<string, string> {
  const allow = allowed === '*' || origin === allowed ? (origin ?? allowed) : allowed;
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const FOOD_PROMPT = `Anda adalah asisten computer vision GiziKalk untuk mengenali makanan dan minuman dari foto.
ATURAN KETAT:
1. JANGAN PERNAH mengarang atau mengembalikan angka nutrisi (kalori, protein, karbo, lemak, dll).
2. Pisahkan setiap item makanan/minuman yang terlihat di piring/meja menjadi objek terpisah.
3. Bedakan metode pengolahan (mis. tempe mentah vs tempe goreng vs tempe orek; ayam rebus vs ayam bakar vs ayam goreng tepung; nasi putih vs nasi goreng).
4. Berikan estimasi berat (gram) atau volume (mL) sebagai rentang (estimatedG, minG, maxG) atau estimatedMl, dan jelaskan ketidakpastiannya secara jujur.
5. Identifikasi kemungkinan bahan tambahan tersembunyi (minyak goreng, santan, gula, mentega, saus, mayones, sirup, krimer) sebagai pertanyaan konfirmasi untuk pengguna.

Kembalikan HANYA JSON valid dengan format:
{
  "sceneSummary": "ringkasan singkat foto",
  "items": [
    {
      "nameId": "nama makanan dalam Bahasa Indonesia",
      "nameEn": "English name",
      "category": "indonesian|grains|vegetables|fruits|meat|seafood|eggs|dairy|legumes|fried|snacks|beverages|packaged|other",
      "cookingMethod": "raw|boiled|fried|grilled|steamed|baked|dried|prepared|packaged|beverage|unspecified",
      "estimatedG": 150,
      "minG": 120,
      "maxG": 180,
      "estimatedMl": null,
      "portionLabel": "1 porsi sedang / 1 potong",
      "confidence": 0.85,
      "visibleIngredients": ["bahan terlihat"],
      "hiddenIngredients": ["minyak goreng terserap", "santan"],
      "uncertaintyNote": "alasan ketidakpastian porsi/metode"
    }
  ]
}`;

const OCR_PROMPT = `Anda adalah asisten OCR kemasan produk GiziKalk.
Ekstrak teks informasi kemasan dan tabel Informasi Nilai Gizi dari foto dengan akurat.
JANGAN mengarang nilai yang tidak terbaca di foto. Pertahankan satuan asli (kkal, kJ, g, mg, mcg/µg, %AKG).

Kembalikan HANYA JSON valid dengan format:
{
  "productName": "nama produk atau null",
  "brand": "merek atau null",
  "variant": "varian/rasa atau null",
  "netQuantity": "mis. 250 mL atau 80 g atau null",
  "servingSize": "mis. 200 mL atau 30 g atau null",
  "servingsPerPackage": 1,
  "ingredientsText": "daftar komposisi atau null",
  "allergens": ["susu", "kacang"],
  "expiryDate": "tanggal kedaluwarsa jika terbaca atau null",
  "nutritionText": "salinan teks lengkap tabel informasi nilai gizi baris demi baris"
}`;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const allowedOrigin = env.ALLOWED_ORIGIN ?? 'https://gizikalk.github.io';
    const origin = req.headers.get('Origin');
    const headers = { ...corsHeaders(origin, allowedOrigin), 'Content-Type': 'application/json' };

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, configured: !!env.GEMINI_API_KEY, service: 'gizikalk-ai-proxy' }), { status: 200, headers });
    }

    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
    }

    // CORS only guides browsers. Also refuse other origins here so the key quota cannot be spent from other sites.
    if (allowedOrigin !== '*' && origin !== allowedOrigin) {
      return new Response(JSON.stringify({ error: 'Origin tidak diizinkan.' }), { status: 403, headers });
    }

    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: 'AI backend secret GEMINI_API_KEY belum dikonfigurasi.' }), { status: 503, headers });
    }

    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({ error: 'Terlalu banyak permintaan. Coba lagi dalam 1 menit.' }), { status: 429, headers });
    }

    let body: { mode?: string; imageBase64?: string; mimeType?: string; referenceHint?: string };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return new Response(JSON.stringify({ error: 'Payload JSON tidak valid.' }), { status: 400, headers });
    }

    const mode = body.mode === 'ocr' ? 'ocr' : body.mode === 'food' ? 'food' : null;
    if (!mode || typeof body.imageBase64 !== 'string' || !body.imageBase64) {
      return new Response(JSON.stringify({ error: 'Field mode (food|ocr) dan imageBase64 wajib diisi.' }), { status: 400, headers });
    }

    const mimeType = body.mimeType === 'image/png' || body.mimeType === 'image/webp' ? body.mimeType : 'image/jpeg';
    const maxBytes = Number(env.MAX_IMAGE_BYTES ?? 4_194_304);
    const approxBytes = Math.ceil((body.imageBase64.length * 3) / 4);
    if (approxBytes > maxBytes) {
      return new Response(JSON.stringify({ error: 'Ukuran gambar melebihi batas maksimal 4 MB.' }), { status: 413, headers });
    }

    const model = env.GEMINI_MODEL ?? 'gemini-2.5-flash';
    const hint = typeof body.referenceHint === 'string' && body.referenceHint.trim()
      ? `\nPetunjuk referensi ukuran/konteks dari pengguna: ${body.referenceHint.trim().slice(0, 200)}`
      : '';
    const prompt = (mode === 'ocr' ? OCR_PROMPT : FOOD_PROMPT) + hint;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          signal: ctrl.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: body.imageBase64 } }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
          }),
        },
      );
      if (!upstream.ok) {
        return new Response(JSON.stringify({ error: `Penyedia AI membalas status ${upstream.status}.` }), { status: 502, headers });
      }
      const data = (await upstream.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return new Response(JSON.stringify({ error: 'Respons AI kosong.' }), { status: 502, headers });
      }
      const parsed = JSON.parse(text) as unknown;
      return new Response(JSON.stringify({ ok: true, mode, model, data: parsed }), { status: 200, headers });
    } catch (e) {
      const msg = e instanceof Error && e.name === 'AbortError' ? 'Permintaan AI timeout.' : 'Gagal menghubungi penyedia AI.';
      return new Response(JSON.stringify({ error: msg }), { status: 504, headers });
    } finally {
      clearTimeout(timer);
    }
  },
};
