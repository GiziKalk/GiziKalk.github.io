import type { CSSProperties, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { NutrientKey, NutrientValues } from '../../types/nutrition';
import type { Totals } from '../../services/nutrition/engine';
import { GROUP_LABEL, NUTRIENT_BY_KEY, NUTRIENTS, kcalToKj, type NutrientGroup } from '../../services/nutrition/nutrients';
import { fmtNum } from '../../utils/format';
import { AnimatedNumber } from '../ui/AnimatedNumber';

type Cell = { value: number; partial: boolean } | undefined;
export interface LabelColumn {
  heading: string;
  sub?: string;
  get: (k: NutrientKey) => Cell;
}

export const columnFromValues = (heading: string, values: NutrientValues, sub?: string): LabelColumn => ({
  heading, sub, get: (k) => (values[k] === undefined ? undefined : { value: values[k] as number, partial: false }),
});
export const columnFromTotals = (heading: string, totals: Totals | undefined, sub?: string): LabelColumn => ({
  heading, sub, get: (k) => totals?.[k],
});

const PARTIAL_HINT = 'Sebagian bahan tidak punya data zat gizi ini, jadi angka ini adalah batas bawah (minimal).';
const ROWS_MACRO: NutrientKey[] = ['protein', 'carbs', 'sugar', 'addedSugar', 'fiber'];
const ROWS_FAT: NutrientKey[] = ['fat', 'satFat', 'transFat', 'cholesterol'];
const SUB = new Set<NutrientKey>(['sugar', 'addedSugar', 'satFat', 'transFat']);

function Row({ k, columns }: { k: NutrientKey; columns: LabelColumn[] }) {
  const def = NUTRIENT_BY_KEY[k];
  return (
    <div className={`lrow${SUB.has(k) ? ' sub' : ''}`}>
      <span className="lname">{def.label}</span>
      {columns.map((c) => {
        const v = c.get(k);
        if (!v) return <span key={c.heading} className="na" title="Sumber data tidak memuat nilai ini. Tidak dianggap nol.">Data tidak tersedia</span>;
        return (
          <span key={c.heading} className="val">
            {v.partial && <span className="partial" title={PARTIAL_HINT}>≥ </span>}
            {fmtNum(v.value, def.decimals)} <span className="muted" style={{ fontWeight: 500, fontSize: 12 }}>{def.unit}</span>
          </span>
        );
      })}
    </div>
  );
}

/** One ledger for every result. Missing data is never drawn as zero, and every column says what it is. */
export function NutritionLabel({ columns, footer }: { columns: LabelColumn[]; footer?: ReactNode }) {
  const style = { '--cols': columns.length } as CSSProperties;
  const has = (k: NutrientKey) => columns.some((c) => c.get(k));
  const extraGroups = (['mineral', 'vitamin', 'lain'] as NutrientGroup[]).map((g) => ({
    g, keys: NUTRIENTS.filter((n) => n.group === g).map((n) => n.key),
  }));
  const extraAvailable = extraGroups.reduce((s, x) => s + x.keys.filter(has).length, 0);
  const extraTotal = extraGroups.reduce((s, x) => s + x.keys.length, 0);

  return (
    <div className="ledger" style={style}>
      <div className="ledger-head">
        <span className="small strong">Informasi nilai gizi</span>
        {columns.map((c) => (
          <span key={c.heading} className="col">{c.heading}{c.sub && <small>{c.sub}</small>}</span>
        ))}
      </div>
      <div className="ledger-energy">
        <span className="strong">Energi</span>
        {columns.map((c) => {
          const v = c.get('energyKcal');
          return v ? (
            <span key={c.heading} className="big num">
              {v.partial && <span className="partial" title={PARTIAL_HINT}>≥ </span>}
              <AnimatedNumber value={v.value} decimals={0} /> <span style={{ fontSize: 13, fontWeight: 600 }}>kkal</span>
              <small>{fmtNum(kcalToKj(v.value), 0)} kJ</small>
            </span>
          ) : (
            <span key={c.heading} className="na" style={{ textAlign: 'right' }}>Data tidak tersedia</span>
          );
        })}
      </div>
      <div className="ledger-group">Zat gizi makro</div>
      {ROWS_MACRO.map((k) => <Row key={k} k={k} columns={columns} />)}
      <div className="ledger-group">Lemak dan kolesterol</div>
      {ROWS_FAT.map((k) => <Row key={k} k={k} columns={columns} />)}
      <details className="ledger-more">
        <summary>
          <span>Mineral, vitamin, dan lainnya ({extraAvailable} dari {extraTotal} tersedia)</span>
          <ChevronDown size={16} aria-hidden="true" style={{ transition: 'transform 160ms' }} />
        </summary>
        {extraGroups.map(({ g, keys }) => (
          <div key={g}>
            <div className="ledger-group">{GROUP_LABEL[g]}</div>
            {keys.map((k) => <Row key={k} k={k} columns={columns} />)}
          </div>
        ))}
      </details>
      {footer && <div className="ledger-foot">{footer}</div>}
    </div>
  );
}
