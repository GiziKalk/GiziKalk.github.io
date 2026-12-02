import { useMemo, useState } from 'react';
import type { DiaryEntry, QtyState, Recipe } from '../../types/app';
import type { FoodRecord } from '../../types/nutrition';
import { computeRecipe } from '../../services/nutrition/engine';
import { entryNutrients } from '../../services/nutrition/diary';
import { defaultUnit } from '../../services/nutrition/units';
import { entryFromFood, entryFromRecipe, type When } from '../../services/entries';
import { allMeals, mealLabel, suggestMeal } from '../../services/meals';
import { diaryCol, recipesCol } from '../../services/storage/db';
import { diaryDialog, type DiaryItem } from '../../hooks/ui';
import { useCollection, usePrefs, useStore } from '../../hooks/store';
import { dateKey, timeNow } from '../../utils/date';
import { uid } from '../../utils/id';
import { fmtNum } from '../../utils/format';
import { FoodPicker } from '../food/FoodPicker';
import { QualityBadge, SourceLine } from '../nutrition/badges';
import { QuantityEditor } from '../nutrition/QuantityEditor';
import { Dialog } from '../ui/Dialog';
import { Field, NumField, Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

const seqOf = new WeakMap<object, number>();
let seqCounter = 0;

export function AddToDiaryDialog() {
  const req = useStore(diaryDialog);
  const close = () => diaryDialog.set(null);
  if (req && !seqOf.has(req)) seqOf.set(req, (seqCounter += 1));
  return (
    <Dialog open={req !== null} onClose={close} wide title={req?.mode === 'edit' ? 'Ubah catatan makan' : 'Tambah ke catatan harian'}>
      {req && <Body key={seqOf.get(req)} req={req} close={close} />}
    </Dialog>
  );
}

function Preview({ entry }: { entry: Omit<DiaryEntry, 'id' | 'createdAt'> }) {
  const n = entryNutrients({ ...entry, id: 'p', createdAt: '' });
  const bits: [string, number | undefined, string, number][] = [['Energi', n.energyKcal, 'kkal', 0], ['Protein', n.protein, 'g', 1], ['Karbohidrat', n.carbs, 'g', 1], ['Lemak', n.fat, 'g', 1]];
  return (
    <div className="panel" style={{ background: 'var(--ivory)' }}>
      <div className="cluster" style={{ gap: 22 }}>
        {bits.map(([label, v, unit, d]) => (
          <div key={label}>
            <div className="small muted">{label}</div>
            <div className="strong num">{v === undefined ? <span className="muted small">tidak tersedia</span> : <>{fmtNum(v, d)} {unit}</>}</div>
          </div>
        ))}
      </div>
      <div className="cluster" style={{ marginTop: 10 }}>
        <QualityBadge quality={entry.quality} />
        {entry.estimated && <QualityBadge quality="estimated" label="Memakai ukuran perkiraan" />}
      </div>
    </div>
  );
}

function Body({ req, close }: { req: NonNullable<ReturnType<typeof diaryDialog.get>>; close: () => void }) {
  const prefs = usePrefs();
  const recipes = useCollection(recipesCol);
  const allEntries = useCollection(diaryCol);
  const editing = req.mode === 'edit' ? req.entry : undefined;
  const initialItem = req.mode === 'new' ? req.item : undefined;
  const [item, setItem] = useState<DiaryItem | undefined>(initialItem);
  const [tab, setTab] = useState<'cari' | 'resep' | 'sering'>('cari');
  const [qty, setQty] = useState<QtyState>(() => (initialItem?.kind === 'food' && initialItem.qty ? initialItem.qty : { qty: 100, unit: initialItem?.kind === 'food' ? defaultUnit(initialItem.food) : 'g' }));
  const [servings, setServings] = useState<number | undefined>(1);
  const [editAmount, setEditAmount] = useState<number | undefined>(editing?.amount);
  const [when, setWhen] = useState(() => {
    const time = editing?.time ?? timeNow();
    const presetDate = req.mode === 'new' ? req.date : undefined;
    const presetMeal = req.mode === 'new' ? req.meal : undefined;
    return { date: editing?.date ?? presetDate ?? dateKey(), time, meal: editing?.meal ?? presetMeal ?? suggestMeal(time), note: editing?.note ?? '' };
  });
  const meals = allMeals(prefs);
  const whenFull: When = { date: when.date, time: when.time, meal: when.meal, note: when.note.trim() || undefined };

  const frequentEntries = useMemo(() => {
    const counts = new Map<string, { entry: DiaryEntry; count: number }>();
    const sorted = [...allEntries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const e of sorted) {
      const key = `${e.name}|${e.amount}|${e.basis.unit}`;
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { entry: e, count: 1 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  }, [allEntries]);

  const recipeResult = useMemo(() => (item?.kind === 'recipe' ? computeRecipe(item.recipe, { cupMl: prefs.cupMl }) : undefined), [item, prefs.cupMl]);

  const built = useMemo(() => {
    if (editing) {
      if (editAmount === undefined || !(editAmount > 0)) return { error: 'Isi jumlah lebih dari 0.' };
      return { entry: { ...editing, amount: editAmount, ...whenFull } as Omit<DiaryEntry, 'id' | 'createdAt'> };
    }
    if (!item) return { error: 'Pilih makanan atau resep terlebih dahulu.' };
    if (item.kind === 'food') return entryFromFood(item.food, qty, prefs.cupMl, whenFull);
    return entryFromRecipe(item.recipe.name || 'Resep tanpa nama', item.recipe.id, recipeResult!, servings ?? Number.NaN, whenFull);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, editAmount, item, qty, servings, recipeResult, prefs.cupMl, when]);

  const save = async () => {
    if ('error' in built) { toast(built.error, 'error'); return; }
    try {
      const e = built.entry as DiaryEntry;
      await diaryCol.put({ ...e, id: editing?.id ?? uid(), createdAt: editing?.createdAt ?? new Date().toISOString() });
      toast(editing ? 'Catatan diperbarui.' : `Ditambahkan ke ${mealLabel(when.meal, prefs)}.`);
      close();
    } catch (err) {
      toast(`Gagal menyimpan: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`, 'error');
    }
  };

  const chosen = item?.kind === 'food' ? item.food : undefined;
  return (
    <div className="stack">
      {editing ? (
        <div className="stack-s">
          <div><div className="row-title">{editing.name}</div><div className="small muted">{editing.sourceLabel}</div></div>
          <NumField label={`Jumlah (${editing.basis.unit === 'serving' ? 'porsi' : editing.basis.unit === 'ml' ? 'mL' : 'g'})`} value={editAmount} onChange={setEditAmount} />
        </div>
      ) : !item ? (
        <div className="stack-s">
          <div className="seg" role="group" aria-label="Sumber">
            <button type="button" aria-pressed={tab === 'cari'} onClick={() => setTab('cari')}>Cari makanan</button>
            <button type="button" aria-pressed={tab === 'sering'} onClick={() => setTab('sering')}>Baru / Sering ({frequentEntries.length})</button>
            <button type="button" aria-pressed={tab === 'resep'} onClick={() => setTab('resep')}>Resep ({recipes.length})</button>
          </div>
          {tab === 'cari' ? (
            <FoodPicker autoFocus onPick={(food: FoodRecord) => { setItem({ kind: 'food', food }); setQty({ qty: 100, unit: defaultUnit(food) }); }} />
          ) : tab === 'sering' ? (
            frequentEntries.length === 0 ? (
              <p className="muted">Belum ada riwayat makanan yang sering dicatat.</p>
            ) : (
              <div className="rows">
                {frequentEntries.map(({ entry: e, count }) => (
                  <button
                    key={e.id}
                    type="button"
                    className="row-pick"
                    onClick={() => {
                      void diaryCol.put({
                        ...e,
                        id: uid(),
                        date: when.date,
                        time: when.time,
                        meal: when.meal,
                        createdAt: new Date().toISOString(),
                      }).then(() => {
                        toast(`${e.name} ditambahkan ke ${mealLabel(when.meal, prefs)}.`);
                        close();
                      });
                    }}
                  >
                    <span className="row-main">
                      <span className="row-title">{e.name}</span>
                      <span className="small muted"> · {e.measure ?? `${e.amount} ${e.basis.unit}`} · {count}× dicatat</span>
                    </span>
                    <span className="small num muted">Tambah cepat</span>
                  </button>
                ))}
              </div>
            )
          ) : recipes.length === 0 ? (
            <p className="muted">Belum ada resep tersimpan. Buat di halaman Pembuat Resep.</p>
          ) : (
            <div className="rows">
              {[...recipes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((r: Recipe) => (
                <button key={r.id} type="button" className="row-pick" onClick={() => setItem({ kind: 'recipe', recipe: r })}>
                  <span className="row-main"><span className="row-title">{r.name || 'Resep tanpa nama'}</span><span className="small muted"> · {r.ingredients.length} bahan · {r.kind === 'beverage' ? 'minuman' : 'makanan'}</span></span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="stack-s">
          <div className="between">
            <div>
              <div className="row-title">{item.kind === 'food' ? item.food.nameId : item.recipe.name || 'Resep tanpa nama'}</div>
              {chosen && <SourceLine food={chosen} />}
            </div>
            {!initialItem && <button type="button" className="btn btn-small" onClick={() => setItem(undefined)}>Ganti</button>}
          </div>
          {item.kind === 'food' ? (
            <QuantityEditor food={item.food} value={qty} onChange={setQty} cupMl={prefs.cupMl} />
          ) : (
            <>
              <NumField label="Jumlah porsi yang dimakan" suffix="porsi" value={servings} onChange={setServings} />
              {recipeResult && recipeResult.errors.length > 0 && <Notice kind="err">{recipeResult.errors.join(' ')}</Notice>}
              {recipeResult?.estimated && <Notice>Sebagian nilai resep memakai perkiraan, jadi hasilnya juga perkiraan.</Notice>}
            </>
          )}
        </div>
      )}

      {(editing || item) && (
        <>
          <div className="cluster" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 160px' }}>
              <label htmlFor="d-meal">Waktu makan</label>
              <select id="d-meal" className="select" value={when.meal} onChange={(e) => setWhen({ ...when, meal: e.target.value })}>
                {meals.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                {!meals.some((m) => m.id === when.meal) && <option value={when.meal}>{mealLabel(when.meal, prefs)}</option>}
              </select>
            </div>
            <div className="field" style={{ flex: '1 1 150px' }}>
              <label htmlFor="d-date">Tanggal</label>
              <input id="d-date" className="input" type="date" value={when.date} onChange={(e) => e.target.value && setWhen({ ...when, date: e.target.value })} />
            </div>
            <div className="field" style={{ flex: '0 1 120px' }}>
              <label htmlFor="d-time">Jam</label>
              <input id="d-time" className="input" type="time" value={when.time} onChange={(e) => e.target.value && setWhen({ ...when, time: e.target.value })} />
            </div>
          </div>
          <Field label="Catatan (opsional)" htmlFor="d-note">
            <input id="d-note" className="input" maxLength={200} value={when.note} onChange={(e) => setWhen({ ...when, note: e.target.value })} />
          </Field>
          {'entry' in built ? <Preview entry={built.entry} /> : item && <p className="err" role="alert">{built.error}</p>}
          <div className="cluster" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={close}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={'error' in built} onClick={() => void save()}>{editing ? 'Simpan perubahan' : 'Tambahkan'}</button>
          </div>
        </>
      )}
    </div>
  );
}
