import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CategoryId, FoodRecord, NutrientKey, ProcessingState, Serving, ServingUnit } from '../../types/nutrition';
import { CATEGORY_CHIPS, STATE_LABEL } from '../../services/food-database/classify';
import { sanityProblem } from '../../services/food-database/common';
import { NUTRIENTS, NUTRIENT_BY_KEY } from '../../services/nutrition/nutrients';
import { SERVING_UNITS, UNIT_LABEL } from '../../services/nutrition/units';
import { saveCustomFood } from '../../services/storage/db';
import { customFoodDialog } from '../../hooks/ui';
import { useStore } from '../../hooks/store';
import { uid } from '../../utils/id';
import { Dialog } from '../ui/Dialog';
import { Field, NumField, Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

const PRIMARY: NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'fat', 'satFat', 'sugar', 'fiber', 'sodium'];
const GROUP_IDS: CategoryId[] = ['grains', 'vegetables', 'fruits', 'meat', 'seafood', 'eggs', 'dairy', 'legumes', 'snacks', 'beverages', 'cooking', 'other'];
const categoryLabel = (id: CategoryId) => CATEGORY_CHIPS.find((c) => c.id === id)?.label ?? 'Lainnya';

interface ServingRow { unit: ServingUnit; label: string; size: number | undefined; sizeUnit: 'g' | 'ml' }

export function CustomFoodDialog() {
  const s = useStore(customFoodDialog);
  const close = () => customFoodDialog.set({ open: false });
  return (
    <Dialog open={s.open} onClose={close} wide title={s.food ? 'Ubah makanan saya' : 'Tambah makanan sendiri'}>
      {s.open && <Body key={s.food?.id ?? 'new'} food={s.food} close={close} />}
    </Dialog>
  );
}

