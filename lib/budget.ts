import {
  BudgetConfig,
  BudgetPlan,
  CATEGORIES,
  Category,
  CATEGORY_BUCKET,
  CategoryBudgetRow,
  formatINR,
  SavingsRecommendation,
  Transaction,
} from './types';

export const DEFAULT_BUDGET_CONFIG: BudgetConfig = {
  monthlyIncome: 38000,
  goalType: 'emergency',
  goalName: '6-Month Emergency Fund',
  goalAmount: 150000,
  currentSaved: 25000,
};

export const GOAL_PRESETS: Record<
  BudgetConfig['goalType'],
  { label: string; defaultName: string; defaultAmount: number }
> = {
  emergency: {
    label: 'Emergency Fund',
    defaultName: '6-Month Emergency Fund',
    defaultAmount: 150000,
  },
  gadget: {
    label: 'Gadget / Laptop',
    defaultName: 'Work Laptop Upgrade',
    defaultAmount: 65000,
  },
  trip: {
    label: 'Trip / Travel',
    defaultName: 'Goa & Hampi Trip Fund',
    defaultAmount: 35000,
  },
};

/**
 * Computes a deterministic 50/30/20 budget adjusted to the user's actual monthly spending,
 * plus 3–5 ranked savings recommendations with explicit INR math.
 */
