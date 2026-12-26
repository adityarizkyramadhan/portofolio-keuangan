# Impor E-Statement

Status: draf, menunggu persetujuan.

## Tujuan

Pemilik app jarang mencatat transaksi harian. Sekali sebulan ia mengunggah e-statement berpassword, mengecek sebentar, lalu menyimpan. Pengeluaran, transfer, dan saldo ikut terisi.

**Bukan tujuan:** ambil statement otomatis dari email, OCR hasil scan, pembacaan dengan AI, menyimpan password atau PDF.

**Dianggap gagal kalau:** ada transaksi dobel, pembayaran CC terhitung sebagai pengeluaran, atau saldo berubah tanpa peringatan saat statement tidak cocok.

## Pendekatan

1. **Dibaca di browser dengan `pdfjs-dist` (diusulkan).** PDF dan password tidak meninggalkan perangkat. Perlu pembaca per format bank.
2. Dibaca di server. Logika terpusat, tetapi PDF dan password melewati server.
3. Dibaca AI. Luwes, tetapi data dikirim ke pihak ketiga, berbayar, dan angka bisa salah baca.

## Hasil uji contoh

| Statement | Terbaca | Kecocokan |
|---|---|---|
| Mutasi BNI | Ya | 54 transaksi. Total masuk, total keluar, dan setiap saldo berjalan cocok |
| Tagihan CC BNI | Ya | 63 baris. Belanja, biaya, pembayaran, dan total tagihan cocok |
| RDN | Belum | Password yang diberikan ditolak |
| Jago, Hibank | Belum | Belum ada contoh |

Tahap 1: mutasi BNI dan CC BNI. Tahap 2: Jago, Hibank, RDN setelah contohnya bisa dibuka.

## Alur

1. Halaman Riwayat Transaksi: tombol **Impor E-Statement**, bisa pilih banyak PDF.
2. Satu kolom password dicoba ke semua file. File yang menolak meminta password sendiri. Password hanya ada di memori.
3. Format dikenali dari isi PDF. Akun tujuan dicocokkan lewat nomor rekening atau 4 digit akhir kartu. Kalau tidak ketemu, pilih manual.
4. Layar cek: baris yang perlu perhatian di atas, sisanya sudah tercentang.
5. Simpan per statement.

## Aturan

- **Pemeriksaan total.** BNI: saldo awal + mutasi = saldo akhir, dan setiap saldo berjalan cocok. CC: tagihan lalu - pembayaran + belanja + biaya = tagihan ini. Kalau tidak cocok, tombol simpan terkunci.
- **Pembayaran CC.** Dicatat sebagai transfer dari sisi rekening bank. Baris pembayaran di tagihan CC hanya untuk pemeriksaan, tidak disimpan. Kalau pasangannya di mutasi bank tidak ada, tampilkan peringatan.
- **Rekening sendiri.** Baris dengan nama pemilik rekening diusulkan sebagai transfer. Pasangan di dua statement (nominal sama, selisih maksimal 1 hari) digabung. Tanpa pasangan, pengguna memilih akunnya.
- **Tarik tunai dan top up e-wallet.** Transfer jika akun tunai atau e-wallet itu ada di app. Jika tidak, pengeluaran.
- **Reversal.** Dipasangkan dengan transaksi asal bernominal sama di waktu yang sama. Keduanya tidak disimpan.
- **Cicilan CC** (`MERCHANT : 03/06`). Porsi bulan ini dicatat sebagai pengeluaran dan ditandai untuk dicek, karena pembelian penuh mungkin pernah dicatat manual.
- **Kategori.** Ambil kategori terakhir dari transaksi dengan keterangan serupa. Belum pernah ada: kosong dan ditandai. Tidak perlu tabel aturan baru.
- **Duplikat.** Setiap baris punya `importRef` dari akun, waktu, nominal, keterangan, dan urutan kemunculan. Yang sudah tersimpan dilewati. Transaksi manual dengan akun, tanggal, dan nominal sama ditandai dan tidak dicentang.
- **Saldo.** Saldo akhir atau SISA KREDIT menjadi `initialBalance`, akhir periode menjadi `balanceAsOf`. Yang dihitung ulang hanya akun yang tersentuh impor dan sudah punya patokan saldo. Statement lebih lama tidak memundurkan patokan yang lebih baru.
- **Waktu.** Semua tanggal dibaca sebagai WIB.

## Perubahan kode

- `frontend/src/lib/statements/`: pembaca PDF, pembaca format BNI dan CC BNI, aturan pencocokan. Fungsi murni, diuji dengan data rekaan.
- Komponen baru untuk unggah dan layar cek, dipasang di `TransactionsLedgerView.jsx`.
- `POST /wallets/import-statement`: validasi kepemilikan akun dan nominal, lewati `importRef` yang ada, simpan sekaligus, lalu perbarui patokan saldo. Endpoint transaksi biasa tidak dipakai karena menolak pengeluaran saat saldo sekarang tidak cukup, padahal ini transaksi lampau.
- `backend/` dan `frontend/src/backend/` adalah salinan yang sama, jadi keduanya diperbarui.
- `page.js` hanya mengambil 150 transaksi terakhir, sedangkan satu bulan BNI + CC saja sekitar 115. Batas ini dinaikkan.
- Dependensi baru: `pdfjs-dist`.

## Diserahkan ke pembuat

Tampilan detail layar cek dan cara menormalkan keterangan merchant, selama aturan di atas terpenuhi.
