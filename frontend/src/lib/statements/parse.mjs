// Pembaca e-statement. Input: potongan teks per halaman {s, x, y} dari pdf.js (y makin besar = makin atas).
// Nominal negatif = uang keluar (di kartu kredit: belanja/biaya).

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");

function wib(day, month, year, time) {
  const m = Number(month) || MONTHS[String(month).slice(0, 3).toLowerCase()];
  const date = new Date(`${year}-${pad(m)}-${pad(day)}T${time}+07:00`);
  if (Number.isNaN(date.getTime())) throw new Error(`Tanggal tidak terbaca: ${day} ${month} ${year}`);
  return date.toISOString();
}

const usNumber = (s) => Number(s.replace(/[,+]/g, "")); // 1,234,567
const idNumber = (s) => Number(s.replace(/\./g, "").replace(",", ".")); // 1.234.567
const byReadingOrder = (a, b) => b.y - a.y || a.x - b.x;
const joinText = (items) => [...items].sort(byReadingOrder).map((i) => i.s).join(" ").replace(/\s+/g, " ").trim();
const differs = (a, b) => !(Math.abs(a - b) < 0.01); // NaN dianggap berbeda

function parseBni(pages) {
  const first = pages[0];
  const errors = [];
  const account = first.find((i) => /- \d{8,}$/.test(i.s));
  const holder = account && first.find((i) => i.x < 100 && Math.abs(i.y - account.y) < 2);
  const period = first.find((i) => i.s.startsWith("Periode"))?.s.match(/(\d{1,2}) ([A-Za-z]+) (\d{4})$/);
  if (!period) throw new Error("Periode mutasi BNI tidak terbaca");

  const summary = (label) => {
    const head = first.find((i) => i.s === label);
    const value = head && first.find((i) => /^[+-]?[\d,.]+$/.test(i.s) && Math.abs(i.x - head.x) < 40 && head.y - i.y > 5 && head.y - i.y < 25);
    return value ? usNumber(value.s) : NaN;
  };
  const openingBalance = summary("Saldo Awal");
  const closingBalance = summary("Saldo Akhir");

  const rows = [];
  let balance = openingBalance;
  for (const page of pages) {
    const dates = page.filter((i) => i.x < 100 && /^\d{2} [A-Za-z]{3} \d{4}$/.test(i.s)).sort(byReadingOrder);
    const amounts = page.filter((i) => i.x > 370 && /^[+-][\d,]+(\.\d+)?$/.test(i.s)).sort(byReadingOrder);
    if (dates.length !== amounts.length) {
      errors.push("Jumlah tanggal dan nominal di satu halaman tidak sama");
      continue;
    }
    dates.forEach((d, n) => {
      const bottom = dates[n + 1]?.y ?? 60; // di bawah 60 = catatan kaki
      const block = page.filter((i) => i.y <= d.y + 3 && i.y > bottom + 3);
      const time = block.find((i) => i.x < 100 && /^\d{2}:\d{2}:\d{2}/.test(i.s))?.s.slice(0, 8) || "12:00:00";
      const text = block.filter((i) => i.x >= 100 && i.x < 370 && !/^Saldo (Awal|Akhir)$/.test(i.s));
      const title = joinText(text.filter((i) => Math.abs(i.y - d.y) < 3));
      const detail = joinText(text.filter((i) => Math.abs(i.y - d.y) >= 3));
      const amount = usNumber(amounts[n].s);
      const printed = page.find((i) => i.x > 450 && /^-?[\d,]+(\.\d+)?$/.test(i.s) && Math.abs(i.y - amounts[n].y) < 3);
      const [day, month, year] = d.s.split(" ");
      balance += amount;
      if (!printed || differs(balance, usNumber(printed.s))) {
        errors.push(`Saldo berjalan tidak cocok pada ${d.s} ${time}`);
        if (printed) balance = usNumber(printed.s);
      }
      rows.push({ date: wib(day, month, year, time), title, description: detail || title, amount });
    });
  }
  const total = openingBalance + rows.reduce((s, r) => s + r.amount, 0);
  if (differs(total, closingBalance)) errors.push("Saldo awal + mutasi tidak sama dengan saldo akhir");

  return {
    kind: "BNI", label: "Mutasi BNI", holder: holder?.s || "", accountHint: account?.s.match(/\d+$/)[0] || "",
    periodEnd: wib(period[1], period[2], period[3], "23:59:59"), openingBalance, closingBalance, rows, errors
  };
}

