import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, FilePlus2, NotebookPen, Plus, Save, Trash2, X } from 'lucide-react';
import type { Recipe } from '../types/app';
import type { FoodRecord } from '../types/nutrition';
import { computeRecipe, scaleTotals, type RecipeResult } from '../services/nutrition/engine';
import { recipeToCsv } from '../services/export';
import { recipeQuality } from '../services/entries';
import { BUILTIN_FOODS, ICE, WATER } from '../services/food-database/builtin';
import { recipesCol } from '../services/storage/db';
import { summaryText } from '../services/summary';
import { useRoute } from '../hooks/route';
import { useCollection, usePrefs, useStore } from '../hooks/store';
import { addFoodToRecipeDraft, emptyRecipe, openDiary, recipeDraft, type RecipeDraft } from '../hooks/ui';
import { copyText } from '../utils/clipboard';
import { downloadText } from '../utils/csv';
import { fmtNum } from '../utils/format';
import { uid } from '../utils/id';
import { FoodPicker } from '../components/food/FoodPicker';
import { NutritionLabel, columnFromTotals, type LabelColumn } from '../components/nutrition/NutritionLabel';
import { QualityBadge, SourceLine, StateBadge } from '../components/nutrition/badges';
import { QuantityEditor } from '../components/nutrition/QuantityEditor';
import { RecipeList } from '../components/recipes/RecipeList';
import { Field, Meter, Notice, NumField, Seg } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

const FOOD_CATS: [string, string][] = [['lauk', 'Lauk'], ['sayur', 'Sayur'], ['nasi', 'Nasi dan mi'], ['sup', 'Sup dan kuah'], ['camilan', 'Camilan'], ['lainnya', 'Lainnya']];
const BEV_CATS: [string, string][] = [['kopi', 'Kopi'], ['teh', 'Teh'], ['susu', 'Susu dan cokelat'], ['jus', 'Jus dan smoothie'], ['lainnya', 'Lainnya']];
const BEV_CHIPS = ['kopi', 'susu', 'sirup', 'gula', 'madu', 'kental manis', 'krimer', 'cokelat', 'kakao', 'buah'];
const isOilLike = (f: FoodRecord) => f.category === 'cooking' || /minyak|oil|lard|margarin|butter|mentega/i.test(f.nameId);

function toRecipe(d: RecipeDraft): Recipe {
  const now = new Date().toISOString();
  return {
    id: d.id ?? uid(), name: d.name.trim(), kind: d.kind, category: d.category, ingredients: d.ingredients, servings: d.servings,
    finalWeightG: d.finalWeightG, finalVolumeMl: d.finalVolumeMl, allowSumWeightEstimate: d.allowSumWeightEstimate,
    fryingOil: d.fryingOil, notes: d.notes, createdAt: d.createdAt ?? now, updatedAt: now,
  };
}

