import { Copy, GitCompareArrows, Heart, Pencil, Trash2 } from 'lucide-react';
import { deleteFood, toggleFavorite } from '../../services/storage/db';
import { builtinIds } from '../../services/storage/db';
import { summaryText, valuesToTotals } from '../../services/summary';
import { addFoodToRecipeDraft, chooseForCalculator, customFoodDialog, foodDetail, toggleCompare } from '../../hooks/ui';
import { navigate } from '../../hooks/route';
import { useFavoriteIds, useStore } from '../../hooks/store';
import { copyText } from '../../utils/clipboard';
import { NutritionLabel, columnFromValues } from '../nutrition/NutritionLabel';
import { QualityBadge, SourceLine, StateBadge, basisText } from '../nutrition/badges';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

export function FoodDetailDialog() {
  const food = useStore(foodDetail);
  const favs = useFavoriteIds();
  const close = () => foodDetail.set(undefined);
  const removable = !!food && !builtinIds.has(food.id) && (food.custom || food.source.kind === 'OFF');
  return (
    <Dialog open={!!food} onClose={close} wide title={food?.nameId ?? ''}>
      {food && (
        <div className="stack">
          <div className="stack-s">
            <div className="meta"><QualityBadge quality={food.quality} /><StateBadge state={food.state} /><span className="small muted">Nilai {basisText(food.basis)}</span></div>
            <div className="provenance q-user" style={{ color: 'var(--muted)' }}>
              <div className="small"><strong style={{ color: 'var(--ink)' }}>Asal data:</strong> <SourceLine food={food} /></div>
              {food.nameEn && food.nameEn !== food.nameId && <div className="small">Nama Inggris: {food.nameEn}</div>}
              {food.ediblePercent !== undefined && <div className="small">BDD {food.ediblePercent}%: nilai di bawah untuk bagian yang dapat dimakan.</div>}
              {food.densityGPerMl !== undefined && <div className="small">Kerapatan: {food.densityGPerMl} g/mL</div>}
              <div className="small">Dicatat: {food.lastUpdated.slice(0, 10)}{food.sourceUpdated ? ` · diperbarui di sumber ${food.sourceUpdated.slice(0, 10)}` : ''}</div>
            </div>
          </div>
          {food.dataNotes && food.dataNotes.length > 0 && <Notice kind="info"><ul>{food.dataNotes.map((n) => <li key={n}>{n}</li>)}</ul></Notice>}
          {food.notes && <p className="small">{food.notes}</p>}
          <NutritionLabel columns={[columnFromValues(basisText(food.basis), food.nutrients, food.source.kind === 'OFF' ? 'label kemasan' : 'sumber data')]} />
          <div className="cluster">
            <button type="button" className="btn btn-primary" onClick={() => { chooseForCalculator(food); close(); navigate('kalkulator'); }}>Hitung di kalkulator</button>
            <button type="button" className="btn" onClick={() => { addFoodToRecipeDraft(food); close(); navigate('resep'); toast('Ditambahkan ke resep.'); }}>Tambah ke resep</button>
            <button type="button" className="btn" onClick={() => { if (!toggleCompare(food.id)) toast('Maksimal 4 makanan untuk dibandingkan.', 'error'); else toast('Ditambahkan ke perbandingan.'); }}><GitCompareArrows size={16} /> Bandingkan</button>
            <button type="button" className="btn" aria-pressed={favs.foods.has(food.id)} onClick={() => void toggleFavorite('food', food.id)}><Heart size={16} fill={favs.foods.has(food.id) ? 'currentColor' : 'none'} /> Favorit</button>
            <button type="button" className="btn" onClick={() => void copyText(summaryText(food.nameId, `Per ${food.basis === 'per100g' ? '100 g' : '100 mL'} · ${food.source.datasetName ?? food.source.kind}`, valuesToTotals(food.nutrients), []).concat('')).then((ok) => toast(ok ? 'Ringkasan disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'error'))}><Copy size={16} /> Salin</button>
            {food.custom && <button type="button" className="btn" onClick={() => { close(); customFoodDialog.set({ open: true, food }); }}><Pencil size={16} /> Ubah</button>}
            {removable && <button type="button" className="btn btn-danger" onClick={() => { if (confirm(`Hapus “${food.nameId}” dari basis data? Catatan dan resep yang sudah memakainya tetap utuh.`)) void deleteFood(food.id).then(() => { toast('Dihapus.'); close(); }); }}><Trash2 size={16} /> Hapus</button>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