function parseBniCard(pages) {
  const all = pages.flat();
  const errors = [];
  const rows = [];
  let previousBill = NaN;
  let bill = NaN;
  let available = NaN;

  for (const page of pages) {
    const sameLine = (item) => page.filter((i) => Math.abs(i.y - item.y) < 2.5);
    const money = (line) => {
      const m = joinText(line.filter((i) => i.x >= 335 && i.x < 392)).match(/^(-?[\d.]+(?:,\d+)?)\s*(CR)?$/);
      return m && { value: idNumber(m[1]), credit: Boolean(m[2]) };
    };
    for (const item of [...page].sort(byReadingOrder)) {
      if (item.x < 335 && item.s === "TAGIHAN BULAN LALU") {
        const m = money(sameLine(item));
        if (m) previousBill = m.credit ? -m.value : m.value;
      } else if (item.x < 335 && item.s === "TOTAL TAGIHAN BULAN INI") {
        const m = money(sameLine(item));
        if (m) bill = m.credit ? -m.value : m.value;
      } else if (item.s === "SISA KREDIT") {
        const value = sameLine(item).find((i) => i.x > item.x && /^-?[\d.]+$/.test(i.s));
        if (value) available = idNumber(value.s);
      } else if (item.x < 60 && /^\d{2}-\d{2}-\d{4}$/.test(item.s)) {
        const line = sameLine(item);
        const m = money(line);
        const description = joinText(line.filter((i) => i.x >= 110 && i.x < 335)).replace(/\s+ID$/, "");
        if (!m) {
          errors.push(`Nominal tidak terbaca pada ${item.s} ${description}`);
          continue;
        }
        const [day, month, year] = item.s.split("-");
        rows.push({ date: wib(day, month, year, "12:00:00"), title: "Kartu Kredit", description, amount: m.credit ? m.value : -m.value });
      }
    }
  }

  const printLabel = all.find((i) => i.s === "Tanggal Cetak");
  const printed = printLabel && all.find((i) => /^\d{2}-\d{2}-\d{4}$/.test(i.s) && Math.abs(i.x - printLabel.x) < 20);
  if (!printed) throw new Error("Tanggal cetak tagihan CC tidak terbaca");
  const [day, month, year] = printed.s.split("-");

  const total = previousBill - rows.reduce((s, r) => s + r.amount, 0);
  if (differs(total, bill)) errors.push("Tagihan lalu - pembayaran + belanja tidak sama dengan total tagihan");
  if (Number.isNaN(available)) errors.push("Sisa kredit tidak terbaca");

  return {
    kind: "BNI_CC", label: "Tagihan CC BNI", holder: "",
    accountHint: all.find((i) => /^\d{4}-\d{2}XX-XXXX-\d{4}$/.test(i.s))?.s.slice(-4) || "",
    periodEnd: wib(day, month, year, "23:59:59"), openingBalance: previousBill, closingBalance: available, rows, errors
  };
}

