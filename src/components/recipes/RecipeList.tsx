import { useMemo } from 'react';
import { CopyPlus, Heart, NotebookPen, Pencil, Trash2 } from 'lucide-react';
import type { Recipe } from '../../types/app';
import { computeRecipe } from '../../services/nutrition/engine';
import { recipesCol, toggleFavorite } from '../../services/storage/db';
import { navigate } from '../../hooks/route';
import { useCollection, useFavoriteIds, usePrefs } from '../../hooks/store';
import { openDiary, recipeDraft } from '../../hooks/ui';
import { uid } from '../../utils/id';
import { fmtNum } from '../../utils/format';
import { EmptyState } from '../ui/controls';
import { toast } from '../ui/Toast';

export function RecipeList({ kind, search = '', emptyHint }: { kind?: 'food' | 'beverage'; search?: string; emptyHint?: string }) {
  const all = useCollection(recipesCol);
  const favs = useFavoriteIds();
  const prefs = usePrefs();
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...all].filter((r) => (!kind || r.kind === kind) && (!q || r.name.toLowerCase().includes(q))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [all, kind, search]);
  const results = useMemo(() => new Map(list.map((r) => [r.id, computeRecipe(r, { cupMl: prefs.cupMl })])), [list, prefs.cupMl]);

  if (list.length === 0) return <EmptyState title="Belum ada resep tersimpan">{emptyHint ?? 'Resep yang Anda simpan di Pembuat Resep muncul di sini.'}</EmptyState>;

  const edit = (r: Recipe) => { recipeDraft.set({ ...r }); navigate('resep'); window.scrollTo({ top: 0 }); };
  const duplicate = async (r: Recipe) => {
    const now = new Date().toISOString();
    await recipesCol.put({ ...r, id: uid(), name: `${r.name} (salinan)`, createdAt: now, updatedAt: now });
    toast('Resep diduplikasi.');
  };
  const remove = async (r: Recipe) => {
    if (!confirm(`Hapus resep “${r.name}”? Catatan harian yang sudah memakainya tidak berubah.`)) return;
    await recipesCol.remove(r.id);
    toast('Resep dihapus.');
  };

  return (
    <div className="rows">
      {list.map((r) => {
        const res = results.get(r.id);
        const kcal = res?.perServing?.energyKcal;
        return (
          <div className="row" key={r.id}>
            <div className="row-main">
              <div className="row-title">{r.name || 'Resep tanpa nama'}</div>
              <div className="small muted">{r.kind === 'beverage' ? 'Minuman' : 'Makanan'} · {r.ingredients.length} bahan · {fmtNum(r.servings ?? 0, 2)} porsi{kcal ? ` · ${kcal.partial ? '≥ ' : ''}${fmtNum(kcal.value, 0)} kkal per porsi` : ''}</div>
            </div>
            <div className="cluster" style={{ gap: 2, flexWrap: 'nowrap' }}>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Ubah ${r.name}`} title="Ubah" onClick={() => edit(r)}><Pencil size={16} /></button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Duplikat ${r.name}`} title="Duplikat" onClick={() => void duplicate(r)}><CopyPlus size={16} /></button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Catat satu porsi ${r.name}`} title="Catat 1 porsi" onClick={() => openDiary({ mode: 'new', item: { kind: 'recipe', recipe: r } })}><NotebookPen size={16} /></button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-pressed={favs.recipes.has(r.id)} aria-label={`Favorit ${r.name}`} title="Favorit" onClick={() => void toggleFavorite('recipe', r.id)}><Heart size={16} fill={favs.recipes.has(r.id) ? 'currentColor' : 'none'} /></button>
              <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Hapus ${r.name}`} title="Hapus" onClick={() => void remove(r)}><Trash2 size={16} /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
