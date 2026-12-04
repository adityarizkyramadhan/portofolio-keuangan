"use client";

import { motion } from "framer-motion";
import { HeartPulse, ArrowRight, Info } from "lucide-react";
import { computeHealth, STATUS } from "@/lib/healthCheck.mjs";
import { Bar } from "@/components/Motion";

const STYLE = {
  [STATUS.GOOD]: { label: "Sehat", chip: "bg-emerald-100 text-emerald-700 border-emerald-200", bar: "bg-emerald-500" },
  [STATUS.WARN]: { label: "Waspada", chip: "bg-amber-100 text-amber-700 border-amber-200", bar: "bg-amber-500" },
  [STATUS.BAD]: { label: "Perlu Perhatian", chip: "bg-rose-100 text-rose-700 border-rose-200", bar: "bg-rose-500" },
  [STATUS.NA]: { label: "Belum ada data", chip: "bg-slate-100 text-slate-500 border-slate-200", bar: "bg-slate-300" }
};

const Chip = ({ status }) => (
  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${STYLE[status].chip}`}>{STYLE[status].label}</span>
);

export default function HealthCheck({ dashboardData, transactions = [], compact = false, onOpen }) {
  const health = computeHealth(
    {
      totalWalletsBalance: dashboardData?.totalWalletsBalance || 0,
      totalAssetsValue: dashboardData?.totalAssetsValue || 0,
      totalCreditCardDebt: dashboardData?.totalCreditCardDebt || 0,
      wallets: dashboardData?.wallets || []
    },
    transactions
  );

  if (compact) {
    return (
      <motion.button
        onClick={onOpen}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.35 }}
        whileTap={{ scale: 0.98 }}
        className="w-full bg-white rounded-3xl p-4 border border-slate-200 shadow-xs flex items-center gap-3 text-left cursor-pointer hover:border-indigo-200 transition-colors"
      >
        <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl">
          <HeartPulse className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900">Kesehatan Keuangan</span>
            <Chip status={health.overall} />
          </div>
          <div className="flex gap-1 mt-1.5">
            {health.items.map((i) => (
              <span key={i.key} title={`${i.label}: ${i.display}`} className={`h-1.5 flex-1 rounded-full ${STYLE[i.status].bar}`} />
            ))}
          </div>
          <span className="text-[11px] text-slate-500 block mt-1">
            {health.counts.good}/{health.counts.total} rasio sehat
          </span>
        </div>
        <ArrowRight className="w-4 h-4 text-slate-400" />
      </motion.button>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4">
      <div className="flex justify-between items-start gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Health Check Keuangan</h3>
            <p className="text-[11px] text-slate-500">Rasio keuangan rumah tangga vs patokan dari riset.</p>
          </div>
        </div>
        <Chip status={health.overall} />
      </div>

      <div className="space-y-3">
        {health.items.map((i, idx) => (
          <motion.div
            key={i.key}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: idx * 0.06 }}
            className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5"
          >
            <div className="flex justify-between items-center gap-2">
              <span className="text-xs font-bold text-slate-800">{i.label}</span>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-slate-900">{i.display}</span>
                <Chip status={i.status} />
              </div>
            </div>
            {i.status !== STATUS.NA && (
              <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                <Bar className={`h-full rounded-full ${STYLE[i.status].bar}`} percent={(i.meter || 0) * 100} />
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-x-3 text-[10px] text-slate-500">
              <span>Patokan: {i.target}</span>
              <span className="italic">{i.source}</span>
            </div>
            {i.note && <p className="text-[10px] text-amber-700">{i.note}</p>}
          </motion.div>
        ))}
      </div>

      <p className="text-[10px] text-slate-400 flex gap-1.5">
        <Info className="w-3 h-3 flex-shrink-0 mt-0.5" />
        Pemasukan/pengeluaran = rata-rata 3 bulan terakhir dari transaksi tercatat. Patokan bersifat edukatif, bukan nasihat keuangan.
      </p>
    </div>
  );
}
