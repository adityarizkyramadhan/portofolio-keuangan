"use client";

import { motion } from "framer-motion";
import { Wallet, TrendingUp, CreditCard, ArrowUpRight, ArrowDownLeft, ArrowRight } from "lucide-react";
import QuickActions from "@/components/QuickActions";
import { AnimatedNumber } from "@/components/Motion";
import HealthCheck from "@/components/HealthCheck";

export default function DashboardView({ dashboardData, transactions = [], onNavigateTab, onOpenModal }) {
  const {
    netWorth = 0,
    totalWalletsBalance = 0,
    totalAssetsValue = 0,
    totalCreditCardDebt = 0,
    monthlyCashFlow = { income: 0, expense: 0, netSavings: 0, monthName: "" }
  } = dashboardData || {};

  const formatIDR = (val) => {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val || 0);
  };

  // Calculate Net Worth Net Breakdown
  const grossTotal = Math.max(1, totalWalletsBalance + totalAssetsValue);
  const cashPercent = Math.round((totalWalletsBalance / grossTotal) * 100);
  const investPercent = Math.round((totalAssetsValue / grossTotal) * 100);
  const getCoordinatesForPercent = (percent) => {
    const x = Math.cos(2 * Math.PI * percent);
    const y = Math.sin(2 * Math.PI * percent);
    return [x, y];
  };
  const recentTransactions = (transactions || []).slice(0, 5);

  return (
    <div className="space-y-6 pb-28 md:pb-6 font-sans">
      {/* Net Worth Card (Slate Dark Elegant Container with Interactive Donut Chart) */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-slate-900 text-white rounded-3xl p-6 sm:p-7 shadow-xl space-y-5 border border-slate-800"
      >
        <div className="flex justify-between items-center">
          <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Total Kekayaan Bersih (Net Worth)</span>
          <span className="px-2.5 py-1 bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-full text-[10px] font-bold">
            AKTIF
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
          <div className="md:col-span-2 space-y-2">
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white"><AnimatedNumber value={netWorth} /></h2>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Kalkulasi otomatis dari <strong>Kas & Bank Murni ({cashPercent}%)</strong> + <strong>Nilai Investasi ({investPercent}%)</strong> dikurangi <strong>Tagihan Kartu Kredit</strong>.
            </p>
          </div>

          {/* Mini Interactive Net Worth Donut Chart */}
          <div className="flex justify-center md:justify-end">
            <div className="relative w-28 h-28 flex items-center justify-center">
              <motion.svg
                viewBox="-1 -1 2 2"
                className="w-full h-full"
                initial={{ rotate: -270, scale: 0.6, opacity: 0 }}
                animate={{ rotate: -90, scale: 1, opacity: 1 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* Kas Slice */}
                {(() => {
                  const [x1, y1] = getCoordinatesForPercent(0);
                  const [x2, y2] = getCoordinatesForPercent(cashPercent / 100);
                  const largeArc = cashPercent / 100 > 0.5 ? 1 : 0;
                  return <path d={`M ${x1} ${y1} A 1 1 0 ${largeArc} 1 ${x2} ${y2} L 0 0`} fill="#10b981" />;
                })()}
                {/* Invest Slice */}
                {(() => {
                  const [x1, y1] = getCoordinatesForPercent(cashPercent / 100);
                  const [x2, y2] = getCoordinatesForPercent(1);
                  const largeArc = investPercent / 100 > 0.5 ? 1 : 0;
                  return <path d={`M ${x1} ${y1} A 1 1 0 ${largeArc} 1 ${x2} ${y2} L 0 0`} fill="#6366f1" />;
                })()}
                <circle cx="0" cy="0" r="0.65" fill="#0f172a" />
              </motion.svg>
              <div className="absolute text-center">
                <span className="text-[9px] text-slate-400 font-bold uppercase block">Rasio</span>
                <span className="text-[11px] font-extrabold text-emerald-400">{cashPercent}% Kas</span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-800">
          <div className="flex items-center gap-3 bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl flex-shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-slate-400 block truncate">Kas & Bank Murni</span>
              <span className="text-sm font-bold text-slate-100"><AnimatedNumber value={totalWalletsBalance} /></span>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl flex-shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-slate-400 block truncate">Nilai Investasi</span>
              <span className="text-sm font-bold text-slate-100"><AnimatedNumber value={totalAssetsValue} /></span>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-xl flex-shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-slate-400 block truncate">Tagihan Hutang CC</span>
              <span className="text-sm font-bold text-rose-400">-<AnimatedNumber value={totalCreditCardDebt} /></span>
            </div>
          </div>
        </div>
      </motion.div>

      <QuickActions wallets={dashboardData?.wallets} onOpenModal={onOpenModal} />

      <HealthCheck compact dashboardData={dashboardData} transactions={transactions} onOpen={() => onNavigateTab && onNavigateTab("stats")} />

      {/* Ringkasan Bulan Ini (detail di menu Statistik) */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4, ease: "easeOut" }}
        className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-3"
      >
        <div className="flex justify-between items-center">
          <h3 className="text-base font-bold text-slate-900">Bulan Ini <span className="text-xs font-semibold text-slate-400">{monthlyCashFlow.monthName}</span></h3>
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab("stats")}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 transition cursor-pointer"
            >
              Statistik <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <div className="bg-emerald-50 border border-emerald-100 p-3 rounded-2xl min-w-0">
            <span className="text-[10px] font-bold uppercase text-emerald-800 block">Pemasukan</span>
            <span className="text-sm sm:text-lg font-bold text-emerald-700 block truncate"><AnimatedNumber value={monthlyCashFlow.income} /></span>
          </div>
          <div className="bg-rose-50 border border-rose-100 p-3 rounded-2xl min-w-0">
            <span className="text-[10px] font-bold uppercase text-rose-800 block">Pengeluaran</span>
            <span className="text-sm sm:text-lg font-bold text-rose-700 block truncate"><AnimatedNumber value={monthlyCashFlow.expense} /></span>
          </div>
          <div className="bg-indigo-50 border border-indigo-100 p-3 rounded-2xl min-w-0">
            <span className="text-[10px] font-bold uppercase text-indigo-800 block">Sisa</span>
            <span className={`text-sm sm:text-lg font-bold block truncate ${monthlyCashFlow.netSavings >= 0 ? "text-indigo-700" : "text-rose-700"}`}><AnimatedNumber value={monthlyCashFlow.netSavings} /></span>
          </div>
        </div>
      </motion.div>

      {/* Recent Transactions Widget */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.4, ease: "easeOut" }}
        className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4"
      >
        <div className="flex justify-between items-center">
          <h3 className="text-base font-bold text-slate-900">Transaksi Terakhir</h3>
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab("ledger")}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 transition cursor-pointer"
            >
              Lihat Semua <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
          {recentTransactions && recentTransactions.length > 0 ? (
            recentTransactions.map((tx, idx) => {
              const isIncome = tx.type === "INCOME";
              const isExpense = tx.type === "EXPENSE";
              return (
                <motion.div
                  key={tx._id || idx}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 + idx * 0.06, duration: 0.3 }}
                  className="p-3.5 hover:bg-slate-50 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`p-2 rounded-xl flex-shrink-0 ${
                        isIncome ? "bg-emerald-50 text-emerald-600" : isExpense ? "bg-rose-50 text-rose-600" : "bg-indigo-50 text-indigo-600"
                      }`}
                    >
                      {isIncome ? <ArrowDownLeft className="w-4 h-4" /> : isExpense ? <ArrowUpRight className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 block truncate">{tx.categoryName || "Transaksi"}</span>
                      <span className="text-[10px] text-slate-400 block truncate">{tx.note || tx.accountName}</span>
                    </div>
                  </div>

                  <span className={`font-bold ${isIncome ? "text-emerald-600" : isExpense ? "text-rose-600" : "text-indigo-600"}`}>
                    {isIncome ? "+" : isExpense ? "-" : ""}{formatIDR(tx.amount)}
                  </span>
                </motion.div>
              );
            })
          ) : (
            <p className="p-4 text-xs text-slate-400 text-center italic">Belum ada catatan transaksi kas.</p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
