import { useState } from 'react';
import { Download, Sparkles, Trash2, Upload, User } from 'lucide-react';
import type { ActivityLevel, NutritionGoal, PersonalProfile, Prefs, TargetKey } from '../types/app';
import { resolveAiProxyUrl } from '../services/ai/client';
import { diaryToCsv } from '../services/export';
import { validateBackup, type Backup } from '../services/storage/backup';
import { clearAllPersonalData, diaryCol, exportBackup, restoreBackup, storagePersistent } from '../services/storage/db';
import { isMinorProfile, prefsStore } from '../services/storage/prefs';
import { href } from '../hooks/route';
import { usePrefs } from '../hooks/store';
import { dateKey } from '../utils/date';
import { downloadText } from '../utils/csv';
import { uid } from '../utils/id';
import { Field, Notice, NumField } from '../components/ui/controls';
import { toast } from '../components/ui/Toast';

const TARGETS: { key: TargetKey; label: string; unit: string }[] = [
  { key: 'energyKcal', label: 'Energi', unit: 'kkal' }, { key: 'protein', label: 'Protein', unit: 'g' }, { key: 'carbs', label: 'Karbohidrat', unit: 'g' },
  { key: 'fat', label: 'Lemak total', unit: 'g' }, { key: 'fiber', label: 'Serat', unit: 'g' }, { key: 'sugar', label: 'Gula', unit: 'g' }, { key: 'sodium', label: 'Natrium', unit: 'mg' },
];

