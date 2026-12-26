// Mengubah baris statement menjadi usulan transaksi yang tinggal dicek pengguna.

const DAY = 86400000;
const upper = (s) => (s || "").toUpperCase();
const idOf = (v) => (v ? String(v) : "");
const wibDay = (d) => Math.floor((new Date(d).getTime() + 7 * 3600000) / DAY);
const dayGap = (a, b) => Math.abs(wibDay(a) - wibDay(b));

// ponytail: "serupa" = dua kata pertama sama. Ganti dengan aturan per merchant kalau sering salah tebak.
export const similarKey = (note) =>
  upper(note).replace(/^(QRIS|WON)-/, "").replace(/[^A-Z ]+/g, " ").trim().split(/\s+/).slice(0, 2).join(" ");

const BANK_NAME = { BNI: /\bBNI\b/, BNI_CC: /\bBNI\b/, HIBANK: /\bHI ?BANK\b/ };

export function guessWallet(statement, wallets) {
  const isCard = statement.kind === "BNI_CC";
  const pool = wallets.filter((w) => (w.type === "CREDIT_CARD") === isCard);
  const digits = (w) => (w.accountNumber || "").replace(/\D/g, "");
  const exact = statement.accountHint && pool.find((w) => digits(w).endsWith(statement.accountHint));
  if (exact) return idOf(exact._id);
  const named = pool.filter((w) => BANK_NAME[statement.kind].test(upper(`${w.name} ${w.institutionName}`)));
  return named.length === 1 ? idOf(named[0]._id) : "";
}

function isOwnName(description, holder) {
  const name = upper(description).split(/(?:^|\s)- /).pop().trim();
  const own = upper(holder).trim();
  return name.length >= 8 && own.length >= 8 && (own.startsWith(name) || name.startsWith(own));
}

// Pengaruh transaksi tersimpan terhadap satu akun, supaya bisa dibandingkan dengan baris statement.
function effectOn(tx, walletId) {
  const amount = Number(tx.amount) || 0;
  if (tx.type === "TRANSFER") {
    if (idOf(tx.accountId) === walletId) return -amount;
    return idOf(tx.destinationAccountId) === walletId ? amount : 0;
  }
  if (idOf(tx.accountId) !== walletId) return 0;
  return tx.type === "INCOME" ? amount : -amount;
}

