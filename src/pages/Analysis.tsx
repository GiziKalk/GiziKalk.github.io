import { useMemo, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import type { NutrientKey } from '../types/nutrition';
import { groupByDate, macroEnergyShare, totalsFor } from '../services/nutrition/diary';
import { scaleTotals } from '../services/nutrition/engine';
import { generateNutritionInsights } from '../services/nutrition/insights';
import { NUTRIENT_BY_KEY } from '../services/nutrition/nutrients';
import { mealLabel } from '../services/meals';
import { diaryCol } from '../services/storage/db';
import { useCollection, usePrefs } from '../hooks/store';
import { dateKey, formatDateLong, lastDays } from '../utils/date';
import { fmtNum } from '../utils/format';
import { ChartBox, EnergyBars, MacroDonut, MacroLines, MealBars, ProteinLine } from '../components/charts/lazy';
import { MACRO_COLORS } from '../components/charts/shared';
import { EmptyState, Seg } from '../components/ui/controls';
import { dayPoints } from './Dashboard';

type Period = 'hari' | 'minggu' | 'bulan';
const COMPARE: NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const TARGET_OF: Partial<Record<NutrientKey, 'energyKcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium'>> = { energyKcal: 'energyKcal', protein: 'protein', carbs: 'carbs', fat: 'fat', fiber: 'fiber', sugar: 'sugar', sodium: 'sodium' };

export default function Analysis() {
  const entries = useCollection(diaryCol);
  const prefs = usePrefs();
  const today = dateKey();
  const [period, setPeriod] = useState<Period>('minggu');
  const [date, setDate] = useState(today);
  const byDate = useMemo(() => groupByDate(entries), [entries]);

  const days = useMemo(() => (period === 'hari' ? [date] : lastDays(period === 'minggu' ? 7 : 30, today)), [period, date, today]);
  const inRange = useMemo(() => days.flatMap((d) => byDate.get(d) ?? []), [days, byDate]);
  const recordedDays = days.filter((d) => byDate.has(d)).length;
  const totals = useMemo(() => totalsFor(inRange), [inRange]);
  const avg = useMemo(() => (recordedDays > 0 ? scaleTotals(totals, 1 / recordedDays) : {}), [totals, recordedDays]);
  const share = macroEnergyShare(totals);
  const points = useMemo(() => dayPoints(byDate, days), [byDate, days]);
  const mealData = useMemo(() => {
    const m = new Map<string, typeof inRange>();
    for (const e of inRange) m.set(e.meal, [...(m.get(e.meal) ?? []), e]);
    return [...m.entries()].map(([id, list]) => ({ meal: mealLabel(id, prefs), kcal: totalsFor(list).energyKcal?.value ?? 0 })).filter((x) => x.kcal > 0).sort((a, b) => b.kcal - a.kcal);
  }, [inRange, prefs]);
  const title = period === 'hari' ? formatDateLong(date) : `${period === 'minggu' ? '7' : '30'} hari terakhir`;
  const insights = useMemo(
    () => generateNutritionInsights(entries, prefs, today, lastDays(7, today)),
    [entries, prefs, today],
  );

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Analisis Gizi</h1><p>Semua grafik dibuat dari catatan yang benar-benar Anda simpan. Tidak ada data contoh. Target hanya patokan pribadi Anda dan bukan anjuran medis.</p></div>
        <div className="cluster">
          {period === 'hari' && <div className="field"><label className="sr-only" htmlFor="a-date">Tanggal</label><input id="a-date" className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>}
          <Seg label="Periode" value={period} onChange={setPeriod} options={[{ value: 'hari', label: 'Harian' }, { value: 'minggu', label: 'Mingguan' }, { value: 'bulan', label: 'Bulanan' }]} />
        </div>
      </header>

      {inRange.length === 0 ? (
        <EmptyState title="Belum ada data untuk dianalisis">Tidak ada catatan pada {title.toLowerCase()}. Catat makanan di halaman Catatan Harian, lalu kembali ke sini.</EmptyState>
      ) : (
        <div className="stack-l">
          <p className="muted">{title} · {inRange.length} catatan pada {recordedDays} hari tercatat</p>

          {insights.length > 0 && (
            <section className="stack-s" aria-labelledby="a-insights">
              <h2 id="a-insights"><Lightbulb size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Wawasan dari catatan Anda</h2>
              <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                {insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="panel stack-s"
                    style={{
                      padding: 14,
                      borderColor: ins.tone === 'warn' ? '#d9a441' : ins.tone === 'good' ? 'var(--forest)' : 'var(--line)',
                      background: ins.tone === 'good' ? 'var(--lime-soft)' : 'var(--surface)',
                    }}
                  >
                    <div className="strong small">{ins.title}</div>
                    <div className="tiny muted">{ins.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="two-even">
            <section className="stack-s" aria-labelledby="a-macro">
              <h2 id="a-macro">Distribusi makronutrien</h2>
              {share ? (
                <>
                  <ChartBox label="Diagram donat sumber energi dari protein, karbohidrat, dan lemak" height={230}>
                    <MacroDonut data={[
                      { name: 'Protein', kcal: share.kcal.protein, grams: totals.protein?.value ?? 0, color: MACRO_COLORS.protein },
                      { name: 'Karbohidrat', kcal: share.kcal.carbs, grams: totals.carbs?.value ?? 0, color: MACRO_COLORS.carbs },
                      { name: 'Lemak', kcal: share.kcal.fat, grams: totals.fat?.value ?? 0, color: MACRO_COLORS.fat },
                    ]} />
                  </ChartBox>
                  <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel data, geser untuk melihat kolom lain"><table><thead><tr><th>Zat</th><th className="n">Gram</th><th className="n">kkal*</th><th className="n">Porsi energi</th></tr></thead><tbody>
                    {([['Protein', totals.protein, share.kcal.protein, share.protein, MACRO_COLORS.protein], ['Karbohidrat', totals.carbs, share.kcal.carbs, share.carbs, MACRO_COLORS.carbs], ['Lemak', totals.fat, share.kcal.fat, share.fat, MACRO_COLORS.fat]] as const).map(([n, tt, k, p, c]) => (
                      <tr key={n}><td><span className="dot" style={{ background: c, marginRight: 6 }} />{n}</td><td className="n">{tt?.partial ? '≥ ' : ''}{fmtNum(tt?.value ?? 0, 1)}</td><td className="n">{fmtNum(k, 0)}</td><td className="n">{fmtNum(p * 100, 0)}%</td></tr>
                    ))}
                  </tbody></table></div>
                  <p className="tiny muted">*Perkiraan dengan faktor 4/4/9 kkal per gram. Bukan nilai energi dari sumber data.</p>
                </>
              ) : <EmptyState title="Data makro belum lengkap">Butuh entri yang memuat protein, karbohidrat, dan lemak.</EmptyState>}
            </section>
            <section className="stack-s" aria-labelledby="a-meal">
              <h2 id="a-meal">Komposisi per waktu makan</h2>
              {mealData.length ? <ChartBox label="Diagram batang energi per waktu makan" height={Math.max(180, mealData.length * 44 + 40)}><MealBars data={mealData} /></ChartBox> : <EmptyState title="Belum ada data energi">Entri belum memuat data energi.</EmptyState>}
            </section>
          </div>

          {period !== 'hari' && (
            <div className="stack-l">
              <section className="stack-s" aria-labelledby="a-energy"><h2 id="a-energy">Asupan energi harian (kkal)</h2><ChartBox label="Grafik batang energi harian"><EnergyBars data={points} target={prefs.targets.energyKcal} /></ChartBox></section>
              <div className="two-even">
                <section className="stack-s" aria-labelledby="a-protein"><h2 id="a-protein">Tren protein (g)</h2><ChartBox label="Grafik garis protein harian"><ProteinLine data={points} /></ChartBox></section>
                <section className="stack-s" aria-labelledby="a-macros"><h2 id="a-macros">Protein, karbohidrat, lemak (g)</h2><ChartBox label="Grafik garis tren makronutrien harian"><MacroLines data={points} /></ChartBox></section>
              </div>
              <p className="small muted">Hari tanpa catatan tidak digambar sebagai nol.</p>
            </div>
          )}

          <section className="stack-s" aria-labelledby="a-cmp">
            <h2 id="a-cmp">Perbandingan asupan</h2>
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel data, geser untuk melihat kolom lain"><table>
              <thead><tr><th>Zat gizi</th><th className="n">{period === 'hari' ? 'Total hari ini' : `Total ${days.length} hari`}</th><th className="n">Rata-rata per hari tercatat</th><th className="n">Target Anda</th><th className="n">Rata-rata vs target</th></tr></thead>
              <tbody>
                {COMPARE.map((k) => {
                  const def = NUTRIENT_BY_KEY[k];
                  const tk = TARGET_OF[k];
                  const target = tk ? prefs.targets[tk] : undefined;
                  const a = avg[k]; const tot = totals[k];
                  return (
                    <tr key={k}>
                      <td className="strong">{def.label} <span className="muted tiny">({def.unit === 'kcal' ? 'kkal' : def.unit})</span></td>
                      <td className="n">{tot ? `${tot.partial ? '≥ ' : ''}${fmtNum(tot.value, def.decimals)}` : <span className="muted tiny">Data tidak tersedia</span>}</td>
                      <td className="n">{a ? `${a.partial ? '≥ ' : ''}${fmtNum(a.value, def.decimals)}` : '—'}</td>
                      <td className="n">{target !== undefined ? fmtNum(target, def.decimals) : <span className="muted tiny">belum diatur</span>}</td>
                      <td className="n">{a && target !== undefined ? `${a.value - target >= 0 ? '+' : '−'}${fmtNum(Math.abs(a.value - target), def.decimals)}` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </section>
        </div>
      )}
    </div>
  );
}
