# AQL Marketplace Studio

Repository: https://github.com/ryntfkk/aql-studio

Audit 4 Desember 2026: ekspor/inspeksi dikunci selama decode gambar baru; input angka mempertahankan pengetikan desimal; detail yang belum dihitung ulang ditandai sebagai hasil lama; perpindahan proyek dikunci selama simpan; permintaan ekspor paralel diperiksa ulang setelah unggahan selesai. `npm run test:dtf` mencakup regresi status UI dan kesesuaian pratinjau/ekspor. `npm run test:export-lock` menjalankan server tes terpisah pada port 3009 untuk memeriksa dua unggahan ekspor bersamaan. Restart server setelah memperbarui kode server.

Setelah clone, jalankan `npm ci` lalu `npm start`. Buka http://localhost:3001 untuk editor katalog atau http://localhost:3001/dtf.html untuk Raster DTF.

## Simulasi warna cetak

Pilihan **Simulasi CMYK umum** menerapkan soft-proof sRGB → profil Agfa SWOP Standard → sRGB pada pratinjau Asli dan Hasil Raster. Ini acuan cetak offset, **bukan profil mesin DTF**; jangan gunakan sebagai persetujuan warna produksi. Mask putih tetap menampilkan alpha. Pilihan **RGB asli** mematikan simulasi. PNG ekspor tetap RGB dan tidak berubah oleh pilihan pratinjau.

Tabel interpolasi 33³ dibuat dengan Pillow/LittleCMS, relative colorimetric + black point compensation. Profil ICC tidak ikut didistribusikan; metadata asal dan hash tersedia pada `public/dtf-proof-lut.js`. Skrip opsional `scripts/build-proof-lut.py` membangunnya ulang dari profil lokal Windows. Aplikasi tidak memerlukan Python untuk berjalan. Referensi: https://pillow.readthedocs.io/en/stable/reference/ImageCms.html

`node tests/dtf-proof.mjs` memeriksa perubahan warna, alpha, ekspor identik, mask putih, geometri perbandingan, dan lebar mobile. Server harus aktif sebelum tes browser. Keluar dari inspeksi detail menggunakan **Seluruh gambar**; tombol Asli/Hasil/Mask mempertahankan area yang sama.

Editor marketplace lokal. Enam halaman menggunakan template Umar yang sudah dibuat, dengan foto dan crop detail terpisah, form spesifikasi, size chart, preview, dan unduhan PNG/ZIP.

## Cara menjalankan

Klik dua kali `MULAI-STUDIO.cmd`, lalu buka **http://localhost:3001**. Biarkan terminal terbuka selama mengedit. Tutup server dengan Ctrl+C.

Alternatif dari PowerShell:

```powershell
cd C:\Users\ryntf\aql\marketplace-studio
npm install
npm start
```

Node.js 18+ diperlukan. Ekspor memakai Chrome atau Edge yang terpasang di komputer, melalui Playwright. Tidak perlu login Canva atau memakai layanan online. Instalasi dependensi pertama memerlukan internet; setelah itu aplikasi dapat bekerja offline.

## Alur penggunaan

1. Template The Umar Tee langsung tersedia. Pilih **Salin** untuk produk baru.
2. Ganti nama dan foto utama. Pada **Detail desain**, unggah foto detail pertama/kedua atau gunakan foto utama; geser slider posisi dan zoom crop.
3. Periksa bahan, konstruksi, ukuran, dan perawatan melalui tab yang tersedia.
4. Klik **Simpan produk**. Produk akan muncul di daftar produk tersimpan.
5. Klik **Unduh halaman PNG** atau **Unduh semua · ZIP**. Hasil PNG berukuran 2160 × 2160 piksel.

Foto PNG/JPG/WebP didukung, maksimal 8 MB per foto. Teks sangat panjang sebaiknya dipersingkat sambil melihat preview.

## Penyimpanan

- Produk tersimpan berada di `data/projects/` termasuk foto upload yang disematkan. Cadangkan folder ini untuk memindahkan produk ke komputer lain.
- Draf terakhir disimpan otomatis di browser menggunakan IndexedDB. Gunakan tombol **Simpan produk** untuk penyimpanan permanen di folder proyek.
- Membuka dengan `localhost` dan `127.0.0.1` memakai draf browser berbeda, tetapi daftar produk server tetap sama.
- File unduhan mengikuti lokasi download browser.
- Aplikasi mengikat server ke komputer lokal saja (127.0.0.1). Tidak dipublikasikan ke Vercel atau katalog toko.

