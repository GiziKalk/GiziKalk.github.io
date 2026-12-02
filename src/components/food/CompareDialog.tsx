import { useMemo } from 'react';
import { X } from 'lucide-react';
import { compareFoods } from '../../services/nutrition/engine';
import { NUTRIENT_BY_KEY } from '../../services/nutrition/nutrients';
import { compareDialog, compareStore } from '../../hooks/ui';
import { useFoods, useStore } from '../../hooks/store';
import { fmtNum } from '../../utils/format';
import { QualityBadge, SourceLine, StateBadge, basisText } from '../nutrition/badges';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/controls';

export function CompareDialog() {
  const open = useStore(compareDialog);
  const ids = useStore(compareStore);
  const foods = useFoods();
  const items = useMemo(() => ids.map((id) => foods.find((f) => f.id === id)).filter((f): f is NonNullable<typeof f> => !!f), [ids, foods]);
  const cmp = useMemo(() => compareFoods(items), [items]);
  const close = () => compareDialog.set(false);
  return (
    <Dialog open={open} onClose={close} wide title="Bandingkan makanan">
      {items.length < 2 ? (
        <p className="muted">Pilih 2–4 makanan dengan tombol bandingkan pada daftar pencarian.</p>
      ) : (
        <div className="stack">
          {cmp.basis === 'mixed' && <Notice>Makanan ini memakai dasar berbeda (per 100 g dan per 100 mL), jadi selisih tidak dihitung. Jangan bandingkan angkanya langsung.</Notice>}
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel data, geser untuk melihat kolom lain">
            <table>
              <thead>
                <tr>
                  <th>Per 100 {cmp.basis === 'per100ml' ? 'mL' : cmp.basis === 'per100g' ? 'g' : 'g / mL'}</th>
                  {items.map((f) => (
                    <th key={f.id} className="wrap" style={{ verticalAlign: 'top' }}>
                      <div className="cluster" style={{ flexWrap: 'nowrap', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{ color: 'var(--ink)', fontSize: 14 }}>{f.nameId}</span>
                        <button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Keluarkan ${f.nameId}`} onClick={() => compareStore.set(ids.filter((x) => x !== f.id))}><X size={14} /></button>
                      </div>
                      <div className="meta"><StateBadge state={f.state} /><QualityBadge quality={f.quality} short /><span className="tiny muted">{basisText(f.basis)}</span></div>
                      <div className="tiny" style={{ fontWeight: 500 }}><SourceLine food={f} /></div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cmp.rows.map((r) => {
                  const def = NUTRIENT_BY_KEY[r.key];
                  return (
                    <tr key={r.key}>
                      <td className="strong">{def.label} <span className="muted tiny">({def.unit === 'kcal' ? 'kkal' : def.unit})</span></td>
                      {r.values.map((v, i) => (
                        <td key={items[i]?.id ?? i} className="n">
                          {v === undefined ? <span className="muted tiny">Data tidak tersedia</span> : (
                            <>
                              <strong>{fmtNum(v, def.decimals)}</strong>
                              {r.deltas[i] !== undefined && (r.deltas[i] as number) !== 0 && <div className="tiny muted">{(r.deltas[i] as number) > 0 ? '+' : '−'}{fmtNum(Math.abs(r.deltas[i] as number), def.decimals)} dari kolom pertama</div>}
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted">Selisih ditampilkan apa adanya. GiziKalk tidak memberi skor “sehat” karena kebutuhan tiap orang berbeda. “Data tidak tersedia” berbeda dengan nilai nol.</p>
        </div>
      )}
      <div className="cluster" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" className="btn" onClick={() => compareStore.set([])}>Kosongkan</button>
        <button type="button" className="btn btn-primary" onClick={close}>Selesai</button>
      </div>
    </Dialog>
  );
}
