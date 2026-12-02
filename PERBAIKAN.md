# Perbaikan pada paket "overhaul"

Pemeriksaan menyeluruh terhadap `gizikalk-overhaul-ready.zip`. Kode dari paket itu dipertahankan, kecuali bagian berikut yang melanggar prinsip "tidak ada angka tanpa sumber".

| Masalah yang ditemukan | Perbaikan |
| --- | --- |
| 49 makanan bawaan (`indonesianCore.ts`) berlabel **verified** dengan referensi seperti `TKPI-TEMPE-GRG`, `TKPI-RENDANG`, `DKBM-TEMPE` yang bukan kode TKPI nyata, dan sebagian nomor NDB USDA tidak cocok dengan nilai yang tertulis. Nilai diketik manual. | Semua diekspor sebagai **Perkiraan** (`estimated`), sumber "Nilai rujukan bawaan (belum diverifikasi)", tanpa nomor referensi palsu. Klaim asalnya hanya tersisa sebagai petunjuk di catatan data. Ada tes yang menjaga ini. |
| "Deteksi di perangkat" memetakan label ImageNet (mis. `plate`, `cup`) ke masakan Indonesia tertentu (nasi + ayam goreng + tempe + lalapan, es kopi susu gula aren), memakai rasio warna, angka kepercayaan yang dikarang, dan porsi tetap. | Diganti pemeta jujur: hanya kelas makanan ImageNet yang benar-benar ada, kepercayaan = probabilitas asli model, tanpa porsi/cara masak/bahan tersembunyi. `plate`, `cup`, `bowl` tidak lagi menghasilkan makanan apa pun. |
| Porsi awal 100 g atau 200 mL muncul tanpa peringatan bila AI tidak memperkirakan porsi. | Ditambahkan peringatan "Berat belum diperkirakan". |
| Teks UI menjanjikan "akurasi tinggi", "deteksi instan", "Basis Data Terverifikasi", dan lencana "Siap" sebelum model diunduh. | Teks disesuaikan dengan kenyataan (tebakan yang perlu dikonfirmasi, model diunduh dari Google saat pertama dipakai). |
| Worker Cloudflare hanya mengatur CORS. Siapa pun dapat memakai kuota kunci Gemini lewat `curl`. | Worker kini menolak origin selain `ALLOWED_ORIGIN` dengan HTTP 403. |
| Dua input tanpa label (kunci Gemini, input foto). | Diberi `aria-label`. axe-core: 0 pelanggaran di 10 halaman × 2 lebar. |

## Yang belum teruji

- Model di perangkat (MobileNetV2) dan Cloud Vision (Gemini) **belum diuji dengan foto sungguhan** (lingkungan pengembangan tanpa internet). Tes hanya mencakup logika pemetaan dengan prediksi sintetis.
- Worker belum di-deploy. Tanpa `VITE_AI_PROXY_URL`, scan Cloud Vision tidak aktif.
- Tidak ada folder data pangan di repositori. Basis data terverifikasi tetap harus diisi lewat **Impor data** (TKPI/USDA).
