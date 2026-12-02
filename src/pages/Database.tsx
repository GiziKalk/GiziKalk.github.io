import { useMemo, useState } from 'react';
import { GitCompareArrows, Library, ScanBarcode, Search, X } from 'lucide-react';
import { CATEGORY_CHIPS, STATE_LABEL } from '../services/food-database/classify';
import { searchFoods } from '../services/food-database/search';
import { foodsCol } from '../services/storage/db';
import { href } from '../hooks/route';
import { useCollection, useDebounced, useFoodIndex, useStore } from '../hooks/store';
import { compareStore, customFoodDialog, foodDetail, importDialog, openProduct, toggleCompare } from '../hooks/ui';
import type { ProcessingState, SourceKind } from '../types/nutrition';
import { fmtNum } from '../utils/format';
import { QualityBadge, SOURCE_LABEL, StateBadge, basisText } from '../components/nutrition/badges';
import { EmptyState } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

export default function Database() {
  const index = useFoodIndex();
  const stored = useCollection(foodsCol);
  const compare = useStore(compareStore);
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<string | undefined>();
  const [state, setState] = useState<ProcessingState | ''>('');
  const [source, setSource] = useState<SourceKind | ''>('');
  const [limit, setLimit] = useState(50);
  const q = useDebounced(query, 150);
  const result = useMemo(() => searchFoods(index, q, { category: chip, state: state || undefined, source: source || undefined }, limit), [index, q, chip, state, source, limit]);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Basis Data Pangan</h1><p>{fmtNum(index.length, 0)} makanan tersedia ({fmtNum(stored.length, 0)} dari impor/kustom). Setiap catatan menyimpan sumber, versi, dan kondisi pengolahannya. Mentah, rebus, dan goreng dipisahkan.</p></div>
        <div className="cluster">
          <button type="button" className="btn btn-primary" onClick={() => importDialog.set(true)}><Library size={16} /> Impor data</button>
          <button type="button" className="btn" onClick={() => customFoodDialog.set({ open: true })}>Tambah makanan sendiri</button>
          <button type="button" className="btn" onClick={() => openProduct('barcode')}><ScanBarcode size={16} /> Produk kemasan</button>
          <a className="btn btn-quiet" href={href('sumber')}>Sumber data</a>
        </div>
      </header>

      <div className="stack">
        <div className="search"><Search size={18} aria-hidden="true" />
          <input className="input" type="search" aria-label="Cari di basis data" placeholder="Cari nama makanan (Indonesia atau Inggris)…" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(50); }} />
          {query && <button type="button" className="btn btn-quiet btn-icon btn-small clear" aria-label="Hapus pencarian" onClick={() => setQuery('')}><X size={16} /></button>}
        </div>
        <div className="chips" role="group" aria-label="Kategori">
          {CATEGORY_CHIPS.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={chip === c.id} onClick={() => { setChip(chip === c.id ? undefined : c.id); setLimit(50); }}>{c.label}</button>)}
        </div>
        <div className="cluster">
          <div className="field"><label htmlFor="db-state" className="sr-only">Cara pengolahan</label>
            <select id="db-state" className="select" value={state} onChange={(e) => { setState(e.target.value as ProcessingState | ''); setLimit(50); }}>
              <option value="">Semua pengolahan</option>{(Object.keys(STATE_LABEL) as ProcessingState[]).filter((s) => s !== 'unspecified').map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
            </select></div>
          <div className="field"><label htmlFor="db-src" className="sr-only">Sumber</label>
            <select id="db-src" className="select" value={source} onChange={(e) => { setSource(e.target.value as SourceKind | ''); setLimit(50); }}>
              <option value="">Semua sumber</option>{(Object.keys(SOURCE_LABEL) as SourceKind[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </select></div>
          <span className="small muted" aria-live="polite">{fmtNum(result.total, 0)} hasil</span>
        </div>

        {result.total === 0 ? (
          <EmptyState title={stored.length === 0 ? 'Belum ada data pangan' : 'Tidak ada yang cocok'}>
            {stored.length === 0 ? 'Impor tabel TKPI atau USDA, atau tambahkan makanan dari label kemasan.' : 'Coba kata lain atau hapus filter.'}
          </EmptyState>
        ) : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel data, geser untuk melihat kolom lain">
            <table>
              <thead><tr><th><span className="sr-only">Bandingkan</span></th><th>Nama</th><th>Kondisi</th><th>Sumber</th><th className="n">Energi (kkal)</th><th className="n">Protein (g)</th><th className="n">Karbo (g)</th><th className="n">Lemak (g)</th><th>Dasar</th></tr></thead>
              <tbody>
                {result.items.map((f) => {
                  const cell = (v: number | undefined, d: number) => (v === undefined ? <span className="muted tiny" title="Data tidak tersedia">n/a</span> : fmtNum(v, d));
                  return (
                    <tr key={f.id} className="click" onClick={() => foodDetail.set(f)}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Bandingkan ${f.nameId}`} checked={compare.includes(f.id)} onChange={() => { if (!toggleCompare(f.id)) toast('Maksimal 4 makanan untuk dibandingkan.', 'error'); }} /></td>
                      <td className="wrap"><button type="button" className="btn btn-quiet" style={{ padding: 0, minHeight: 0, textAlign: 'left', fontWeight: 700 }} onClick={(e) => { e.stopPropagation(); foodDetail.set(f); }}>{f.nameId}</button>{f.brand && <div className="tiny muted">{f.brand}</div>}</td>
                      <td><StateBadge state={f.state} /></td>
                      <td><QualityBadge quality={f.quality} short /></td>
                      <td className="n">{cell(f.nutrients.energyKcal, 0)}</td><td className="n">{cell(f.nutrients.protein, 1)}</td><td className="n">{cell(f.nutrients.carbs, 1)}</td><td className="n">{cell(f.nutrients.fat, 1)}</td>
                      <td className="small muted">{basisText(f.basis)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {result.total > result.items.length && <button type="button" className="btn" onClick={() => setLimit((l) => l + 100)}>Tampilkan lebih banyak ({fmtNum(result.total - result.items.length, 0)} lagi)</button>}
        <p className="small muted"><GitCompareArrows size={14} style={{ verticalAlign: '-2px' }} /> Centang beberapa makanan untuk membandingkan nilai per 100 g/mL.</p>
      </div>
    </div>
  );
}
