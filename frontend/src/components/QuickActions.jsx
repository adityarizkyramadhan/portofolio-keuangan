"use client";

import { motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CreditCard } from "lucide-react";

// Tombol transaksi cepat; dipakai di Dasbor dan tab Transaksi.
export default function QuickActions({ wallets = [], onOpenModal }) {
  if (!onOpenModal) return null;

  const payCreditCard = () => {
    const list = wallets || [];
    const cards = list.filter((w) => w.type === "CREDIT_CARD");
    const used = (w) => Math.max(0, (Number(w.creditLimit) || 0) - (Number(w.balance) || 0));
    // Kartu dengan tagihan terbesar; sumber default rekening bank pertama
    const card = [...cards].sort((a, b) => used(b) - used(a))[0];
    const source = list.find((w) => w.type === "BANK" || w.type === "BANK_SAVINGS");
    if (!card) return onOpenModal("transfer");
    onOpenModal("transfer", {
      destinationWalletId: card._id,
      sourceWalletId: source?._id || "",
      amount: used(card) || "",
      note: `Pelunasan Tagihan Kartu Kredit ${card.name}`
    });
  };

  const actions = [
    { label: "Pemasukan", icon: ArrowDownLeft, onClick: () => onOpenModal("cash_in"), cls: "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800", iconCls: "text-emerald-600" },
    { label: "Pengeluaran", icon: ArrowUpRight, onClick: () => onOpenModal("cash_out"), cls: "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800", iconCls: "text-rose-600" },
    { label: "Transfer", icon: ArrowLeftRight, onClick: () => onOpenModal("transfer"), cls: "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-800", iconCls: "text-indigo-600" },
    { label: "Bayar Kartu Kredit", icon: CreditCard, onClick: payCreditCard, cls: "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800", iconCls: "text-amber-600" }
  ];

  return (
    <div className="grid grid-cols-4 gap-2.5">
      {actions.map(({ label, icon: Icon, onClick, cls, iconCls }, i) => (
        <motion.button
          key={label}
          onClick={onClick}
          initial={{ opacity: 0, y: 10, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.05 * i, type: "spring", stiffness: 380, damping: 24 }}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.92 }}
          className={`p-3 border rounded-2xl text-center cursor-pointer transition-colors shadow-xs ${cls}`}
        >
          <Icon className={`w-5 h-5 mx-auto mb-1 ${iconCls}`} />
          <span className="text-[11px] font-bold block leading-tight">{label}</span>
        </motion.button>
      ))}
    </div>
  );
}
