import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, CheckCircle2, Cpu, FileText, Flashlight, ImageUp, KeyRound, Layers, NotebookPen,
  Plus, RefreshCw, ScanBarcode, Settings as SettingsIcon, Sparkles, SwitchCamera, Trash2, Upload,
} from 'lucide-react';
import type { FoodRecord, ProcessingState } from '../types/nutrition';
import type { AiMatchedItem, ParsedNutritionLabel } from '../services/ai/types';
import {
  analyzeFoodPhoto, analyzePackageOcr, compressImageForAi,
  getSessionGeminiKey, resolveAiProxyUrl, setSessionGeminiKey,
} from '../services/ai/client';
import { analyzePhotoOnDevice } from '../services/ai/visionLocal';
import { matchCandidateToDatabase } from '../services/ai/matcher';
import { parseNutritionLabelText } from '../services/ai/ocr';
import { computeIngredient } from '../services/nutrition/engine';
import { NUTRIENT_BY_KEY } from '../services/nutrition/nutrients';
import { diaryCol, saveCustomFood } from '../services/storage/db';
import { prefsStore } from '../services/storage/prefs';
import { entryFromFood } from '../services/entries';
import { allMeals } from '../services/meals';
import { useFoodIndex, useFoods, usePrefs } from '../hooks/store';
import { href } from '../hooks/route';
import { openProduct } from '../hooks/ui';
import { dateKey, timeNow } from '../utils/date';
import { fmtNum } from '../utils/format';
import { uid } from '../utils/id';
import { FoodPicker } from '../components/food/FoodPicker';
import { QualityBadge, StateBadge } from '../components/nutrition/badges';
import { Dialog } from '../components/ui/Dialog';
import { Field, Notice, Seg } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

type Mode = 'food' | 'ocr';
type CamStage = 'idle' | 'starting' | 'live' | 'captured' | 'error';

const COOKING_STATES: { value: ProcessingState; label: string }[] = [
  { value: 'fried', label: 'Digoreng' },
  { value: 'boiled', label: 'Direbus' },
  { value: 'steamed', label: 'Dikukus' },
  { value: 'grilled', label: 'Dibakar / Panggang' },
  { value: 'baked', label: 'Dipanggang oven' },
  { value: 'raw', label: 'Mentah / Segar' },
  { value: 'prepared', label: 'Olahan / Campuran' },
  { value: 'beverage', label: 'Minuman' },
  { value: 'packaged', label: 'Kemasan' },
];

const QUICK_ADD_IDS = [
  'core:nasi-putih',
  'core:ayam-goreng',
  'core:tempe-goreng',
  'core:tahu-goreng',
  'core:telur-dadar',
  'core:sambal-terasi',
  'core:lalapan-timun',
  'core:es-teh-manis',
  'core:es-kopi-susu',
];

