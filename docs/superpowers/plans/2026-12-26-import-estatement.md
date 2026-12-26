# Impor E-Statement (Tahap 1: BNI + CC BNI)

**Spec:** `docs/superpowers/specs/2026-12-26-import-estatement-design.md`

**Arsitektur:** PDF dibaca di browser menjadi baris mutasi, fungsi murni mengusulkan jenis/kategori/duplikat, pengguna mengecek, lalu satu request menyimpan semuanya.

**Batasan:** PDF dan password tidak dikirim atau disimpan. Tanggal WIB. `backend/` dan `frontend/src/backend/` tetap sama. Fixture tes memakai data rekaan.

## Tugas

- [x] **1. Pembaca format** `frontend/src/lib/statements/parse.mjs`
  - `parseStatement(pages: {s,x,y}[][]) -> {kind, holder, accountHint, periodEnd, openingBalance, closingBalance, rows, errors}`
  - `rows: {date, title, description, amount}`; `amount` negatif berarti uang keluar.
  - Tes: mutasi cocok, saldo berjalan rusak menghasilkan error, CC dengan pembayaran `CR`, format tidak dikenal melempar error.
- [x] **2. Aturan usulan** `frontend/src/lib/statements/review.mjs`
  - `guessWallet(statement, wallets) -> walletId | ""`
  - `buildReview(statements, {wallets, transactions}) -> rows[]` dengan `{id, include, type, categoryId, otherWalletId, note, importRefs, flags, key}`
  - `toPayload(statements, rows)` untuk endpoint.
  - Tes: bayar CC, reversal, rekening sendiri, cicilan, duplikat, dua transaksi kembar di hari yang sama.
- [x] **3. Endpoint** `POST /wallets/import-statement`
  - `walletService.importStatement(userId, {statements, transactions}) -> {inserted, skipped}`
  - Tes dengan repository tiruan: impor ulang dilewati, akun orang lain ditolak, patokan saldo tidak mundur.
- [x] **4. Layar** `frontend/src/lib/statements/readPdf.js`, `frontend/src/components/StatementImport.jsx`
- [x] **5. Verifikasi:** tes, lint, build, PDF asli, dan alur di browser.

## Fokus review

- Dua pembelian identik di hari yang sama harus tersimpan dua-duanya.
- Statement lama tidak boleh memundurkan saldo.
- Password salah hanya menahan file itu, bukan seluruh impor.
- Transfer tanpa akun tujuan tidak boleh tersimpan.
- Statement yang diunggah dua kali dalam satu sesi tidak boleh dobel.
