import { useMemo, useState, type ReactNode } from 'react';
import { GitCompareArrows, Heart, Library, Search, X } from 'lucide-react';
import type { FoodRecord } from '../../types/nutrition';
import { CATEGORY_CHIPS } from '../../services/food-database/classify';
import { searchFoods } from '../../services/food-database/search';
import { foodsCol, toggleFavorite } from '../../services/storage/db';
import { prefsStore } from '../../services/storage/prefs';
import { compareStore, customFoodDialog, importDialog, productDialog, toggleCompare } from '../../hooks/ui';
import { useCollection, useDebounced, useFavoriteIds, useFoodIndex, usePrefs, useStore } from '../../hooks/store';
import { fmtNum } from '../../utils/format';
import { QualityBadge, StateBadge, basisText } from '../nutrition/badges';
import { Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

interface Props {
  onPick: (food: FoodRecord) => void;
  selectedId?: string;
  autoFocus?: boolean;
  initialQuery?: string;
  filter?: (f: FoodRecord) => boolean;
  /** Shown above the results; used by the beverage builder for quick ingredient chips. */
  extra?: ReactNode;
}

export function FoodPicker({ onPick, selectedId, autoFocus, initialQuery = '', filter, extra }: Props) {
  const index = useFoodIndex();
  const stored = useCollection(foodsCol);
  const favs = useFavoriteIds();
  const prefs = usePrefs();
  const compare = useStore(compareStore);
  const [query, setQuery] = useState(initialQuery);
  const [chip, setChip] = useState<string | undefined>();
  const [onlyFav, setOnlyFav] = useState(false);
  const [limit, setLimit] = useState(40);
  const q = useDebounced(query, 140);

  const pool = useMemo(() => (filter ? index.filter((x) => filter(x.food)) : index), [index, filter]);
  const result = useMemo(
    () => searchFoods(pool, q, { category: chip, ids: onlyFav ? favs.foods : undefined }, limit),
    [pool, q, chip, onlyFav, favs.foods, limit],
  );

  const remember = (term: string) => {
    const t = term.trim();
    if (t.length < 2) return;
    prefsStore.update({ recentSearches: [t, ...prefs.recentSearches.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 8) });
  };
  const pick = (f: FoodRecord) => { remember(query); onPick(f); };

  return (
    <div className="stack-s">
      <div className="search">
        <Search size={18} aria-hidden="true" />
        <input
          className="input" type="search" value={query} autoFocus={autoFocus} aria-label="Cari makanan atau minuman"
          placeholder="Cari: nasi, tempe goreng, chicken, susu…" autoComplete="off"
          onChange={(e) => { setQuery(e.target.value); setLimit(40); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && result.items[0]) pick(result.items[0]); }}
        />
        {query && <button type="button" className="btn btn-quiet btn-icon btn-small clear" aria-label="Hapus pencarian" onClick={() => setQuery('')}><X size={16} /></button>}
      </div>

      {extra}

      <div className="chips" role="group" aria-label="Kategori">
        <button type="button" className="chip" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)}><Heart size={12} style={{ verticalAlign: '-1px' }} /> Favorit</button>
        {CATEGORY_CHIPS.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={chip === c.id} onClick={() => { setChip(chip === c.id ? undefined : c.id); setLimit(40); }}>{c.label}</button>
        ))}
      </div>

      {!query && prefs.recentSearches.length > 0 && (
        <div className="cluster small">
          <span className="muted">Pencarian terakhir:</span>
          {prefs.recentSearches.map((r) => <button key={r} type="button" className="chip" onClick={() => setQuery(r)}>{r}</button>)}
        </div>
      )}

      {stored.length === 0 && (
        <Notice kind="info">
          <strong>Memakai {index.length} makanan &amp; minuman inti bawaan.</strong> Ingin koleksi lebih lengkap? Impor tabel TKPI atau USDA lengkap, scan produk kemasan, atau tambahkan makanan sendiri.
          <div className="cluster" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-small btn-primary" onClick={() => importDialog.set(true)}><Library size={15} /> Impor data</button>
            <button type="button" className="btn btn-small" onClick={() => customFoodDialog.set({ open: true })}>Tambah makanan sendiri</button>
            <button type="button" className="btn btn-small" onClick={() => productDialog.set(true)}>Cari produk kemasan</button>
          </div>
        </Notice>
      )}

      <div className="small muted" aria-live="polite">{result.total} hasil{q ? ` untuk “${q}”` : ''}</div>
      <div role="listbox" aria-label="Hasil pencarian" className="rows">
        {result.items.map((f) => {
          const kcal = f.nutrients.energyKcal;
          const isFav = favs.foods.has(f.id);
          const inCompare = compare.includes(f.id);
          return (
            <div key={f.id} className="pick-row">
              <button type="button" role="option" aria-selected={selectedId === f.id} className="row-pick" onClick={() => pick(f)}>
                <span className="row-main">
                  <span className="row-title">{f.nameId}</span>
                  {f.nameEn && f.nameEn !== f.nameId && <span className="small muted"> · {f.nameEn}</span>}
                  <span className="meta">
                    <StateBadge state={f.state} />
                    <QualityBadge quality={f.quality} short />
                    {f.brand && <span className="small muted">{f.brand}</span>}
                  </span>
                </span>
                <span className="small num muted" style={{ textAlign: 'right', flex: '0 0 auto' }}>
                  {kcal !== undefined ? <><strong style={{ color: 'var(--ink)' }}>{fmtNum(kcal, 0)}</strong> kkal<br />{basisText(f.basis)}</> : <>energi tidak<br />tersedia</>}
                </span>
              </button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-pressed={inCompare} aria-label={`${inCompare ? 'Batal bandingkan' : 'Bandingkan'} ${f.nameId}`}
                onClick={() => { if (!toggleCompare(f.id)) toast('Maksimal 4 makanan untuk dibandingkan.', 'error'); }}><GitCompareArrows size={17} /></button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-pressed={isFav} aria-label={`${isFav ? 'Hapus dari favorit' : 'Simpan ke favorit'}: ${f.nameId}`}
                onClick={() => { void toggleFavorite('food', f.id).then((on) => toast(on ? 'Disimpan ke favorit.' : 'Dihapus dari favorit.')); }}>
                <Heart size={17} fill={isFav ? 'currentColor' : 'none'} />
              </button>
            </div>
          );
        })}
      </div>
      {result.total > result.items.length && (
        <button type="button" className="btn" onClick={() => setLimit((l) => l + 60)}>Tampilkan lebih banyak ({result.total - result.items.length} lagi)</button>
      )}
      {result.total === 0 && (
        <div className="empty">
          <h3>Tidak ada yang cocok</h3>
          <p>Coba kata lain, hapus filter, atau tambahkan sendiri dari label kemasan.</p>
          <div className="cluster" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-small" onClick={() => customFoodDialog.set({ open: true })}>Tambah makanan sendiri</button>
            <button type="button" className="btn btn-small" onClick={() => productDialog.set(true)}>Cari produk kemasan</button>
          </div>
        </div>
      )}
    </div>
  );
}
