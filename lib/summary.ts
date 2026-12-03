import {
  BudgetConfig,
  BudgetPlan,
  Category,
  ChatSummaryContext,
  formatMonthLabel,
  InsightFlag,
  MonthlySummary,
  Transaction,
} from './types';

export function getAvailableMonths(transactions: Transaction[]): string[] {
  const months = new Set<string>();
  for (const tx of transactions) {
    if (tx.date && tx.date.length >= 7) {
      months.add(tx.date.slice(0, 7));
    }
  }
  return [...months].sort().reverse(); // Newest month first
}

export function computeMonthlySummary(
  transactions: Transaction[],
  monthKey: string
): MonthlySummary {
  const monthTxs = transactions.filter((t) => t.date.startsWith(monthKey));

  let income = 0;
  let spend = 0;
  let investments = 0;

  const catMap = new Map<Category, { amount: number; count: number }>();
  const dayMap = new Map<string, number>();
  const merchantMap = new Map<string, { category: Category; amount: number; count: number }>();

  for (const tx of monthTxs) {
    if (tx.type === 'credit') {
      income += tx.amount;
      continue;
    }

    if (tx.category === 'Investments') {
      investments += tx.amount;
    } else {
      spend += tx.amount;
    }

    const catEntry = catMap.get(tx.category) ?? { amount: 0, count: 0 };
    catEntry.amount += tx.amount;
    catEntry.count += 1;
    catMap.set(tx.category, catEntry);

    if (tx.category !== 'Investments') {
      dayMap.set(tx.date, (dayMap.get(tx.date) ?? 0) + tx.amount);
    }

    const mKey = tx.cleanMerchant;
    const mEntry = merchantMap.get(mKey) ?? { category: tx.category, amount: 0, count: 0 };
    mEntry.amount += tx.amount;
    mEntry.count += 1;
    merchantMap.set(mKey, mEntry);
  }

  const totalOutflow = spend + investments;
  const categoryTotals = [...catMap.entries()]
    .map(([category, info]) => ({
      category,
      amount: Math.round(info.amount),
      count: info.count,
      share: totalOutflow > 0 ? info.amount / totalOutflow : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Build full daily series for the selected month
  const [yearStr, mStr] = monthKey.split('-');
  const year = Number(yearStr) || 2026;
  const month = Number(mStr) || 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dailySpend: { date: string; day: number; amount: number }[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${yearStr}-${mStr}-${String(d).padStart(2, '0')}`;
    dailySpend.push({
      date,
      day: d,
      amount: Math.round(dayMap.get(date) ?? 0),
    });
  }

  const topMerchants = [...merchantMap.entries()]
    .map(([merchant, info]) => ({
      merchant,
      category: info.category,
      amount: Math.round(info.amount),
      count: info.count,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  const netSavings = Math.round(income - spend);
  const savingsRate = income > 0 ? (netSavings / income) * 100 : 0;

  return {
    monthKey,
    label: formatMonthLabel(monthKey),
    income: Math.round(income),
    spend: Math.round(spend),
    investments: Math.round(investments),
    netSavings,
    savingsRate,
    transactionCount: monthTxs.length,
    categoryTotals,
    dailySpend,
    topMerchants,
  };
}

/**
 * Builds the privacy-safe computed summary payload passed to Gemini Chat.
 * Strictly aggregated metrics — NEVER sends raw narrations, account numbers, or raw rows.
 */
export function buildChatSummaryContext(
  transactions: Transaction[],
  selectedMonth: string,
  budgetConfig: BudgetConfig,
  budgetPlan: BudgetPlan,
  activeFlags: InsightFlag[]
): ChatSummaryContext {
  const monthsAvailable = getAvailableMonths(transactions);
  const monthlyStats = monthsAvailable.map((m) => {
    const summary = computeMonthlySummary(transactions, m);
    const byCategory: Record<string, { totalInr: number; count: number }> = {};
    for (const c of summary.categoryTotals) {
      byCategory[c.category] = { totalInr: c.amount, count: c.count };
    }
    return {
      month: m,
      incomeInr: summary.income,
      spendInr: summary.spend,
      investmentsInr: summary.investments,
      savingsInr: summary.netSavings,
      byCategory,
      topMerchants: summary.topMerchants.slice(0, 5).map((tm) => ({
        merchant: tm.merchant,
        totalInr: tm.amount,
        count: tm.count,
      })),
    };
  });

  return {
    selectedMonth,
    monthsAvailable,
    monthlyStats,
    budgetConfig,
    projectedMonthlySavingsInr: budgetPlan.projectedMonthlySavings,
    monthsToGoalProjected: budgetPlan.monthsToGoalProjected,
    activeFlagsSummary: activeFlags.slice(0, 8).map((f) => ({
      kind: f.kind,
      title: f.title,
      impactInr: f.impactInr,
      reason: f.reason,
    })),
  };
}
