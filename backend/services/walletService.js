const walletRepository = require('../repositories/walletRepository');
const cashTransactionRepository = require('../repositories/cashTransactionRepository');
const categoryRepository = require('../repositories/categoryRepository');

class WalletService {
  async getWallets(userId) {
    return await walletRepository.findByUserId(userId);
  }

  async getTransactions(userId, limit = 100) {
    const transactions = await cashTransactionRepository.findByUserId(userId, limit);
    const wallets = await walletRepository.findByUserId(userId);
    const categories = await categoryRepository.findByUserId(userId);

    const walletMap = new Map(wallets.map(w => [w._id.toString(), w]));
    const categoryMap = new Map(categories.map(c => [c._id.toString(), c]));

    return transactions.map(tx => {
      const acc = walletMap.get(tx.accountId?.toString());
      const destAcc = tx.destinationAccountId ? walletMap.get(tx.destinationAccountId?.toString()) : null;
      const cat = tx.categoryId ? categoryMap.get(tx.categoryId?.toString()) : null;

      return {
        ...tx,
        accountName: acc ? acc.name : 'Akun Tidak Dikenal',
        accountCurrency: acc ? (acc.currency || 'IDR') : 'IDR',
        destinationAccountName: destAcc ? destAcc.name : null,
        categoryName: cat ? cat.name : (tx.type === 'TRANSFER' ? 'Transfer' : 'Lainnya'),
        categoryIcon: cat ? cat.icon : null
      };
    });
  }

  async createWallet(userId, { name, type, currency, institutionName, accountNumber, balance, creditLimit, remainingLimit }) {
    if (!name || !type) {
      const err = new Error('Nama dan tipe dompet wajib diisi');
      err.statusCode = 400;
      throw err;
    }

    const walletType = type.toUpperCase();
    const isCreditCard = walletType === 'CREDIT_CARD';

    // For credit card, balance can represent remaining limit or used balance
    const numCreditLimit = isCreditCard ? (Number(creditLimit) || 0) : 0;
    const numRemainingLimit = isCreditCard ? (Number(remainingLimit) || numCreditLimit) : 0;
    const initialBalance = isCreditCard ? numRemainingLimit : (Number(balance) || 0);

    return await walletRepository.create({
      userId,
      name: name.trim(),
      type: walletType,
      currency: currency ? currency.toUpperCase() : 'IDR',
      institutionName: institutionName ? institutionName.trim() : '',
      accountNumber: accountNumber ? accountNumber.trim() : '',
      balance: initialBalance,
      creditLimit: numCreditLimit,
      remainingLimit: numRemainingLimit
    });
  }

  async deleteWallet(id, userId) {
    const deleted = await walletRepository.delete(id, userId);
    if (!deleted) {
      const err = new Error('Akun keuangan tidak ditemukan atau tidak dapat dihapus');
      err.statusCode = 404;
      throw err;
    }
    return true;
  }

