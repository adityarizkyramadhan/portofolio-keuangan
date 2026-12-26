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

export function parseStatement(pages) {
  const has = (text) => pages.some((p) => p.some((i) => i.s.includes(text)));
  if (has("Laporan Mutasi Rekening") && has("PT Bank Negara Indonesia")) return parseBni(pages);
  if (has("TAGIHAN BULAN LALU") && has("SISA KREDIT")) return parseBniCard(pages);
  throw new Error("Format belum didukung. Saat ini baru mutasi BNI dan tagihan CC BNI.");
}
