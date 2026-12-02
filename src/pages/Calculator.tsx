import { useMemo, useState } from 'react';
import { Copy, GitCompareArrows, Heart, NotebookPen, Plus, Replace } from 'lucide-react';
import { computeIngredient } from '../services/nutrition/engine';
import { summaryText } from '../services/summary';
import { toggleFavorite } from '../services/storage/db';
import { calcDraft, addFoodToRecipeDraft, compareDialog, compareStore, openDiary, toggleCompare } from '../hooks/ui';
import { navigate } from '../hooks/route';
import { useFavoriteIds, usePrefs, useStore } from '../hooks/store';
import { copyText } from '../utils/clipboard';
import { fmtNum } from '../utils/format';
import { defaultUnit } from '../services/nutrition/units';
import { FoodPicker } from '../components/food/FoodPicker';
import { NutritionLabel, columnFromValues } from '../components/nutrition/NutritionLabel';
import { QualityBadge, SourceLine, StateBadge, basisText } from '../components/nutrition/badges';
import { QuantityEditor } from '../components/nutrition/QuantityEditor';
import { Notice } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

export default function Calculator() {
  const draft = useStore(calcDraft);
  const prefs = usePrefs();
  const favs = useFavoriteIds();
  const compare = useStore(compareStore);
  const [picking, setPicking] = useState(false);
  const food = draft.food;

  const res = useMemo(
    () => (food ? computeIngredient({ id: 'c', food, qty: draft.qty, unit: draft.unit, weightBasis: draft.weightBasis, overrideDensity: draft.overrideDensity, overrideGramsPerUnit: draft.overrideGramsPerUnit }, { cupMl: prefs.cupMl }) : undefined),
    [food, draft, prefs.cupMl],
  );
  const declared = useMemo(() => (food?.servings?.[0] ? computeIngredient({ id: 's', food, qty: 1, unit: 's0' }, { cupMl: prefs.cupMl }) : undefined), [food, prefs.cupMl]);

  const copy = async () => {
    if (!food || !res?.ok) return;
    const amount = food.basis === 'per100g' ? res.amountG : res.amountMl;
    const totals = Object.fromEntries(Object.entries(res.nutrients).map(([k, v]) => [k, { value: v as number, partial: false }]));
    const text = summaryText(food.nameId, `${amount !== undefined ? `${fmtNum(amount, 1)} ${food.basis === 'per100g' ? 'g' : 'mL'}` : ''}${res.estimated ? ' (perkiraan ukuran)' : ''}`, totals, [`Sumber: ${food.source.datasetName ?? food.source.kind}${food.source.reference ? `, ID ${food.source.reference}` : ''}`]);
    toast((await copyText(text)) ? 'Ringkasan disalin.' : 'Gagal menyalin.', 'ok');
  };

  const showPicker = !food || picking;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Kalkulator Makanan</h1>
          <p>Pilih bahan, isi jumlah, dan lihat gizinya langsung. Setiap angka mengikuti sumber datanya.</p>
        </div>
      </header>
      <div className="two-col">
        <div className="stack">
          {showPicker ? (
            <>
              {food && <div><button type="button" className="btn btn-small" onClick={() => setPicking(false)}>Kembali ke {food.nameId}</button></div>}
              <FoodPicker autoFocus={!food} selectedId={food?.id} onPick={(f) => { calcDraft.set({ food: f, qty: 100, unit: defaultUnit(f) }); setPicking(false); }} />
            </>
          ) : (
            <div className="stack">
              <div className="between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h2>{food.nameId}</h2>
                  {food.nameEn && food.nameEn !== food.nameId && <div className="small muted">{food.nameEn}</div>}
                  <div className="meta"><QualityBadge quality={food.quality} /><StateBadge state={food.state} /><span className="small muted">Nilai {basisText(food.basis)}</span></div>
                  <div style={{ marginTop: 6 }}><SourceLine food={food} /></div>
                </div>
                <button type="button" className="btn btn-small" onClick={() => setPicking(true)}><Replace size={14} /> Ganti</button>
              </div>
              {food.dataNotes && food.dataNotes.length > 0 && <Notice kind="info"><ul>{food.dataNotes.map((n) => <li key={n}>{n}</li>)}</ul></Notice>}
              {food.inert && <Notice kind="info">{food.notes}</Notice>}
              <div className="panel"><QuantityEditor food={food} value={draft} onChange={(q) => calcDraft.set({ ...draft, ...q })} cupMl={prefs.cupMl} /></div>
              <div className="cluster">
                <button type="button" className="btn btn-primary" disabled={!res?.ok} onClick={() => openDiary({ mode: 'new', item: { kind: 'food', food, qty: { qty: draft.qty, unit: draft.unit, weightBasis: draft.weightBasis, overrideDensity: draft.overrideDensity, overrideGramsPerUnit: draft.overrideGramsPerUnit } } })}><NotebookPen size={16} /> Tambah ke catatan</button>
                <button type="button" className="btn" onClick={() => { addFoodToRecipeDraft(food); toast('Ditambahkan ke resep.'); navigate('resep'); }}><Plus size={16} /> Tambah ke resep</button>
                <button type="button" className="btn" aria-pressed={favs.foods.has(food.id)} onClick={() => void toggleFavorite('food', food.id).then((on) => toast(on ? 'Disimpan ke favorit.' : 'Dihapus dari favorit.'))}><Heart size={16} fill={favs.foods.has(food.id) ? 'currentColor' : 'none'} /> {favs.foods.has(food.id) ? 'Tersimpan' : 'Simpan'}</button>
                <button type="button" className="btn" onClick={() => { if (!toggleCompare(food.id)) toast('Maksimal 4 makanan untuk dibandingkan.', 'error'); else if (compare.length >= 1 && !compare.includes(food.id)) compareDialog.set(true); else toast('Ditambahkan ke perbandingan. Pilih satu lagi di daftar.'); }}><GitCompareArrows size={16} /> Bandingkan</button>
                <button type="button" className="btn" disabled={!res?.ok} onClick={() => void copy()}><Copy size={16} /> Salin ringkasan</button>
              </div>
            </div>
          )}
        </div>

        <aside className="sticky" aria-label="Hasil perhitungan">
          {food ? (
            <div className="stack-s">
              <NutritionLabel
                columns={[
                  columnFromValues(basisText(food.basis).replace('per ', 'Per '), food.nutrients, 'dari sumber data'),
                  ...(declared?.ok ? [columnFromValues('Per porsi', declared.nutrients, food.servings?.[0]?.label.slice(0, 22))] : []),
                  ...(res?.ok ? [columnFromValues('Jumlah Anda', res.nutrients, `${fmtNum((food.basis === 'per100g' ? res.amountG : res.amountMl) ?? 0, 1)} ${food.basis === 'per100g' ? 'g' : 'mL'}`)] : []),
                ]}
                footer={
                  <div className="stack-s">
                    <div className="cluster"><QualityBadge quality={food.quality} />{res?.ok && res.estimated && <QualityBadge quality="estimated" />}</div>
                    <p className="tiny muted">Hitungan: nilai per 100 {food.basis === 'per100g' ? 'g' : 'mL'} × jumlah ÷ 100. “Data tidak tersedia” berarti sumber tidak memuat nilai itu, bukan nol.</p>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="empty"><h3>Hasil muncul di sini</h3><p>Pilih makanan di sebelah kiri. Nilai gizi berubah seketika saat jumlah diubah.</p></div>
          )}
        </aside>
      </div>
    </div>
  );
}