export default function RecipePage() {
  const d = useStore(recipeDraft);
  const prefs = usePrefs();
  const saved = useCollection(recipesCol);
  const route = useRoute();
  const [picker, setPicker] = useState<null | { target: 'ingredient' | 'oil'; query: string }>(null);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [showSaved, setShowSaved] = useState(false);
  const [oilMode, setOilMode] = useState<'langsung' | 'selisih'>('langsung');
  const [oilAfter, setOilAfter] = useState<number | undefined>();
  const [customG, setCustomG] = useState<number | undefined>();
  const beverage = d.kind === 'beverage';
  const set = (patch: Partial<RecipeDraft>) => recipeDraft.set((r) => ({ ...r, ...patch }));

  useEffect(() => {
    if (route.params.get('mode') === 'minuman' && recipeDraft.get().kind === 'food' && recipeDraft.get().ingredients.length === 0) recipeDraft.set(emptyRecipe('beverage'));
  }, [route.params]);

  const result: RecipeResult = useMemo(() => computeRecipe(d, { cupMl: prefs.cupMl }), [d, prefs.cupMl]);
  const lineById = useMemo(() => new Map(result.lines.map((l) => [l.id, l])), [result.lines]);

  const move = (id: string, dir: -1 | 1) => set({
    ingredients: (() => {
      const a = [...d.ingredients];
      const i = a.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= a.length) return a;
      [a[i], a[j]] = [a[j] as (typeof a)[number], a[i] as (typeof a)[number]];
      return a;
    })(),
  });
  const remove = (id: string) => {
    setLeaving((s) => new Set(s).add(id));
    setTimeout(() => {
      recipeDraft.set((r) => ({ ...r, ingredients: r.ingredients.filter((x) => x.id !== id) }));
      setLeaving((s) => { const n = new Set(s); n.delete(id); return n; });
    }, 150);
  };

  const reset = (kind = d.kind) => {
    if (d.ingredients.length > 0 && !confirm('Mulai resep baru? Perubahan yang belum disimpan akan hilang.')) return;
    recipeDraft.set(emptyRecipe(kind));
    setOilAfter(undefined); setCustomG(undefined);
  };

  const save = async (asNew: boolean) => {
    if (!d.name.trim()) { toast('Beri nama resep terlebih dahulu.', 'error'); return; }
    if (d.ingredients.length === 0) { toast('Tambahkan minimal satu bahan.', 'error'); return; }
    const r = toRecipe(asNew ? { ...d, id: undefined, createdAt: undefined } : d);
    try {
      await recipesCol.put(r);
      recipeDraft.set((x) => ({ ...x, id: r.id, createdAt: r.createdAt }));
      toast(asNew || !d.id ? 'Resep disimpan.' : 'Resep diperbarui.');
    } catch (e) { toast(`Gagal menyimpan: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error'); }
  };

  const totals = result.perServing;
  const copy = async () => {
    const sub = `${fmtNum(d.servings ?? 0, 2)} porsi${beverage && d.finalVolumeMl ? `, volume jadi ${fmtNum(d.finalVolumeMl, 0)} mL` : ''}${!beverage && d.finalWeightG ? `, berat akhir ${fmtNum(d.finalWeightG, 0)} g` : ''}`;
    const text = summaryText(`${d.name || 'Resep'} (per porsi)`, sub, totals ?? {}, [
      ...(result.estimated ? ['Catatan: sebagian nilai memakai perkiraan.'] : []),
      `Bahan: ${result.lines.filter((l) => l.ok).map((l) => l.food.nameId).join(', ')}`,
    ]);
    toast((await copyText(text)) ? 'Ringkasan disalin.' : 'Gagal menyalin.');
  };

  const cols: LabelColumn[] = [columnFromTotals('Total', result.total, 'seluruh resep')];
  if (result.perServing) cols.push(columnFromTotals('Per porsi', result.perServing, `${fmtNum(d.servings ?? 0, 2)} porsi`));
  if (!beverage && result.per100g) cols.push(columnFromTotals('Per 100 g', result.per100g.totals, result.per100g.mode === 'measured' ? 'berat akhir terukur' : 'PERKIRAAN'));
  if (result.per100ml) cols.push(columnFromTotals('Per 100 mL', result.per100ml.totals, `${fmtNum(result.per100ml.volumeMl, 0)} mL jadi`));
  const liquidMl = result.lines.reduce((s, l) => s + (l.ok && !l.food.inert || l.ok && l.food.id === WATER.id ? (l.amountMl ?? 0) : 0), 0);
  const energyLines = [...result.lines, ...(result.oil ? [result.oil] : [])].filter((l) => l.ok);
  const customTotals = result.per100g && customG !== undefined && customG > 0 ? scaleTotals(result.per100g.totals, customG / 100) : undefined;
  const oil = d.fryingOil;
  const cats = beverage ? BEV_CATS : FOOD_CATS;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{beverage ? 'Kalkulator Minuman' : 'Pembuat Resep'}</h1>
          <p>{beverage ? 'Susun minuman dari bahan-bahannya. Air dan es tidak menambah kalori. Volume akhir wajib diisi agar nilai per 100 mL tidak ditebak.' : 'Hitung gizi masakan dari bahan-bahannya, lengkap dengan porsi, berat akhir, dan minyak serapan.'}</p>
        </div>
        <div className="cluster">
          <Seg label="Jenis" value={d.kind} onChange={(k) => { set({ kind: k, category: k === 'food' ? 'lauk' : 'kopi' }); }} options={[{ value: 'food', label: 'Makanan' }, { value: 'beverage', label: 'Minuman' }]} />
          <button type="button" className="btn" onClick={() => reset()}><FilePlus2 size={16} /> Baru</button>
          <button type="button" className="btn" aria-pressed={showSaved} onClick={() => setShowSaved((v) => !v)}>Tersimpan ({saved.length})</button>
        </div>
      </header>

      {showSaved && <section className="panel" style={{ marginBottom: 24 }} aria-label="Resep tersimpan"><RecipeList /></section>}

      <div className="two-col">
        <div className="stack-l">
          <section className="stack" aria-labelledby="r-info">
            <h2 id="r-info">Informasi</h2>
            <div className="cluster" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: '2 1 240px' }}><Field label={beverage ? 'Nama minuman' : 'Nama resep'} htmlFor="r-name"><input id="r-name" className="input" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder={beverage ? 'mis. Butterscotch latte' : 'mis. Tempe goreng'} /></Field></div>
              <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="r-cat">Kategori</label>
                <select id="r-cat" className="select" value={d.category} onChange={(e) => set({ category: e.target.value })}>{cats.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            </div>
            <div className="cluster" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: '1 1 140px' }}><NumField label="Jumlah porsi" suffix="porsi" value={d.servings} onChange={(v) => set({ servings: v })} /></div>
              {beverage ? (
                <div style={{ flex: '2 1 220px' }}><NumField label="Volume minuman jadi" suffix="mL" value={d.finalVolumeMl} onChange={(v) => set({ finalVolumeMl: v })}
                  hint={`Ukur dengan gelas ukur setelah semua bahan dicampur.${liquidMl > 0 ? ` Jumlah bahan cair: ${fmtNum(liquidMl, 0)} mL (belum termasuk es yang mencair).` : ''}`} /></div>
              ) : (
                <div style={{ flex: '2 1 220px' }}><NumField label="Berat akhir setelah dimasak" suffix="g" value={d.finalWeightG} onChange={(v) => set({ finalWeightG: v })} hint="Timbang hasil masakan. Memasak mengubah kadar air, jadi berat akhir tidak sama dengan jumlah berat bahan mentah." /></div>
              )}
            </div>
            {!beverage && d.finalWeightG === undefined && (
              <label className="check small"><input type="checkbox" checked={!!d.allowSumWeightEstimate} onChange={(e) => set({ allowSumWeightEstimate: e.target.checked })} /> Belum menimbang: pakai jumlah berat bahan sebagai perkiraan nilai per 100 g (tidak memperhitungkan perubahan air)</label>
            )}
          </section>

          <section className="stack" aria-labelledby="r-ing">
            <div className="section-title" style={{ marginBottom: 0 }}>
              <h2 id="r-ing">Bahan ({d.ingredients.length})</h2>
              <button type="button" className="btn btn-primary btn-small" onClick={() => setPicker({ target: 'ingredient', query: '' })}><Plus size={15} /> Tambah bahan</button>
            </div>
            {beverage && (
              <div className="cluster small">
                <span className="muted">Tambah cepat:</span>
                <button type="button" className="chip" onClick={() => addFoodToRecipeDraft(WATER, 'beverage')}>Air putih</button>
                <button type="button" className="chip" onClick={() => addFoodToRecipeDraft(ICE, 'beverage')}>Es batu</button>
                {BEV_CHIPS.map((c) => <button key={c} type="button" className="chip" onClick={() => setPicker({ target: 'ingredient', query: c })}>{c[0]?.toUpperCase()}{c.slice(1)}</button>)}
              </div>
            )}
            {picker && (
              <div className="panel stack-s" role="region" aria-label="Pilih bahan">
                <div className="between"><strong>{picker.target === 'oil' ? 'Pilih minyak penggorengan' : 'Pilih bahan'}</strong><button type="button" className="btn btn-quiet btn-icon btn-small" aria-label="Tutup pemilih" onClick={() => setPicker(null)}><X size={16} /></button></div>
                <FoodPicker key={`${picker.target}-${picker.query}`} autoFocus initialQuery={picker.query} filter={picker.target === 'oil' ? (f) => isOilLike(f) && !BUILTIN_FOODS.includes(f) : undefined}
                  onPick={(f) => {
                    if (picker.target === 'oil') set({ fryingOil: { ...(d.fryingOil ?? { measured: false }), food: f } });
                    else { addFoodToRecipeDraft(f, d.kind); toast(`${f.nameId} ditambahkan.`); }
                    setPicker(null);
                  }} />
              </div>
            )}
            {d.ingredients.length === 0 ? (
              <div className="empty"><h3>Belum ada bahan</h3><p>Tambahkan bahan dari basis data. Setiap bahan dihitung sendiri-sendiri dan bisa ditelusuri ke sumbernya.</p></div>
            ) : (
              <div className="rows">
                {d.ingredients.map((ing, i) => {
                  const line = lineById.get(ing.id);
                  const kcal = line?.ok ? line.nutrients.energyKcal : undefined;
                  return (
                    <div key={ing.id} className={`row${leaving.has(ing.id) ? ' leaving' : ''}`} style={{ alignItems: 'flex-start' }}>
                      <div className="row-main stack-s">
                        <div className="between" style={{ alignItems: 'flex-start' }}>
                          <div>
                            <div className="row-title">{ing.food.nameId}</div>
                            <div className="meta"><StateBadge state={ing.food.state} /><QualityBadge quality={ing.food.quality} short />{line?.ok && line.estimated && <QualityBadge quality="estimated" short />}</div>
                            <SourceLine food={ing.food} />
                          </div>
                          <div className="cluster" style={{ gap: 0, flexWrap: 'nowrap' }}>
                            <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Naikkan ${ing.food.nameId}`} disabled={i === 0} onClick={() => move(ing.id, -1)}><ArrowUp size={16} /></button>
                            <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Turunkan ${ing.food.nameId}`} disabled={i === d.ingredients.length - 1} onClick={() => move(ing.id, 1)}><ArrowDown size={16} /></button>
                            <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${ing.food.nameId}`} onClick={() => remove(ing.id)}><Trash2 size={16} /></button>
                          </div>
                        </div>
                        <QuantityEditor compact food={ing.food} cupMl={prefs.cupMl} value={ing}
                          onChange={(q) => set({ ingredients: d.ingredients.map((x) => (x.id === ing.id ? { ...x, ...q } : x)) })} />
                        {line?.ok && <div className="small num"><strong>{kcal !== undefined ? fmtNum(kcal, 0) : '—'}</strong> kkal{kcal === undefined && !line.inert && <span className="muted"> (energi bahan ini tidak tersedia)</span>}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {!beverage && (
            <section className="stack" aria-labelledby="r-oil">
              <h2 id="r-oil">Minyak penggorengan</h2>
              {!oil ? (
                <div className="stack-s">
                  <p className="small muted">Untuk gorengan, hanya minyak yang <strong>terserap</strong> ke makanan yang dihitung. Minyak yang tertinggal di wajan tidak dianggap termakan.</p>
                  <div><button type="button" className="btn btn-small" onClick={() => setPicker({ target: 'oil', query: 'minyak' })}>Tambahkan minyak goreng</button></div>
                </div>
              ) : (
                <div className="stack">
                  <div className="between" style={{ alignItems: 'flex-start' }}>
                    <div><div className="row-title">{oil.food.nameId}</div><SourceLine food={oil.food} /></div>
                    <div className="cluster"><button type="button" className="btn btn-small" onClick={() => setPicker({ target: 'oil', query: 'minyak' })}>Ganti</button><button type="button" className="btn btn-small btn-danger" onClick={() => set({ fryingOil: undefined })}>Hapus</button></div>
                  </div>
                  <Seg label="Cara mengisi" value={oilMode} onChange={setOilMode} options={[{ value: 'langsung', label: 'Isi langsung' }, { value: 'selisih', label: 'Dari selisih berat' }]} />
                  {oilMode === 'langsung' ? (
                    <div className="cluster" style={{ alignItems: 'flex-start' }}>
                      <div style={{ flex: '1 1 160px' }}><NumField label="Minyak dituang (opsional)" suffix="g" value={oil.pouredG} onChange={(v) => set({ fryingOil: { ...oil, pouredG: v } })} hint="Hanya informasi, tidak dihitung." /></div>
                      <div style={{ flex: '1 1 160px' }}><NumField label="Minyak terserap" suffix="g" value={oil.absorbedG} onChange={(v) => set({ fryingOil: { ...oil, absorbedG: v } })} /></div>
                    </div>
                  ) : (
                    <div className="cluster" style={{ alignItems: 'flex-start' }}>
                      <div style={{ flex: '1 1 160px' }}><NumField label="Berat minyak sebelum" suffix="g" value={oil.pouredG} onChange={(v) => set({ fryingOil: { ...oil, pouredG: v, absorbedG: v !== undefined && oilAfter !== undefined ? v - oilAfter : undefined } })} /></div>
                      <div style={{ flex: '1 1 160px' }}><NumField label="Berat minyak sisa" suffix="g" value={oilAfter} onChange={(v) => { setOilAfter(v); set({ fryingOil: { ...oil, absorbedG: oil.pouredG !== undefined && v !== undefined ? oil.pouredG - v : undefined } }); }} hint="Timbang minyak yang tersisa setelah menggoreng dan menyaring." /></div>
                    </div>
                  )}
                  {oil.absorbedG !== undefined && Number.isFinite(oil.absorbedG) && <p className="small">Terserap: <strong className="num">{fmtNum(oil.absorbedG, 1)} g</strong></p>}
                  {oil.absorbedG === undefined && <Notice>Minyak terserap belum diisi, jadi minyak belum dihitung sama sekali.</Notice>}
                  <label className="check small"><input type="checkbox" checked={oil.measured} onChange={(e) => set({ fryingOil: { ...oil, measured: e.target.checked } })} /> Angka ini hasil timbangan (bukan perkiraan)</label>
                  {!oil.measured && <p className="small muted">Tanpa centang ini, minyak ditandai sebagai perkiraan di hasil.</p>}
                </div>
              )}
            </section>
          )}

          <section className="stack-s" aria-labelledby="r-notes">
            <h2 id="r-notes">Catatan persiapan</h2>
            <textarea id="r-notes-in" className="textarea" aria-label="Catatan persiapan" maxLength={1000} value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Cara membuat, suhu, lama memasak…" />
          </section>
        </div>

        <aside className="sticky stack" aria-label="Hasil resep">
          {result.errors.length > 0 && d.ingredients.length > 0 && <Notice kind="err"><ul>{result.errors.map((e) => <li key={e}>{e}</li>)}</ul></Notice>}
          {result.warnings.length > 0 && <Notice><ul>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
          {!beverage && result.per100gStatus === 'needs-final-weight' && d.ingredients.length > 0 && <Notice kind="info">Isi <strong>berat akhir</strong> untuk melihat nilai per 100 g makanan jadi. GiziKalk tidak menebaknya.</Notice>}
          {beverage && result.per100mlStatus === 'needs-final-volume' && d.ingredients.length > 0 && <Notice kind="info">Isi <strong>volume minuman jadi</strong> agar kalori per 100 mL bisa dihitung. GiziKalk tidak menebak volume akhir.</Notice>}
          <NutritionLabel
            columns={cols}
            footer={
              <div className="stack-s">
                <div className="cluster">{result.qualities.map((q) => <QualityBadge key={q} quality={q} short />)}{result.estimated && <QualityBadge quality="estimated" label="Memuat perkiraan" />}{result.valid && <span className="small muted">Kualitas hasil: {recipeQuality(result) === 'estimated' ? 'perkiraan' : recipeQuality(result) === 'verified' ? 'terverifikasi' : recipeQuality(result) === 'packaged' ? 'deklarasi kemasan' : 'data pengguna'}</span>}</div>
                <p className="tiny muted">Tanda “≥” berarti ada bahan yang datanya tidak lengkap, jadi angkanya minimal sebesar itu. Ice dan air putih tidak menambah zat gizi.</p>
              </div>
            }
          />
          {!beverage && result.per100g && (
            <div className="panel stack-s">
              <NumField label="Hitung untuk berat porsi tertentu" suffix="g" value={customG} onChange={setCustomG} />
              {customTotals?.energyKcal && <p className="small num"><strong>{fmtNum(customTotals.energyKcal.value, 0)} kkal</strong>{customTotals.protein && <> · {fmtNum(customTotals.protein.value, 1)} g protein</>}{customTotals.carbs && <> · {fmtNum(customTotals.carbs.value, 1)} g karbo</>}{customTotals.fat && <> · {fmtNum(customTotals.fat.value, 1)} g lemak</>}</p>}
            </div>
          )}
          {energyLines.length > 0 && result.total.energyKcal && result.total.energyKcal.value > 0 && (
            <div className="stack-s">
              <h3>Kontribusi energi per bahan</h3>
              {energyLines.map((l) => {
                const share = result.energyShare[l.id];
                return (
                  <div key={l.id} className="stack-s" style={{ gap: 3 }}>
                    <div className="between small"><span>{l.id === '__oil__' ? `${l.food.nameId} (terserap)` : l.food.nameId}</span><span className="num muted">{l.nutrients.energyKcal !== undefined ? `${fmtNum(l.nutrients.energyKcal, 0)} kkal` : 'n/a'}{share !== undefined && ` · ${fmtNum(share * 100, 0)}%`}</span></div>
                    <Meter value={share ?? 0} max={1} />
                  </div>
                );
              })}
            </div>
          )}
          <div className="cluster">
            <button type="button" className="btn btn-primary" onClick={() => void save(false)}><Save size={16} /> {d.id ? 'Simpan perubahan' : 'Simpan resep'}</button>
            {d.id && <button type="button" className="btn" onClick={() => void save(true)}>Simpan sebagai baru</button>}
            <button type="button" className="btn" disabled={!result.valid} onClick={() => openDiary({ mode: 'new', item: { kind: 'recipe', recipe: toRecipe(d) } })}><NotebookPen size={16} /> Catat porsi</button>
            <button type="button" className="btn" disabled={!result.valid} onClick={() => void copy()}><Copy size={16} /> Salin</button>
            <button type="button" className="btn" disabled={!result.valid} onClick={() => downloadText(`${(d.name || 'resep').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'resep'}.csv`, recipeToCsv({ name: d.name || 'Resep', servings: d.servings }, result), 'text/csv')}><Download size={16} /> CSV</button>
          </div>
        </aside>
      </div>
    </div>
  );
}
