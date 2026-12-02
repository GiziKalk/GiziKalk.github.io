import { useMemo, useState } from 'react';
import { Calculator, Camera, ChartColumn, ChefHat, NotebookPen, ScanBarcode } from 'lucide-react';
import type { DiaryEntry } from '../types/app';
import { entryNutrients, groupByDate, macroEnergyShare, totalsFor } from '../services/nutrition/diary';
import { amountText } from '../services/entries';
import { mealLabel } from '../services/meals';
import { diaryCol } from '../services/storage/db';
import { href } from '../hooks/route';
import { useCollection, usePrefs } from '../hooks/store';
import { openDiary, openProduct } from '../hooks/ui';
import { dateKey, formatDateLong, formatDateShort, greeting, lastDays } from '../utils/date';
import { fmtNum } from '../utils/format';
import { ChartBox, EnergyBars, MacroDonut, ProteinLine } from '../components/charts/lazy';
import { MACRO_COLORS, type DayPoint } from '../components/charts/shared';
import { TargetMetric } from '../components/dashboard/TargetMetric';
import { QualityBadge } from '../components/nutrition/badges';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { EmptyState, Seg } from '../components/ui/controls';

export function dayPoints(byDate: Map<string, DiaryEntry[]>, days: string[]): DayPoint[] {
  return days.map((d) => {
    const list = byDate.get(d);
    const t = list ? totalsFor(list) : undefined;
    return { label: formatDateShort(d), kcal: t?.energyKcal?.value ?? null, protein: t?.protein?.value ?? null, carbs: t?.carbs?.value ?? null, fat: t?.fat?.value ?? null };
  });
}

