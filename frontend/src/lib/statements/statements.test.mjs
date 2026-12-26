// Jalankan: node --test src/lib/statements/statements.test.mjs (semua data rekaan)
import test from "node:test";
import assert from "node:assert/strict";
import { parseStatement } from "./parse.mjs";
import { buildReview, guessWallet, needsWallet, toPayload } from "./review.mjs";

const at = (x, y, s) => ({ x, y, s });
const HOLDER = "BUDI SANTOSO WIJAYA";

// entries: [tanggal, jam, judul, detail, nominal]
function bniPages(entries, { opening = 1000000, breakBalance = false } = {}) {
  const fmt = (n) => Math.abs(n).toLocaleString("en-US");
  const items = [
    at(401, 784, "Laporan Mutasi Rekening"), at(459, 769, "Periode: 1 - 30 November 2026"),
    at(85, 49, "PT Bank Negara Indonesia (Persero) Tbk."), at(547, 40, "1 dari 1"),
    at(23, 725, HOLDER), at(413, 725, "TAPLUS - 1234567890"),
    at(72, 669, "Saldo Awal"), at(73, 656, fmt(opening)), at(483, 669, "Saldo Akhir"),
    at(113, 567, "Saldo Awal"), at(533, 567, fmt(opening))
  ];
  let balance = opening;
  entries.forEach(([date, time, title, detail, amount], n) => {
    const y = 533.5 - n * 40;
    balance += amount;
    items.push(at(52, y, date), at(48, y - 13, `${time} WIB`), at(114, y, title), at(114, y - 13, detail),
      at(389, y - 7, (amount < 0 ? "-" : "+") + fmt(amount)), at(535, y - 7, fmt(breakBalance && n === 0 ? balance + 1 : balance)));
  });
  items.push(at(114, 533.5 - entries.length * 40, "Saldo Akhir"), at(484, 656, fmt(balance)));
  return [items];
}

// entries: [tanggal, keterangan, nominal belanja; negatif = CR]
function cardPages(entries, previous = 500000) {
  const fmt = (n) => Math.abs(n).toLocaleString("id-ID");
  const items = [
    at(312, 710, "Tanggal Cetak"), at(312, 698, "08-12-2026"), at(120, 580, "TAGIHAN BULAN LALU"), at(345, 580, fmt(previous)),
    at(36, 572, "4000-12XX-XXXX-5678"), at(396, 559, "SISA KREDIT"), at(525, 559, "4.000.000")
  ];
  entries.forEach(([date, desc, amount], n) => {
    const y = 556 - n * 8;
    items.push(at(36, y, date), at(78, y, date), at(120, y, desc), at(240, y, "ID"), at(350, y, fmt(amount) + (amount < 0 ? " CR" : "")));
  });
  const total = previous + entries.reduce((s, e) => s + e[2], 0);
  items.push(at(120, 100, "TOTAL TAGIHAN BULAN INI"), at(345, 100, fmt(total)));
  return [[], items];
}

const wallets = [
  { _id: "bank", name: "BNI Taplus", type: "BANK", accountNumber: "1234567890" },
  { _id: "jago", name: "Jago", type: "BANK" },
  { _id: "card", name: "CC BNI", type: "CREDIT_CARD" },
  { _id: "hibank", name: "Hibank", type: "BANK" },
  { _id: "gopay", name: "GoPay", type: "E_WALLET" }
];
const load = (pages, id) => {
  const s = parseStatement(pages);
  return { ...s, id, walletId: guessWallet(s, wallets) };
};
const review = (statements, transactions = []) => buildReview(statements, { wallets, transactions });

test("mutasi BNI: baris, waktu WIB, dan saldo cocok", () => {
  const s = parseStatement(bniPages([
    ["01 Nov 2026", "00:34:45", "Pembayaran Qris", "WARUNG A - JAKARTA", -25000],
    ["25 Nov 2026", "03:01:34", "Transfer", "BNI - KANTOR", 2000000]
  ]));
  assert.deepEqual(s.errors, []);
  assert.equal(s.closingBalance, 2975000);
  assert.equal(s.periodEnd, "2026-11-30T16:59:59.000Z");
  assert.deepEqual(s.rows[0], { date: "2026-10-31T17:34:45.000Z", title: "Pembayaran Qris", description: "WARUNG A - JAKARTA", amount: -25000 });
  assert.equal(s.rows[1].description, "BNI - KANTOR");
});

