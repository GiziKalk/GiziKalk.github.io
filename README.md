# GiziKalk

Kalkulator gizi untuk makanan, minuman, dan resep. Setiap angka bisa ditelusuri ke sumbernya. Data yang tidak tersedia ditampilkan apa adanya, tidak dianggap nol.

## Fungsi utama

- Menghitung energi dan zat gizi dari berat atau volume yang Anda masukkan.
- Mencatat asupan harian dan membandingkannya dengan target Anda.
- Menyusun resep dan menghitung gizi per porsi.
- Mengenali makanan dari foto sebagai bantuan memilih data. Angka gizi tetap dihitung dari basis data, tidak pernah dari AI.

## Fitur utama

- **AI Food Scanner**: foto satu piring, lalu setiap komponen (nasi, lauk, sambal, lalapan, minuman) dikenali sebagai item sendiri dan ditandai di foto. Anda memeriksa nama, cara olah, dan berat sebelum apa pun disimpan.
- **Kalkulator Makanan**: hitung dari gram, mililiter, sajian, atau ukuran rumah tangga.
- **Catatan Harian dan Dasbor**: ringkasan energi dan zat gizi, target, dan grafik.
- **Pembuat Resep**: total bahan, gizi per porsi, berat akhir, dan minyak yang terserap.
- **Pindai barcode dan label gizi**: cari produk kemasan, atau baca tabel Informasi Nilai Gizi dari foto kemasan.
- **Basis Data Pangan**: pencarian dengan sinonim Indonesia, filter kategori dan cara olah, serta label sumber dan kualitas data pada setiap makanan.
- **Cadangan dan luring**: data tersimpan di perangkat Anda, bisa dicadangkan dan dipulihkan, dan aplikasi tetap bisa dibuka tanpa internet.

## Cara menggunakan

1. Buka **AI Food Scanner**, lalu ambil foto atau pilih dari galeri. Pakai cahaya terang dan pastikan seluruh piring terlihat.
2. GiziKalk memeriksa kualitas foto. Bila terlalu gelap, terlalu terang, atau buram, Anda diminta mengambil ulang.
3. Setiap makanan yang terdeteksi muncul sebagai kartu dan ditandai di foto. Periksa nama dan cara olahnya. Bila ragu, pilih pembacaan lain atau cari makanan lain di basis data. Bila semuanya sudah sesuai, satu tombol mengonfirmasi semua nama dan cara olah sekaligus.
4. Isi **berat atau volume**, sebaiknya dari timbangan. Tanpa berat, item tidak dihitung.
5. Tekan **Nama dan cara olah sudah benar**. Item berstatus *Siap disimpan* masuk ke total, dan hanya item seperti itu yang bisa disimpan ke Catatan Harian.

Makanan yang terlewat bisa ditambahkan manual, dan setiap kartu bisa diganti atau dihapus.

## Privasi dan keamanan

- Tanpa akun. Catatan, resep, dan pengaturan Anda tersimpan di peramban perangkat ini.
- **Analisis foto lengkap bersifat opsional dan hanya berjalan dengan izin Anda.** Bila diizinkan, foto dikirim lewat server GiziKalk ke layanan AI Google (Gemini) hanya untuk mengenali makanan. GiziKalk tidak menyimpan foto, dan catatan makan Anda tidak ikut dikirim. Penanganan data oleh Google mengikuti kebijakan layanan Google. Anda bisa mencabut izin kapan saja di Pengaturan.
- Tanpa izin, foto tidak pernah meninggalkan perangkat. Pilihan *Tebak di perangkat* memproses foto sepenuhnya di perangkat Anda, tetapi hasilnya terbatas dan tidak memisahkan banyak item.
- Kamera hanya menyala setelah Anda mengizinkannya, dan dimatikan saat Anda meninggalkan halaman. Gambar tidak disimpan. Yang tersimpan hanya hasil yang Anda konfirmasi.
- Tidak ada pelacak atau analitik.

## Sumber data nutrisi

- **TKPI** (Kementerian Kesehatan RI) dan **USDA FoodData Central**: Anda mengimpor tabel resminya sendiri, dan setiap makanan membawa label sumbernya.
- **Open Food Facts**: data produk kemasan berdasarkan barcode.
- **Data bawaan**: sekitar 50 makanan dan minuman umum sebagai titik awal. Nilainya diketik manual dan **belum dicocokkan dengan TKPI maupun USDA**, sehingga selalu berlabel *Perkiraan*.
- Data milik Anda sendiri (makanan buatan sendiri, produk dari label) diberi label tersendiri.

Rumus yang dipakai: zat gizi = nilai per 100 g (atau per 100 mL) × berat yang Anda masukkan ÷ 100. Zat gizi yang tidak ada di sumber ditampilkan sebagai *Data tidak tersedia*, dan total yang memuatnya diberi tanda ≥ karena hanya batas bawah.

## Batasan akurasi

- Foto **tidak bisa mengukur berat**. Berat harus berasal dari timbangan, isian Anda, atau ukuran porsi yang tercatat di sumber data. Perkiraan dari foto hanya bisa dipakai sebagai titik awal dan selalu diberi tanda perkiraan.
- Pengenalan makanan adalah **tebakan**. Bisa salah, terutama untuk masakan campuran, makanan yang saling menutupi, atau pencahayaan buruk. Itu sebabnya setiap item perlu Anda konfirmasi.
- Minyak, santan, gula, dan saus yang tidak terlihat tidak dianggap pasti. Hanya yang Anda isi sendiri yang dihitung, dan hasilnya ditandai perkiraan.
- **Akurasi pengenalan belum diukur** dengan kumpulan foto makanan Indonesia berlabel, jadi GiziKalk tidak mengklaim persentase akurasi.
- Hasil bukan saran medis atau diet. Konsultasikan kebutuhan gizi khusus dengan tenaga kesehatan.

## Dukungan dan kontribusi

Temukan masalah atau punya saran? Buka *issue* di repositori ini. Kontribusi lewat *pull request* disambut. Panduan teknis (menjalankan, menguji, dan men-deploy) ada di [docs/PENGEMBANGAN.md](docs/PENGEMBANGAN.md).
