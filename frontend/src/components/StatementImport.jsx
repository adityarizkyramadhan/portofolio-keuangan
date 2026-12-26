"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Loader2, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { readPdf } from "@/lib/statements/readPdf";
import { parseStatement } from "@/lib/statements/parse.mjs";
import { buildReview, guessWallet, needsWallet, toPayload } from "@/lib/statements/review.mjs";

const rupiah = (n) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);
const tanggal = (d) => new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const groupOf = (row) => `${row.type}|${row.key}`;
const field = "px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";

const needsCheck = (r) => r.flags.length > 0 || (r.type === "TRANSFER" ? needsWallet(r) : !r.categoryId);

export default function StatementImport({ wallets, categories, onClose, onImported }) {
  const dialogRef = useRef(null);
  const [password, setPassword] = useState("");
  const [files, setFiles] = useState([]); // {id, file, password, message}
  const [statements, setStatements] = useState([]);
  const [history, setHistory] = useState(null);
  const [byGroup, setByGroup] = useState({}); // pilihan yang berlaku untuk semua baris serupa
  const [overrides, setOverrides] = useState({}); // pilihan khusus satu baris
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialogRef.current?.showModal();
    api.getTransactions(5000)
      .then((res) => setHistory(res.data || []))
      .catch(() => setError("Riwayat transaksi gagal dimuat, jadi duplikat tidak bisa dicek. Tutup lalu coba lagi."));
  }, []);

  const rows = useMemo(() => {
    if (!history) return [];
    return buildReview(statements, { wallets, transactions: history }).map((row) => {
      const own = overrides[row.id] || {};
      const type = own.type || row.type;
      const changedType = type !== row.type ? { categoryId: "", otherWalletId: "" } : {};
      return { ...row, ...changedType, type, ...(row.key ? byGroup[groupOf({ type, key: row.key })] : {}), ...own };
    });
  }, [statements, wallets, history, byGroup, overrides]);

  const active = rows.filter((r) => !r.skipped);
  const skipped = rows.filter((r) => r.skipped);
  // Pengelompokan memakai usulan awal, supaya baris tidak meloncat saat sedang diedit.
  const initial = useMemo(() => {
    if (!history) return new Set();
    return new Set(buildReview(statements, { wallets, transactions: history }).filter(needsCheck).map((r) => r.id));
  }, [statements, wallets, history]);
  const toCheck = active.filter((r) => initial.has(r.id));
  const ready = active.filter((r) => !initial.has(r.id));

  const included = active.filter((r) => r.include);
  const missingWallet = included.filter(needsWallet).length;
  const broken = statements.some((s) => s.errors.length > 0);
  const unassigned = statements.some((s) => !s.walletId);
  const blocker = broken ? "Hapus statement yang totalnya tidak cocok dulu."
    : unassigned ? "Pilih akun untuk setiap statement."
    : missingWallet ? `${missingWallet} transfer belum punya akun lawan.`
    : files.length ? "Masih ada PDF yang belum dibuka."
    : "";

  const edit = (row, change) => setOverrides((o) => ({ ...o, [row.id]: { ...o[row.id], ...change } }));
  const editGroup = (row, change) => {
    // Tanpa kata kunci berarti toko/lawan tidak diketahui, jadi jangan disamakan dengan baris lain.
    if (row.key) setByGroup((g) => ({ ...g, [groupOf(row)]: { ...g[groupOf(row)], ...change } }));
    edit(row, change);
  };

  const close = () => {
    if (busy) return;
    if (statements.length && !window.confirm("Tutup tanpa menyimpan hasil pengecekan?")) return;
    onClose();
  };

  const openFiles = async (list) => {
    setBusy(true);
    setError("");
    const waiting = [];
    const opened = [];
    for (const item of list) {
      try {
        const parsed = parseStatement(await readPdf(item.file, item.password || password));
        opened.push({ ...parsed, id: item.id, fileName: item.file.name, walletId: guessWallet(parsed, wallets) });
      } catch (e) {
        const locked = e?.name === "PasswordException";
        waiting.push({ ...item, message: locked ? (item.password || password ? "Password tidak cocok untuk file ini." : "File ini butuh password.") : e.message || "PDF tidak bisa dibaca." });
      }
    }
    setFiles(waiting);
    setStatements((s) => [...s, ...opened]);
    setBusy(false);
  };

  const pickFiles = (e) => {
    const picked = [...e.target.files].map((file) => ({ id: crypto.randomUUID(), file, password: "", message: "" }));
    e.target.value = "";
    setFiles((f) => [...f, ...picked]);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api.importStatement(toPayload(statements, rows));
      onImported(res.data);
    } catch (e) {
      setError(`${e.message || "Gagal menyimpan"}. Aman dicoba lagi, transaksi yang sudah masuk tidak akan dobel.`);
      setBusy(false);
    }
  };

  const renderRow = (row) => (
    <li key={row.id} className={`p-3 border-b border-slate-100 ${row.include ? "" : "bg-slate-50"}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox" checked={row.include} onChange={(e) => edit(row, { include: e.target.checked })}
          aria-label={`Simpan ${row.note}`} className="mt-0.5 w-5 h-5 shrink-0 accent-indigo-600"
        />
        <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-3">
            <p className="text-sm font-semibold text-slate-900 break-words min-w-0">{row.note}</p>
            <p className={`text-sm font-bold whitespace-nowrap ${row.amount < 0 ? "text-slate-900" : "text-emerald-700"}`}>{row.amount > 0 ? "+" : ""}{rupiah(row.amount)}</p>
          </div>
          <p className="text-xs text-slate-500">{tanggal(row.date)} · {row.title}</p>
          {row.flags.map((f) => (
            <p key={f} className="mt-1 text-xs text-amber-800 flex gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />{f}</p>
          ))}
          {row.include && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
              <select aria-label={`Jenis ${row.note}`} value={row.type} onChange={(e) => setOverrides((o) => ({ ...o, [row.id]: { include: true, type: e.target.value } }))} className={field}>
                {row.amount < 0 ? <option value="EXPENSE">Pengeluaran</option> : <option value="INCOME">Pemasukan</option>}
                <option value="TRANSFER">Transfer</option>
              </select>
              {row.type === "TRANSFER" ? (
                <select aria-label={`Akun lawan ${row.note}`} value={row.otherWalletId || ""} onChange={(e) => editGroup(row, { otherWalletId: e.target.value })} className={`${field} ${needsWallet(row) ? "border-rose-500" : ""}`}>
                  <option value="">{row.amount < 0 ? "Ke akun mana?" : "Dari akun mana?"}</option>
                  {wallets.filter((w) => w._id !== row.walletId).map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                </select>
              ) : (
                <select aria-label={`Kategori ${row.note}`} value={row.categoryId || ""} onChange={(e) => editGroup(row, { categoryId: e.target.value })} className={field}>
                  <option value="">Tanpa kategori</option>
                  {categories.filter((c) => c.type === row.type).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );

  return (
    <dialog
      ref={dialogRef} onCancel={(e) => { e.preventDefault(); close(); }} aria-labelledby="impor-judul"
      className="!m-0 sm:!m-auto w-full max-w-none sm:max-w-3xl h-dvh max-h-none sm:h-[90dvh] bg-white sm:rounded-2xl p-0 backdrop:bg-slate-900/50 font-sans"
    >
      <div className="h-full flex flex-col">
        <header className="flex items-center justify-between p-4 border-b border-slate-200">
          <h2 id="impor-judul" className="text-lg font-bold text-slate-900">Impor E-Statement</h2>
          <button onClick={close} disabled={busy} aria-label="Tutup" className="p-2 rounded-lg hover:bg-slate-100 text-slate-600"><X className="w-5 h-5" /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <section className="space-y-3">
            <p className="text-sm text-slate-600">Mendukung mutasi BNI, tagihan kartu kredit BNI, dan mutasi Hibank. PDF dan password hanya dibuka di perangkat ini.</p>
            <label className="block text-xs font-semibold text-slate-700">
              File PDF (bisa pilih beberapa)
              <input type="file" accept="application/pdf,.pdf" multiple onChange={pickFiles} disabled={busy} className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:px-4 file:py-2 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
            </label>
            {files.length > 0 && (
              <form onSubmit={(e) => { e.preventDefault(); openFiles(files); }} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Password PDF
                  <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1 block w-full sm:max-w-xs`} />
                </label>
                <ul className="space-y-2">
                  {files.map((f) => (
                    <li key={f.id} className="p-3 rounded-xl border border-slate-200 text-sm">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="flex-1 min-w-0 truncate">{f.file.name}</span>
                        <button type="button" aria-label={`Hapus ${f.file.name}`} onClick={() => setFiles((all) => all.filter((x) => x.id !== f.id))} className="p-2 text-slate-500 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                      </div>
                      {f.message && (
                        <div className="mt-1 space-y-2">
                          <p role="alert" className="text-xs text-rose-700">{f.message}</p>
                          <input type="password" autoComplete="off" placeholder="Password khusus file ini" aria-label={`Password ${f.file.name}`} value={f.password}
                            onChange={(e) => setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, password: e.target.value } : x)))} className={`${field} w-full sm:max-w-xs`} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <button type="submit" disabled={busy} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-sm font-semibold">Buka PDF</button>
              </form>
            )}
          </section>

          {statements.map((s) => (
            <section key={s.id} className={`p-3 rounded-xl border ${s.errors.length ? "border-rose-300 bg-rose-50" : "border-slate-200"}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{s.label} · s.d. {tanggal(s.periodEnd)}</h3>
                  <p className="text-xs text-slate-600">{s.rows.length} baris · {s.kind === "BNI_CC" ? "sisa kredit" : "saldo akhir"} {rupiah(s.closingBalance)}</p>
                </div>
                <button aria-label={`Hapus ${s.fileName}`} onClick={() => setStatements((all) => all.filter((x) => x.id !== s.id))} disabled={busy} className="p-2 text-slate-500 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
              </div>
              {s.errors.length ? (
                <p role="alert" className="mt-1 text-xs text-rose-800">Total tidak cocok, jadi tidak bisa disimpan. {s.errors[0]}.</p>
              ) : (
                <p className="mt-1 text-xs text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />Total cocok dengan statement</p>
              )}
              <label className="mt-2 block text-xs font-semibold text-slate-700">
                Masuk ke akun
                <select value={s.walletId} onChange={(e) => setStatements((all) => all.map((x) => (x.id === s.id ? { ...x, walletId: e.target.value } : x)))} className={`${field} mt-1 block w-full sm:max-w-xs`}>
                  <option value="">Pilih akun</option>
                  {wallets.filter((w) => (w.type === "CREDIT_CARD") === (s.kind === "BNI_CC")).map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                </select>
              </label>
            </section>
          ))}

          {statements.length > 0 && !history && !error && <p className="text-sm text-slate-600">Memuat riwayat untuk cek duplikat...</p>}
          {toCheck.length > 0 && (
            <section>
              <h3 className="text-sm font-bold text-slate-900">Perlu dicek ({toCheck.length})</h3>
              <p className="text-xs text-slate-600 mb-1">Pilihan kategori atau akun ikut mengisi baris lain yang serupa.</p>
              <ul className="border border-slate-200 rounded-xl overflow-hidden">{toCheck.map(renderRow)}</ul>
            </section>
          )}
          {ready.length > 0 && (
            <details>
              <summary className="text-sm font-bold text-slate-900 cursor-pointer py-1">Sudah terisi ({ready.length})</summary>
              <ul className="border border-slate-200 rounded-xl overflow-hidden mt-1">{ready.map(renderRow)}</ul>
            </details>
          )}
          {skipped.length > 0 && (
            <details>
              <summary className="text-sm font-bold text-slate-900 cursor-pointer py-1">Dilewati ({skipped.length})</summary>
              <ul className="mt-1 text-xs text-slate-600 space-y-1">
                {skipped.map((r) => <li key={r.id}>{tanggal(r.date)} · {r.note} · {rupiah(r.amount)}: {r.skipped}</li>)}
              </ul>
            </details>
          )}
        </div>

        <footer className="p-4 border-t border-slate-200 space-y-2">
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          {statements.length > 0 && blocker && <p className="text-xs text-amber-800">{blocker}</p>}
          <button onClick={save} disabled={busy || !history || !statements.length || Boolean(blocker)}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {busy ? "Memproses" : included.length || !statements.length ? `Simpan ${included.length} transaksi` : "Perbarui saldo saja"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