export function computeBudgetPlan(
  transactions: Transaction[],
  config: BudgetConfig,
  monthKey?: string
): BudgetPlan {
  const income = Math.max(1000, Math.round(config.monthlyIncome));
  const baselineBuckets = {
    needs: Math.round(income * 0.5),
    wants: Math.round(income * 0.3),
    savings: Math.round(income * 0.2),
  };

  // Scope to selected month or average across available months
  const debitsAll = transactions.filter((t) => t.type === 'debit');
  const availableMonths = [...new Set(debitsAll.map((t) => t.date.slice(0, 7)))].sort();
  const activeMonth = monthKey && availableMonths.includes(monthKey) ? monthKey : availableMonths[availableMonths.length - 1];

  const scopedDebits = activeMonth
    ? debitsAll.filter((t) => t.date.slice(0, 7) === activeMonth)
    : [];

  // Aggregate actual spend per category for the active month
  const actualByCategory = new Map<Category, { total: number; count: number }>();
  for (const cat of CATEGORIES) {
    actualByCategory.set(cat, { total: 0, count: 0 });
  }
  for (const tx of scopedDebits) {
    const entry = actualByCategory.get(tx.category) ?? { total: 0, count: 0 };
    entry.total += tx.amount;
    entry.count += 1;
    actualByCategory.set(tx.category, entry);
  }

  let actualNeeds = 0;
  let actualWants = 0;
  let actualInvestments = 0;

  for (const cat of CATEGORIES) {
    const total = actualByCategory.get(cat)?.total ?? 0;
    const bucket = CATEGORY_BUCKET[cat];
    if (bucket === 'Needs') actualNeeds += total;
    else if (bucket === 'Wants') actualWants += total;
    else actualInvestments += total;
  }

  const totalConsumptionSpend = actualNeeds + actualWants;
  const unspentCash = Math.max(0, income - totalConsumptionSpend - actualInvestments);
  const currentMonthlySavings = Math.round(income - totalConsumptionSpend);

  // Allocate recommended per-category targets proportionally within the 50% Needs / 30% Wants caps
  const defaultNeedsWeights: Partial<Record<Category, number>> = {
    Rent: 0.48,
    Groceries: 0.2,
    'Bills & Utilities': 0.14,
    Transport: 0.1,
    Health: 0.05,
    Education: 0.03,
  };
  const defaultWantsWeights: Partial<Record<Category, number>> = {
    'Food & Dining': 0.32,
    Shopping: 0.26,
    Subscriptions: 0.1,
    Entertainment: 0.12,
    Cash: 0.08,
    Transfers: 0.06,
    Other: 0.06,
  };

  const categoryRows: CategoryBudgetRow[] = [];

  for (const cat of CATEGORIES) {
    const actualInr = Math.round(actualByCategory.get(cat)?.total ?? 0);
    const bucket = CATEGORY_BUCKET[cat];
    let recommendedInr = 0;

    if (bucket === 'Savings') {
      recommendedInr = baselineBuckets.savings;
    } else if (bucket === 'Needs') {
      if (actualNeeds > 0 && actualInr > 0) {
        // Blend actual share with baseline needs cap (protecting fixed rent when reasonable)
        const scale = actualNeeds > baselineBuckets.needs ? baselineBuckets.needs / actualNeeds : 1;
        recommendedInr = Math.round(actualInr * scale);
      } else {
        recommendedInr = Math.round(baselineBuckets.needs * (defaultNeedsWeights[cat] ?? 0));
      }
    } else {
      if (actualWants > 0 && actualInr > 0) {
        const targetWantsCap = Math.min(baselineBuckets.wants, Math.max(actualWants * 0.78, baselineBuckets.wants * 0.75));
        const scale = actualWants > targetWantsCap ? targetWantsCap / actualWants : 0.9;
        recommendedInr = Math.round(actualInr * scale);
      } else {
        recommendedInr = Math.round(baselineBuckets.wants * (defaultWantsWeights[cat] ?? 0));
      }
    }

    if (actualInr > 0 || recommendedInr > 0) {
      categoryRows.push({
        category: cat,
        bucket,
        actualInr,
        recommendedInr,
        deltaInr: actualInr - recommendedInr,
      });
    }
  }

  // Sort rows: Wants/Needs over-budget first, then by actual spend
  categoryRows.sort((a, b) => {
    if (a.category === 'Investments') return 1;
    if (b.category === 'Investments') return -1;
    return b.actualInr - a.actualInr;
  });

  // Generate 3–5 ranked savings recommendations with explicit, verifiable INR calculations
  const recommendations: SavingsRecommendation[] = [];

  // Rec 1: Food & Dining order reduction
  const food = actualByCategory.get('Food & Dining') ?? { total: 0, count: 0 };
  if (food.count >= 6 && food.total >= 1500) {
    const avgOrder = Math.round(food.total / food.count);
    const targetOrders = Math.max(4, Math.round(food.count * 0.55));
    const ordersCut = Math.max(1, food.count - targetOrders);
    const impact = ordersCut * avgOrder;
    recommendations.push({
      id: 'rec_food_orders',
      title: `Cut food delivery & cafe orders from ${food.count} to ${targetOrders} per month`,
      category: 'Food & Dining',
      monthlyImpactInr: impact,
      formula: `${ordersCut} fewer orders × avg ${formatINR(avgOrder)} = ${formatINR(impact)}/mo`,
      rationale: 'Cooking or using office tiffin on 2 extra weekdays cuts convenience fees and markups.',
    });
  }

  // Rec 2: Subscriptions trim
  const subs = actualByCategory.get('Subscriptions') ?? { total: 0, count: 0 };
  if (subs.total >= 300) {
    const subsTx = scopedDebits
      .filter((t) => t.category === 'Subscriptions')
      .sort((a, b) => b.amount - a.amount);
    const trimCount = subsTx.length >= 3 ? 2 : 1;
    const trimSum = Math.round(subsTx.slice(0, trimCount).reduce((s, t) => s + t.amount, 0));
    const impact = trimSum > 0 ? trimSum : Math.round(subs.total * 0.4);
    const names = subsTx.slice(0, trimCount).map((t) => t.cleanMerchant).join(' + ');
    recommendations.push({
      id: 'rec_subscriptions',
      title: `Pause ${trimCount} underused subscription${trimCount > 1 ? 's' : ''}${names ? ` (${names})` : ''}`,
      category: 'Subscriptions',
      monthlyImpactInr: impact,
      formula: `${trimCount} paused plan${trimCount > 1 ? 's' : ''} = ${formatINR(impact)}/mo (${formatINR(impact * 12)}/year)`,
      rationale: 'Rotating OTT or fitness memberships instead of keeping all active saves recurring auto-debits.',
    });
  }

  // Rec 3: Shopping cap (24-hour rule)
  const shopping = actualByCategory.get('Shopping') ?? { total: 0, count: 0 };
  if (shopping.total >= 1500) {
    // Exclude a massive one-off outlier above 8000 if there are other orders, else trim 30%
    const normalShopping = scopedDebits.filter((t) => t.category === 'Shopping' && t.amount < 8000);
    const baseTotal = normalShopping.length > 0
      ? normalShopping.reduce((s, t) => s + t.amount, 0)
      : shopping.total;
    const targetCap = Math.round(baseTotal * 0.65);
    const impact = Math.max(400, Math.round(baseTotal - targetCap));
    recommendations.push({
      id: 'rec_shopping_cap',
      title: `Cap monthly discretionary shopping at ${formatINR(targetCap)}`,
      category: 'Shopping',
      monthlyImpactInr: impact,
      formula: `Regular shopping ${formatINR(baseTotal)} − cap ${formatINR(targetCap)} (35% trim) = ${formatINR(impact)}/mo`,
      rationale: 'Waiting 48 hours before checkout on Amazon, Flipkart, or Myntra curbs impulse buys.',
    });
  }

  // Rec 4: Transport / Ride-hailing shift
  const transport = actualByCategory.get('Transport') ?? { total: 0, count: 0 };
  if (transport.count >= 5 && transport.total >= 1200) {
    const avgRide = Math.round(transport.total / transport.count);
    const shifted = Math.max(2, Math.round(transport.count * 0.35));
    const metroFare = 45;
    const perRideSaving = Math.max(30, avgRide - metroFare);
    const impact = shifted * perRideSaving;
    recommendations.push({
      id: 'rec_commute_shift',
      title: `Shift ${shifted} cab/auto rides per month to Metro or bus`,
      category: 'Transport',
      monthlyImpactInr: impact,
      formula: `${shifted} rides × (${formatINR(avgRide)} avg cab − ₹45 transit) = ${formatINR(impact)}/mo`,
      rationale: 'Using Metro or office shuttle on peak surge-pricing days trims commute costs steadily.',
    });
  }

  // Rec 5: Entertainment & Cash / Small UPI buffer
  const ent = actualByCategory.get('Entertainment') ?? { total: 0, count: 0 };
  if (ent.total >= 600) {
    const impact = Math.round(ent.total * 0.4);
    recommendations.push({
      id: 'rec_entertainment',
      title: `Trim weekend outings & movie spends by 40%`,
      category: 'Entertainment',
      monthlyImpactInr: impact,
      formula: `40% × ${formatINR(ent.total)} monthly entertainment = ${formatINR(impact)}/mo`,
      rationale: 'Setting a fixed weekend outing envelope avoids overshooting on ticket + snack combos.',
    });
  }

  // Rec 6 (fallback if fewer than 3 recommendations): Automate SIP / Savings on salary day
  if (recommendations.length < 3) {
    const gapTo20Pct = Math.max(1000, baselineBuckets.savings - Math.max(0, currentMonthlySavings));
    recommendations.push({
      id: 'rec_auto_sip',
      title: `Automate a ${formatINR(gapTo20Pct)} payday transfer towards ${config.goalName}`,
      category: 'Investments',
      monthlyImpactInr: gapTo20Pct,
      formula: `20% target (${formatINR(baselineBuckets.savings)}) − current gap = ${formatINR(gapTo20Pct)}/mo`,
      rationale: 'Moving savings out on salary day before discretionary UPI spending prevents end-of-month squeeze.',
    });
  }

  recommendations.sort((a, b) => b.monthlyImpactInr - a.monthlyImpactInr);
  const topRecommendations = recommendations.slice(0, 5);

  // Projected savings = current savings + conservative 70% adoption of top 3 recommendations (capped reasonably)
  const potentialSavingsFromRecs = topRecommendations
    .slice(0, 3)
    .reduce((s, r) => s + r.monthlyImpactInr, 0);
  const projectedMonthlySavings = Math.min(
    Math.round(income * 0.65),
    Math.max(currentMonthlySavings, 0) + potentialSavingsFromRecs
  );

  const remainingGoalInr = Math.max(0, Math.round(config.goalAmount - config.currentSaved));
  const monthsToGoalCurrent =
    remainingGoalInr === 0
      ? 0
      : currentMonthlySavings > 0
        ? Math.ceil(remainingGoalInr / currentMonthlySavings)
        : null;
  const monthsToGoalProjected =
    remainingGoalInr === 0
      ? 0
      : projectedMonthlySavings > 0
        ? Math.ceil(remainingGoalInr / projectedMonthlySavings)
        : null;

  return {
    monthlyIncome: income,
    baselineBuckets,
    actualBuckets: {
      needs: Math.round(actualNeeds),
      wants: Math.round(actualWants),
      savings: Math.round(actualInvestments + unspentCash),
    },
    categoryRows,
    currentMonthlySavings,
    projectedMonthlySavings,
    remainingGoalInr,
    monthsToGoalCurrent,
    monthsToGoalProjected,
    recommendations: topRecommendations,
  };
}
