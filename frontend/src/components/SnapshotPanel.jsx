"use client";

import { useEffect, useState } from "react";
import { Camera, Trash2, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

const formatIDR = (val) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val || 0);

const formatDate = (d) =>
  new Date(d).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function SnapshotPanel({ currentNetWorth = 0 }) {
  const [snapshots, setSnapshots] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [details, setDetails] = useState({});

  const load = async () => {
    try {
      const res = await api.getSnapshots();
      setSnapshots(res.data || []);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    api.getSnapshots().then((res) => setSnapshots(res.data || []), (e) => setError(e.message));
  }, []);

  const handleSnapshot = async () => {
    const note = window.prompt("Catatan snapshot (opsional):", "");
    if (note === null) return; // dibatalkan
    setSaving(true);
    setError("");
    try {
      await api.createSnapshot(note);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Hapus snapshot ini? Tindakan ini tidak bisa dibatalkan.")) return;
    try {
      await api.deleteSnapshot(id);
      setSnapshots((list) => list.filter((s) => s._id !== id));
    } catch (e) {
      setError(e.message);
    }
  };

  const toggle = async (id) => {
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    if (!details[id]) {
      try {
        const res = await api.getSnapshot(id);
        setDetails((d) => ({ ...d, [id]: res.data }));
      } catch (e) {
        setError(e.message);
      }
    }
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
      <div className="flex justify-between items-center gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Snapshot Keuangan</h3>
          <p className="text-[11px] text-slate-500">Simpan salinan kondisi keuangan saat ini untuk dibandingkan nanti.</p>
        </div>
        <button
          onClick={handleSnapshot}
          disabled={saving}
          className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} Ambil Snapshot
        </button>
      </div>

      {error && <p className="text-[11px] text-rose-600">{error}</p>}

      {snapshots.length === 0 ? (
        <p className="text-[11px] text-slate-400">Belum ada snapshot.</p>
      ) : (
        <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
          {snapshots.map((s) => {
            const nw = s.data?.netWorth || 0;
            const diff = currentNetWorth - nw;
            const detail = details[s._id]?.data;
            return (
              <li key={s._id} className="py-2">
                <div className="flex items-center gap-2">
                  <button onClick={() => toggle(s._id)} className="flex-1 text-left flex items-center gap-2 cursor-pointer min-w-0">
                    {openId === s._id ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {formatDate(s.createdAt)}{s.note ? ` · ${s.note}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Net Worth {formatIDR(nw)}{" "}
                        <span className={diff >= 0 ? "text-emerald-600" : "text-rose-600"}>
                          ({diff >= 0 ? "+" : ""}{formatIDR(diff)} s/d sekarang)
                        </span>
                      </p>
                    </div>
                  </button>
                  <button onClick={() => handleDelete(s._id)} className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Hapus snapshot">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {openId === s._id && (
                  <div className="mt-2 ml-6 text-[11px] text-slate-600 space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div>Kas & Bank<br /><strong>{formatIDR(s.data?.totalWalletsBalance)}</strong></div>
                      <div>Investasi<br /><strong>{formatIDR(s.data?.totalAssetsValue)}</strong></div>
                      <div>Hutang CC<br /><strong>{formatIDR(s.data?.totalCreditCardDebt)}</strong></div>
                    </div>
                    {!detail ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                    ) : (
                      <table className="w-full">
                        <tbody>
                          {(detail.wallets || []).map((w) => (
                            <tr key={w._id}>
                              <td>{w.name} <span className="text-slate-400">({w.type}{w.currency && w.currency !== "IDR" ? ` · ${w.currency}` : ""})</span></td>
                              <td className="text-right">{Number(w.balance || 0).toLocaleString("id-ID")}</td>
                            </tr>
                          ))}
                          {(detail.assets || []).map((a) => (
                            <tr key={a._id}>
                              <td>{a.name} <span className="text-slate-400">({a.type || "Aset"})</span></td>
                              <td className="text-right">{formatIDR(a.totalValue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