export default function Settings() {
  const prefs = usePrefs();
  const [targets, setTargets] = useState<Prefs['targets']>(prefs.targets);
  const [cup, setCup] = useState<number | undefined>(prefs.cupMl);
  const [meal, setMeal] = useState('');
  const [restore, setRestore] = useState<{ backup: Backup; counts: Record<string, number>; dropped: number; name: string } | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [fileError, setFileError] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [proxyInput, setProxyInput] = useState(prefs.aiConfig?.proxyUrl ?? '');
  const [waterTarget, setWaterTarget] = useState<number | undefined>(prefs.waterTargetMl ?? 2000);

  const profile: PersonalProfile = prefs.profile ?? {};
  const minor = isMinorProfile(profile);
  const updateProfile = (patch: Partial<PersonalProfile>) => {
    const next = { ...profile, ...patch };
    if (typeof next.age === 'number' && next.age < 18 && next.goal === 'deficit_mild') {
      next.goal = 'balanced';
    }
    prefsStore.update({ profile: next });
  };
  const resolvedProxy = resolveAiProxyUrl(prefs.aiConfig?.proxyUrl);

  const setTarget = (k: TargetKey, v: number | undefined) => {
    const next = { ...targets };
    if (v === undefined) delete next[k]; else next[k] = v;
    setTargets(next);
    prefsStore.update({ targets: next });
  };

  const onFile = async (file: File | undefined) => {
    setFileError(''); setRestore(null);
    if (!file) return;
    try {
      const check = validateBackup(JSON.parse(await file.text()));
      if (!check.ok) { setFileError(check.error); return; }
      setRestore({ backup: check.backup, counts: check.counts, dropped: check.dropped, name: file.name });
    } catch { setFileError('Berkas tidak bisa dibaca sebagai JSON.'); }
  };

  const doRestore = async () => {
    if (!restore) return;
    if (mode === 'replace' && !confirm('Mengganti akan menghapus semua data yang ada sekarang. Lanjutkan?')) return;
    try {
      await restoreBackup(restore.backup, mode);
      const p = prefsStore.getSnapshot();
      setTargets(p.targets); setCup(p.cupMl);
      toast('Data dipulihkan.');
      setRestore(null);
    } catch (e) { toast(`Gagal memulihkan: ${e instanceof Error ? e.message : 'penyimpanan tidak tersedia'}`, 'error'); }
  };

  return (
    <div className="page">
      <header className="page-head"><div><h1>Pengaturan</h1><p>Semua pengaturan dan data Anda disimpan di perangkat ini, tanpa akun.</p></div></header>
      <div className="stack-l" style={{ maxWidth: 760 }}>
        <section className="stack" aria-labelledby="s-profile">
          <h2 id="s-profile"><User size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Profil Pribadi &amp; Riwayat Berat</h2>
          {minor && (
            <Notice kind="info">
              <strong>Mode aman usia &lt; 18 tahun aktif:</strong> GiziKalk menonaktifkan target defisit kalori atau penurunan berat badan agresif untuk mendukung pertumbuhan yang sehat.
            </Notice>
          )}
          <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
            <Field label="Nama tampilan" htmlFor="p-name">
              <input id="p-name" className="input" maxLength={40} value={profile.displayName ?? ''} onChange={(e) => updateProfile({ displayName: e.target.value })} placeholder="Opsional" />
            </Field>
            <NumField label="Umur" suffix="tahun" value={profile.age} onChange={(v) => updateProfile({ age: v })} />
            <NumField label="Tinggi badan" suffix="cm" value={profile.heightCm} onChange={(v) => updateProfile({ heightCm: v })} />
            <NumField label="Berat badan" suffix="kg" value={profile.weightKg} onChange={(v) => updateProfile({ weightKg: v })} />
            <Field label="Aktivitas fisik" htmlFor="p-act">
              <select id="p-act" className="select" value={profile.activityLevel ?? ''} onChange={(e) => updateProfile({ activityLevel: (e.target.value || undefined) as ActivityLevel | undefined })}>
                <option value="">Belum dipilih</option>
                <option value="sedentary">Sedentari (banyak duduk)</option>
                <option value="light">Ringan (1–3 hari/minggu)</option>
                <option value="moderate">Sedang (3–5 hari/minggu)</option>
                <option value="active">Aktif (6–7 hari/minggu)</option>
                <option value="very_active">Sangat aktif</option>
              </select>
            </Field>
            <Field label="Tujuan nutrisi" htmlFor="p-goal">
              <select id="p-goal" className="select" value={profile.goal ?? ''} onChange={(e) => updateProfile({ goal: (e.target.value || undefined) as NutritionGoal | undefined })}>
                <option value="">Belum dipilih</option>
                <option value="balanced">Pola makan seimbang</option>
                <option value="maintain">Menjaga berat badan</option>
                <option value="muscle">Mendukung massa otot</option>
                <option value="gain">Menambah berat badan</option>
                {!minor && <option value="deficit_mild">Defisit ringan bertahap</option>}
              </select>
            </Field>
          </div>
          {profile.weightKg && (
            <div className="cluster small">
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  const d = dateKey();
                  const prev = prefs.weightHistory ?? [];
                  const next = [...prev.filter((x) => x.date !== d), { date: d, weightKg: profile.weightKg! }].sort((a, b) => a.date.localeCompare(b.date));
                  prefsStore.update({ weightHistory: next });
                  toast(`Berat ${profile.weightKg} kg dicatat untuk ${d}.`);
                }}
              >
                Catat berat hari ini ({profile.weightKg} kg)
              </button>
              {(prefs.weightHistory?.length ?? 0) > 0 && (
                <span className="muted">Riwayat tersimpan: {prefs.weightHistory!.length} titik data</span>
              )}
            </div>
          )}
        </section>

        <section className="stack" aria-labelledby="s-target">
          <h2 id="s-target">Target harian pribadi (opsional)</h2>
          <Notice kind="info">Target hanya patokan yang Anda tentukan sendiri untuk pelacakan. GiziKalk tidak menyarankan angka, tidak mendiagnosis, dan bukan pengganti nasihat tenaga kesehatan. Kosongkan untuk tidak memakai target.</Notice>
          <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 16 }}>
            {TARGETS.map((t) => <NumField key={t.key} label={`${t.label} per hari`} suffix={t.unit} value={targets[t.key]} onChange={(v) => setTarget(t.key, v)} />)}
            <NumField label="Target air minum" suffix="mL" value={waterTarget} onChange={(v) => { setWaterTarget(v); if (v !== undefined && v >= 250 && v <= 10000) prefsStore.update({ waterTargetMl: v }); }} />
          </div>
        </section>

        <section className="stack" aria-labelledby="s-ai">
          <h2 id="s-ai"><Sparkles size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />AI Food Camera (Backend Proxy)</h2>
          <Notice kind="info">
            Demi keamanan, GiziKalk <strong>tidak pernah</strong> menyimpan API key di browser. Pasang Cloudflare Worker proxy (lihat folder <code>worker/</code>) lalu masukkan URL proxy di bawah ini.
          </Notice>
          <div className="cluster" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 320px' }}>
              <Field label="URL AI Proxy (Cloudflare Worker)" htmlFor="ai-proxy-url" hint={resolvedProxy ? `Aktif: ${resolvedProxy}` : 'Belum dikonfigurasi'}>
                <input
                  id="ai-proxy-url"
                  className="input"
                  type="url"
                  value={proxyInput}
                  onChange={(e) => setProxyInput(e.target.value)}
                  placeholder="https://gizikalk-ai-proxy.yourname.workers.dev"
                />
              </Field>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const clean = proxyInput.trim();
                if (clean && !/^https?:\/\/.+/.test(clean)) {
                  toast('URL harus diawali http:// atau https://', 'error');
                  return;
                }
                prefsStore.update({ aiConfig: { ...prefs.aiConfig, proxyUrl: clean || undefined } });
                toast(clean ? 'URL AI Proxy disimpan.' : 'URL AI Proxy dihapus.');
              }}
            >
              Simpan URL
            </button>
          </div>
        </section>

        <section className="stack" aria-labelledby="s-cup">
          <h2 id="s-cup">Ukuran takaran</h2>
          <div style={{ maxWidth: 260 }}><NumField label="Volume satu cangkir" suffix="mL" value={cup} onChange={(v) => { setCup(v); if (v !== undefined && v >= 50 && v <= 1000) prefsStore.update({ cupMl: v }); }} hint="Resep Indonesia umumnya 250 mL. Cangkir ukuran AS sekitar 237 mL. Sendok makan 15 mL dan sendok teh 5 mL tetap." error={cup !== undefined && (cup < 50 || cup > 1000) ? 'Isi antara 50 dan 1000 mL.' : undefined} /></div>
        </section>

        <section className="stack" aria-labelledby="s-meals">
          <h2 id="s-meals">Waktu makan tambahan</h2>
          <form className="cluster" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); const label = meal.trim(); if (!label) return; prefsStore.update({ customMeals: [...prefs.customMeals, { id: `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lain'}-${uid().slice(0, 4)}`, label }] }); setMeal(''); }}>
            <div style={{ flex: '1 1 220px' }}><Field label="Nama waktu makan" htmlFor="s-meal"><input id="s-meal" className="input" maxLength={30} value={meal} onChange={(e) => setMeal(e.target.value)} placeholder="mis. Sahur, Pra-latihan" /></Field></div>
            <button type="submit" className="btn" disabled={!meal.trim() || prefs.customMeals.length >= 12}>Tambah</button>
          </form>
          {prefs.customMeals.length > 0 && <div className="cluster">{prefs.customMeals.map((m) => <span key={m.id} className="badge badge-plain" style={{ gap: 8 }}>{m.label}<button type="button" className="btn btn-quiet btn-icon btn-small" style={{ minHeight: 22, minWidth: 22, padding: 0 }} aria-label={`Hapus waktu makan ${m.label}`} onClick={() => prefsStore.update({ customMeals: prefs.customMeals.filter((x) => x.id !== m.id) })}>×</button></span>)}</div>}
          <p className="small muted">Catatan lama pada waktu makan yang dihapus tetap ada.</p>
        </section>

        <section className="stack" aria-labelledby="s-data">
          <h2 id="s-data">Data dan cadangan</h2>
          {!storagePersistent() && <Notice kind="err">Penyimpanan peramban tidak tersedia (mungkin mode privat). Data hanya bertahan sampai halaman ditutup. Ekspor cadangan secara berkala.</Notice>}
          <div className="cluster">
            <button type="button" className="btn" onClick={() => downloadText(`gizikalk-cadangan-${dateKey()}.json`, JSON.stringify(exportBackup(), null, 1), 'application/json')}><Download size={16} /> Ekspor semua data (JSON)</button>
            <button type="button" className="btn" onClick={() => downloadText(`gizikalk-riwayat-${dateKey()}.csv`, diaryToCsv(diaryCol.getSnapshot()), 'text/csv')}><Download size={16} /> Ekspor riwayat makan (CSV)</button>
            <button type="button" className="btn" onClick={() => void navigator.storage?.persist?.().then((ok) => toast(ok ? 'Penyimpanan ditandai permanen.' : 'Peramban tidak memberi penyimpanan permanen.'))}>Minta penyimpanan permanen</button>
          </div>
          <div className="panel stack-s">
            <Field label="Pulihkan dari cadangan JSON" htmlFor="s-file" hint="Hanya berkas cadangan GiziKalk yang diterima. Data yang rusak dilewati, tidak dimasukkan setengah-setengah."><input id="s-file" className="input" type="file" accept=".json,application/json" onChange={(e) => void onFile(e.target.files?.[0])} /></Field>
            {fileError && <Notice kind="err">{fileError}</Notice>}
            {restore && (
              <div className="stack-s">
                <p className="small">Berkas <strong>{restore.name}</strong> berisi {restore.counts.diary} catatan, {restore.counts.recipes} resep, {restore.counts.foods} makanan, {restore.counts.favorites} favorit.{restore.dropped > 0 && <> <strong>{restore.dropped} data rusak dilewati.</strong></>}</p>
                <div className="seg" role="group" aria-label="Cara memulihkan"><button type="button" aria-pressed={mode === 'merge'} onClick={() => setMode('merge')}>Gabungkan</button><button type="button" aria-pressed={mode === 'replace'} onClick={() => setMode('replace')}>Ganti semua</button></div>
                <p className="small muted">{mode === 'merge' ? 'Data dengan ID sama ditimpa, data lain dipertahankan.' : 'Semua data sekarang dihapus lalu diganti isi cadangan.'}</p>
                <div><button type="button" className="btn btn-primary" onClick={() => void doRestore()}><Upload size={16} /> Pulihkan</button></div>
              </div>
            )}
          </div>
          <div className="panel stack-s" style={{ borderColor: '#e4b9ae' }}>
            <h3>Hapus semua data pribadi</h3>
            <p className="small muted">Menghapus catatan, resep, makanan, favorit, impor, dan pengaturan dari perangkat ini. Tidak bisa dibatalkan, jadi ekspor cadangan dulu.</p>
            <div className="cluster" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: '1 1 200px' }}><Field label="Ketik HAPUS untuk mengonfirmasi" htmlFor="s-clear"><input id="s-clear" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" /></Field></div>
              <button type="button" className="btn btn-danger" disabled={confirmText !== 'HAPUS'} onClick={() => void clearAllPersonalData().then(() => { setConfirmText(''); setTargets({}); setCup(250); toast('Semua data dihapus.'); })}><Trash2 size={16} /> Hapus semua</button>
            </div>
          </div>
        </section>

        <section className="stack-s" aria-labelledby="s-priv">
          <h2 id="s-priv">Privasi</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>Tanpa akun. Catatan makan, resep, dan target hanya disimpan di peramban Anda (IndexedDB dan LocalStorage) dan tidak diunggah.</li>
            <li>Satu-satunya permintaan jaringan: saat Anda mencari produk kemasan, nomor barcode atau kata pencarian dikirim ke world.openfoodfacts.org, dan gambar kemasan dimuat dari images.openfoodfacts.org. Tidak ada pelacak atau analitik.</li>
            <li>Kamera hanya dinyalakan setelah Anda mengizinkan di dialog pemindai, dan dimatikan lagi saat ditutup. Gambar tidak disimpan.</li>
            <li>Font dan seluruh aplikasi dimuat dari situs ini, sehingga bisa dipakai luring setelah kunjungan pertama.</li>
          </ul>
          <p className="small"><a href={href('sumber')}>Lihat sumber data dan label kualitas</a></p>
        </section>
      </div>
    </div>
  );
}