  async recordTransaction(userId, { walletId, categoryId, type, amount, note, date }) {
    if (!walletId || !type || amount === undefined || Number(amount) <= 0) {
      const err = new Error('WalletId, type (INCOME/EXPENSE), dan amount (>0) wajib diisi');
      err.statusCode = 400;
      throw err;
    }

    const wallet = await walletRepository.findById(walletId, userId);
    if (!wallet) {
      const err = new Error('Dompet tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    const transactionType = type.toUpperCase();
    const numAmount = Number(amount);

    if (transactionType === 'EXPENSE' && wallet.type !== 'CREDIT_CARD' && wallet.balance < numAmount) {
      const err = new Error(`Saldo dompet ${wallet.name} tidak mencukupi`);
      err.statusCode = 400;
      throw err;
    }

    const balanceChange = transactionType === 'INCOME' ? numAmount : -numAmount;
    await walletRepository.updateBalance(walletId, balanceChange);

    const tx = await cashTransactionRepository.create({
      userId,
      accountId: walletId,
      categoryId,
      type: transactionType,
      amount: numAmount,
      note,
      date
    });

    const updatedWallet = await walletRepository.findById(walletId, userId);
    return { transaction: tx, wallet: updatedWallet };
  }

  async transfer(userId, { sourceWalletId, destinationWalletId, amount, note, date }) {
    const numAmount = Number(amount);
    if (!sourceWalletId || !destinationWalletId || !numAmount || numAmount <= 0) {
      const err = new Error('SourceWalletId, destinationWalletId, dan amount (>0) wajib diisi');
      err.statusCode = 400;
      throw err;
    }

    if (sourceWalletId === destinationWalletId) {
      const err = new Error('Dompet asal dan dompet tujuan tidak boleh sama');
      err.statusCode = 400;
      throw err;
    }

    const source = await walletRepository.findById(sourceWalletId, userId);
    const dest = await walletRepository.findById(destinationWalletId, userId);

    if (!source || !dest) {
      const err = new Error('Dompet asal atau dompet tujuan tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (source.type !== 'CREDIT_CARD' && source.balance < numAmount) {
      const err = new Error(`Saldo dompet ${source.name} tidak mencukupi untuk transfer ini`);
      err.statusCode = 400;
      throw err;
    }

    await walletRepository.updateBalance(sourceWalletId, -numAmount);
    await walletRepository.updateBalance(destinationWalletId, numAmount);

    const tx = await cashTransactionRepository.create({
      userId,
      accountId: sourceWalletId,
      destinationAccountId: destinationWalletId,
      type: 'TRANSFER',
      amount: numAmount,
      note: note || `Transfer dari ${source.name} ke ${dest.name}`,
      date
    });

    const updatedSource = await walletRepository.findById(sourceWalletId, userId);
    const updatedDest = await walletRepository.findById(destinationWalletId, userId);

    return { transaction: tx, sourceWallet: updatedSource, destinationWallet: updatedDest };
  }

  async importStatement(userId, { statements, transactions } = {}) {
    const fail = (message) => {
      const err = new Error(message);
      err.statusCode = 400;
      throw err;
    };
    if (!Array.isArray(statements) || !statements.length || !Array.isArray(transactions)) fail('Data statement tidak lengkap');
    if (statements.length > 50 || transactions.length > 3000) fail('Terlalu banyak data dalam satu impor');

    const wallets = new Map((await walletRepository.findByUserId(userId)).map(w => [w._id.toString(), w]));
    const categories = new Set((await categoryRepository.findByUserId(userId)).map(c => c._id.toString()));
    const validDate = (v) => {
      const d = new Date(v);
      if (!v || Number.isNaN(d.getTime())) fail('Tanggal statement tidak valid');
      return d;
    };

    const snapshots = statements.map(s => {
      const walletId = String(s?.walletId || '');
      if (!wallets.has(walletId)) fail('Akun statement tidak ditemukan');
      if (typeof s.closingBalance !== 'number' || !Number.isFinite(s.closingBalance)) fail('Saldo akhir statement tidak valid');
      return { walletId, balance: s.closingBalance, asOf: validDate(s.periodEnd) };
    });

    const items = transactions.map(t => {
      const accountId = String(t?.accountId || '');
      const destinationAccountId = t?.destinationAccountId ? String(t.destinationAccountId) : null;
      const categoryId = t?.categoryId ? String(t.categoryId) : null;
      if (!['INCOME', 'EXPENSE', 'TRANSFER'].includes(t?.type)) fail('Jenis transaksi tidak valid');
      if (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount <= 0) fail('Nominal transaksi tidak valid');
      if (!wallets.has(accountId)) fail('Akun transaksi tidak ditemukan');
      if (t.type === 'TRANSFER' && (!wallets.has(destinationAccountId) || destinationAccountId === accountId)) fail('Akun tujuan transfer tidak valid');
      if (categoryId && !categories.has(categoryId)) fail('Kategori tidak ditemukan');
      if (!Array.isArray(t.importRefs) || !t.importRefs.length) fail('Penanda impor tidak ada');
      return {
        accountId,
        destinationAccountId: t.type === 'TRANSFER' ? destinationAccountId : null,
        categoryId: t.type === 'TRANSFER' ? null : categoryId,
        type: t.type,
        amount: t.amount,
        note: String(t.note || '').slice(0, 300),
        date: validDate(t.date),
        importRefs: t.importRefs.slice(0, 2).map(ref => String(ref).slice(0, 500))
      };
    });

    // Aman diulang: baris yang penandanya sudah ada tidak disimpan lagi
    const seen = await cashTransactionRepository.findImportRefs(userId, items.flatMap(t => t.importRefs));
    const fresh = items.filter(t => {
      if (t.importRefs.some(ref => seen.has(ref))) return false;
      t.importRefs.forEach(ref => seen.add(ref));
      return true;
    });
    const inserted = await cashTransactionRepository.createImported(userId, fresh);

    // Statement lama tidak memundurkan patokan saldo yang lebih baru
    for (const s of snapshots) {
      const wallet = wallets.get(s.walletId);
      if (wallet.balanceAsOf && new Date(wallet.balanceAsOf) >= s.asOf) continue;
      await walletRepository.setBalanceSnapshot(s.walletId, s.balance, s.asOf);
      wallet.balanceAsOf = s.asOf;
    }

    const touched = new Set([...snapshots.map(s => s.walletId), ...fresh.flatMap(t => [t.accountId, t.destinationAccountId])]);
    await this.recalculateBalances(userId, touched);
    return { inserted, skipped: items.length - inserted };
  }

  // onlyIds: batasi ke akun tertentu yang punya patokan saldo (dipakai impor e-statement)
  async recalculateBalances(userId, onlyIds = null) {
    const wallets = await walletRepository.findByUserId(userId);
    const transactions = await cashTransactionRepository.findByUserId(userId, 100000);

    const walletMap = new Map();
    wallets.forEach(w => {
      walletMap.set(w._id.toString(), {
        wallet: w,
        netTransactions: 0
      });
    });

    // Wallet dengan snapshot saldo (balanceAsOf) hanya menghitung transaksi setelah snapshot
    const apply = (id, delta, txDate) => {
      const entry = walletMap.get(id);
      if (!entry) return;
      const asOf = entry.wallet.balanceAsOf;
      if (asOf && new Date(txDate) <= new Date(asOf)) return;
      entry.netTransactions += delta;
    };

    for (const tx of transactions) {
      const srcId = tx.accountId?.toString();
      const destId = tx.destinationAccountId?.toString();
      const amount = Number(tx.amount) || 0;
      const txDate = tx.date || tx.createdAt;

      if (tx.type === 'INCOME') {
        apply(srcId, amount, txDate);
      } else if (tx.type === 'EXPENSE') {
        apply(srcId, -amount, txDate);
      } else if (tx.type === 'TRANSFER') {
        apply(srcId, -amount, txDate);
        if (destId) apply(destId, amount, txDate);
      }
    }

    const updatedWallets = [];
    for (const { wallet, netTransactions } of walletMap.values()) {
      if (onlyIds && !(onlyIds.has(wallet._id.toString()) && wallet.balanceAsOf)) continue;
      let recalculatedBalance = 0;
      let recalculatedRemaining = 0;

      if (wallet.balanceAsOf && wallet.initialBalance !== undefined) {
        recalculatedBalance = Number(wallet.initialBalance) + netTransactions;
        recalculatedRemaining = recalculatedBalance;
      } else if (wallet.type === 'CREDIT_CARD') {
        const limit = Number(wallet.creditLimit) || 0;
        recalculatedBalance = limit + netTransactions;
        recalculatedRemaining = recalculatedBalance;
      } else {
        const baseBalance = wallet.initialBalance !== undefined ? Number(wallet.initialBalance) : Number(wallet.balance) - netTransactions;
        recalculatedBalance = baseBalance + netTransactions;
        recalculatedRemaining = recalculatedBalance;
      }

      const updated = await walletRepository.updateBalanceAndLimit(
        wallet._id,
        recalculatedBalance,
        recalculatedRemaining
      );
      if (updated) updatedWallets.push(updated);
    }

    return updatedWallets;
  }
}

module.exports = new WalletService();
