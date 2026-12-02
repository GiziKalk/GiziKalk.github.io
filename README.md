# GiziKalk — Hitung Gizi, Pahami Setiap Porsi

Kalkulator gizi makanan, resep, dan minuman. Berjalan sepenuhnya di peramban (tanpa server, tanpa akun) dan bisa di-host gratis di GitHub Pages. Data tersimpan di perangkat pengguna dan aplikasi bisa dipakai luring setelah kunjungan pertama.

**Prinsip utama:** tidak ada angka gizi tanpa sumber. GiziKalk tidak membawa tabel makanan buatan sendiri. Anda mengimpor tabel resmi (TKPI Kemenkes, USDA FoodData Central), mencari produk kemasan lewat Open Food Facts, atau mengetik data dari label sendiri. Setiap hasil membawa label kualitas dan asal datanya.

## Status jujur

| Bagian | Status |
| --- | --- |
| Mesin perhitungan (`src/services/nutrition`) | Selesai, diuji unit (72 tes) + wawasan berbasis data (4 tes) |
| Kamera makanan dan OCR label (`src/services/ai`, `src/pages/AiScanner.tsx`) | Foto makanan/minuman tanpa barcode. Hasil adalah **tebakan** yang harus dikonfirmasi pengguna. Model umum di perangkat (MobileNetV2 ImageNet, diunduh sekali dari Google) hanya mengenali sebagian makanan umum dan **tidak mengenal banyak masakan Indonesia**. Cloud Vision (Gemini lewat Cloudflare Worker milik Anda) lebih luas tetapi mengirim foto ke Google. AI tidak pernah memberi angka gizi: semua angka dihitung dari basis data. **Belum diuji dengan model dan foto sungguhan.** |
| Impor TKPI/CSV/JSON dan USDA JSON | Selesai, diuji dengan berkas **sintetis** dalam format yang didokumentasikan. **Belum diuji dengan berkas TKPI/USDA asli.** |
| Open Food Facts (API v3 barcode & pencarian) | Pemeta, alergen, komposisi, & perbandingan OCR diuji unit dengan respons sintetis. **Panggilan jaringan nyata dan perilaku CORS belum diuji** di lingkungan tanpa internet. |
| Pindai barcode lewat kamera | Alur izin, putar kamera, kilat, debounce, dan cadangan manual diuji. **Pembacaan barcode sungguhan butuh perangkat dengan `BarcodeDetector` (mis. Chrome Android).** |
| Basis data bawaan | 49 makanan/minuman rujukan yang **diketik manual dan belum diverifikasi** ke TKPI atau USDA, berlabel “Perkiraan”, ditambah definisi air putih dan es batu. Data terverifikasi hanya datang dari impor tabel resmi. |
| Penyimpanan, cadangan JSON, ekspor CSV, luring | Diuji di Chromium sungguhan |
| Aksesibilitas | axe-core (WCAG 2.1 A/AA): 0 pelanggaran otomatis pada komponen dasar. Belum diuji dengan pembaca layar. |

## Menjalankan

```bash
npm install
npm run dev        # http://localhost:5173/
npm test           # tes unit (mesin gizi, impor, OFF, penyimpanan)
npm run build      # tsc + vite build → dist/
```

Base path memakai nilai **relatif** (`./`) secara default, sehingga satu build yang sama berjalan di situs pengguna (`<nama>.github.io`), situs project (`/<repo>/`), atau sub-folder mana pun tanpa pengaturan. Bila perlu base absolut, set variabel `BASE_PATH` (mis. `BASE_PATH=/gizikalk/`).

## Deploy ke GitHub Pages

1. Unggah **isi** folder ini ke akar repositori (berkas `package.json` dan folder `.github/` harus berada di akar, bukan di dalam sub-folder). Jangan sertakan `node_modules` dan `dist`.
2. Di GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**. (Jangan pilih "Deploy from a branch": itu menyajikan kode sumber mentah dan halaman tampil kosong.)
3. Push ke branch `main`. Workflow `.github/workflows/deploy.yml` menjalankan tes, membangun, dan men-deploy. Pantau di tab **Actions**.
4. Alamat situs tertera di Settings → Pages setelah workflow hijau. Repositori bernama persis `<akun>.github.io` dilayani di `https://<akun>.github.io/`; repositori lain di `https://<akun>.github.io/<repo>/`.

Routing memakai hash (`#/kalkulator`), jadi refresh dan tautan langsung bekerja di hosting statis tanpa aturan rewrite.

## Struktur