test("saldo berjalan yang rusak dilaporkan", () => {
  const s = parseStatement(bniPages([["01 Nov 2026", "10:00:00", "Biaya", "Admin", -5000]], { breakBalance: true }));
  assert.match(s.errors.join(), /Saldo berjalan/);
});

test("tagihan CC: CR adalah pembayaran, total dicek", () => {
  const pages = cardPages([["10-11-2026", "QRIS-TOKO", 40000], ["12-11-2026", "PEMBAYARAN TAGIHAN CC", -500000]]);
  const s = parseStatement(pages);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.rows.map((r) => [r.description, r.amount]), [["QRIS-TOKO", -40000], ["PEMBAYARAN TAGIHAN CC", 500000]]);
  assert.equal(s.closingBalance, 4000000);
  assert.equal(s.accountHint, "5678");
  pages[1].at(-1).s = "1";
  assert.match(parseStatement(pages).errors.join(), /total tagihan/);
});

test("format lain ditolak", () => assert.throws(() => parseStatement([[at(1, 1, "Bank lain")]]), /belum didukung/));

test("bayar CC jadi satu transfer, apa pun urutan unggahnya", () => {
  const bank = load(bniPages([["12 Nov 2026", "15:47:38", "Pembayaran", "KARTU KREDIT BNI - BUDI", -500000]]), "b");
  const card = load(cardPages([["12-11-2026", "PEMBAYARAN TAGIHAN CC", -500000]]), "c");
  for (const list of [[bank, card], [card, bank]]) {
    const p = toPayload(list, review(list));
    assert.equal(p.transactions.length, 1);
    assert.deepEqual([p.transactions[0].type, p.transactions[0].accountId, p.transactions[0].destinationAccountId], ["TRANSFER", "bank", "card"]);
  }
  const alone = review([card])[0];
  assert.equal(alone.include, false);
  assert.match(alone.flags.join(), /Pasangannya tidak ada/);
});

test("reversal, rekening sendiri, top up, dan cicilan", () => {
  const rows = review([load(bniPages([
    ["20 Nov 2026", "21:24:26", "Tarik Tunai", "ATM X", -100000],
    ["20 Nov 2026", "21:24:26", "Lainnya", "TRANSAKSI REVERSAL", 100000],
    ["21 Nov 2026", "08:00:00", "Transfer", "- BUDI SANTOSO WIJ", -50000],
    ["21 Nov 2026", "09:00:00", "Ewallet", "TOP UP GOPAY 0800", -20000],
    ["22 Nov 2026", "09:00:00", "Transfer", "BCA - ORANG LAIN", -10000]
  ]), "b")]);
  assert.ok(rows[0].skipped && rows[1].skipped);
  assert.equal(rows[2].type, "TRANSFER");
  assert.equal(needsWallet(rows[2]), true);
  assert.equal(rows[3].otherWalletId, "gopay");
  assert.equal(rows[4].type, "EXPENSE");
  const [inst] = review([load(cardPages([["08-12-2026", "TOKO HP : 03/06", 200000]]), "c")]);
  assert.match(inst.flags.join(), /Cicilan/);
});

test("transfer antar dua statement digabung", () => {
  const a = load(bniPages([["21 Nov 2026", "08:00:00", "Transfer", "- BUDI SANTOSO WIJAYA", -50000]]), "a");
  const b = { ...load(bniPages([["21 Nov 2026", "08:00:05", "Transfer", "- BUDI SANTOSO WIJAYA", 50000]]), "b"), walletId: "jago" };
  const { transactions } = toPayload([a, b], review([a, b]));
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].destinationAccountId, "jago");
  assert.equal(transactions[0].importRefs.length, 2);
});

test("pembelian kembar tetap dua; impor ulang dan unggahan ganda dilewati", () => {
  const s = load(cardPages([["10-11-2026", "QRIS-TOKO", 15000], ["10-11-2026", "QRIS-TOKO", 15000]]), "c");
  const first = toPayload([s], review([s])).transactions;
  assert.equal(first.length, 2);
  assert.equal(new Set(first.flatMap((t) => t.importRefs)).size, 2);
  assert.equal(toPayload([s], review([s], first)).transactions.length, 0);
  assert.equal(toPayload([s, s], review([s, { ...s, id: "c2" }])).transactions.length, 2);
});