Port bawaan 3001. Untuk port lain: `$env:PORT='3002'; npm start`. Jika Chrome berada di lokasi lain, atur `CHROME_PATH` ke path executable browser.

## Pemeriksaan

`npm run check` memeriksa sintaks. `npm test` menjalankan alur editor, simpan/buka ulang, crop/upload, PNG/ZIP, responsif, dan validasi API terhadap server yang sedang aktif di port 3001.

## Raster / Halftone DTF

### Kontrol cepat

- **Full Design**: mode tonal baru dengan tiga kurva tinta — More Ink, Balanced, Less Ink. Cakupan berubah secara berurutan, bukan sekadar nama preset. Mode geometris lama tetap ada di pilihan lanjutan sebagai **Celah merata**.
- **Fades & Shadows**: menjaga warna solid dan meraster alpha; Ink Level dinonaktifkan karena tidak dipakai di mode ini. Ini mode bawaan, dengan knockout **None**.
- **Dot Size**: slider 15–65 LPI, tersinkron dengan angka di kontrol lanjutan. Nilai kustom di luar rentang slider ditandai dan tetap dipertahankan.
- **Vintage / Standard / Fine**: 22 / 35 / 50 LPI, titik lingkaran, sudut 22,5°. Mengubah gaya tidak mengubah ukuran cetak, mode, atau knockout.
- **Dark areas**: menghapus komponen hitam untuk dasar gelap; teks hitam juga ikut dihapus. **Light areas**: menghapus komponen putih untuk dasar terang, menjaga hitam. **None**: tidak menghapus warna tertentu; Full Design tetap memberi celah raster.

Knockout tonal menghitung sisa alpha dari komponen RGB maksimum (dark) atau minimum (light), lalu mengeluarkan kontribusi warna dasar dari RGB tinta. Ini menghindari pemudaran ganda saat gradasi dikompositkan kembali pada hitam/putih. Warna kain selain hitam/putih memerlukan knockout warna kustom. Brightness/saturation/sharpen dan pilihan tinta tetap dapat mengubah warna. Minimum titik/celah tidak berlaku pada mode tonal yang mendekati cakupan solid; nilai itu berlaku pada mode geometris dan luminansi.

Kurva tinta More/Balanced/Less memakai eksponen 0,70 / 1 / 1,50. Tanpa knockout, batas cakupan nominalnya 90% / 75% / 55%, sebelum density dan perlindungan kontur. Proteksi kontur mempertahankan bagian ber-alpha tinggi yang bersebelahan dengan transparansi; tidak menjamin semua tulisan kecil bertahan. Pilih Teks & logo atau Fades untuk lettering. Pratinjau dan PNG memakai grid ekspor yang sama; simulasi CMYK tetap hanya memengaruhi tampilan warna.

`node tests/dtf-tonal.mjs` memeriksa kurva tinta, endpoint knockout, kompensasi gradasi, detail kontur, dan konsistensi strip. `node tests/dtf-quick.mjs` memeriksa tombol cepat sampai unduhan PNG. `node tests/dtf-preview-parity.mjs` menguji kesesuaian PNG aktual dengan pratinjau pada semua mode dan kombinasi tinta/knockout. Kualitas dibanding DTFWiz belum dinilai melalui uji cetak langsung; fitur tidak menjamin hasil fisik lebih baik untuk semua desain.

Buka **http://localhost:3001/dtf.html** atau pilih **Raster DTF** di header Marketplace Studio. Seluruh pemrosesan gambar dilakukan di browser lokal, tanpa mengirim gambar ke layanan luar. PNG/JPG/WebP hingga 60 MB dan 40 megapiksel dapat dimuat.

Pilih mode berdasarkan desain:

| Desain | Mode awal | Perilaku |
| --- | --- | --- |
| Ilustrasi dengan tulisan, ukiran, garis tipis; asap/glow transparan | **Fades & Shadows** (default) | Mempertahankan warna solid dan meraster transparansi setiap piksel. Tidak memakai kecerahan hitam sebagai alasan menghapus tinta. |
| Teks saja, logo, desain warna solid | **Teks & logo** | Tanpa lubang raster; alpha di bawah 50% dibuang, sisanya solid. Jangan gunakan untuk efek asap atau glow yang ingin dipertahankan. |
| Blok besar dengan celah di seluruh gambar | **Seluruh desain** | Meraster area solid juga. Bentuk titik, jarak, dan kepadatan dapat menghilangkan detail yang lebih kecil daripada pola. |
| Efek tonal berdasarkan terang/gelap | **Luminansi** | Mengubah kecerahan menjadi cakupan. Warna terang dapat hilang walaupun opak. |

