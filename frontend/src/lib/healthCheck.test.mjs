// Jalankan: node --test src/lib/healthCheck.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { computeHealth, monthlyAverages, STATUS } from "./healthCheck.mjs";

const now = new Date("2026-12-04T00:00:00Z");
const daysAgo = (d) => new Date(now.getTime() - d * 86400000).toISOString();

test("monthlyAverages ignores transfers and old transactions", () => {
  const avg = monthlyAverages([
    { type: "INCOME", amount: 9_000_000, date: daysAgo(10) },
    { type: "EXPENSE", amount: 3_000_000, date: daysAgo(40) },
    { type: "TRANSFER", amount: 5_000_000, date: daysAgo(5) },
    { type: "EXPENSE", amount: 999_000_000, date: daysAgo(200) }
  ], 3, now);
  assert.equal(avg.income, 3_000_000);
  assert.equal(avg.expense, 1_000_000);
});

test("ratios and overall status", () => {
  const h = computeHealth(
    { totalWalletsBalance: 26_585_502, totalAssetsValue: 53_083_517, totalCreditCardDebt: 10_147_950, wallets: [{ type: "CREDIT_CARD", creditLimit: 15_000_000 }] },
    [{ type: "EXPENSE", amount: 9_000_000, date: daysAgo(20) }, { type: "INCOME", amount: 30_000_000, date: daysAgo(20) }],
    now
  );
  const by = Object.fromEntries(h.items.map((i) => [i.key, i]));
  assert.equal(by.liquidity.display, "8.9 bulan");          // 26.59jt / 3jt
  assert.equal(by.liquidity.status, STATUS.GOOD);
  assert.equal(by.savings.status, STATUS.GOOD);              // 70%
  assert.equal(by.debt.status, STATUS.GOOD);                 // ~12.7%
  assert.equal(by.invest.status, STATUS.GOOD);               // ~76%
  assert.equal(by.cc.status, STATUS.BAD);                    // ~68%
  assert.equal(h.overall, STATUS.BAD);
});

test("no recent transactions => N/A, not a crash", () => {
  const h = computeHealth({ totalWalletsBalance: 1, totalAssetsValue: 0, totalCreditCardDebt: 0, wallets: [] }, [], now);
  assert.equal(h.items.find((i) => i.key === "liquidity").status, STATUS.NA);
  assert.equal(h.items.find((i) => i.key === "debt").status, STATUS.GOOD); // utang 0%
  assert.equal(h.overall, STATUS.BAD); // investasi 0% dari net worth
});