```
src/
  services/nutrition/      mesin perhitungan terpusat (engine, units, diary) + tes
  services/food-database/  impor TKPI/USDA, klasifikasi, pencarian, data bawaan
  services/open-food-facts/ klien + pemeta produk kemasan
  services/storage/        IndexedDB, preferensi, cadangan/pemulihan
  components/ pages/ hooks/ styles/
e2e/                       uji end-to-end Chromium (Playwright, Python)
```

## Cara hitung

- Nilai per 100 g/mL × jumlah ÷ 100. Resep = jumlah kontribusi tiap bahan. Per porsi = total ÷ porsi. Per 100 g makanan jadi = total ÷ **berat akhir terukur** × 100.
- Energi memakai nilai dari sumber. Bila hanya ada kJ: 1 kkal = 4,184 kJ. Tidak dihitung ulang dengan faktor 4-4-9 (faktor itu hanya dipakai untuk diagram porsi energi makro, dan diberi label perkiraan).
- Nilai yang tidak ada di sumber tetap “Data tidak tersedia”, tidak pernah nol. Total yang sebagian bahannya tidak punya data diberi tanda “≥”.
- mL ke gram butuh kerapatan dari sumber atau yang diisi pengguna (ditandai perkiraan). 1 mL tidak pernah dianggap 1 g, kecuali air putih yang didefinisikan 1 g/mL.
- Minyak goreng: hanya minyak **terserap** yang dihitung, bukan minyak yang dituang ke wajan. Bisa diisi langsung atau dari selisih berat minyak sebelum dan sesudah.
- Air putih dan es batu tidak menambah energi dan tidak membuat total “tidak lengkap”.
- Pembulatan hanya saat ditampilkan.

## Sumber data

- **TKPI:** ubah tabel resmi ke CSV/JSON (kolom `KODE, NAMA BAHAN MAKANAN, ENERGI, PROTEIN, LEMAK, KH, SERAT, ..., BDD`; templat ada di dialog impor). Nilai dibaca per 100 g bagian dapat dimakan. “tr” dan “-” menjadi tidak tersedia.
- **USDA:** unduh JSON Foundation Foods / SR Legacy dari fdc.nal.usda.gov (domain publik). Zat gizi dicocokkan lewat nomor nutrien resmi USDA. Produk “Branded” dilewati.
- **Open Food Facts:** data komunitas, diberi label “Deklarasi produk kemasan” beserta tanggal pembaruan.

### Kunci API USDA

GitHub Pages statis, jadi kunci rahasia tidak boleh ditaruh di kode, bundel, atau variabel `VITE_*`. Aplikasi ini tidak memerlukan kunci: pakai berkas unduhan USDA. Bila suatu hari butuh API langsung, pasang proxy terpisah (mis. Cloudflare Worker) dengan kunci sebagai *secret* di server. Contoh kerangka (**belum diuji**, bukan bagian aplikasi):

```js
export default {
  async fetch(req, env) {
    const q = new URL(req.url).searchParams.get('q') ?? '';
    const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(q)}&api_key=${env.USDA_KEY}`);
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': 'https://vyytempest.github.io' } });
  },
};
```

## Privasi

Tanpa akun dan analitik. Satu-satunya permintaan jaringan adalah pencarian produk kemasan (barcode atau kata kunci ke `world.openfoodfacts.org`, gambar dari `images.openfoodfacts.org`). Catatan makan tidak pernah dikirim.

## Pengujian

```bash
npm test                                   # 150 tes unit (11 berkas)
npm run typecheck                          # tsc --noEmit
npm run build && npx vite preview --port 4173
pip install playwright && playwright install chromium
python3 e2e/run.py                         # pemeriksaan E2E di Chromium
```

## Mengaktifkan AI Food Camera (Backend Cloudflare Worker)

1. Masuk ke folder `worker/`, lalu pasang secret API key di Cloudflare (tidak pernah di frontend):
   ```bash
   cd worker
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler deploy
   ```
2. Salin URL Worker yang dihasilkan (mis. `https://gizikalk-ai-proxy.<akun>.workers.dev`).
3. Buka **Pengaturan → AI Food Camera (Backend Proxy)** di aplikasi GiziKalk dan tempel URL tersebut (atau set `VITE_AI_PROXY_URL` saat build).

`e2e/run.py` mencakup impor, kalkulator, BDD, catatan, edit, persistensi setelah reload, resep, minuman dengan air dan es, perbandingan, ekspor/pemulihan JSON, galat barcode, tata letak 9 halaman × 5 lebar (360–1440 px), dan mode luring.

## Catatan desain

Warna dasar sesuai brief. Teks redup memakai `#5d6962` (bukan `#78837c`) agar kontrasnya memenuhi AA, dan lemak pada grafik memakai ocher agar terbedakan dari karbohidrat. Animasi memakai transisi CSS dan menghormati `prefers-reduced-motion`.