function parseHibank(pages) {
  const first = pages[0];
  const errors = [];
  const rows = [];
  const lineOf = (page, item) => page.filter((i) => i !== item && Math.abs(i.y - item.y) < 3);
  const valueOf = (label) => {
    const head = first.find((i) => i.x > 335 && i.s === label && i.y > 600);
    return head ? joinText(lineOf(first, head).filter((i) => i.x > 430).map((i) => ({ ...i, y: 0 }))) : "";
  };
  // Baris tidak memuat tahun, jadi diambil dari periode (satu bulan kalender).
  const [monthName, periodYear] = valueOf("Periode").split(" ");
  const periodMonth = MONTHS[monthName?.slice(0, 3).toLowerCase()];
  if (!periodMonth || !/^\d{4}$/.test(periodYear)) throw new Error("Periode Hibank tidak terbaca");
  const lastDay = new Date(Date.UTC(Number(periodYear), periodMonth, 0)).getUTCDate();

  const money = (items, from, to) => {
    const hit = items.find((i) => i.x >= from && i.x < to && /^-?[\d,]+\.\d{2}$/.test(i.s));
    return hit ? usNumber(hit.s) : NaN;
  };
  const labelled = (page, a, b) => {
    const head = page.find((i) => i.s === a && lineOf(page, i).some((j) => j.s === b));
    return head ? money(lineOf(page, head), 505, 700) : NaN;
  };
  const openingBalance = labelled(first, "Saldo", "Awal");
  const closingBalance = labelled(pages.at(-1), "SALDO", "AKHIR");

  let balance = openingBalance;
  for (const page of pages) {
    if (differs(balance, labelled(page, "Saldo", "Awal"))) errors.push("Saldo awal halaman tidak menyambung dengan halaman sebelumnya");
    const footer = page.find((i) => i.s === "TOTAL")?.y ?? 160;
    const dates = page.filter((i) => i.x < 60 && i.y > footer && /^\d{2}-$/.test(i.s)).sort(byReadingOrder);
    dates.forEach((d, n) => {
      const line = lineOf(page, d);
      const debit = money(line, 320, 425);
      const credit = money(line, 425, 505);
      const amount = credit - debit;
      const month = MONTHS[line.find((i) => i.x < 80 && /^[A-Za-z]{3}/.test(i.s))?.s.slice(0, 3).toLowerCase()];
      if (Number.isNaN(amount) || !month) {
        errors.push(`Baris tanggal ${d.s.slice(0, 2)} tidak terbaca`);
        return;
      }
      balance += amount;
      const printed = money(line, 505, 700);
      if (differs(balance, printed)) {
        errors.push(`Saldo berjalan tidak cocok pada tanggal ${d.s.slice(0, 2)}`);
        balance = printed;
      }
      if (debit === 0 && credit === 0) return; // penanda awal/akhir bulan
      const bottom = dates[n + 1]?.y ?? footer;
      const block = page.filter((i) => i.y <= d.y + 3 && i.y > bottom + 3);
      const title = joinText(block.filter((i) => i.x >= 120 && i.x < 250));
      const reference = joinText(block.filter((i) => i.x >= 250 && i.x < 320)).replace(/- /g, "-");
      const year = Number(periodYear) - (month > periodMonth ? 1 : 0);
      rows.push({
        date: wib(d.s.slice(0, 2), month, year, "12:00:00"), title, description: `${title} ${reference}`.trim(),
        amount: Math.round(amount * 100) / 100,
        anonymous: /^(Trf|Transfer|Debit)\b/i.test(title) // tidak ada nama toko atau lawan transfer
      });
    });
  }
  if (differs(balance, closingBalance)) errors.push("Saldo awal + mutasi tidak sama dengan saldo akhir");

  const nameTop = Math.max(...first.filter((i) => i.x < 335 && i.y < 710).map((i) => i.y));
  return {
    kind: "HIBANK", label: "Mutasi Hibank", holder: joinText(first.filter((i) => i.x < 335 && Math.abs(i.y - nameTop) < 1)),
    accountHint: first.filter((i) => i.s === "No").map((i) => lineOf(first, i)).find((l) => l.some((i) => i.s === "Rekening"))?.find((i) => /^\d{8,}$/.test(i.s))?.s || "",
    periodEnd: wib(lastDay, periodMonth, periodYear, "23:59:59"), openingBalance, closingBalance, rows, errors
  };
}

const isHibank = (page) => {
  const product = page.find((i) => i.s === "Produk");
  return Boolean(product && page.some((i) => i.s === "Valuta") && page.some((i) => Math.abs(i.y - product.y) < 3 && /^hi\b/.test(i.s)));
};

export function parseStatement(pages) {
  const has = (text) => pages.some((p) => p.some((i) => i.s.includes(text)));
  if (has("Laporan Mutasi Rekening") && has("PT Bank Negara Indonesia")) return parseBni(pages);
  if (has("TAGIHAN BULAN LALU") && has("SISA KREDIT")) return parseBniCard(pages);
  if (pages.some(isHibank)) return parseHibank(pages.filter((p) => p.length > 0));
  throw new Error("Format belum didukung. Saat ini baru mutasi BNI, tagihan CC BNI, dan mutasi Hibank.");
}
