import { Category, formatINR, InsightFlag, Transaction } from './types';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function dayDiff(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  return Math.abs(a - b) / (1000 * 60 * 60 * 24);
}

/**
 * Deterministic, 100% explainable insights engine.
 * Zero LLM math — every flag embeds its exact formula and figures.
 */
export function generateInsights(transactions: Transaction[]): InsightFlag[] {
  const debits = transactions.filter((t) => t.type === 'debit' && t.amount > 0);
  if (debits.length === 0) return [];

  const flags: InsightFlag[] = [];

  // 1. UNUSUAL: Possible duplicate charges (same normalised merchant + exact same amount within 24h)
  const byMerchantAmount = new Map<string, Transaction[]>();
  for (const tx of debits) {
    // Ignore ATM cash withdrawals or peer transfers where repeated round amounts are normal
    if (tx.category === 'Cash' || tx.category === 'Transfers') continue;
    const key = `${tx.cleanMerchant.toUpperCase()}|${tx.amount.toFixed(2)}`;
    const list = byMerchantAmount.get(key) ?? [];
    list.push(tx);
    byMerchantAmount.set(key, list);
  }

  for (const [, group] of byMerchantAmount) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const diff = dayDiff(prev.date, curr.date);
      if (diff <= 1) {
        const monthKey = curr.date.slice(0, 7);
        flags.push({
          id: `dup_${curr.cleanMerchant.toLowerCase().replace(/\s+/g, '_')}_${curr.date}_${Math.round(curr.amount)}`,
          kind: 'unusual',
          subtype: 'possible_duplicate',
          title: `Possible duplicate charge at ${curr.cleanMerchant}`,
          merchant: curr.cleanMerchant,
          category: curr.category,
          monthKey,
          reason: `You were charged ${formatINR(curr.amount)} twice at ${curr.cleanMerchant} within ${diff === 0 ? 'the same day' : '24 hours'} (${prev.date} and ${curr.date}).`,
          formula: `2 charges × ${formatINR(curr.amount)} within ${diff === 0 ? '0 days' : '1 day'} → potential ${formatINR(curr.amount)} extra`,
          impactInr: curr.amount,
          transactionIds: [prev.id, curr.id],
        });
      }
    }
  }

  // 2. UNUSUAL: Category outliers via IQR & Z-score (far above category norm)
  const byCategory = new Map<Category, Transaction[]>();
  for (const tx of debits) {
    if (tx.category === 'Rent' || tx.category === 'Investments' || tx.category === 'Transfers') {
      continue;
    }
    const list = byCategory.get(tx.category) ?? [];
    list.push(tx);
    byCategory.set(tx.category, list);
  }

  for (const [category, list] of byCategory) {
    if (list.length < 5) continue;
    const amounts = list.map((t) => t.amount).sort((a, b) => a - b);
    const q1 = percentile(amounts, 0.25);
    const median = percentile(amounts, 0.5);
    const q3 = percentile(amounts, 0.75);
    const iqr = Math.max(q3 - q1, median * 0.25);
    const upperFence = q3 + 1.5 * iqr;

    const mean = amounts.reduce((s, v) => s + v, 0) / amounts.length;
    const variance = amounts.reduce((s, v) => s + (v - mean) ** 2, 0) / amounts.length;
    const stdDev = Math.sqrt(variance);

    for (const tx of list) {
      const zScore = stdDev > 0 ? (tx.amount - mean) / stdDev : 0;
      if (tx.amount > upperFence && zScore >= 2.2 && tx.amount >= 2000) {
        const multiple = median > 0 ? tx.amount / median : 0;
        const monthKey = tx.date.slice(0, 7);
        flags.push({
          id: `outlier_${tx.id}`,
          kind: 'unusual',
          subtype: 'category_outlier',
          title: `Unusually large ${category} spend (${tx.cleanMerchant})`,
          merchant: tx.cleanMerchant,
          category,
          monthKey,
          reason: `${formatINR(tx.amount)} at ${tx.cleanMerchant} on ${tx.date} is ${multiple.toFixed(1)}× your median ${category} transaction (${formatINR(median)}).`,
          formula: `Amount ${formatINR(tx.amount)} > IQR fence ${formatINR(upperFence)} (Q3 ${formatINR(q3)} + 1.5×IQR ${formatINR(iqr)}; z = ${zScore.toFixed(1)})`,
          impactInr: Math.max(0, Math.round(tx.amount - median)),
          transactionIds: [tx.id],
        });
      }
    }
  }

  // 3. UNUSUAL: Large spend at a brand-new / one-off merchant
  const allDebitAmounts = debits.map((t) => t.amount).sort((a, b) => a - b);
  const overallMedian = percentile(allDebitAmounts, 0.5);
  const merchantCounts = new Map<string, Transaction[]>();
  for (const tx of debits) {
    const key = tx.cleanMerchant.toUpperCase();
    const list = merchantCounts.get(key) ?? [];
    list.push(tx);
    merchantCounts.set(key, list);
  }

  const flaggedOutlierIds = new Set(flags.flatMap((f) => f.transactionIds));
  const newMerchantThreshold = Math.max(2500, Math.round(overallMedian * 5));

  for (const [, list] of merchantCounts) {
    if (list.length !== 1) continue;
    const tx = list[0];
    if (
      tx.category === 'Rent' ||
      tx.category === 'Investments' ||
      tx.category === 'Transfers' ||
      flaggedOutlierIds.has(tx.id)
    ) {
      continue;
    }
    if (tx.amount >= newMerchantThreshold) {
      const monthKey = tx.date.slice(0, 7);
      flags.push({
        id: `new_merchant_${tx.id}`,
        kind: 'unusual',
        subtype: 'new_large_merchant',
        title: `Large first-time spend at ${tx.cleanMerchant}`,
        merchant: tx.cleanMerchant,
        category: tx.category,
        monthKey,
        reason: `First appearance of "${tx.cleanMerchant}" with ${formatINR(tx.amount)} on ${tx.date} — well above your typical transaction median of ${formatINR(overallMedian)}.`,
        formula: `1st visit × ${formatINR(tx.amount)} ≥ threshold ${formatINR(newMerchantThreshold)} (5× median ${formatINR(overallMedian)})`,
        impactInr: tx.amount,
        transactionIds: [tx.id],
      });
    }
  }

  // 4. UNNECESSARY: Recurring subscriptions (Subscriptions category or exact recurring charge across >=2 months)
  const nonSubscriptionCategories = new Set<Category>([
    'Rent',
    'Investments',
    'Bills & Utilities',
    'Transfers',
    'Groceries',
    'Transport',
    'Cash',
    'Health',
    'Food & Dining',
    'Shopping',
    'Entertainment',
  ]);

  for (const [, list] of merchantCounts) {
    const first = list[0];
    if (nonSubscriptionCategories.has(first.category)) {
      continue;
    }
    const distinctMonths = new Set(list.map((t) => t.date.slice(0, 7)));
    if (distinctMonths.size < 2 && first.category !== 'Subscriptions') continue;

    // Check amount consistency (within 5% of median) for recurring subscriptions
    const amts = list.map((t) => t.amount).sort((a, b) => a - b);
    const medAmt = percentile(amts, 0.5);
    const consistent = list.every((t) => Math.abs(t.amount - medAmt) <= medAmt * 0.05);
    const isSubCategory = first.category === 'Subscriptions';

    if ((consistent && list.length >= 2 && list.length <= distinctMonths.size + 1) || isSubCategory) {
      const monthlyCost = Math.round(medAmt);
      const annualCost = monthlyCost * 12;
      const latestMonth = [...distinctMonths].sort().pop() ?? 'all';
      flags.push({
        id: `sub_${first.cleanMerchant.toLowerCase().replace(/\s+/g, '_')}`,
        kind: 'unnecessary',
        subtype: 'recurring_subscription',
        title: `Recurring subscription: ${first.cleanMerchant}`,
        merchant: first.cleanMerchant,
        category: first.category,
        monthKey: latestMonth,
        reason: `Charged ${formatINR(monthlyCost)}/month across ${distinctMonths.size} month${distinctMonths.size > 1 ? 's' : ''}. Review if you actively use it.`,
        formula: `${formatINR(monthlyCost)}/mo × 12 months = ${formatINR(annualCost)}/year (${list.length} charges found)`,
        impactInr: monthlyCost,
        transactionIds: list.map((t) => t.id),
      });
    }
  }

  // 5. UNNECESSARY: High-frequency Food & Dining orders (> 12 orders/month, i.e. > 3/week)
  const months = [...new Set(debits.map((t) => t.date.slice(0, 7)))].sort();
  for (const monthKey of months) {
    const monthDebits = debits.filter((t) => t.date.slice(0, 7) === monthKey);

    const foodOrders = monthDebits.filter((t) => t.category === 'Food & Dining');
    if (foodOrders.length >= 12) {
      const total = foodOrders.reduce((s, t) => s + t.amount, 0);
      const avg = total / foodOrders.length;
      const perWeek = foodOrders.length / 4.3;
      flags.push({
        id: `freq_food_${monthKey}`,
        kind: 'unnecessary',
        subtype: 'high_freq_small_spend',
        title: `Frequent food & cafe orders (${foodOrders.length}× in ${monthKey})`,
        category: 'Food & Dining',
        monthKey,
        reason: `You placed ${foodOrders.length} Food & Dining orders (~${perWeek.toFixed(1)}/week), totalling ${formatINR(total)}.`,
        formula: `${foodOrders.length} orders × avg ${formatINR(avg)} = ${formatINR(total)} (threshold: >3/week)`,
        impactInr: Math.round(total),
        transactionIds: foodOrders.map((t) => t.id),
      });
    }

    // 6. UNNECESSARY: "Small spends add up" (transactions <= ₹300)
    const smallSpends = monthDebits.filter(
      (t) =>
        t.amount <= 300 &&
        t.category !== 'Investments' &&
        t.category !== 'Bills & Utilities' &&
        t.category !== 'Rent'
    );
    const smallTotal = smallSpends.reduce((s, t) => s + t.amount, 0);
    if (smallSpends.length >= 12 && smallTotal >= 1800) {
      const avgSmall = smallTotal / smallSpends.length;
      flags.push({
        id: `small_spends_${monthKey}`,
        kind: 'unnecessary',
        subtype: 'small_spends_total',
        title: `Small spends under ₹300 added up to ${formatINR(smallTotal)}`,
        monthKey,
        reason: `${smallSpends.length} quick UPI spends under ₹300 quietly summed to ${formatINR(smallTotal)} in ${monthKey}.`,
        formula: `${smallSpends.length} spends ≤ ₹300 × avg ${formatINR(avgSmall)} = ${formatINR(smallTotal)}`,
        impactInr: Math.round(smallTotal),
        transactionIds: smallSpends.map((t) => t.id),
      });
    }
  }

  // Sort: unusual first, then highest INR impact
  flags.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'unusual' ? -1 : 1;
    return b.impactInr - a.impactInr;
  });

  return flags;
}