function Body({ food, close }: { food?: FoodRecord; close: () => void }) {
  const [nameId, setNameId] = useState(food?.nameId ?? '');
  const [nameEn, setNameEn] = useState(food?.nameEn ?? '');
  const [category, setCategory] = useState<CategoryId>(food?.category ?? 'other');
  const [state, setState] = useState<ProcessingState>(food?.state ?? 'unspecified');
  const [basis, setBasis] = useState<FoodRecord['basis']>(food?.basis ?? 'per100g');
  const [vals, setVals] = useState<Partial<Record<NutrientKey, number | undefined>>>({ ...(food?.nutrients ?? {}) });
  const [bdd, setBdd] = useState<number | undefined>(food?.ediblePercent);
  const [density, setDensity] = useState<number | undefined>(food?.densityGPerMl);
  const [notes, setNotes] = useState(food?.notes ?? '');
  const [rows, setRows] = useState<ServingRow[]>((food?.servings ?? []).map((s) => ({ unit: s.unit, label: s.label, size: s.grams ?? s.ml, sizeUnit: s.grams !== undefined ? 'g' : 'ml' })));
  const [errors, setErrors] = useState<string[]>([]);
  const unit = basis === 'per100g' ? 'g' : 'mL';

  async function save() {
    const errs: string[] = [];
    if (!nameId.trim()) errs.push('Nama makanan wajib diisi.');
    const nutrients: FoodRecord['nutrients'] = {};
    for (const n of NUTRIENTS) {
      const v = vals[n.key];
      if (v === undefined) continue;
      if (!Number.isFinite(v) || v < 0) { errs.push(`${n.label} tidak boleh negatif.`); continue; }
      nutrients[n.key] = v;
    }
    if (nutrients.energyKcal === undefined && nutrients.protein === undefined && nutrients.carbs === undefined && nutrients.fat === undefined) errs.push('Isi minimal energi atau salah satu zat gizi makro.');
    const problem = sanityProblem(nutrients);
    if (problem) errs.push(`Periksa lagi angkanya: ${problem}.`);
    if (bdd !== undefined && (bdd <= 0 || bdd > 100)) errs.push('BDD harus antara 0 dan 100%.');
    if (density !== undefined && density <= 0) errs.push('Kerapatan harus lebih dari 0.');
    const servings: Serving[] = [];
    for (const r of rows) {
      if (r.size === undefined && !r.label.trim()) continue;
      if (r.size === undefined || r.size <= 0) { errs.push('Ukuran porsi harus lebih dari 0.'); continue; }
      servings.push({ unit: r.unit, label: r.label.trim() || `1 ${UNIT_LABEL[r.unit]}`, origin: 'user', ...(r.sizeUnit === 'g' ? { grams: r.size } : { ml: r.size }) });
    }
    if (errs.length) { setErrors(errs); return; }
    const now = new Date().toISOString();
    const id = food?.id ?? `custom:${uid()}`;
    try {
      await saveCustomFood({
        id, nameId: nameId.trim(), nameEn: nameEn.trim() || undefined, category, state, basis, nutrients,
        source: { kind: 'USER', reference: id }, quality: 'user', ediblePercent: bdd, densityGPerMl: density,
        servings: servings.length ? servings : undefined, notes: notes.trim() || undefined, custom: true, lastUpdated: now,
      });
      toast(food ? 'Perubahan disimpan.' : 'Makanan ditambahkan.');
      close();
    } catch (e) {
      toast(`Gagal menyimpan: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error');
    }
  }

  const field = (k: NutrientKey) => (
    <NumField key={k} label={NUTRIENT_BY_KEY[k].label} suffix={NUTRIENT_BY_KEY[k].unit === 'kcal' ? 'kkal' : NUTRIENT_BY_KEY[k].unit}
      value={vals[k]} onChange={(v) => setVals((p) => ({ ...p, [k]: v }))} />
  );

  return (
    <div className="stack">
      <Notice kind="info">Data ini diberi label “Data dari pengguna”. Salin angka dari label kemasan atau sumber Anda. <strong>Kosongkan kolom yang tidak diketahui</strong>: kolom kosong dianggap tidak tersedia, bukan nol.</Notice>
      <div className="cluster" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 240px' }}><Field label="Nama makanan" htmlFor="cf-name"><input id="cf-name" className="input" value={nameId} onChange={(e) => setNameId(e.target.value)} maxLength={120} /></Field></div>
        <div style={{ flex: '1 1 200px' }}><Field label="Nama Inggris (opsional)" htmlFor="cf-en"><input id="cf-en" className="input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={120} /></Field></div>
      </div>
      <div className="cluster" style={{ alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="cf-cat">Kategori</label>
          <select id="cf-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>{GROUP_IDS.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}</select></div>
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="cf-state">Cara pengolahan</label>
          <select id="cf-state" className="select" value={state} onChange={(e) => setState(e.target.value as ProcessingState)}>{(Object.keys(STATE_LABEL) as ProcessingState[]).map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}</select></div>
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="cf-basis">Nilai gizi dihitung</label>
          <select id="cf-basis" className="select" value={basis} onChange={(e) => setBasis(e.target.value as FoodRecord['basis'])}><option value="per100g">per 100 g</option><option value="per100ml">per 100 mL</option></select></div>
      </div>
      <h3>Nilai gizi per 100 {unit}</h3>
      <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 14 }}>{PRIMARY.map(field)}</div>
      <details>
        <summary className="strong" style={{ cursor: 'pointer' }}>Mineral, vitamin, dan lainnya</summary>
        <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 14, marginTop: 12 }}>
          {NUTRIENTS.filter((n) => !PRIMARY.includes(n.key)).map((n) => field(n.key))}
        </div>
      </details>
      <div className="cluster" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 200px' }}><NumField label="BDD (bagian dapat dimakan)" suffix="%" value={bdd} onChange={setBdd} hint="Opsional. Hanya jika sumber Anda menyebutnya." /></div>
        <div style={{ flex: '1 1 200px' }}><NumField label="Kerapatan" suffix="g/mL" value={density} onChange={setDensity} hint="Opsional. Isi hanya jika diketahui dari sumber." /></div>
      </div>
      <div className="stack-s">
        <div className="between"><h3>Ukuran porsi (opsional)</h3>
          {rows.length < 4 && <button type="button" className="btn btn-small" onClick={() => setRows([...rows, { unit: 'serving', label: '', size: undefined, sizeUnit: 'g' }])}><Plus size={14} /> Tambah ukuran</button>}</div>
        {rows.map((r, i) => (
          <div key={i} className="cluster" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 110px' }}><label htmlFor={`sv-u-${i}`}>Satuan</label>
              <select id={`sv-u-${i}`} className="select" value={r.unit} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, unit: e.target.value as ServingUnit } : x)))}>{SERVING_UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}</select></div>
            <div style={{ flex: '2 1 160px' }}><Field label="Keterangan" htmlFor={`sv-l-${i}`}><input id={`sv-l-${i}`} className="input" value={r.label} placeholder="mis. 1 potong sedang" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></Field></div>
            <div style={{ flex: '1 1 110px' }}><NumField label="Ukuran" value={r.size} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, size: v } : x)))} /></div>
            <div className="field" style={{ flex: '0 0 80px' }}><label htmlFor={`sv-s-${i}`}>Satuan ukuran</label>
              <select id={`sv-s-${i}`} className="select" value={r.sizeUnit} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, sizeUnit: e.target.value as 'g' | 'ml' } : x)))}><option value="g">g</option><option value="ml">mL</option></select></div>
            <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label="Hapus ukuran" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <Field label="Catatan sumber (opsional)" htmlFor="cf-notes" hint="Mis. “label Indomie goreng, kemasan 85 g” atau tautan resep.">
        <textarea id="cf-notes" className="textarea" maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {errors.length > 0 && <Notice kind="err"><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></Notice>}
      <div className="cluster" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={close}>Batal</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Simpan makanan</button>
      </div>
    </div>
  );
}
