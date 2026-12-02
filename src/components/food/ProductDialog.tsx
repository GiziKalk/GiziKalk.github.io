import { useEffect, useMemo, useRef, useState } from 'react';
import { FileCheck2, ScanBarcode, Search, Sparkles } from 'lucide-react';
import type { QtyState } from '../../types/app';
import type { FoodRecord } from '../../types/nutrition';
import { compareOcrWithFood, parseNutritionLabelText } from '../../services/ai/ocr';
import { computeIngredient } from '../../services/nutrition/engine';
import { defaultUnit } from '../../services/nutrition/units';
import { fetchProduct, searchProducts, type ProductHit } from '../../services/open-food-facts/off';
import { saveProduct } from '../../services/storage/db';
import { calcDraft, customFoodDialog, openDiary, productDialog, productTab } from '../../hooks/ui';
import { navigate } from '../../hooks/route';
import { usePrefs, useStore } from '../../hooks/store';
import { fmtNum } from '../../utils/format';
import { BarcodeScanner } from '../scanner/BarcodeScanner';
import { QualityBadge, basisText } from '../nutrition/badges';
import { NutritionLabel, columnFromValues } from '../nutrition/NutritionLabel';
import { QuantityEditor } from '../nutrition/QuantityEditor';
import { Dialog } from '../ui/Dialog';
import { Field, Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

type Tab = 'barcode' | 'cari' | 'pindai';

export function ProductDialog() {
  const open = useStore(productDialog);
  const close = () => productDialog.set(false);
  return <Dialog open={open} onClose={close} wide title="Produk kemasan (Open Food Facts)">{open && <Body close={close} />}</Dialog>;
}

function Body({ close }: { close: () => void }) {
  const prefs = usePrefs();
  const [tab, setTab] = useState<Tab>(productTab.get());
  const [code, setCode] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [hits, setHits] = useState<ProductHit[] | null>(null);
  const [product, setProduct] = useState<{ food: FoodRecord; warnings: string[] } | null>(null);
  const [qty, setQty] = useState<QtyState>({ qty: 100, unit: 'g' });
  const [showOcrCompare, setShowOcrCompare] = useState(false);
  const [ocrText, setOcrText] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const begin = () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setBusy(true); setError(''); setInfo(''); setProduct(null);
    return c;
  };
  const fail = (c: AbortController, e: unknown) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Terjadi kesalahan.'); };
  const finish = (c: AbortController) => { if (ctrl.current === c) setBusy(false); };

  function choose(food: FoodRecord, warnings: string[]) {
    setProduct({ food, warnings });
    setQty(food.servings?.[0] ? { qty: 1, unit: 's0' } : { qty: 100, unit: defaultUnit(food) });
  }

  async function byCode(raw: string) {
    const c = begin();
    setHits(null);
    try {
      const r = await fetchProduct(raw, { signal: c.signal });
      if (c.signal.aborted) return;
      if (r.gtinWarning) setInfo(r.gtinWarning);
      if (r.status === 'found') choose(r.food, r.warnings);
      else if (r.status === 'not-found') setError('Produk dengan barcode ini tidak ditemukan di Open Food Facts. Anda bisa menambahkannya sendiri lewat “Tambah makanan sendiri”.');
      else setError(`${r.reason}`);
    } catch (e) { fail(c, e); } finally { finish(c); }
  }

  async function byName() {
    const c = begin();
    try {
      const r = await searchProducts(query, { signal: c.signal });
      if (c.signal.aborted) return;
      setHits(r.hits);
      if (r.hits.length === 0) setError('Tidak ada produk yang cocok.');
    } catch (e) { fail(c, e); } finally { finish(c); }
  }

  const res = useMemo(() => (product ? computeIngredient({ id: 'p', food: product.food, ...qty }, { cupMl: prefs.cupMl }) : undefined), [product, qty, prefs.cupMl]);
  const ocrDiffs = useMemo(() => {
    if (!product || !ocrText.trim()) return [];
    return compareOcrWithFood(parseNutritionLabelText(ocrText), product.food);
  }, [product, ocrText]);

  const keep = async (then?: () => void) => {
    if (!product) return;
    try { await saveProduct(product.food); toast('Produk disimpan.'); then?.(); } catch (e) { toast(`Gagal menyimpan: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error'); }
  };

  return (
    <div className="stack">
      <div className="seg" role="group" aria-label="Cara mencari">
        <button type="button" aria-pressed={tab === 'barcode'} onClick={() => setTab('barcode')}>Barcode</button>
        <button type="button" aria-pressed={tab === 'cari'} onClick={() => setTab('cari')}>Cari nama</button>
        <button type="button" aria-pressed={tab === 'pindai'} onClick={() => setTab('pindai')}><ScanBarcode size={14} style={{ verticalAlign: '-2px' }} /> Pindai kamera</button>
      </div>
      <p className="small muted">Yang dikirim ke world.openfoodfacts.org hanya nomor barcode atau kata pencarian Anda. Catatan makan Anda tidak pernah dikirim. Data Open Food Facts berasal dari komunitas dan bisa tidak lengkap.</p>

      {tab === 'barcode' && (
        <form className="cluster" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void byCode(code); }}>
          <div style={{ flex: '1 1 240px' }}><Field label="Nomor barcode (EAN/UPC)" htmlFor="off-code"><input id="off-code" className="input num" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="mis. 8999999000000" /></Field></div>
          <button type="submit" className="btn btn-primary" disabled={busy || !code.trim()}><Search size={16} /> {busy ? 'Mencari…' : 'Cari produk'}</button>
        </form>
      )}
      {tab === 'cari' && (
        <form className="cluster" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void byName(); }}>
          <div style={{ flex: '1 1 240px' }}><Field label="Nama atau merek produk" htmlFor="off-q" hint="Pencarian dibatasi oleh Open Food Facts, jadi hindari mengulang terlalu cepat."><input id="off-q" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="mis. susu uht cokelat" /></Field></div>
          <button type="submit" className="btn btn-primary" disabled={busy || query.trim().length < 2}><Search size={16} /> {busy ? 'Mencari…' : 'Cari'}</button>
        </form>
      )}
      {tab === 'pindai' && <BarcodeScanner onDetect={(c) => { setCode(c); setTab('barcode'); void byCode(c); }} />}

      {busy && <div className="skeleton" style={{ height: 56 }} aria-label="Memuat" />}
      {info && <Notice>{info}</Notice>}
      {error && (
        <Notice kind="err">
          {error}
          <div className="cluster" style={{ marginTop: 8 }}>
            {tab === 'barcode' && code && <button type="button" className="btn btn-small" onClick={() => void byCode(code)}>Coba lagi</button>}
            {tab === 'cari' && <button type="button" className="btn btn-small" onClick={() => void byName()}>Coba lagi</button>}
            <button type="button" className="btn btn-small" onClick={() => { close(); navigate('pindai'); }}><Sparkles size={14} /> Pindai Label OCR</button>
            <button type="button" className="btn btn-small" onClick={() => { close(); customFoodDialog.set({ open: true }); }}>Tambah Manual</button>
          </div>
        </Notice>
      )}

      {hits && !product && (
        <div className="rows">
          {hits.map((h, i) => (
            h.food ? (
              <button key={`${h.code}-${i}`} type="button" className="row-pick" onClick={() => choose(h.food as FoodRecord, h.warnings)}>
                <span className="row-main"><span className="row-title">{h.food.nameId}</span><span className="meta"><span className="small muted">{h.food.brand ?? 'tanpa merek'} · {h.code}</span><QualityBadge quality="packaged" short /></span></span>
                <span className="small num muted">{h.food.nutrients.energyKcal !== undefined ? `${Math.round(h.food.nutrients.energyKcal)} kkal ${basisText(h.food.basis)}` : 'energi tidak tersedia'}</span>
              </button>
            ) : (
              <div key={`${h.code}-${i}`} className="row"><span className="row-main"><span className="row-title muted">{h.name ?? h.code ?? 'Produk tanpa nama'}</span><div className="small muted">{h.fatal}</div></span></div>
            )
          ))}
        </div>
      )}

      {product && res && (
        <div className="stack">
          <div className="cluster" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            {product.food.imageUrl && <img src={product.food.imageUrl} alt={`Kemasan ${product.food.nameId}`} loading="lazy" width={72} height={72} style={{ objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line)', background: '#fff' }} />}
            <div className="grow">
              <h3>{product.food.nameId}</h3>
              <div className="small muted">{product.food.brand ?? 'Merek tidak tercantum'} · barcode {product.food.barcode}</div>
              <div className="meta"><QualityBadge quality="packaged" /><span className="small muted">Nilai {basisText(product.food.basis)} · data komunitas{product.food.sourceUpdated ? `, diperbarui ${product.food.sourceUpdated.slice(0, 10)}` : ''}</span></div>
            </div>
          </div>
          {product.warnings.length > 0 && <Notice><ul>{product.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
          {(product.food.ingredientsText || product.food.allergens?.length || product.food.packageQuantity || product.food.nutriScore) && (
            <div className="panel stack-s" style={{ background: 'var(--ivory)', padding: 12 }}>
              <div className="cluster small">
                {product.food.packageQuantity && <span><strong>Kemasan:</strong> {product.food.packageQuantity}</span>}
                {product.food.servingsPerPackage && <span><strong>Sajian/kemasan:</strong> {product.food.servingsPerPackage}</span>}
                {product.food.nutriScore && <span className="badge badge-plain">Nutri-Score {product.food.nutriScore}</span>}
                {product.food.novaGroup && <span className="badge badge-plain">NOVA {product.food.novaGroup}</span>}
              </div>
              {product.food.allergens && product.food.allergens.length > 0 && (
                <div className="small"><strong>Alergen:</strong> {product.food.allergens.join(', ')}</div>
              )}
              {product.food.ingredientsText && (
                <div className="tiny muted"><strong>Komposisi:</strong> {product.food.ingredientsText}</div>
              )}
            </div>
          )}

          <div className="two-col" style={{ gap: 24 }}>
            <QuantityEditor food={product.food} value={qty} onChange={setQty} cupMl={prefs.cupMl} />
            <NutritionLabel columns={[columnFromValues(basisText(product.food.basis), product.food.nutrients, 'label kemasan'), ...(res.ok ? [columnFromValues('Jumlah Anda', res.nutrients, res.amountG !== undefined && product.food.basis === 'per100g' ? `${Math.round(res.amountG)} g` : res.amountMl !== undefined ? `${Math.round(res.amountMl)} mL` : '')] : [])]} />
          </div>

          <div className="stack-s">
            <button type="button" className="btn btn-small" style={{ alignSelf: 'flex-start' }} onClick={() => setShowOcrCompare((v) => !v)}>
              <FileCheck2 size={14} /> {showOcrCompare ? 'Tutup perbandingan OCR' : 'Bandingkan dengan teks label kemasan (OCR)'}
            </button>
            {showOcrCompare && (
              <div className="panel stack-s">
                <Field label="Tempel teks label Informasi Nilai Gizi dari kemasan fisik" htmlFor="off-ocr-cmp">
                  <textarea id="off-ocr-cmp" className="textarea" rows={4} value={ocrText} onChange={(e) => setOcrText(e.target.value)} placeholder="Takaran saji: 200 mL&#10;Energi total: 140 kkal&#10;Protein: 6 g..." />
                </Field>
                {ocrDiffs.length > 0 && (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Zat gizi</th><th className="n">Barcode (per 100)</th><th className="n">Label OCR (per 100)</th><th className="n">Selisih</th></tr></thead>
                      <tbody>
                        {ocrDiffs.map((d) => (
                          <tr key={d.key}>
                            <td>{d.label} ({d.unit})</td>
                            <td className="n">{d.barcodeValue !== undefined ? fmtNum(d.barcodeValue, 1) : '—'}</td>
                            <td className="n">{d.ocrValue !== undefined ? fmtNum(d.ocrValue, 1) : '—'}</td>
                            <td className="n">{d.percentDiff !== undefined ? `${fmtNum(d.percentDiff, 0)}%${d.percentDiff > 15 ? ' ⚠' : ''}` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="cluster" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => void keep()}>Simpan produk</button>
            <button type="button" className="btn" onClick={() => void keep(() => { calcDraft.set({ food: product.food, ...qty }); close(); navigate('kalkulator'); })}>Buka di kalkulator</button>
            <button type="button" className="btn btn-primary" disabled={!res.ok} onClick={() => { close(); openDiary({ mode: 'new', item: { kind: 'food', food: product.food, qty } }); }}>Catat ke harian</button>
          </div>
        </div>
      )}
    </div>
  );
}