export default function AiScanner() {
  const prefs = usePrefs();
  const foods = useFoods();
  const foodIndex = useFoodIndex();
  const proxyUrl = resolveAiProxyUrl(prefs.aiConfig?.proxyUrl);
  const [sessionKey, setSessionKey] = useState(() => getSessionGeminiKey());
  const cloudConfigured = !!(proxyUrl || sessionKey);
  const consentGiven = !!prefs.aiConfig?.consentGiven;

  const [mode, setMode] = useState<Mode>('food');
  const [camStage, setCamStage] = useState<CamStage>('idle');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compressed, setCompressed] = useState<{ base64: string; mimeType: string; width: number; height: number; approxBytes: number } | null>(null);
  const [referenceHint, setReferenceHint] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');
  const [error, setError] = useState('');
  const [sceneSummary, setSceneSummary] = useState('');
  const [usedEngine, setUsedEngine] = useState<'cloud-vision' | 'on-device-cv' | null>(null);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [keyInput, setKeyInput] = useState('');

  // Multi-food confirmation state
  const [matchedItems, setMatchedItems] = useState<AiMatchedItem[]>([]);
  const [pickingForIdx, setPickingForIdx] = useState<number | 'add' | null>(null);
  const [meal, setMeal] = useState('lunch');

  // OCR state
  const [ocrRawText, setOcrRawText] = useState('');
  const [ocrProductName, setOcrProductName] = useState('');
  const [ocrBrand, setOcrBrand] = useState('');
  const parsedOcr: ParsedNutritionLabel | null = useMemo(
    () => (ocrRawText.trim() ? parseNutritionLabelText(ocrRawText) : null),
    [ocrRawText],
  );

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const aliveRef = useRef(true);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  async function startCamera(targetFacing: 'environment' | 'user' = facing) {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStage('error');
      setError('Peramban tidak mendukung akses kamera langsung. Gunakan pilih/unggah foto dari galeri.');
      return;
    }
    setCamStage('starting');
    setError('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      if (!aliveRef.current) { s.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchSupported(!!caps.torch);
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
      setCamStage('live');
    } catch (e) {
      stopCamera();
      setCamStage('error');
      setError(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
        ? 'Izin kamera ditolak. Aktifkan izin kamera atau pilih foto dari galeri.'
        : 'Kamera gagal dibuka. Pastikan tidak dipakai aplikasi lain.');
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast('Lampu kilat tidak didukung pada kamera ini.', 'error');
    }
  }

  async function captureFrame() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    stopCamera();
    if (blob) await prepareImageBlob(blob, true);
  }

  async function prepareImageBlob(blob: Blob, autoDetect = true) {
    setError('');
    setRawBlob(blob);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(blob));
    setCamStage('captured');
    try {
      const c = await compressImageForAi(blob, 1280, 0.85);
      setCompressed(c);
      if (autoDetect && mode === 'food') {
        if (cloudConfigured && consentGiven) {
          await runCloudAnalysis(c);
        } else {
          await runLocalAnalysis(blob);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memproses gambar.');
    }
  }

  async function runLocalAnalysis(blob: Blob | null = rawBlob) {
    if (!blob) return;
    setError('');
    setAnalyzing(true);
    setAnalyzeStatus('Memuat model Computer Vision di perangkat & menganalisis warna/objek…');
    try {
      const res = await analyzePhotoOnDevice(blob);
      setUsedEngine(res.engine);
      setSceneSummary(res.sceneSummary);
      setMatchedItems(res.items.map((c) => matchCandidateToDatabase(c, foodIndex)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Deteksi lokal gagal.');
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus('');
    }
  }

  async function runCloudAnalysis(comp = compressed) {
    if (!comp) return;
    setError('');
    setAnalyzing(true);
    setAnalyzeStatus(mode === 'food' ? 'Mengirim ke Cloud Vision AI untuk identifikasi detail & multi-item…' : 'Mengekstrak teks label nutrisi…');
    try {
      if (mode === 'food') {
        const res = await analyzeFoodPhoto({
          proxyUrl,
          sessionApiKey: sessionKey,
          consentGiven,
          imageBase64: comp.base64,
          mimeType: comp.mimeType,
          referenceHint,
        });
        setUsedEngine(res.engine);
        setSceneSummary(res.sceneSummary);
        setMatchedItems(res.items.map((c) => matchCandidateToDatabase(c, foodIndex)));
      } else {
        const res = await analyzePackageOcr({
          proxyUrl,
          sessionApiKey: sessionKey,
          consentGiven,
          imageBase64: comp.base64,
          mimeType: comp.mimeType,
        });
        if (res.productName) setOcrProductName(res.productName);
        if (res.brand) setOcrBrand(res.brand);
        setOcrRawText(res.nutritionText || '');
        toast('Teks label berhasil diekstrak. Periksa dan konfirmasi angka di bawah.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analisis Cloud gagal.');
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus('');
    }
  }

  function resetCapture() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setRawBlob(null);
    setCompressed(null);
    setMatchedItems([]);
    setSceneSummary('');
    setUsedEngine(null);
    setError('');
    setCamStage('idle');
  }

  function appendFoodToPlate(food: FoodRecord) {
    const defaultG = food.servings?.[0]?.grams ?? food.servings?.[0]?.ml ?? 100;
    setMatchedItems((prev) => [
      ...prev,
      {
        candidate: {
          id: uid(),
          nameId: food.nameId,
          nameEn: food.nameEn,
          category: food.category,
          cookingMethod: food.state,
          estimatedG: defaultG,
          portionLabel: food.servings?.[0]?.label,
          confidence: 1,
          visibleIngredients: [],
          hiddenIngredients: [],
        },
        matches: [food],
        selectedFood: food,
        confirmedG: defaultG,
        confirmedUnit: food.basis === 'per100ml' ? 'ml' : 'g',
        hiddenOilG: 0,
        confirmed: true,
        needsConfirmation: [],
      },
    ]);
  }

  const computedLines = useMemo(() => {
    return matchedItems.map((item) => {
      if (!item.selectedFood) return { item, res: undefined, oilKcal: 0 };
      const res = computeIngredient(
        { id: item.candidate.id, food: item.selectedFood, qty: item.confirmedG, unit: item.confirmedUnit },
        { cupMl: prefs.cupMl },
      );
      const oilKcal = item.hiddenOilG > 0 ? (884 * item.hiddenOilG) / 100 : 0;
      return { item, res, oilKcal };
    });
  }, [matchedItems, prefs.cupMl]);

  const totalNutrition = useMemo(() => {
    let kcal = 0; let protein = 0; let carbs = 0; let fat = 0; let fiber = 0; let sugar = 0; let sodium = 0;
    let hasAny = false;
    for (const line of computedLines) {
      if (line.res?.ok) {
        hasAny = true;
        kcal += (line.res.nutrients.energyKcal ?? 0) + line.oilKcal;
        protein += line.res.nutrients.protein ?? 0;
        carbs += line.res.nutrients.carbs ?? 0;
        fat += (line.res.nutrients.fat ?? 0) + line.item.hiddenOilG;
        fiber += line.res.nutrients.fiber ?? 0;
        sugar += line.res.nutrients.sugar ?? 0;
        sodium += line.res.nutrients.sodium ?? 0;
      }
    }
    return hasAny ? { kcal, protein, carbs, fat, fiber, sugar, sodium } : null;
  }, [computedLines]);

  async function addAllToDiary() {
    const validLines = computedLines.filter((l) => l.item.selectedFood && l.res?.ok);
    if (validLines.length === 0) {
      toast('Pilih padanan basis data untuk minimal satu makanan terlebih dahulu.', 'error');
      return;
    }
    const today = dateKey();
    const now = timeNow();
    try {
      for (const line of validLines) {
        const food = line.item.selectedFood as FoodRecord;
        const built = entryFromFood(
          food,
          { qty: line.item.confirmedG, unit: line.item.confirmedUnit },
          prefs.cupMl,
          {
            date: today,
            time: now,
            meal,
            note: `AI Camera (${line.item.candidate.portionLabel ?? `${line.item.confirmedG} ${line.item.confirmedUnit}`})${line.item.hiddenOilG > 0 ? ` + ${line.item.hiddenOilG}g minyak` : ''}`,
          },
        );
        if ('entry' in built) {
          await diaryCol.put({ ...built.entry, id: uid(), createdAt: new Date().toISOString(), estimated: true });
        }
      }
      toast(`${validLines.length} item ditambahkan ke Catatan Harian.`);
      resetCapture();
    } catch (e) {
      toast(`Gagal menyimpan: ${e instanceof Error ? e.message : 'kesalahan penyimpanan'}`, 'error');
    }
  }

  async function saveOcrFood() {
    if (!parsedOcr || !ocrProductName.trim()) {
      toast('Isi nama produk terlebih dahulu.', 'error');
      return;
    }
    const food: FoodRecord = {
      id: `user:ocr-${uid()}`,
      nameId: ocrProductName.trim(),
      brand: ocrBrand.trim() || undefined,
      category: 'packaged',
      state: 'packaged',
      basis: parsedOcr.basis === 'per100ml' || parsedOcr.servingSizeUnit === 'ml' ? 'per100ml' : 'per100g',
      nutrients: Object.keys(parsedOcr.nutrientsPer100).length > 0 ? parsedOcr.nutrientsPer100 : parsedOcr.nutrientsRaw,
      source: { kind: 'USER', datasetId: 'custom', datasetName: 'OCR Label Kemasan (dikonfirmasi pengguna)' },
      quality: 'user',
      servings: parsedOcr.servingSizeAmount
        ? [{
            unit: 'serving',
            label: `1 sajian (${parsedOcr.servingSizeAmount} ${parsedOcr.servingSizeUnit ?? 'g'})`,
            ...(parsedOcr.servingSizeUnit === 'ml' ? { ml: parsedOcr.servingSizeAmount } : { grams: parsedOcr.servingSizeAmount }),
            origin: 'package',
          }]
        : undefined,
      dataNotes: ['Diekstrak dari label informasi nilai gizi dan dikonfirmasi pengguna.'],
      lastUpdated: new Date().toISOString(),
    };
    await saveCustomFood(food);
    toast('Produk hasil OCR disimpan ke basis data.');
  }

  const quickFoods = useMemo(() => QUICK_ADD_IDS.map((id) => foods.find((x) => x.id === id)).filter((x): x is FoodRecord => !!x), [foods]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>AI Food Camera &amp; Label OCR</h1>
          <p>Foto makanan atau minuman tanpa barcode. Hasilnya berupa <strong>tebakan</strong> yang harus Anda konfirmasi: nama, cara olah, dan berat. Angka gizi tidak pernah berasal dari AI, tetapi dihitung dari basis data.</p>
        </div>
        <div className="cluster">
          <Seg
            label="Mode pemindaian"
            value={mode}
            onChange={(m) => { setMode(m); setError(''); }}
            options={[
              { value: 'food', label: 'Foto Makanan' },
              { value: 'ocr', label: 'OCR Label Gizi' },
            ]}
          />
          <button type="button" className="btn" onClick={() => openProduct('pindai')}>
            <ScanBarcode size={16} /> Scan Barcode
          </button>
        </div>
      </header>

      {/* Engine Status Banner */}
      <div className="panel stack-s" style={{ padding: '12px 16px', marginBottom: 18 }}>
        <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="cluster small">
            {cloudConfigured ? (
              <span className="badge badge-verified"><Sparkles size={13} /> Cloud Vision AI (Gemini) Aktif</span>
            ) : (
              <span className="badge badge-plain" style={{ whiteSpace: 'normal', alignItems: 'flex-start' }}><Cpu size={13} style={{ flex: '0 0 auto', marginTop: 3 }} /> Model umum di perangkat (MobileNetV2), dimuat saat pertama dipakai</span>
            )}
            <span className="muted">
              {cloudConfigured
                ? (proxyUrl ? 'Terhubung ke Cloudflare Worker Proxy.' : 'Menggunakan Kunci Gemini sesi aktif (hapus otomatis saat tab ditutup).')
                : 'Model umum berjalan di perangkat (diunduh sekali dari Google, foto tidak dikirim). Model ini hanya mengenali sebagian makanan umum dan tidak mengenal banyak masakan Indonesia. Cloud Vision AI lebih luas tetapi mengirim foto ke Google.'}
            </span>
          </div>
          <div className="cluster">
            <button type="button" className="btn btn-small" onClick={() => setShowKeyBox((v) => !v)}>
              <KeyRound size={14} /> {sessionKey ? 'Ubah Kunci Sesi' : 'Pasang Kunci Gemini Sesi'}
            </button>
            <a className="btn btn-small btn-quiet" href={href('pengaturan')}><SettingsIcon size={14} /> URL Proxy</a>
          </div>
        </div>

        {showKeyBox && (
          <div className="panel stack-s" style={{ background: 'var(--ivory)', padding: 12 }}>
            <p className="tiny muted">
              Kunci API Gemini yang ditempel di sini <strong>hanya disimpan di memori sesi tab ini (<code>sessionStorage</code>)</strong> — tidak pernah disimpan ke repo, bundel, atau LocalStorage. Untuk publik/produksi, gunakan Cloudflare Worker di Pengaturan.
            </p>
            <div className="cluster">
              <input
                type="password"
                aria-label="Gemini API Key sementara"
                autoComplete="off"
                className="input"
                style={{ flex: '1 1 260px' }}
                placeholder="Tempel Gemini API Key sementara (AIza...)"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-small btn-primary"
                onClick={() => {
                  setSessionGeminiKey(keyInput);
                  setSessionKey(keyInput.trim());
                  setKeyInput('');
                  setShowKeyBox(false);
                  toast(keyInput.trim() ? 'Kunci Gemini sesi aktif.' : 'Kunci Gemini sesi dihapus.');
                }}
              >
                Aktifkan Sesi Ini
              </button>
              {sessionKey && (
                <button
                  type="button"
                  className="btn btn-small btn-danger"
                  onClick={() => {
                    setSessionGeminiKey('');
                    setSessionKey('');
                    setShowKeyBox(false);
                    toast('Kunci sesi dihapus.');
                  }}
                >
                  Hapus Kunci
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="two-col">
        {/* LEFT: Camera Viewfinder & Capture */}
        <section className="stack" aria-label="Kamera dan pratinjau">
          <div className="panel stack-s" style={{ padding: 14 }}>
            <div className="camera-stage">
              {camStage === 'idle' && !previewUrl && (
                <div className="camera-placeholder">
                  <Camera size={36} aria-hidden="true" />
                  <p className="strong">{mode === 'food' ? 'Jepret atau pilih foto makanan & minuman' : 'Foto tabel Informasi Nilai Gizi'}</p>
                  <p className="small muted">Setelah foto diambil, tebakan muncul lalu Anda konfirmasi. Gunakan cahaya terang dan sudut 45°.</p>
                  <div className="cluster" style={{ justifyContent: 'center', marginTop: 8 }}>
                    <button type="button" className="btn btn-primary" onClick={() => void startCamera()}>
                      <Camera size={16} /> Buka Kamera
                    </button>
                    <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                      <ImageUp size={16} /> Pilih dari Galeri
                    </button>
                  </div>
                </div>
              )}

              {camStage === 'starting' && (
                <div className="camera-placeholder"><p className="small muted">Menyalakan kamera…</p></div>
              )}

              <video
                ref={videoRef}
                muted
                playsInline
                style={{
                  width: '100%',
                  maxHeight: 380,
                  borderRadius: 10,
                  background: '#000',
                  objectFit: 'cover',
                  display: camStage === 'live' ? 'block' : 'none',
                }}
              />

              {camStage === 'live' && (
                <div className="camera-overlay" aria-hidden="true">
                  <div className="camera-reticle" />
                </div>
              )}

              {previewUrl && camStage === 'captured' && (
                <img
                  src={previewUrl}
                  alt="Pratinjau foto yang diambil"
                  style={{ width: '100%', maxHeight: 380, objectFit: 'contain', borderRadius: 10, background: '#111' }}
                />
              )}
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Ambil atau pilih foto makanan"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void prepareImageBlob(f, true);
                e.target.value = '';
              }}
            />

            {camStage === 'live' && (
              <div className="between" style={{ paddingTop: 6 }}>
                <div className="cluster">
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => {
                      const next = facing === 'environment' ? 'user' : 'environment';
                      setFacing(next);
                      void startCamera(next);
                    }}
                  >
                    <SwitchCamera size={15} /> Putar
                  </button>
                  {torchSupported && (
                    <button type="button" className="btn btn-small" aria-pressed={torchOn} onClick={() => void toggleTorch()}>
                      <Flashlight size={15} /> {torchOn ? 'Kilat On' : 'Kilat'}
                    </button>
                  )}
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void captureFrame()}>
                  <Camera size={16} /> Ambil &amp; Deteksi
                </button>
                <button type="button" className="btn btn-small" onClick={() => { stopCamera(); setCamStage('idle'); }}>
                  Batal
                </button>
              </div>
            )}

            {camStage === 'captured' && compressed && (
              <div className="stack-s">
                <div className="small muted">
                  Foto siap ({compressed.width}×{compressed.height} px · {Math.round(compressed.approxBytes / 1024)} KB).
                </div>

                {mode === 'food' && (
                  <Field label="Referensi ukuran (opsional, untuk Cloud AI)" htmlFor="ai-ref-hint" hint="mis. piring 24 cm, mangkuk bakso, atau sendok di samping piring">
                    <input
                      id="ai-ref-hint"
                      className="input"
                      value={referenceHint}
                      onChange={(e) => setReferenceHint(e.target.value)}
                      placeholder="mis. piring standar 24 cm, 1 gelas 250 mL"
                    />
                  </Field>
                )}

                {cloudConfigured && !consentGiven && (
                  <Notice kind="info">
                    <div className="stack-s">
                      <span><strong>Persetujuan Cloud Vision AI:</strong> Centang di bawah agar foto dapat dikirim lewat proxy Anda ke Gemini Vision AI (layanan Google). Hasilnya tetap tebakan yang perlu Anda konfirmasi. Catatan makan tidak pernah dikirim.</span>
                      <label className="cluster small" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={consentGiven}
                          onChange={(e) => prefsStore.update({ aiConfig: { ...prefs.aiConfig, consentGiven: e.target.checked } })}
                        />
                        <span>Saya setuju mengirim foto ke Cloud Vision AI</span>
                      </label>
                    </div>
                  </Notice>
                )}

                <div className="cluster">
                  {mode === 'food' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={analyzing}
                      onClick={() => void runLocalAnalysis()}
                    >
                      <Cpu size={16} /> {analyzing ? 'Mendeteksi…' : 'Tebak di perangkat'}
                    </button>
                  )}
                  {cloudConfigured && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={analyzing || !consentGiven}
                      onClick={() => void runCloudAnalysis()}
                    >
                      <Sparkles size={16} /> {analyzing ? 'Menganalisis…' : mode === 'food' ? 'Analisis Akurasi Tinggi (Cloud AI)' : 'Ekstrak Label OCR (Cloud AI)'}
                    </button>
                  )}
                  <button type="button" className="btn" onClick={resetCapture}>
                    <RefreshCw size={15} /> Foto Ulang
                  </button>
                </div>

                {analyzing && analyzeStatus && (
                  <p className="small muted" aria-live="polite">{analyzeStatus}</p>
                )}
              </div>
            )}

            {error && <Notice kind="err">{error}</Notice>}
          </div>
        </section>

        {/* RIGHT: Analysis Results / Confirmation / OCR Parser */}
        <section className="stack" aria-label="Hasil dan konfirmasi">
          {mode === 'food' ? (
            <div className="panel stack">
              <div className="between">
                <div>
                  <h2><Layers size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Hasil Deteksi &amp; Konfirmasi</h2>
                  <p className="small muted">
                    {usedEngine === 'cloud-vision' && <span className="badge badge-verified" style={{ marginRight: 6 }}>Cloud Vision AI</span>}
                    {usedEngine === 'on-device-cv' && <span className="badge badge-estimated" style={{ marginRight: 6 }}>Deteksi Lokal On-Device</span>}
                    {sceneSummary || 'Nilai gizi dihitung dari basis data GiziKalk setelah Anda mengonfirmasi makanan dan porsinya. Cek label kualitas tiap data: data bawaan berlabel Perkiraan.'}
                  </p>
                </div>
                <button type="button" className="btn btn-small" onClick={() => setPickingForIdx('add')}>
                  <Plus size={14} /> Tambah Bahan
                </button>
              </div>

              {quickFoods.length > 0 && (
                <div className="stack-s">
                  <span className="tiny muted">Tambah cepat makanan/minuman umum ke piring:</span>
                  <div className="chips">
                    {quickFoods.map((qf) => (
                      <button key={qf.id} type="button" className="chip" onClick={() => appendFoodToPlate(qf)}>
                        + {qf.nameId.split(' (')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedItems.length === 0 ? (
                <div className="empty">
                  <h3>Belum ada makanan di daftar</h3>
                  <p>Ambil atau unggah foto untuk mendapat tebakan, atau klik chip tambah cepat / tombol <strong>Tambah Bahan</strong> di atas.</p>
                </div>
              ) : (
                <div className="stack">
                  {computedLines.map(({ item, res, oilKcal }, idx) => (
                    <div key={item.candidate.id} className="panel stack-s" style={{ background: 'var(--ivory)', padding: 14 }}>
                      <div className="between" style={{ alignItems: 'flex-start' }}>
                        <div>
                          <div className="strong">{item.candidate.nameId}</div>
                          <div className="meta" style={{ marginTop: 4 }}>
                            <StateBadge state={item.candidate.cookingMethod} />
                            <span className="badge badge-plain">Keyakinan {Math.round(item.candidate.confidence * 100)}%</span>
                            {item.candidate.portionLabel && <span className="tiny muted">{item.candidate.portionLabel}</span>}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-quiet btn-icon btn-small"
                          aria-label={`Hapus ${item.candidate.nameId}`}
                          onClick={() => setMatchedItems((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      {/* 1-tap alternative database candidates */}
                      {item.matches.length > 1 && (
                        <div className="chips">
                          {item.matches.slice(0, 4).map((alt) => (
                            <button
                              key={alt.id}
                              type="button"
                              className="chip"
                              aria-pressed={item.selectedFood?.id === alt.id}
                              onClick={() => setMatchedItems((prev) => prev.map((x, i) => (i === idx ? { ...x, selectedFood: alt, confirmed: true } : x)))}
                            >
                              {alt.nameId.split(' (')[0]}
                            </button>
                          ))}
                        </div>
                      )}

                      {item.needsConfirmation.length > 0 && (
                        <ul className="tiny muted" style={{ margin: 0, paddingLeft: 18 }}>
                          {item.needsConfirmation.map((n) => <li key={n}>{n}</li>)}
                        </ul>
                      )}

                      <div className="cluster" style={{ alignItems: 'flex-end' }}>
                        <div style={{ width: 96 }}>
                          <Field label="Jumlah" htmlFor={`qty-${idx}`}>
                            <input
                              id={`qty-${idx}`}
                              type="number"
                              min={1}
                              max={5000}
                              className="input num"
                              value={item.confirmedG}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v) && v >= 0) {
                                  setMatchedItems((prev) => prev.map((x, i) => (i === idx ? { ...x, confirmedG: v } : x)));
                                }
                              }}
                            />
                          </Field>
                        </div>
                        <div style={{ width: 84 }}>
                          <Field label="Satuan" htmlFor={`unit-${idx}`}>
                            <select
                              id={`unit-${idx}`}
                              className="select"
                              value={item.confirmedUnit}
                              onChange={(e) => setMatchedItems((prev) => prev.map((x, i) => (i === idx ? { ...x, confirmedUnit: e.target.value as 'g' | 'ml' } : x)))}
                            >
                              <option value="g">gram</option>
                              <option value="ml">mL</option>
                            </select>
                          </Field>
                        </div>
                        <div style={{ width: 132 }}>
                          <Field label="Metode olah" htmlFor={`state-${idx}`}>
                            <select
                              id={`state-${idx}`}
                              className="select"
                              value={item.candidate.cookingMethod}
                              onChange={(e) => {
                                const nextState = e.target.value as ProcessingState;
                                setMatchedItems((prev) => prev.map((x, i) => (i === idx
                                  ? matchCandidateToDatabase({ ...x.candidate, cookingMethod: nextState }, foodIndex)
                                  : x)));
                              }}
                            >
                              {COOKING_STATES.map((cs) => <option key={cs.value} value={cs.value}>{cs.label}</option>)}
                            </select>
                          </Field>
                        </div>
                        <div style={{ width: 120 }}>
                          <Field label="Minyak tambahan (g)" htmlFor={`oil-${idx}`}>
                            <input
                              id={`oil-${idx}`}
                              type="number"
                              min={0}
                              max={200}
                              className="input num"
                              value={item.hiddenOilG}
                              onChange={(e) => {
                                const v = Math.max(0, Number(e.target.value) || 0);
                                setMatchedItems((prev) => prev.map((x, i) => (i === idx ? { ...x, hiddenOilG: v } : x)));
                              }}
                            />
                          </Field>
                        </div>
                      </div>

                      <div className="between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                        <div className="small">
                          {item.selectedFood ? (
                            <span className="cluster" style={{ gap: 6 }}>
                              <CheckCircle2 size={14} color="var(--forest)" />
                              <strong>{item.selectedFood.nameId}</strong>
                              <QualityBadge quality={item.selectedFood.quality} short />
                            </span>
                          ) : (
                            <span className="muted">Belum ada padanan basis data</span>
                          )}
                        </div>
                        <button type="button" className="btn btn-small" onClick={() => setPickingForIdx(idx)}>
                          {item.selectedFood ? 'Cari Padanan Lain' : 'Pilih Bahan'}
                        </button>
                      </div>

                      {res?.ok && (
                        <div className="cluster small num muted">
                          <span><strong>{fmtNum((res.nutrients.energyKcal ?? 0) + oilKcal, 0)}</strong> kkal</span>
                          <span>P: {res.nutrients.protein !== undefined ? `${fmtNum(res.nutrients.protein, 1)} g` : 'n/a'}</span>
                          <span>K: {res.nutrients.carbs !== undefined ? `${fmtNum(res.nutrients.carbs, 1)} g` : 'n/a'}</span>
                          <span>L: {res.nutrients.fat !== undefined ? `${fmtNum(res.nutrients.fat + item.hiddenOilG, 1)} g` : 'n/a'}</span>
                        </div>
                      )}
                    </div>
                  ))}

                  {totalNutrition && (
                    <div className="panel stack-s" style={{ borderColor: 'var(--forest)', background: 'var(--lime-soft)' }}>
                      <div className="between">
                        <h3>Total Terkonfirmasi</h3>
                        <span className="num strong" style={{ fontSize: 20 }}>{fmtNum(totalNutrition.kcal, 0)} kkal</span>
                      </div>
                      <div className="cluster small num">
                        <span>Protein: <strong>{fmtNum(totalNutrition.protein, 1)} g</strong></span>
                        <span>Karbo: <strong>{fmtNum(totalNutrition.carbs, 1)} g</strong></span>
                        <span>Lemak: <strong>{fmtNum(totalNutrition.fat, 1)} g</strong></span>
                        <span>Serat: <strong>{fmtNum(totalNutrition.fiber, 1)} g</strong></span>
                        <span>Gula: <strong>{fmtNum(totalNutrition.sugar, 1)} g</strong></span>
                        <span>Natrium: <strong>{fmtNum(totalNutrition.sodium, 0)} mg</strong></span>
                      </div>
                      <div className="cluster" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                        <select className="select" style={{ width: 'auto' }} aria-label="Waktu makan" value={meal} onChange={(e) => setMeal(e.target.value)}>
                          {allMeals(prefs).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                        </select>
                        <button type="button" className="btn btn-primary" onClick={() => void addAllToDiary()}>
                          <NotebookPen size={16} /> Tambahkan ke Catatan Harian
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="panel stack">
              <h2><FileText size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Pembaca Label Informasi Nilai Gizi (OCR)</h2>
              <p className="small muted">Ekstrak dari foto kemasan (via Cloud AI OCR) atau tempel teks label gizi di bawah untuk diuraikan otomatis per 100 g/mL dan per sajian.</p>
              <div className="two-even" style={{ gap: 12 }}>
                <Field label="Nama produk" htmlFor="ocr-name"><input id="ocr-name" className="input" value={ocrProductName} onChange={(e) => setOcrProductName(e.target.value)} placeholder="mis. Susu UHT Cokelat" /></Field>
                <Field label="Merek (opsional)" htmlFor="ocr-brand"><input id="ocr-brand" className="input" value={ocrBrand} onChange={(e) => setOcrBrand(e.target.value)} placeholder="mis. Ultra Milk" /></Field>
              </div>
              <Field label="Teks tabel Informasi Nilai Gizi" htmlFor="ocr-raw" hint="Contoh: Takaran saji 200 mL / Energi Total 140 kkal / Protein 6 g / Karbohidrat 18 g / Gula 12 g / Lemak Total 5 g / Natrium 95 mg">
                <textarea
                  id="ocr-raw"
                  className="textarea"
                  rows={6}
                  value={ocrRawText}
                  onChange={(e) => setOcrRawText(e.target.value)}
                  placeholder={'Takaran saji: 200 mL\nEnergi total: 140 kkal\nProtein: 6 g\nLemak total: 5 g\nKarbohidrat total: 18 g\nGula: 12 g\nNatrium: 95 mg'}
                />
              </Field>
              {parsedOcr && (
                <div className="stack-s">
                  {parsedOcr.warnings.length > 0 && <Notice><ul>{parsedOcr.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Zat gizi</th><th className="n">Label ({parsedOcr.basis})</th><th className="n">Per 100 g/mL</th></tr></thead>
                      <tbody>
                        {Object.entries(parsedOcr.nutrientsRaw).map(([k, v]) => {
                          const def = NUTRIENT_BY_KEY[k as keyof typeof NUTRIENT_BY_KEY];
                          const p100 = parsedOcr.nutrientsPer100[k as keyof typeof NUTRIENT_BY_KEY];
                          return (
                            <tr key={k}>
                              <td>{def.label}</td>
                              <td className="n">{fmtNum(v as number, def.decimals)} {def.unit === 'kcal' ? 'kkal' : def.unit}</td>
                              <td className="n">{p100 !== undefined ? `${fmtNum(p100, def.decimals)} ${def.unit === 'kcal' ? 'kkal' : def.unit}` : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <button type="button" className="btn btn-primary" disabled={parsedOcr.recognizedLines === 0 || !ocrProductName.trim()} onClick={() => void saveOcrFood()}>
                      <Upload size={16} /> Simpan sebagai Makanan Kemasan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <Dialog open={pickingForIdx !== null} onClose={() => setPickingForIdx(null)} wide title={pickingForIdx === 'add' ? 'Tambah bahan ke piring' : 'Pilih padanan basis data'}>
        {pickingForIdx !== null && (
          <FoodPicker
            autoFocus
            onPick={(food) => {
              if (pickingForIdx === 'add') {
                appendFoodToPlate(food);
              } else {
                setMatchedItems((prev) => prev.map((x, i) => (i === pickingForIdx ? { ...x, selectedFood: food, confirmed: true } : x)));
              }
              setPickingForIdx(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
