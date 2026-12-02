import { useMemo, useState } from 'react';
import { Heart, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { deleteFood, favoritesCol, foodsCol, recipesCol, toggleFavorite } from '../services/storage/db';
import { chooseForCalculator, customFoodDialog, foodDetail } from '../hooks/ui';
import { navigate } from '../hooks/route';
import { useCollection, useFoods } from '../hooks/store';
import { fmtNum } from '../utils/format';
import { QualityBadge, StateBadge, basisText } from '../components/nutrition/badges';
import { RecipeList } from '../components/recipes/RecipeList';
import { EmptyState, Seg } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

type Tab = 'favorit' | 'makanan' | 'resep' | 'minuman';

export default function Saved() {
  const foods = useFoods();
  const stored = useCollection(foodsCol);
  const favs = useCollection(favoritesCol);
  const recipes = useCollection(recipesCol);
  const [tab, setTab] = useState<Tab>('favorit');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const q = search.trim().toLowerCase();

  const favFoods = useMemo(() => favs.filter((f) => f.kind === 'food').map((f) => ({ fav: f, food: foods.find((x) => x.id === f.refId) })).filter((x) => x.food && (!q || x.food.nameId.toLowerCase().includes(q))), [favs, foods, q]);
  const favRecipes = useMemo(() => favs.filter((f) => f.kind === 'recipe').map((f) => ({ fav: f, recipe: recipes.find((r) => r.id === f.refId) })).filter((x) => x.recipe && (!q || x.recipe.name.toLowerCase().includes(q))), [favs, recipes, q]);
  const mine = useMemo(() => stored.filter((f) => (f.custom || f.source.kind === 'OFF') && (!q || f.nameId.toLowerCase().includes(q))).sort((a, b) => a.nameId.localeCompare(b.nameId, 'id')), [stored, q]);

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const removePicked = async () => {
    if (!confirm(`Hapus ${picked.size} makanan terpilih? Catatan dan resep yang sudah memakainya tetap utuh.`)) return;
    for (const id of picked) await deleteFood(id);
    setPicked(new Set());
    toast('Makanan terpilih dihapus.');
  };
  const saveNote = (id: string, note: string) => {
    const f = favoritesCol.get(id);
    if (f && (f.note ?? '') !== note) void favoritesCol.put({ ...f, note: note.trim() || undefined });
  };

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Makanan Tersimpan</h1><p>Favorit, makanan buatan Anda, produk kemasan yang disimpan, resep, dan minuman.</p></div>
        <button type="button" className="btn btn-primary" onClick={() => customFoodDialog.set({ open: true })}><Plus size={16} /> Tambah makanan sendiri</button>
      </header>
      <div className="stack">
        <div className="cluster" style={{ justifyContent: 'space-between' }}>
          <Seg label="Bagian" value={tab} onChange={setTab} options={[{ value: 'favorit', label: `Favorit (${favs.length})` }, { value: 'makanan', label: `Makanan saya (${stored.filter((f) => f.custom || f.source.kind === 'OFF').length})` }, { value: 'resep', label: 'Resep' }, { value: 'minuman', label: 'Minuman' }]} />
          <div className="search" style={{ flex: '1 1 220px', maxWidth: 360 }}><Search size={18} aria-hidden="true" /><input className="input" type="search" aria-label="Cari di tersimpan" placeholder="Cari…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>

        {tab === 'favorit' && (favFoods.length + favRecipes.length === 0 ? (
          <EmptyState icon={<Heart size={28} />} title="Belum ada favorit">Tekan ikon hati pada makanan atau resep untuk menyimpannya di sini.</EmptyState>
        ) : (
          <div className="rows">
            {favFoods.map(({ fav, food }) => food && (
              <div className="row" key={fav.id} style={{ alignItems: 'flex-start' }}>
                <div className="row-main stack-s">
                  <button type="button" className="btn btn-quiet" style={{ padding: 0, minHeight: 0, textAlign: 'left', fontWeight: 700 }} onClick={() => foodDetail.set(food)}>{food.nameId}</button>
                  <div className="meta"><StateBadge state={food.state} /><QualityBadge quality={food.quality} short /><span className="small muted num">{food.nutrients.energyKcal !== undefined ? `${fmtNum(food.nutrients.energyKcal, 0)} kkal ${basisText(food.basis)}` : 'energi tidak tersedia'}</span></div>
                  <input className="input" aria-label={`Catatan pribadi untuk ${food.nameId}`} defaultValue={fav.note ?? ''} placeholder="Catatan pribadi…" maxLength={200} onBlur={(e) => saveNote(fav.id, e.target.value)} />
                </div>
                <div className="cluster" style={{ gap: 0, flexWrap: 'nowrap' }}>
                  <button type="button" className="btn btn-small" onClick={() => { chooseForCalculator(food); navigate('kalkulator'); }}>Hitung</button>
                  <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${food.nameId} dari favorit`} onClick={() => void toggleFavorite('food', food.id)}><Heart size={16} fill="currentColor" /></button>
                </div>
              </div>
            ))}
            {favRecipes.map(({ fav, recipe }) => recipe && (
              <div className="row" key={fav.id} style={{ alignItems: 'flex-start' }}>
                <div className="row-main stack-s">
                  <div className="row-title">{recipe.name}</div><div className="small muted">{recipe.kind === 'beverage' ? 'Minuman' : 'Resep'} · {recipe.ingredients.length} bahan</div>
                  <input className="input" aria-label={`Catatan pribadi untuk ${recipe.name}`} defaultValue={fav.note ?? ''} placeholder="Catatan pribadi…" maxLength={200} onBlur={(e) => saveNote(fav.id, e.target.value)} />
                </div>
                <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${recipe.name} dari favorit`} onClick={() => void toggleFavorite('recipe', recipe.id)}><Heart size={16} fill="currentColor" /></button>
              </div>
            ))}
          </div>
        ))}

        {tab === 'makanan' && (mine.length === 0 ? (
          <EmptyState title="Belum ada makanan buatan sendiri">Tambahkan makanan dari label kemasan, atau simpan produk dari pencarian barcode.</EmptyState>
        ) : (
          <>
            {picked.size > 0 && <div className="cluster"><span className="small">{picked.size} dipilih</span><button type="button" className="btn btn-danger btn-small" onClick={() => void removePicked()}><Trash2 size={14} /> Hapus terpilih</button><button type="button" className="btn btn-small" onClick={() => setPicked(new Set())}>Batal</button></div>}
            <div className="rows">
              {mine.map((f) => (
                <div className="row" key={f.id}>
                  <input type="checkbox" aria-label={`Pilih ${f.nameId}`} checked={picked.has(f.id)} onChange={() => toggle(f.id)} />
                  <div className="row-main">
                    <button type="button" className="btn btn-quiet" style={{ padding: 0, minHeight: 0, textAlign: 'left', fontWeight: 700 }} onClick={() => foodDetail.set(f)}>{f.nameId}</button>
                    <div className="meta"><QualityBadge quality={f.quality} short />{f.brand && <span className="small muted">{f.brand}</span>}<span className="small muted num">{f.nutrients.energyKcal !== undefined ? `${fmtNum(f.nutrients.energyKcal, 0)} kkal ${basisText(f.basis)}` : 'energi tidak tersedia'}</span></div>
                    {f.notes && <div className="small muted">{f.notes}</div>}
                  </div>
                  <div className="cluster" style={{ gap: 0, flexWrap: 'nowrap' }}>
                    {f.custom && <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Ubah ${f.nameId}`} onClick={() => customFoodDialog.set({ open: true, food: f })}><Pencil size={16} /></button>}
                    <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${f.nameId}`} onClick={() => { if (confirm(`Hapus “${f.nameId}”?`)) void deleteFood(f.id).then(() => toast('Dihapus.')); }}><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ))}

        {tab === 'resep' && <RecipeList kind="food" search={search} emptyHint="Simpan resep dari Pembuat Resep, lalu cari di sini." />}
        {tab === 'minuman' && <RecipeList kind="beverage" search={search} emptyHint="Simpan minuman dari Pembuat Resep (mode Minuman), lalu cari di sini." />}
      </div>
    </div>
  );
}
