import { useState } from 'react';
import { FileUp } from 'lucide-react';
import type { DatasetInfo } from '../../types/app';
import { importTable } from '../../services/food-database/tables';
import { importUsdaJson } from '../../services/food-database/usda';
import type { ImportResult } from '../../services/food-database/common';
import { importDataset } from '../../services/storage/db';
import { importDialog } from '../../hooks/ui';
import { useStore } from '../../hooks/store';
import { fmtNum } from '../../utils/format';
import { Dialog } from '../ui/Dialog';
import { Field, Notice } from '../ui/controls';
import { toast } from '../ui/Toast';

type Kind = 'TKPI' | 'USDA' | 'USER';
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'data';
const HELP: Record<Kind, string> = {
  TKPI: 'Tabel Komposisi Pangan Indonesia (Kemenkes RI). Gunakan tabel dalam format CSV atau JSON dengan kolom seperti KODE, NAMA BAHAN MAKANAN, ENERGI, PROTEIN, LEMAK, KH, SERAT, KALSIUM, BESI, BDD. Nilai dibaca per 100 g bagian yang dapat dimakan.',
  USDA: 'Berkas JSON dari FoodData Central (Foundation Foods, SR Legacy, atau Survey/FNDDS) yang diunduh dari fdc.nal.usda.gov/download-datasets. Produk "Branded" dilewati.',
  USER: 'Tabel Anda sendiri (CSV atau JSON) dengan kolom nama dan zat gizi per 100 g. Hasilnya diberi label "Data dari pengguna".',
};

export function ImportDialog() {
  const open = useStore(importDialog);
  const close = () => importDialog.set(false);
  return <Dialog open={open} onClose={close} title="Impor data pangan" wide>{open && <Body close={close} />}</Dialog>;
}

function Body({ close }: { close: () => void }) {
  const [kind, setKind] = useState<Kind>('TKPI');
  const [name, setName] = useState('');
  const [version, setVersion] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  const datasetName = kind === 'TKPI' ? `Tabel Komposisi Pangan Indonesia (${version.trim()})` : kind === 'USDA' ? `USDA FoodData Central (${version.trim()})` : name.trim();
  const datasetId = `${kind.toLowerCase()}-${slug(kind === 'USER' ? name : version)}`;

  async function parse() {
    setError(''); setResult(null);
    if (!file) { setError('Pilih berkas terlebih dahulu.'); return; }
    if (kind !== 'USER' && !version.trim()) { setError('Isi edisi atau versi dataset (mis. "2020") agar sumber setiap angka bisa ditelusuri.'); return; }
    if (kind === 'USER' && !name.trim()) { setError('Beri nama untuk tabel Anda.'); return; }
    if (file.size > 150 * 1024 * 1024) { setError('Berkas lebih dari 150 MB dan bisa membuat peramban kehabisan memori. Gunakan Foundation Foods atau pecah berkas.'); return; }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const text = await file.text();
      const meta = { datasetId, datasetName, version: version.trim() || undefined, now: new Date().toISOString() };
      setResult(kind === 'USDA' ? importUsdaJson(text, meta) : importTable(text, file.name, meta, { kind: kind === 'TKPI' ? 'TKPI' : 'USER' }));
    } catch (e) {
      setError(`Gagal membaca berkas: ${e instanceof Error ? e.message : 'tidak diketahui'}`);
    } finally { setBusy(false); }
  }

  async function commit() {
    if (!result || result.foods.length === 0) return;
    const info: DatasetInfo = {
      id: datasetId, kind, name: datasetName, version: version.trim() || undefined, importedAt: new Date().toISOString(),
      count: result.foods.length, skipped: result.skipped, fileName: file?.name, notes: result.notes,
    };
    try {
      await importDataset(result.foods, info);
      toast(`${fmtNum(result.foods.length, 0)} makanan diimpor dari ${datasetName}.`);
      close();
    } catch (e) {
      toast(`Impor gagal: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error');
    }
  }

  return (
    <div className="stack">
      <div className="seg" role="group" aria-label="Jenis data">
        {(['TKPI', 'USDA', 'USER'] as Kind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setResult(null); setError(''); }}>
            {k === 'TKPI' ? 'TKPI' : k === 'USDA' ? 'USDA FDC' : 'Tabel sendiri'}
          </button>
        ))}
      </div>
      <p className="small muted">{HELP[kind]}</p>
      <Notice kind="info">
        GiziKalk tidak bisa memeriksa keaslian berkas. Unduh langsung dari situs resmi sumbernya.
        {kind !== 'USDA' && <> Kolom yang tidak dikenali diabaikan. <a href={`${import.meta.env.BASE_URL}templates/template-impor.csv`} download>Unduh templat kolom</a>.</>}
      </Notice>
      <div className="cluster" style={{ alignItems: 'flex-end' }}>
        {kind === 'USER' ? (
          <div style={{ flex: '1 1 220px' }}><Field label="Nama tabel" htmlFor="imp-name"><input id="imp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Resep keluarga" /></Field></div>
        ) : (
          <div style={{ flex: '1 1 220px' }}><Field label="Edisi / versi dataset" htmlFor="imp-ver" hint="Dicatat pada setiap makanan sebagai asal data."><input id="imp-ver" className="input" value={version} onChange={(e) => setVersion(e.target.value)} placeholder={kind === 'TKPI' ? 'mis. 2020' : 'mis. SR Legacy 2018'} /></Field></div>
        )}
        <div style={{ flex: '2 1 260px' }}>
          <Field label="Berkas" htmlFor="imp-file">
            <input id="imp-file" className="input" type="file" accept={kind === 'USDA' ? '.json,application/json' : '.csv,.tsv,.txt,.json,text/csv,application/json'} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(''); }} />
          </Field>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void parse()}><FileUp size={16} /> {busy ? 'Membaca…' : 'Periksa berkas'}</button>
      </div>

      {error && <Notice kind="err">{error}</Notice>}
      {result && result.errors.length > 0 && <Notice kind="err">{result.errors.join(' ')}{result.notes.length > 0 && <ul>{result.notes.map((n) => <li key={n}>{n}</li>)}</ul>}</Notice>}
      {result && result.foods.length > 0 && (
        <div className="stack-s">
          <div className="panel">
            <p><strong className="num">{fmtNum(result.foods.length, 0)}</strong> makanan siap diimpor{result.skipped > 0 && <>, <span className="num">{fmtNum(result.skipped, 0)}</span> dilewati</>}.</p>
            <div className="small muted" style={{ marginTop: 6 }}>
              Contoh: {result.foods.slice(0, 4).map((f) => `${f.nameId}${f.nutrients.energyKcal !== undefined ? ` (${fmtNum(f.nutrients.energyKcal, 0)} kkal)` : ''}`).join(' · ')}
            </div>
          </div>
          {result.notes.length > 0 && <Notice><ul>{result.notes.map((n) => <li key={n}>{n}</li>)}</ul></Notice>}
          <p className="small muted">Mengimpor ulang dataset dengan versi yang sama akan menggantikan salinan lama.</p>
        </div>
      )}
      <div className="cluster" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={close}>Tutup</button>
        <button type="button" className="btn btn-primary" disabled={!result || result.foods.length === 0} onClick={() => void commit()}>Impor ke basis data</button>
      </div>
    </div>
  );
}
