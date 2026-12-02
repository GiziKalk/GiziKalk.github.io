import { useId, useMemo } from 'react';
import type { QtyState } from '../../types/app';
import type { FoodRecord, UnitSel } from '../../types/nutrition';
import { computeIngredient } from '../../services/nutrition/engine';
import { unitOptions } from '../../services/nutrition/units';
import { fmtNum } from '../../utils/format';
import { NumField } from '../ui/controls';
import { QualityBadge } from './badges';

interface Props {
  food: FoodRecord;
  value: QtyState;
  onChange: (next: QtyState) => void;
  cupMl: number;
  label?: string;
  compact?: boolean;
}

/** Amount + unit + the corrections that make a conversion honest. The engine decides what is valid. */
export function QuantityEditor({ food, value, onChange, cupMl, label = 'Jumlah', compact }: Props) {
  const unitId = useId();
  const res = useMemo(
    () => computeIngredient({ id: 'q', food, qty: value.qty, unit: value.unit, weightBasis: value.weightBasis, overrideDensity: value.overrideDensity, overrideGramsPerUnit: value.overrideGramsPerUnit }, { cupMl }),
    [food, value, cupMl],
  );
  const options = useMemo(() => unitOptions(food), [food]);
  const set = (patch: Partial<QtyState>) => onChange({ ...value, ...patch });
  const needsDensity = (!res.ok && !!res.error?.includes('Kerapatan')) || value.overrideDensity !== undefined;
  const needsGrams = (!res.ok && !!res.error?.includes('Berat per')) || value.overrideGramsPerUnit !== undefined;
  const canGross = food.ediblePercent !== undefined && food.ediblePercent < 100;

  return (
    <div className="stack-s">
      <div className="cluster" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        <div style={{ width: compact ? 104 : 128, flex: '0 0 auto' }}>
          <NumField label={compact ? undefined : label} ariaLabel={`${label} ${food.nameId}`} value={value.qty} onChange={(qty) => set({ qty })} placeholder="0" />
        </div>
        <div className="grow field">
          {!compact && <label htmlFor={unitId}>Satuan</label>}
          <select id={unitId} className="select" aria-label={compact ? `Satuan ${food.nameId}` : undefined} value={value.unit} onChange={(e) => set({ unit: e.target.value as UnitSel, overrideDensity: undefined, overrideGramsPerUnit: undefined })}>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      {canGross && (
        <label className="check small">
          <input type="checkbox" checked={value.weightBasis === 'gross'} onChange={(e) => set({ weightBasis: e.target.checked ? 'gross' : 'edible' })} />
          Berat yang saya timbang masih termasuk bagian yang dibuang (BDD {fmtNum(food.ediblePercent as number, 0)}%)
        </label>
      )}
      {needsGrams && (
        <NumField label="Berat per satuan ini" suffix="g" value={value.overrideGramsPerUnit} onChange={(v) => set({ overrideGramsPerUnit: v })} placeholder="mis. 50"
          hint="Data tidak punya berat untuk satuan ini. Timbang sendiri bila bisa. Hasil ditandai perkiraan." />
      )}
      {needsDensity && (
        <NumField label="Kerapatan" suffix="g/mL" value={value.overrideDensity} onChange={(v) => set({ overrideDensity: v })} placeholder="mis. 1,03"
          hint="Dibutuhkan untuk mengubah mL ke gram. Isi hanya jika Anda tahu nilainya. Hasil ditandai perkiraan." />
      )}

      {res.ok ? (
        <div className="small muted">
          {res.amountG !== undefined && <span className="num">≈ {fmtNum(res.amountG, 1)} g</span>}
          {res.amountG !== undefined && res.amountMl !== undefined && ' · '}
          {res.amountMl !== undefined && <span className="num">{fmtNum(res.amountMl, 1)} mL</span>}
          {res.notes.length > 0 && <> · {res.notes.join(' ')}</>}
          {res.estimated && <> <QualityBadge quality="estimated" label="Perkiraan" /></>}
        </div>
      ) : (
        <p className="err" role="alert">{res.error}</p>
      )}
    </div>
  );
}
