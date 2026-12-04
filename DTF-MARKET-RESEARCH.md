# Riset fitur raster / halftone DTF

Tanggal penelusuran: **4 Desember 2026**. Sumber adalah halaman produk resmi yang dibaca pada tanggal tersebut. Fitur pesaing di bawah merupakan keterangan vendor; perangkat lunaknya **belum dibeli, dijalankan, atau diuji cetak** dalam pekerjaan ini. Ketersediaan dan spesifikasi dapat berubah.

## Perbandingan pasar

| Produk | Fitur yang dinyatakan vendor | Ekspor / batas yang disebut | Implikasi untuk AQL |
| --- | --- | --- | --- |
| [DTFWiz](https://www.dtfwiz.com/tools/halftone) | Mode seluruh desain atau hanya fades/shadows, ink level, LPI, color knockout, perbandingan original, proses browser lokal. | PNG transparan dengan metadata 300 DPI. | Dua kebutuhan berbeda: mengurangi blok padat dan menyelesaikan transparansi pada tepi. |
| [MyHalftone](https://myhalftone.com/) | LPI 20–100, bentuk/sudut titik, warna kaos dan eyedropper, crop, border removal, ukuran cm/inch, pemeriksaan resolusi, sharpening/upscale. | PNG transparan dengan metadata 300 atau 600 DPI; PNG/JPG/WebP masuk. | Dimensi cetak, kualitas sumber, dan knockout perlu terlihat dalam satu alur. |
| [593 Studios](https://593-studios.com/pages/halftone-dtf-studio) | Pola dan titik, transparency cleanup, background removal, brightness, contrast, saturation, sharpness, live preview dan zoom. | PNG dengan opsi 300 DPI. | Koreksi warna dan inspeksi detail merupakan fitur dasar yang berguna. |
| [Chromalith](https://chromalith.com/features/) | Panel Photoshop: AM, FM blue noise, hybrid; enam bentuk; levels; ukuran fisik; garment knockout; analisis titik/celah; cleanup pulau/pinhole; device profile; pengaturan yang dapat dipindah. | Channel PNG, 1-bit TIFF, multichannel TIFF, PSD spot channels. Mendukung process/white/spot, choke/spread, dan pengaturan channel. | Menunjukkan lapisan produksi lanjutan yang berbeda dari editor PNG. Batas titik dan celah perlu dinyatakan secara fisik. |
| [DtfNestly](https://dtfnestly.com/features/) | Halftone, beberapa dithering, crop/knockout/de-fringe; preflight; gang sheet/nesting; artboard; koneksi order; white/CMYK/spot. | Vendor mengiklankan PNG/TIFF/PDF 300 DPI dan ICC/white spot pada TIFF. Halaman masih menyebut peluncuran Microsoft Store mendatang. | Referensi fitur suite produksi; **bukan bukti produk sudah tersedia atau fitur telah teruji**. |

Tabel bukan pemeringkatan kualitas. Pernyataan vendor tentang kelembutan, penghematan tinta, ketahanan cuci, atau kompatibilitas semua RIP bukan hasil pengujian AQL.

## Cakupan implementasi AQL

**Status setelah implementasi dan perbaikan 4 Desember 2026:** fitur di bawah tersedia dan diperiksa melalui tes algoritma serta alur browser. Ini belum merupakan validasi cetak fisik atau bukti kesetaraan kualitas dengan semua produk pembanding. Lihat README untuk cara menjalankan tes.

| Kebutuhan | Implementasi | Batas klaim |
| --- | --- | --- |
| Input desain | PNG/JPEG/WebP, drag-and-drop, proses lokal, contoh demo | Bukan pembaca PSD/AI/PDF/vector. |
| Raster dasar | Mode full design, alpha/fades, luminance, dan teks/logo solid; LPI, sudut, density; round/ellipse/square/diamond/line/cross | AM reguler; tidak mengklaim FM/hybrid atau separasi per channel. |
| Titik yang terpisah | Minimum ukuran titik dan jarak dalam mm, validasi kombinasi pada full/luminance | Tidak diterapkan pada alpha/solid agar warna solid tidak berlubang. Ukuran nominal tidak menjamin semua fragmen kontur bertahan pada printer tertentu. |
| Transparansi | Output hanya alpha 0 atau 255; cutoff; raster pada transisi | Menghindari alpha parsial pada file; bukan jaminan halo fisik hilang pada setiap RIP. |
| Knockout | Pilih warna/eyedropper, tolerance dan softness | Penghapusan warna, bukan seleksi subjek otomatis dengan AI. |
| Persiapan gambar | Crop, trim transparansi, mirror, edge fade | Bukan editor layer atau sistem penataan gang sheet. |
| Koreksi visual | Brightness, contrast, saturation, gamma, sharpen, invert, monochrome dan warna tinta | Bukan proof warna berbasis profil printer/ICC. |
| Preview | Original/hasil, supersampling, warna kain/checkerboard, zoom, detail cetak 1:1, simulasi white underbase | Preview keseluruhan tetap perkiraan. Simulasi underbase tidak sama dengan white spot channel atau hasil RIP. |
| Pengulangan pekerjaan | Preset, simpan/muat resep JSON, undo/redo | Resep perlu disertai gambar sumber yang sama. |
| Pemeriksaan resolusi | Ukuran cm/inch, aspect ratio terkunci, dimensi piksel, effective source DPI | DPI sumber dan DPI ekspor ditampilkan berbeda. |
| Ekspor besar | PNG RGBA lossless, metadata pHYs DPI; pemrosesan strip dalam worker, progress/cancel | 72–2400 DPI, maksimal 30.000 px per sisi dan 400 megapiksel; semua batas berlaku bersamaan. Kinerja bergantung perangkat. |

Kasus regresi gambar 244 × 243 px berwarna hitam/merah pada latar krem: Fades & Shadows mempertahankan setiap piksel opak pada ukuran sumber. Knockout krem eksplisit mempertahankan seluruh 10.153 piksel gelap solid (ketiga komponen RGB <30) dalam pemeriksaan tersebut. Mode default sekarang Fades & Shadows; mode Teks & logo tanpa lubang tersedia untuk lettering. Memilih warna kain tidak menghapus tinta. Ini hasil digital pada kasus tertentu, bukan janji bahwa satu preset cocok untuk setiap desain.

Fitur lanjutan yang tidak termasuk cakupan ini: CMYK/ICC proofing, TIFF/PSD/PDF multichannel, white spot/choke RIP, FM/hybrid, AI upscaling, AI subject removal, katalog kain terkalibrasi, nesting/gang sheet, batch order, dan integrasi printer. Ini harus tetap tercatat sebagai belum tersedia, bukan tersirat sudah ada oleh istilah “lengkap”.

## Resolusi ekspor dan detail nyata

Ukuran piksel dihitung dari **ukuran cetak dalam cm ÷ 2,54 × DPI**, dibulatkan ke piksel terdekat. Contoh A3 29,7 × 42 cm:

| DPI ekspor | Ukuran piksel | Jumlah piksel, kira-kira |
| --- | --- | --- |
| 300 | 3.508 × 4.961 | 17,4 MP |
| 600 | 7.016 × 9.921 | 69,6 MP |
| 1200 | 14.031 × 19.843 | 278,4 MP |
| 2400 | 28.063 × 39.685 | 1.113,7 MP — melebihi target batas AQL |

2400 DPI bukan janji bahwa semua ukuran bisa diekspor pada 2400 DPI. Untuk A3 penuh, pilihan 1200 DPI berada di bawah batas 30.000 px/sisi dan 400 MP; 2400 DPI harus ditolak dengan pesan jelas, tanpa diam-diam menurunkan resolusi. Ukuran yang lebih kecil dapat memakai 2400 DPI.

PNG berukuran besar dan metadata DPI yang benar menjaga skala cetak dan membuat geometri raster lebih terdefinisi. Memperbesar gambar sumber tidak memulihkan detail yang tidak ada. **Effective source DPI = lebar crop sumber dalam piksel ÷ lebar cetak dalam inch.** Sumber 1.200 px pada lebar 30 cm hanya memiliki sekitar 102 DPI detail asli walaupun diekspor pada 1200 DPI. MyHalftone mengakui batas detail sumber; 593 Studios juga menyatakan 300 DPI sendiri tidak menjamin ketajaman. [MyHalftone](https://myhalftone.com/), [593 Studios](https://593-studios.com/pages/halftone-dtf-studio).

LPI adalah frekuensi pola, bukan DPI gambar. Rasio DPI/LPI adalah jumlah piksel per sel raster: 300 DPI pada 30 LPI memberi 10 piksel per sel, sedangkan 1200 DPI memberi 40. LPI dan batas titik/celah harus dipilih sesuai kemampuan printer, powder, film, dan hasil sampel, bukan dinaikkan hanya karena resolusi ekspor tinggi.

## Pemeriksaan penerimaan yang disarankan

- Pastikan PNG hasil benar-benar berdimensi target dan memiliki pHYs sesuai DPI; jangan hanya mengganti angka metadata.
- Dekode hasil dan periksa semua nilai alpha: hanya 0 dan 255.
- Bandingkan render sekali jalan dengan render strip; sambungan strip harus identik.
- Uji gambar transparan penuh, gambar solid, gradient alpha, knockout, crop, mirror, serta input dengan rasio ekstrem.
- Pastikan batas ukuran, kombinasi titik/celah yang tidak mungkin, dan sumber beresolusi rendah mendapatkan respons jelas.
- Uji cancel, pengubahan pengaturan cepat, perubahan gambar, dan ekspor setelah preview; file harus memakai pengaturan terkini dan resolusi target.
- Inspeksi native-resolution crop atau PNG hasil pada 100%; preview yang diperkecil bukan bukti kualitas setiap titik.
- Cetak sampel pada ukuran aktual sebelum produksi. Evaluasi titik/celah yang bertahan, halo, handfeel, dan ketahanan cuci secara fisik. Belum ada validasi cetak fisik dalam pekerjaan ini.
