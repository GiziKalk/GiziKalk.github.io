import { ExternalLink, Library, Trash2 } from 'lucide-react';
import { builtinIds, datasetsCol, foodsCol, removeDataset } from '../services/storage/db';
import { importDialog } from '../hooks/ui';
import { useCollection } from '../hooks/store';
import { fmtNum } from '../utils/format';
import { QUALITY_HELP, QUALITY_LABEL, QualityBadge } from '../components/nutrition/badges';
import { Notice } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';
import type { DataQuality } from '../types/nutrition';

const Q: DataQuality[] = ['verified', 'packaged', 'user', 'estimated'];

export default function Sources() {
  const datasets = useCollection(datasetsCol);
  const foods = useCollection(foodsCol);
  const countBySource = foods.reduce<Record<string, number>>((m, f) => { m[f.source.kind] = (m[f.source.kind] ?? 0) + 1; return m; }, {});

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Sumber Data</h1><p>Dari mana setiap angka berasal, seberapa bisa dipercaya, dan apa yang belum ada.</p></div>
        <button type="button" className="btn btn-primary" onClick={() => importDialog.set(true)}><Library size={16} /> Impor data</button>
      </header>
      <div className="stack-l" style={{ maxWidth: 820 }}>
        <section className="stack" aria-labelledby="src-q">
          <h2 id="src-q">Empat label kualitas data</h2>
          <div className="rows">
            {Q.map((q) => <div key={q} className="row" style={{ alignItems: 'flex-start' }}><div style={{ flex: '0 0 230px' }}><QualityBadge quality={q} label={QUALITY_LABEL[q]} /></div><p className="small grow">{QUALITY_HELP[q]}</p></div>)}
          </div>
          <p className="small muted">Label ikut terbawa ke setiap hasil. Perkiraan tidak pernah ditampilkan seolah setara dengan nilai basis data.</p>
        </section>

        <section className="stack" aria-labelledby="src-ds">
          <h2 id="src-ds">Dataset di perangkat ini</h2>
          <Notice kind="info">GiziKalk menyertakan {builtinIds.size} makanan &amp; minuman inti Indonesia/umum (dengan referensi TKPI/USDA, definisi air putih/es batu, atau estimasi hidangan komposit berlabel jujur). Anda juga dapat mengimpor tabel TKPI Kemenkes atau USDA FoodData Central penuh kapan saja.</Notice>
          {datasets.length === 0 ? <p className="muted small">Belum ada dataset diimpor. Makanan buatan sendiri dan produk kemasan yang disimpan juga akan tercatat di sini.</p> : (
            <div className="rows">
              {datasets.map((d) => (
                <div className="row" key={d.id} style={{ alignItems: 'flex-start' }}>
                  <div className="row-main">
                    <div className="row-title">{d.name}</div>
                    <div className="small muted num">{d.kind} · {fmtNum(d.count, 0)} makanan{d.skipped ? ` · ${fmtNum(d.skipped, 0)} dilewati` : ''}{d.version ? ` · versi ${d.version}` : ''} · diimpor {d.importedAt.slice(0, 10)}{d.fileName ? ` · ${d.fileName}` : ''}</div>
                    {d.notes.length > 0 && <details className="small"><summary style={{ cursor: 'pointer' }}>Catatan impor ({d.notes.length})</summary><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
                  </div>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => { if (confirm(`Hapus dataset “${d.name}” (${d.count} makanan)? Catatan dan resep yang sudah memakainya tetap utuh.`)) void removeDataset(d.id).then(() => toast('Dataset dihapus.')); }}><Trash2 size={14} /> Hapus</button>
                </div>
              ))}
            </div>
          )}
          <p className="small muted num">Total makanan di basis data: {fmtNum(foods.length, 0)} (TKPI {countBySource.TKPI ?? 0}, USDA {countBySource.USDA ?? 0}, Open Food Facts {countBySource.OFF ?? 0}, buatan pengguna {countBySource.USER ?? 0}) + {builtinIds.size} definisi bawaan.</p>
        </section>

        <section className="stack" aria-labelledby="src-get">
          <h2 id="src-get">Cara mendapatkan data</h2>
          <ol className="small" style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
            <li><strong>TKPI (Kemenkes RI).</strong> Ambil Tabel Komposisi Pangan Indonesia edisi terbaru dari publikasi resmi Kementerian Kesehatan (mis. lewat <a href="https://www.panganku.org/" target="_blank" rel="noopener noreferrer">panganku.org <ExternalLink size={11} aria-hidden="true" /></a>), ubah ke CSV/JSON dengan kolom Kode, Nama Bahan, Energi, Protein, Lemak, KH, dst., lalu impor sebagai “TKPI” dan isi edisinya. Nilai dibaca per 100 g bagian yang dapat dimakan (BDD). Pastikan hak penggunaan berkas Anda.</li>
            <li><strong>USDA FoodData Central.</strong> Unduh JSON Foundation Foods atau SR Legacy dari <a href="https://fdc.nal.usda.gov/download-datasets" target="_blank" rel="noopener noreferrer">fdc.nal.usda.gov <ExternalLink size={11} aria-hidden="true" /></a> (data domain publik, CC0). Berkas besar sebaiknya diimpor dari komputer. Nama tetap berbahasa Inggris, pencarian Indonesia dibantu kamus kata.</li>
            <li><strong>Open Food Facts.</strong> Tidak perlu impor: cari lewat barcode atau nama di “Produk kemasan”. Simpan produk yang sering dipakai agar tersedia luring.</li>
            <li><strong>Data sendiri.</strong> Tambahkan dari label kemasan atau sumber lain sebagai “Data dari pengguna”.</li>
          </ol>
        </section>

        <section className="stack-s" aria-labelledby="src-lim">
          <h2 id="src-lim">Batasan yang perlu Anda tahu</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>Sekitar 49 makanan bawaan GiziKalk adalah <strong>nilai rujukan yang diketik manual dan belum diverifikasi</strong> ke TKPI atau USDA, jadi berlabel “Perkiraan”. Impor tabel resmi untuk data terverifikasi.</li>
            <li>GiziKalk tidak bisa memverifikasi keaslian berkas yang Anda impor. Label “terverifikasi” berarti berasal dari dataset resmi yang Anda pilih.</li>
            <li>Nilai gizi berbeda antar merek, resep, dan cara memasak. Hasil adalah perkiraan, bukan pengukuran laboratorium.</li>
            <li>Satuan rumah tangga (sendok, cangkir, buah, iris) hanya perkiraan dan selalu ditandai. Konversi mL ke gram butuh kerapatan dari sumber atau yang Anda isi sendiri. GiziKalk tidak menganggap 1 mL = 1 g.</li>
            <li>Nilai “tr” (jejak) dan “-” pada tabel sumber dibaca sebagai tidak tersedia, bukan nol.</li>
            <li>Air putih dan es batu dianggap tidak menyumbang zat gizi. Mineral dalam air diabaikan.</li>
            <li>Aplikasi ini alat bantu hitung, bukan layanan medis. Untuk kebutuhan gizi khusus, konsultasikan dengan tenaga kesehatan atau ahli gizi.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
