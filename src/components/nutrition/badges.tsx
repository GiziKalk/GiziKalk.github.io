import { BadgeCheck, ExternalLink, Package, Ruler, UserRound } from 'lucide-react';
import type { DataQuality, FoodRecord, FoodSource, ProcessingState, SourceKind } from '../../types/nutrition';
import { STATE_LABEL } from '../../services/food-database/classify';

export const QUALITY_LABEL: Record<DataQuality, string> = {
  verified: 'Basis data terverifikasi',
  packaged: 'Deklarasi produk kemasan',
  user: 'Data dari pengguna',
  estimated: 'Perkiraan',
};
export const QUALITY_HELP: Record<DataQuality, string> = {
  verified: 'Nilai berasal dari tabel komposisi pangan resmi (TKPI atau USDA) yang Anda impor. GiziKalk tidak bisa memeriksa keaslian berkas, jadi pastikan berkas berasal dari situs resmi.',
  packaged: 'Nilai berasal dari label kemasan yang dideklarasikan produsen dan dicatat komunitas Open Food Facts. Bisa salah ketik atau sudah usang.',
  user: 'Nilai diketik sendiri oleh Anda dari label, resep, atau sumber lain. Keakuratannya tergantung sumber Anda.',
  estimated: 'Perkiraan: nilai rujukan umum yang belum dicocokkan dengan tabel resmi, atau hasil yang memakai ukuran rumah tangga (sendok, cangkir, buah, iris) atau kerapatan yang diisi pengguna. Angka sebenarnya bisa berbeda.',
};
export const QUALITY_SHORT: Record<DataQuality, string> = {
  verified: 'Terverifikasi', packaged: 'Kemasan', user: 'Data pengguna', estimated: 'Perkiraan',
};
const ICON = { verified: BadgeCheck, packaged: Package, user: UserRound, estimated: Ruler } as const;

export function QualityBadge({ quality, label, short }: { quality: DataQuality; label?: string; short?: boolean }) {
  const Icon = ICON[quality];
  return (
    <span className={`badge q-${quality}`} title={QUALITY_HELP[quality]}>
      <Icon size={13} aria-hidden="true" />
      {label ?? (short ? QUALITY_SHORT[quality] : QUALITY_LABEL[quality])}
    </span>
  );
}

export const SOURCE_LABEL: Record<SourceKind, string> = {
  TKPI: 'TKPI Kemenkes RI',
  USDA: 'USDA FoodData Central',
  OFF: 'Open Food Facts',
  USER: 'Data buatan pengguna',
  DEFINISI: 'Definisi bawaan',
};

export function StateBadge({ state }: { state: ProcessingState }) {
  if (state === 'unspecified') return null;
  return <span className="badge badge-plain">{STATE_LABEL[state]}</span>;
}

export function sourceText(s: FoodSource): string {
  return [s.datasetName ?? SOURCE_LABEL[s.kind], s.reference && `ID ${s.reference}`, s.version && `versi ${s.version}`, s.page && s.page]
    .filter(Boolean).join(' · ');
}

export function SourceLine({ food }: { food: FoodRecord }) {
  const s = food.source;
  return (
    <span className="small muted">
      {sourceText(s)}
      {s.url && (
        <>
          {' '}
          <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label="Buka sumber data di tab baru">
            <ExternalLink size={12} aria-hidden="true" style={{ verticalAlign: '-1px' }} /> sumber
          </a>
        </>
      )}
    </span>
  );
}

export const basisText = (b: FoodRecord['basis']) => (b === 'per100g' ? 'per 100 g' : 'per 100 mL');
export const basisUnit = (b: FoodRecord['basis']) => (b === 'per100g' ? 'g' : 'mL');