**Warna kain hanya mengubah pratinjau.** Knockout adalah tindakan terpisah dan eksplisit. Untuk gambar dengan latar putih/krem yang sudah menyatu, gunakan tombol hapus warna latar atau pipet dan periksa hasil. Warna yang sama di dalam desain ikut terhapus; ini bukan seleksi subjek AI. Gambar tanpa transparansi tetap utuh di Fades & Shadows sampai knockout/fade diterapkan.

Fades memakai ambang solid default 98% dan perlindungan tepi tajam untuk menjaga anti-alias teks. Gradasi menggunakan rank screen yang dapat mendekati cakupan penuh, sehingga area hampir opak tidak mendadak berlubang besar. Titik/celah minimum berlaku pada Seluruh desain dan Luminansi; keduanya ukuran geometris nominal, bukan jaminan semua fragmen di kontur cukup besar untuk printer.

Tersedia enam bentuk, LPI/sudut, koreksi brightness/contrast/saturation/sharpen, gamma raster, crop/trim transparansi, mirror, fade tepi, tinta satu warna, preset, undo/redo, dan simpan/muat setelan JSON. Preset mengembalikan koreksi dan knockout ke nilai netral sambil mempertahankan ukuran cetak, DPI, dan crop. Setelan tidak menyimpan gambar.

Pratinjau keseluruhan menghitung raster pada grid piksel dan DPI ekspor yang sama, lalu merata-ratakan hasilnya hingga 1.200 px untuk tampilan. Ukuran besar membutuhkan waktu lebih lama. **Detail cetak 1:1** memeriksa potongan 512 px yang dihitung pada resolusi ekspor sebenarnya. Mask putih hanya simulasi alpha, bukan white spot channel atau keluaran RIP.

Ekspor PNG RGB transparan memakai resolusi penuh, alpha hanya 0/255, metadata sRGB dan DPI pHYs, serta pemrosesan strip di worker. Mendukung 72–2400 DPI (pilihan umum 150–2400), maksimal 30.000 px/sisi dan 400 megapiksel. Semua batas berlaku bersama; ukuran yang melampaui batas ditolak tanpa mengecilkan diam-diam. A3 29,7 × 42 cm pada 1200 DPI = **14.031 × 19.843 px**; A3 pada 2400 DPI melampaui batas. Gambar kecil tidak memperoleh detail asli baru dengan menaikkan DPI. Performa dan kapasitas ekspor bergantung perangkat, dan proses dapat dibatalkan.

`npm run test:dtf` memeriksa algoritma, PNG aktual lewat worker, UI, setelan, inspeksi, dan pembatalan. `node tests/dtf-audit.mjs PATH_PNG` memeriksa matriks fitur termasuk teks, knockout, dan perilaku preset. `node tests/dtf-large.mjs` menjalankan ekspor A3 1200 DPI dan memeriksa PNG secara streaming. `node tests/dtf-sample.mjs PATH_PNG` membandingkan contoh desain dengan beberapa mode (gunakan ilustrasi hitam/merah dengan latar terang untuk kasus regresi).

Riset fitur pasar dan batas perbandingan dicatat dalam [DTF-MARKET-RESEARCH.md](DTF-MARKET-RESEARCH.md). Fitur ini mempersiapkan PNG, bukan RIP CMYK/ICC, white-channel, atau gang-sheet. Belum ada uji cetak fisik; detail minimum, halo, handfeel, dan ketahanan cuci perlu dinilai dengan sampel produksi.

Tes "node tests/dtf-preview-parity.mjs" membandingkan keempat mode pratinjau dengan PNG ekspor 4200 px yang didekode, termasuk cakupan dan alpha. Untuk membandingkan warna dengan aplikasi lain, matikan simulasi CMYK umum dan samakan warna latar; periksa lubang pada Detail cetak 1:1. Screenshot saja tidak membuktikan bahwa alpha pada file berubah.