test("catatan manual ditandai, kategori mengikuti riwayat", () => {
  const s = load(cardPages([["10-11-2026", "QRIS-SOTO AYAM PAK A", 15000], ["11-11-2026", "QRIS-SOTO AYAM PAK A", 20000]]), "c");
  const rows = review([s], [
    { type: "EXPENSE", accountId: "card", amount: 15000, date: "2026-11-10T01:00:00Z", note: "makan" },
    { type: "EXPENSE", accountId: "bank", amount: 9000, date: "2026-10-01T01:00:00Z", note: "Soto Ayam", categoryId: "food" }
  ]);
  assert.equal(rows[0].include, false);
  assert.match(rows[0].flags.join(), /Mungkin sudah dicatat/);
  assert.equal(rows[1].include, true);
  assert.equal(rows[1].categoryId, "food");
});

// pages: daftar halaman berisi [tanggal, bulan, keterangan, referensi, nominal]
function hibankPages(pages, opening = 10000.33) {
  const fmt = (n) => Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let balance = opening;
  return pages.map((entries) => {
    const items = [
      at(45, 690, "BUDI"), at(80, 690, "SANTOSO"), at(120, 690, "WIJAYA"), at(340, 683, "Periode"), at(437, 683, "JANUARI"), at(480, 683, "2027"),
      at(340, 673, "Produk"), at(437, 673, "hi"), at(445, 673, "Nabung"), at(340, 645, "No"), at(353, 645, "Rekening"), at(437, 645, "9876543210"),
      at(85, 587, "Valuta"), at(125, 569, "Saldo"), at(147, 569, "Awal"), at(531, 569, fmt(balance))
    ];
    entries.forEach(([day, month, title, ref, amount], n) => {
      const y = 554 - n * 20;
      balance += amount;
      items.push(at(36, y, `${day}-`), at(48, y, month), at(84, y, `${day}-`), at(96, y, month), at(355, y, fmt(Math.min(amount, 0))), at(440, y, fmt(Math.max(amount, 0))), at(525, y, fmt(balance)));
      title.split(" ").filter(Boolean).forEach((w, i) => items.push(at(125 + i * 20, y, w)));
      if (ref) items.push(at(252, y, ref));
    });
    items.push(at(219, 154, "TOTAL"), at(190, 139, "SALDO"), at(220, 139, "AKHIR"), at(531, 139, fmt(balance)));
    return items;
  });
}

test("Hibank: dua halaman, sen, penanda nol dilewati, tahun mundur untuk Desember", () => {
  const pages = hibankPages([
    [["31", "Des", "Debit Trn", "FT1", -5000], ["01", "Jan", "", "", 0], ["02", "Jan", "Trf BIFAST", "FT2", 2000000]],
    [["26", "Jan", "Credit Interest", "FT3", 318.7], ["26", "Jan", "Tax Amount Due", "FT4", -63.74]]
  ]);
  const s = parseStatement(pages);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.rows.map((r) => r.amount), [-5000, 2000000, 318.7, -63.74]);
  assert.equal(s.rows[0].date, "2026-12-31T05:00:00.000Z");
  assert.equal(s.rows[1].description, "Trf BIFAST FT2");
  assert.equal(s.periodEnd, "2027-01-31T16:59:59.000Z");
  assert.deepEqual([s.holder, s.accountHint, guessWallet(s, wallets)], [HOLDER, "9876543210", "hibank"]);
  pages[1].find((i) => i.y === 569 && i.x === 531).s = "1.00";
  assert.match(parseStatement(pages).errors.join(), /tidak menyambung/);
});

test("Hibank: transfer dari BNI digabung, yang tak dikenal ditandai dan tidak disamakan", () => {
  const hi = load(hibankPages([[["21", "Jan", "Trf BIFAST", "FT1", 50000], ["22", "Jan", "Trf BIFAST", "FT2", 70000], ["23", "Jan", "Debit Trn", "FT3", -9000]]]), "h");
  hi.rows.forEach((r) => { r.date = r.date.replace("2027-01", "2026-11"); });
  const bni = load(bniPages([["21 Nov 2026", "08:00:00", "Transfer", "- BUDI SANTOSO WIJAYA", -50000]]), "b");
  const rows = review([hi, bni]);
  assert.match(rows[0].skipped, /Digabung/);
  assert.match(rows[1].flags.join(), /Nama pengirim tidak tercantum/);
  assert.equal(rows[2].key, "");
  assert.equal(rows[3].otherWalletId, "hibank");
  // BNI sudah diimpor lebih dulu, Hibank menyusul
  const saved = toPayload([hi, bni], rows).transactions.filter((t) => t.type === "TRANSFER").map((t) => ({ ...t, importRefs: [t.importRefs[0]] }));
  const later = review([hi], saved);
  assert.equal(later[0].include, false);
  assert.equal(later[1].include, true);
});