// statements: hasil parseStatement + {id, walletId}
export function buildReview(statements, { wallets, transactions }) {
  const savedRefs = new Set(transactions.flatMap((t) => t.importRefs || []));
  const newestFirst = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
  const consumed = new Set();
  const cards = wallets.filter((w) => w.type === "CREDIT_CARD");
  const uploadedCard = statements.find((s) => s.kind === "BNI_CC" && s.walletId)?.walletId;
  const defaultCard = uploadedCard || guessWallet({ kind: "BNI_CC" }, wallets) || (cards.length === 1 ? idOf(cards[0]._id) : "");
  const cash = wallets.find((w) => w.type === "CASH");
  const rows = [];
  const seenInBatch = new Set();

  for (const st of statements) {
    const occurrences = new Map();
    const stRows = st.rows.map((r, n) => {
      const base = [st.walletId, r.date, r.amount, r.description].join("|");
      const count = (occurrences.get(base) || 0) + 1; // pembelian kembar di hari yang sama tetap dua transaksi
      occurrences.set(base, count);
      const row = {
        id: `${st.id}:${n}`, statementId: st.id, walletId: st.walletId, kind: st.kind,
        date: r.date, note: r.description, title: r.title, amount: r.amount, key: r.anonymous ? "" : similarKey(r.description), anonymous: Boolean(r.anonymous),
        importRefs: [`${base}|${count}`], include: true, own: false, flags: [],
        type: r.amount < 0 ? "EXPENSE" : "INCOME", categoryId: "", otherWalletId: ""
      };
      const text = upper(`${r.title} ${r.description}`);
      const toTransfer = (other) => { row.type = "TRANSFER"; row.otherWalletId = idOf(other); };

      if (st.kind === "BNI_CC") {
        if (r.amount > 0 && text.includes("PEMBAYARAN")) {
          toTransfer("");
          row.cardPayment = true;
          row.include = false;
        } else if (r.amount > 0) row.flags.push("Pengembalian dana? Cek jenisnya");
        else if (/:\s*\d{2}\/\d{2}$/.test(r.description)) row.flags.push("Cicilan: jangan dicentang kalau harga penuh sudah pernah dicatat");
      } else if (r.amount < 0 && text.includes("KARTU KREDIT")) toTransfer(defaultCard);
      else if (upper(r.title) === "TRANSFER" && isOwnName(r.description, st.holder)) {
        toTransfer("");
        row.own = true;
      } else if (r.amount < 0 && /TOP ?UP/.test(text) && upper(r.title) === "EWALLET") {
        const wallet = wallets.find((w) => w.type === "E_WALLET" && w.name && text.includes(upper(w.name).split(" ")[0]));
        if (wallet) toTransfer(wallet._id);
      } else if (r.amount < 0 && upper(r.title) === "TARIK TUNAI" && cash) toTransfer(cash._id);
      return row;
    });

    for (const rev of stRows.filter((r) => /REVERSAL/.test(upper(r.note)))) {
      const origin = stRows.find((r) => r !== rev && !r.skipped && r.amount === -rev.amount && r.date === rev.date);
      if (!origin) rev.flags.push("Pembatalan tanpa pasangan");
      else for (const r of [rev, origin]) Object.assign(r, { include: false, skipped: "Dibatalkan bank (reversal)" });
    }
    rows.push(...stRows);
  }

  // Dua sisi transfer rekening sendiri di dua statement menjadi satu transaksi.
  for (const out of rows.filter((r) => r.amount < 0 && !r.skipped)) {
    const into = rows.filter((r) => r.amount === -out.amount && !r.skipped && !r.cardPayment && r.walletId && out.walletId &&
      r.walletId !== out.walletId && (r.own || out.own) && dayGap(r.date, out.date) <= 1)
      .sort((a, b) => dayGap(a.date, out.date) - dayGap(b.date, out.date))[0];
    if (!into) continue;
    Object.assign(out, { type: "TRANSFER", otherWalletId: into.walletId, importRefs: [...out.importRefs, ...into.importRefs] });
    Object.assign(into, { include: false, skipped: "Digabung dengan transfer dari rekening asal" });
  }

  for (const row of rows) {
    const ref = row.importRefs[0];
    if (!row.skipped && row.walletId && (savedRefs.has(ref) || seenInBatch.has(ref))) {
      Object.assign(row, { include: false, skipped: savedRefs.has(ref) ? "Sudah pernah diimpor" : "Statement yang sama diunggah dua kali" });
    }
    seenInBatch.add(ref);
    if (row.skipped) continue;

    const twin = newestFirst.find((t) => !consumed.has(t) && effectOn(t, row.walletId) === row.amount &&
      dayGap(t.date, row.date) <= (t.type === "TRANSFER" ? 1 : 0) &&
      !(t.importRefs || []).some((r) => r.startsWith(`${row.walletId}|`)));
    if (twin) {
      consumed.add(twin);
      row.include = false;
      if (row.cardPayment) row.skipped = "Sudah tercatat sebagai transfer dari bank";
      else row.flags.push("Mungkin sudah dicatat");
    }

    if (row.cardPayment && !row.skipped) {
      const paid = rows.find((r) => !r.pairedPayment && !r.skipped && r.type === "TRANSFER" && r.amount === -row.amount &&
        r.otherWalletId === row.walletId && dayGap(r.date, row.date) <= 1);
      if (paid) {
        paid.pairedPayment = true;
        row.skipped = "Diambil dari mutasi bank";
      } else row.flags.push("Pasangannya tidak ada di mutasi bank. Centang dan pilih akun asal kalau perlu dicatat");
      continue;
    }

    if (row.anonymous && !twin && row.type !== "TRANSFER" && /^TR(ANS)?F/.test(upper(row.title))) {
      row.flags.push(`Nama ${row.amount > 0 ? "pengirim" : "penerima"} tidak tercantum. Kalau ini rekeningmu sendiri, ubah ke Transfer`);
    }

    const last = row.key && newestFirst.find((t) => t.type === row.type && similarKey(t.note) === row.key && (row.type === "TRANSFER" || t.categoryId));
    if (last && row.type !== "TRANSFER") row.categoryId = idOf(last.categoryId);
    if (last && row.type === "TRANSFER" && !row.otherWalletId) {
      const other = [idOf(last.accountId), idOf(last.destinationAccountId)].find((id) => id && id !== row.walletId);
      if (other) {
        row.otherWalletId = other;
        row.flags.push("Akun ditebak dari transfer sebelumnya");
      }
    }
  }
  return rows;
}

export const needsWallet = (row) =>
  row.include && row.type === "TRANSFER" && (!row.otherWalletId || row.otherWalletId === row.walletId);

export function toPayload(statements, rows) {
  return {
    statements: statements.map((s) => ({ walletId: s.walletId, closingBalance: s.closingBalance, periodEnd: s.periodEnd })),
    transactions: rows.filter((r) => r.include && !r.skipped).map((r) => {
      const incomingTransfer = r.type === "TRANSFER" && r.amount > 0;
      return {
        accountId: incomingTransfer ? r.otherWalletId : r.walletId,
        destinationAccountId: r.type !== "TRANSFER" ? null : incomingTransfer ? r.walletId : r.otherWalletId,
        categoryId: r.type === "TRANSFER" ? null : r.categoryId || null,
        type: r.type, amount: Math.abs(r.amount), note: r.note, date: r.date, importRefs: r.importRefs
      };
    })
  };
}
