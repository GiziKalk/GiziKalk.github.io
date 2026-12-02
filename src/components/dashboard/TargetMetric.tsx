import type { NutrientTotal } from '../../services/nutrition/engine';
import { fmtNum } from '../../utils/format';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { Meter } from '../ui/controls';

interface Props { label: string; unit: string; total: NutrientTotal | undefined; target?: number; decimals?: number }

/** Intake, the optional personal target, what remains, and progress. Targets are the person's own, never invented. */
export function TargetMetric({ label, unit, total, target, decimals = 0 }: Props) {
  const v = total?.value;
  const over = v !== undefined && target !== undefined && v > target;
  return (
    <div className="stack-s">
      <div className="between" style={{ alignItems: 'baseline' }}>
        <span className="strong">{label}</span>
        {v === undefined
          ? <span className="small muted">Belum ada data</span>
          : <span className="num"><strong style={{ fontSize: 20 }}>{total?.partial && <span title="Sebagian entri tidak memiliki data ini, jadi angka adalah batas bawah.">≥ </span>}<AnimatedNumber value={v} decimals={decimals} /></strong> <span className="muted small">{unit}</span></span>}
      </div>
      {target !== undefined && v !== undefined ? (
        <>
          <Meter value={v} max={target} over={over} />
          <div className="small muted num">
            {over ? `${fmtNum(v - target, decimals)} ${unit} di atas target ${fmtNum(target, decimals)}` : `Sisa ${fmtNum(target - v, decimals)} ${unit} dari target ${fmtNum(target, decimals)}`} · {fmtNum((v / target) * 100, 0)}%
          </div>
        </>
      ) : target !== undefined ? (
        <div className="small muted">Target {fmtNum(target, decimals)} {unit}</div>
      ) : (
        <div className="small muted">Target belum diatur</div>
      )}
    </div>
  );
}