export default function Dashboard() {
  const entries = useCollection(diaryCol);
  const prefs = usePrefs();
  const [range, setRange] = useState<7 | 30>(7);
  const today = dateKey();
  const byDate = useMemo(() => groupByDate(entries), [entries]);
  const todays = byDate.get(today);
  const totals = useMemo(() => totalsFor(todays ?? []), [todays]);
  const share = macroEnergyShare(totals);
  const recent = useMemo(() => [...entries].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.createdAt.localeCompare(a.createdAt)).slice(0, 8), [entries]);
  const series = useMemo(() => dayPoints(byDate, lastDays(range)), [byDate, range]);
  const hasHistory = series.some((s) => s.kcal !== null || s.protein !== null);
  const energy = totals.energyKcal;
  const t = prefs.targets;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{greeting()}</h1>
          <p>{formatDateLong(today)}. {todays?.length ? `${todays.length} catatan makan hari ini.` : 'Belum ada catatan hari ini.'}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openDiary()}>Tambah makanan cepat</button>
      </header>

      <div className="stack-l">
        <section aria-labelledby="h-today" className="stack">
          <h2 id="h-today" className="sr-only">Ringkasan hari ini</h2>
          <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div>
              <div className="hero-num num">{energy ? <>{energy.partial && <span title="Sebagian entri tidak memiliki data energi, jadi angka adalah batas bawah.">≥ </span>}<AnimatedNumber value={energy.value} /></> : '—'}</div>
              <div className="muted">kkal dikonsumsi hari ini{energy && t.energyKcal ? ` · target ${fmtNum(t.energyKcal, 0)} kkal` : ''}</div>
            </div>
            {share && (
              <div style={{ minWidth: 220, flex: '0 1 340px' }}>
                <div className="strip" role="img" aria-label={`Sumber energi: protein ${fmtNum(share.protein * 100, 0)} persen, karbohidrat ${fmtNum(share.carbs * 100, 0)} persen, lemak ${fmtNum(share.fat * 100, 0)} persen`}>
                  <span style={{ width: `${share.protein * 100}%`, background: MACRO_COLORS.protein }} />
                  <span style={{ width: `${share.carbs * 100}%`, background: MACRO_COLORS.carbs }} />
                  <span style={{ width: `${share.fat * 100}%`, background: MACRO_COLORS.fat }} />
                </div>
                <div className="small muted num" style={{ marginTop: 6 }}>Protein {fmtNum(share.protein * 100, 0)}% · Karbo {fmtNum(share.carbs * 100, 0)}% · Lemak {fmtNum(share.fat * 100, 0)}%</div>
              </div>
            )}
          </div>
          <hr className="rule" />
          <div className="metric-grid">
            <TargetMetric label="Protein" unit="g" total={totals.protein} target={t.protein} decimals={1} />
            <TargetMetric label="Karbohidrat" unit="g" total={totals.carbs} target={t.carbs} decimals={1} />
            <TargetMetric label="Lemak total" unit="g" total={totals.fat} target={t.fat} decimals={1} />
            <TargetMetric label="Serat" unit="g" total={totals.fiber} target={t.fiber} decimals={1} />
            <TargetMetric label="Gula" unit="g" total={totals.sugar} target={t.sugar} decimals={1} />
            <TargetMetric label="Natrium" unit="mg" total={totals.sodium} target={t.sodium} />
          </div>
          {Object.keys(t).length === 0 && <p className="small muted">Target bersifat opsional dan hanya Anda yang menentukannya, bukan anjuran medis. Atur di <a href={href('pengaturan')}>Pengaturan</a>.</p>}
        </section>

        <section aria-labelledby="h-quick" className="stack-s">
          <h2 id="h-quick">Aksi cepat</h2>
          <div className="cluster">
            <a className="btn btn-primary" href={href('pindai')}><Camera size={16} /> AI Food Camera</a>
            <button type="button" className="btn" onClick={() => openProduct('pindai')}><ScanBarcode size={16} /> Scan barcode</button>
            <a className="btn" href={href('kalkulator')}><Calculator size={16} /> Hitung makanan</a>
            <a className="btn" href={href('resep')}><ChefHat size={16} /> Buat resep</a>
            <button type="button" className="btn" onClick={() => openDiary()}><NotebookPen size={16} /> Tambah makan</button>
            <a className="btn" href={href('analisis')}><ChartColumn size={16} /> Lihat analisis</a>
          </div>
        </section>

        <div className="two-even">
          <section aria-labelledby="h-macro" className="stack-s">
            <h2 id="h-macro">Sebaran makronutrien hari ini</h2>
            {share ? (
              <div className="cluster" style={{ alignItems: 'center' }}>
                <div style={{ width: 170, height: 170, flex: '0 0 auto' }}>
                  <ChartBox label="Diagram donat sumber energi hari ini" height={170}>
                    <MacroDonut data={[
                      { name: 'Protein', kcal: share.kcal.protein, grams: totals.protein?.value ?? 0, color: MACRO_COLORS.protein },
                      { name: 'Karbohidrat', kcal: share.kcal.carbs, grams: totals.carbs?.value ?? 0, color: MACRO_COLORS.carbs },
                      { name: 'Lemak', kcal: share.kcal.fat, grams: totals.fat?.value ?? 0, color: MACRO_COLORS.fat },
                    ]} />
                  </ChartBox>
                </div>
                <table style={{ fontSize: 13 }}>
                  <thead><tr><th>Zat</th><th className="n">g</th><th className="n">kkal*</th></tr></thead>
                  <tbody>
                    {([['Protein', totals.protein, share.kcal.protein, MACRO_COLORS.protein], ['Karbohidrat', totals.carbs, share.kcal.carbs, MACRO_COLORS.carbs], ['Lemak', totals.fat, share.kcal.fat, MACRO_COLORS.fat]] as const).map(([n, tt, k, c]) => (
                      <tr key={n}><td><span className="dot" style={{ background: c, marginRight: 6 }} />{n}</td><td className="n">{fmtNum(tt?.value ?? 0, 1)}</td><td className="n">{fmtNum(k, 0)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="Belum ada data makro">Catat makanan yang memiliki data protein, karbohidrat, dan lemak untuk melihat sebarannya.</EmptyState>
            )}
            {share && <p className="tiny muted">*Kontribusi energi dari makro diperkirakan dengan faktor 4/4/9 kkal per gram. Ini bukan nilai energi dari sumber data.</p>}
          </section>

          <section aria-labelledby="h-recent" className="stack-s">
            <div className="section-title"><h2 id="h-recent">Aktivitas terbaru</h2><a className="small" href={href('catatan')}>Buka catatan</a></div>
            {recent.length === 0 ? (
              <EmptyState title="Belum ada catatan">Tambahkan makanan pertama Anda untuk mulai melacak.</EmptyState>
            ) : (
              <div className="rows">
                {recent.map((e) => {
                  const n = entryNutrients(e);
                  return (
                    <div className="row" key={e.id}>
                      <div className="row-main">
                        <div className="row-title">{e.name}</div>
                        <div className="small muted">{mealLabel(e.meal, prefs)} · {amountText(e)} · {e.date === today ? 'hari ini' : formatDateShort(e.date)} {e.time}</div>
                        <div className="meta"><QualityBadge quality={e.quality} short />{e.estimated && <QualityBadge quality="estimated" short />}</div>
                      </div>
                      <div className="num small" style={{ textAlign: 'right' }}>
                        <div><strong>{n.energyKcal !== undefined ? fmtNum(n.energyKcal, 0) : '—'}</strong> kkal</div>
                        <div className="muted">{n.protein !== undefined ? `${fmtNum(n.protein, 1)} g protein` : 'protein n/a'}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <section aria-labelledby="h-week" className="stack">
          <div className="section-title">
            <h2 id="h-week">Ikhtisar {range} hari</h2>
            <Seg label="Rentang" value={String(range) as '7' | '30'} onChange={(v) => setRange(Number(v) as 7 | 30)} options={[{ value: '7', label: '7 hari' }, { value: '30', label: '30 hari' }]} />
          </div>
          {hasHistory ? (
            <div className="two-even">
              <div><div className="small strong" style={{ marginBottom: 6 }}>Energi harian (kkal)</div><ChartBox label={`Grafik batang energi ${range} hari terakhir`}><EnergyBars data={series} target={t.energyKcal} /></ChartBox></div>
              <div><div className="small strong" style={{ marginBottom: 6 }}>Protein harian (g)</div><ChartBox label={`Grafik garis protein ${range} hari terakhir`}><ProteinLine data={series} /></ChartBox></div>
            </div>
          ) : (
            <EmptyState title="Belum ada riwayat">Grafik hanya memakai catatan yang benar-benar Anda simpan. Setelah ada catatan, riwayat harian muncul di sini.</EmptyState>
          )}
          <p className="small muted">Hari tanpa catatan atau tanpa data zat gizi tidak digambar sebagai nol.</p>
        </section>
      </div>
    </div>
  );
}
