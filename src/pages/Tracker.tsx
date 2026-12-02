import { useMemo, useState } from 'react';
import { CalendarDays, Camera, ChevronLeft, ChevronRight, CopyPlus, Droplets, Pencil, Plus, ScanBarcode, Sparkles, Trash2 } from 'lucide-react';
import type { DiaryEntry } from '../types/app';
import { entryNutrients, groupByDate, totalsFor } from '../services/nutrition/diary';
import { suggestMealsForGap } from '../services/nutrition/insights';
import { amountText } from '../services/entries';
import { allMeals, mealLabel } from '../services/meals';
import { diaryCol, foodsCol } from '../services/storage/db';
import { prefsStore } from '../services/storage/prefs';
import { href, useRoute } from '../hooks/route';
import { useCollection, usePrefs } from '../hooks/store';
import { openDiary, openProduct } from '../hooks/ui';
import { addDays, dateKey, formatDateLong, formatDateShort, lastDays, timeNow } from '../utils/date';
import { fmtNum } from '../utils/format';
import { uid } from '../utils/id';
import { TargetMetric } from '../components/dashboard/TargetMetric';
import { QualityBadge } from '../components/nutrition/badges';
import { EmptyState, Seg } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

type View = 'hari' | 'minggu' | 'bulan';

export default function Tracker() {
  const route = useRoute();
  const entries = useCollection(diaryCol);
  const storedFoods = useCollection(foodsCol);
  const prefs = usePrefs();
  const today = dateKey();
  const [date, setDate] = useState(() => route.params.get('d') ?? today);
  const [view, setView] = useState<View>('hari');
  const byDate = useMemo(() => groupByDate(entries), [entries]);
  const day = byDate.get(date) ?? [];
  const totals = useMemo(() => totalsFor(day), [day]);
  const t = prefs.targets;
  const waterMl = prefs.waterLog?.[date] ?? 0;
  const waterTarget = prefs.waterTargetMl ?? 2000;
  const suggestions = useMemo(() => suggestMealsForGap(day, prefs, storedFoods), [day, prefs, storedFoods]);

  const addWater = (delta: number) => {
    const next = Math.max(0, Math.min(20000, waterMl + delta));
    prefsStore.update({ waterLog: { ...(prefs.waterLog ?? {}), [date]: next } });
  };

  const meals = useMemo(() => {
    const list = allMeals(prefs);
    const known = new Set(list.map((m) => m.id));
    for (const e of day) if (!known.has(e.meal)) { known.add(e.meal); list.push({ id: e.meal, label: mealLabel(e.meal, prefs) }); }
    return list;
  }, [prefs, day]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); } catch (e) { toast(`Gagal: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error'); }
  };
  const duplicate = (e: DiaryEntry) => act(() => diaryCol.put({ ...e, id: uid(), time: timeNow(), createdAt: new Date().toISOString() }), 'Catatan diduplikasi.');
  const remove = (e: DiaryEntry) => { if (confirm(`Hapus catatan “${e.name}”?`)) void act(() => diaryCol.remove(e.id), 'Catatan dihapus.'); };
  const clearDay = () => { if (confirm(`Hapus ${day.length} catatan pada ${formatDateLong(date)}?`)) void act(() => diaryCol.removeMany(day.map((e) => e.id)), 'Catatan hari ini dihapus.'); };

  const span = view === 'minggu' ? 7 : 30;
  const days = useMemo(() => lastDays(span, today), [span, today]);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Catatan Harian</h1><p>Semua catatan tersimpan di perangkat ini. Ringkasan harian diperbarui otomatis setiap kali Anda mengubah catatan.</p></div>
        <Seg label="Tampilan" value={view} onChange={setView} options={[{ value: 'hari', label: 'Harian' }, { value: 'minggu', label: '7 hari' }, { value: 'bulan', label: '30 hari' }]} />
      </header>

      {view === 'hari' ? (
        <div className="stack-l">
          <div className="cluster" style={{ justifyContent: 'space-between' }}>
            <div className="cluster">
              <button type="button" className="btn btn-icon" aria-label="Hari sebelumnya" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></button>
              <div className="field"><label className="sr-only" htmlFor="t-date">Tanggal</label><input id="t-date" className="input" type="date" value={date} max="2999-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
              <button type="button" className="btn btn-icon" aria-label="Hari berikutnya" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={18} /></button>
              {date !== today && <button type="button" className="btn" onClick={() => setDate(today)}><CalendarDays size={16} /> Hari ini</button>}
            </div>
            <div className="cluster">
              <a className="btn" href={href('pindai')}><Camera size={16} /> AI Camera</a>
              <button type="button" className="btn" onClick={() => openProduct('pindai')}><ScanBarcode size={16} /> Barcode</button>
              <button type="button" className="btn btn-primary" onClick={() => openDiary({ mode: 'new', date })}><Plus size={16} /> Tambah makan</button>
            </div>
          </div>
          <h2>{formatDateLong(date)}</h2>

          <section aria-label="Total harian" className="metric-grid">
            <TargetMetric label="Energi" unit="kkal" total={totals.energyKcal} target={t.energyKcal} />
            <TargetMetric label="Protein" unit="g" total={totals.protein} target={t.protein} decimals={1} />
            <TargetMetric label="Karbohidrat" unit="g" total={totals.carbs} target={t.carbs} decimals={1} />
            <TargetMetric label="Lemak total" unit="g" total={totals.fat} target={t.fat} decimals={1} />
            <TargetMetric label="Serat" unit="g" total={totals.fiber} target={t.fiber} decimals={1} />
            <TargetMetric label="Gula" unit="g" total={totals.sugar} target={t.sugar} decimals={1} />
            <TargetMetric label="Natrium" unit="mg" total={totals.sodium} target={t.sodium} />
          </section>

          <section aria-label="Asupan air" className="panel between" style={{ flexWrap: 'wrap', padding: '14px 18px' }}>
            <div className="cluster">
              <Droplets size={20} color="var(--q-packaged)" aria-hidden="true" />
              <div>
                <div className="strong">Asupan Air Minum</div>
                <div className="small muted num">{fmtNum(waterMl, 0)} mL dari target {fmtNum(waterTarget, 0)} mL ({fmtNum(Math.min(100, (waterMl / waterTarget) * 100), 0)}%)</div>
              </div>
            </div>
            <div className="cluster">
              <button type="button" className="btn btn-small" onClick={() => addWater(250)}>+250 mL (1 gelas)</button>
              <button type="button" className="btn btn-small" onClick={() => addWater(500)}>+500 mL</button>
              {waterMl > 0 && <button type="button" className="btn btn-small btn-quiet" onClick={() => addWater(-250)}>−250 mL</button>}
            </div>
          </section>

          {suggestions.length > 0 && (
            <section aria-label="Saran pelengkap" className="panel stack-s" style={{ background: 'var(--lime-soft)', padding: '14px 18px' }}>
              <div className="cluster small strong"><Sparkles size={15} /> Saran makanan dari basis data Anda untuk melengkapi target hari ini <span className="muted">(bukan anjuran medis)</span></div>
              <div className="cluster">
                {suggestions.map((s) => (
                  <button
                    key={s.food.id}
                    type="button"
                    className="btn btn-small"
                    onClick={() => openDiary({ mode: 'new', date, item: { kind: 'food', food: s.food } })}
                  >
                    {s.food.nameId} <span className="tiny muted">({s.reason})</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {day.length === 0 && <EmptyState title="Belum ada catatan di hari ini" action={<button type="button" className="btn btn-primary" onClick={() => openDiary({ mode: 'new', date })}>Tambah makanan pertama</button>}>Catat apa yang Anda makan dan minum. Jumlahnya bisa dalam gram, mL, sendok, atau porsi.</EmptyState>}

          <div className="stack">
            {meals.map((m) => {
              const list = day.filter((e) => e.meal === m.id);
              const mt = totalsFor(list).energyKcal;
              return (
                <section key={m.id} aria-label={m.label} className="stack-s">
                  <div className="between" style={{ borderBottom: '2px solid var(--ink)', paddingBottom: 6 }}>
                    <h3>{m.label}</h3>
                    <div className="cluster"><span className="small num muted">{mt ? `${mt.partial ? '≥ ' : ''}${fmtNum(mt.value, 0)} kkal` : list.length ? 'energi n/a' : ''}</span>
                      <button type="button" className="btn btn-small" onClick={() => openDiary({ mode: 'new', date, meal: m.id })}><Plus size={14} /> Tambah</button></div>
                  </div>
                  {list.length === 0 ? <p className="small muted" style={{ padding: '2px 4px 8px' }}>Belum ada catatan.</p> : (
                    <div className="rows">
                      {list.map((e) => {
                        const n = entryNutrients(e);
                        return (
                          <div className="row" key={e.id} style={{ alignItems: 'flex-start' }}>
                            <div className="row-main">
                              <div className="row-title">{e.name}</div>
                              <div className="small muted">{e.time} · {amountText(e)}{e.note ? ` · ${e.note}` : ''}</div>
                              <div className="meta"><QualityBadge quality={e.quality} short />{e.estimated && <QualityBadge quality="estimated" short />}<span className="tiny muted">{e.sourceLabel}</span></div>
                            </div>
                            <div className="num small" style={{ textAlign: 'right', flex: '0 0 auto' }}>
                              <div><strong>{n.energyKcal !== undefined ? fmtNum(n.energyKcal, 0) : '—'}</strong> kkal</div>
                              <div className="muted">{n.protein !== undefined ? `${fmtNum(n.protein, 1)} g protein` : 'protein n/a'}</div>
                            </div>
                            <div className="cluster" style={{ gap: 0, flexWrap: 'nowrap' }}>
                              <select className="select" style={{ width: 'auto', minHeight: 34, padding: '2px 6px', fontSize: 13 }} aria-label={`Pindahkan ${e.name} ke waktu makan lain`} value={e.meal}
                                onChange={(ev) => void act(() => diaryCol.put({ ...e, meal: ev.target.value }), 'Dipindahkan.')}>
                                {meals.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                              </select>
                              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Ubah ${e.name}`} onClick={() => openDiary({ mode: 'edit', entry: e })}><Pencil size={16} /></button>
                              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Duplikat ${e.name}`} onClick={() => void duplicate(e)}><CopyPlus size={16} /></button>
                              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${e.name}`} onClick={() => remove(e)}><Trash2 size={16} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          {day.length > 0 && <div><button type="button" className="btn btn-danger btn-small" onClick={clearDay}><Trash2 size={14} /> Hapus semua catatan hari ini</button></div>}
        </div>
      ) : (
        <section className="stack" aria-label={`Riwayat ${span} hari`}>
          {entries.length === 0 ? <EmptyState title="Belum ada riwayat">Riwayat muncul setelah Anda mencatat makanan.</EmptyState> : (
            <>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel data, geser untuk melihat kolom lain">
                <table>
                  <thead><tr><th>Tanggal</th><th className="n">Catatan</th><th className="n">Energi (kkal)</th><th className="n">Protein (g)</th><th className="n">Karbo (g)</th><th className="n">Lemak (g)</th></tr></thead>
                  <tbody>
                    {[...days].reverse().map((d) => {
                      const list = byDate.get(d);
                      const tt = list ? totalsFor(list) : undefined;
                      const cell = (x: { value: number; partial: boolean } | undefined, dec: number) => (x ? `${x.partial ? '≥ ' : ''}${fmtNum(x.value, dec)}` : '—');
                      return (
                        <tr key={d} className="click" tabIndex={0} onClick={() => { setDate(d); setView('hari'); }} onKeyDown={(e) => { if (e.key === 'Enter') { setDate(d); setView('hari'); } }}>
                          <td>{formatDateShort(d)}{d === today && <span className="muted"> · hari ini</span>}</td>
                          <td className="n">{list?.length ?? 0}</td><td className="n">{cell(tt?.energyKcal, 0)}</td><td className="n">{cell(tt?.protein, 1)}</td><td className="n">{cell(tt?.carbs, 1)}</td><td className="n">{cell(tt?.fat, 1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="small muted">Tanda “—” berarti tidak ada catatan atau tidak ada data zat gizi itu, bukan nol. Klik baris untuk membuka harinya.</p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
