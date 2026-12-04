// Health check keuangan rumah tangga berbasis rasio.
// Acuan: Johnson & Widdows (1985) dan Greninger dkk. (1996, Financial Services Review 5(1):57-70)
// untuk likuiditas & porsi aset investasi; DeVaney (1994) untuk rasio sebagai prediktor kesulitan bayar;
// pedoman umum industri kredit untuk utilisasi kartu kredit.
// Ini patokan edukatif, bukan nasihat keuangan.

export const STATUS = { GOOD: "good", WARN: "warn", BAD: "bad", NA: "na" };

const DAY = 24 * 60 * 60 * 1000;

// Rata-rata pemasukan & pengeluaran per bulan dari transaksi `months` bulan terakhir (transfer diabaikan).
// ponytail: hanya memakai transaksi yang sudah dimuat aplikasi (150 terakhir); ambil dari API kalau pencatatan sangat ramai.
export function monthlyAverages(transactions = [], months = 3, now = new Date()) {
  const since = now.getTime() - months * 30 * DAY;
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const tx of transactions) {
    const t = new Date(tx.date || tx.createdAt).getTime();
    if (!(t >= since && t <= now.getTime())) continue;
    const amt = Number(tx.amount) || 0;
    if (tx.type === "INCOME") { income += amt; count++; }
    else if (tx.type === "EXPENSE") { expense += amt; count++; }
  }
  return { income: income / months, expense: expense / months, count };
}

const grade = (value, goodIf, warnIf) => (goodIf(value) ? STATUS.GOOD : warnIf(value) ? STATUS.WARN : STATUS.BAD);

export function computeHealth({ totalWalletsBalance = 0, totalAssetsValue = 0, totalCreditCardDebt = 0, wallets = [] }, transactions = [], now = new Date()) {
  const avg = monthlyAverages(transactions, 3, now);
  const totalAssets = totalWalletsBalance + totalAssetsValue;
  const netWorth = totalAssets - totalCreditCardDebt;
  const ccLimit = wallets.filter((w) => w.type === "CREDIT_CARD").reduce((s, w) => s + (Number(w.creditLimit) || 0), 0);

  const items = [];

  // 1. Likuiditas / dana darurat: kas & bank dibagi pengeluaran bulanan.
  if (avg.expense > 0) {
    const months = totalWalletsBalance / avg.expense;
    items.push({
      key: "liquidity", label: "Dana Darurat (Likuiditas)", value: months, display: `${months.toFixed(1)} bulan`,
      status: grade(months, (v) => v >= 6, (v) => v >= 3),
      target: "≥ 6 bulan sehat · 3–6 cukup · < 3 kurang",
      source: "Johnson & Widdows 1985; Greninger dkk. 1996 (minimal ±2,5 bulan)",
      meter: Math.min(1, months / 6)
    });
  } else {
    items.push({ key: "liquidity", label: "Dana Darurat (Likuiditas)", status: STATUS.NA, display: "Belum ada data", target: "≥ 6 bulan pengeluaran", source: "Johnson & Widdows 1985; Greninger dkk. 1996", note: "Catat pengeluaran 3 bulan terakhir agar bisa dihitung." });
  }

  // 2. Rasio tabungan: (pemasukan - pengeluaran) / pemasukan.
  if (avg.income > 0) {
    const rate = (avg.income - avg.expense) / avg.income;
    items.push({
      key: "savings", label: "Rasio Tabungan", value: rate, display: `${(rate * 100).toFixed(0)}%`,
      status: grade(rate, (v) => v >= 0.1, (v) => v >= 0),
      target: "≥ 10% dari pemasukan",
      source: "Greninger dkk. 1996",
      meter: Math.max(0, Math.min(1, rate / 0.2))
    });
  } else {
    items.push({ key: "savings", label: "Rasio Tabungan", status: STATUS.NA, display: "Belum ada data", target: "≥ 10% dari pemasukan", source: "Greninger dkk. 1996", note: "Catat pemasukan (gaji) 3 bulan terakhir agar bisa dihitung." });
  }

  // 3. Utang terhadap aset (solvabilitas).
  if (totalAssets > 0) {
    const ratio = totalCreditCardDebt / totalAssets;
    items.push({
      key: "debt", label: "Utang terhadap Aset", value: ratio, display: `${(ratio * 100).toFixed(1)}%`,
      status: grade(ratio, (v) => v < 0.3, (v) => v <= 0.5),
      target: "< 30% sehat · 30–50% waspada · > 50% berisiko",
      source: "DeVaney 1994 (rasio solvabilitas)",
      meter: Math.min(1, ratio / 0.5), meterInverse: true
    });
  }

  // 4. Porsi aset investasi terhadap net worth.
  if (netWorth > 0) {
    const ratio = totalAssetsValue / netWorth;
    items.push({
      key: "invest", label: "Aset Investasi / Net Worth", value: ratio, display: `${(ratio * 100).toFixed(0)}%`,
      status: grade(ratio, (v) => v >= 0.5, (v) => v >= 0.25),
      target: "≥ 50% net worth",
      source: "Greninger dkk. 1996",
      meter: Math.min(1, ratio / 0.5)
    });
  }

  // 5. Utilisasi kartu kredit.
  if (ccLimit > 0) {
    const util = totalCreditCardDebt / ccLimit;
    items.push({
      key: "cc", label: "Utilisasi Kartu Kredit", value: util, display: `${(util * 100).toFixed(0)}%`,
      status: grade(util, (v) => v < 0.3, (v) => v <= 0.5),
      target: "< 30% dari limit",
      source: "Pedoman umum biro kredit",
      meter: Math.min(1, util), meterInverse: true
    });
  }

  const rated = items.filter((i) => i.status !== STATUS.NA);
  const overall = rated.length === 0 ? STATUS.NA
    : rated.some((i) => i.status === STATUS.BAD) ? STATUS.BAD
    : rated.some((i) => i.status === STATUS.WARN) ? STATUS.WARN
    : STATUS.GOOD;

  return { items, overall, avg, counts: { good: rated.filter((i) => i.status === STATUS.GOOD).length, total: rated.length } };
}
