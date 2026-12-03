export const CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Rent',
  'Subscriptions',
  'Entertainment',
  'Health',
  'Education',
  'Investments',
  'Transfers',
  'Cash',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export type TransactionType = 'debit' | 'credit';

export type CategorySource = 'rule' | 'ai' | 'user' | 'uncategorised';

export interface Transaction {
  id: string;
  date: string; // ISO YYYY-MM-DD
  narration: string;
  cleanMerchant: string;
  amount: number; // Always positive INR
  type: TransactionType;
  balance?: number;
  category: Category;
  categorySource: CategorySource;
  categoryReason?: string;
}

export interface CustomRule {
  id: string;
  pattern: string; // Uppercase normalised keyword / merchant text
  category: Category;
  createdAt: string;
}

export interface BadRow {
  rowNumber: number;
  raw: string;
  reason: string;
}

export interface ColumnMapping {
  dateCol: number;
  narrationCol: number;
  mode: 'split' | 'single';
  withdrawalCol?: number;
  depositCol?: number;
  amountCol?: number;
  typeCol?: number;
  balanceCol?: number;
  headerRowIndex?: number;
}

export interface ParsedCsvPreview {
  headers: string[];
  sampleRows: string[][];
  totalRows: number;
  autoDetected: boolean;
  suggestedMapping: ColumnMapping;
  headerRowIndex: number;
  detectedBank?: string;
}

export interface ParseResult {
  transactions: Transaction[];
  badRows: BadRow[];
  totalDataRows: number;
}

export type InsightKind = 'unusual' | 'unnecessary';

export type InsightSubtype =
  | 'category_outlier'
  | 'possible_duplicate'
  | 'new_large_merchant'
  | 'recurring_subscription'
  | 'high_freq_small_spend'
  | 'small_spends_total';

export type FlagStatus = 'active' | 'dismissed' | 'expected';

export interface InsightFlag {
  id: string;
  kind: InsightKind;
  subtype: InsightSubtype;
  title: string;
  merchant?: string;
  category?: Category;
  monthKey: string; // YYYY-MM or 'all'
  reason: string;
  formula: string;
  impactInr: number;
  transactionIds: string[];
}

export type GoalType = 'emergency' | 'gadget' | 'trip';

export interface BudgetConfig {
  monthlyIncome: number;
  goalType: GoalType;
  goalName: string;
  goalAmount: number;
  currentSaved: number;
}

export type BucketType = 'Needs' | 'Wants' | 'Savings';

export interface CategoryBudgetRow {
  category: Category;
  bucket: BucketType;
  actualInr: number;
  recommendedInr: number;
  deltaInr: number; // actual - recommended (>0 means over target)
}

export interface SavingsRecommendation {
  id: string;
  title: string;
  category: Category;
  monthlyImpactInr: number;
  formula: string;
  rationale: string;
}

export interface BudgetPlan {
  monthlyIncome: number;
  baselineBuckets: {
    needs: number;
    wants: number;
    savings: number;
  };
  actualBuckets: {
    needs: number;
    wants: number;
    savings: number;
  };
  categoryRows: CategoryBudgetRow[];
  currentMonthlySavings: number;
  projectedMonthlySavings: number;
  remainingGoalInr: number;
  monthsToGoalCurrent: number | null;
  monthsToGoalProjected: number | null;
  recommendations: SavingsRecommendation[];
}

export interface MonthlySummary {
  monthKey: string; // YYYY-MM
  label: string;
  income: number;
  spend: number;
  investments: number;
  netSavings: number;
  savingsRate: number;
  transactionCount: number;
  categoryTotals: { category: Category; amount: number; count: number; share: number }[];
  dailySpend: { date: string; day: number; amount: number }[];
  topMerchants: { merchant: string; category: Category; amount: number; count: number }[];
}

export interface ChatSummaryContext {
  selectedMonth: string;
  monthsAvailable: string[];
  monthlyStats: {
    month: string;
    incomeInr: number;
    spendInr: number;
    investmentsInr: number;
    savingsInr: number;
    byCategory: Record<string, { totalInr: number; count: number }>;
    topMerchants: { merchant: string; totalInr: number; count: number }[];
  }[];
  budgetConfig: BudgetConfig;
  projectedMonthlySavingsInr: number;
  monthsToGoalProjected: number | null;
  activeFlagsSummary: {
    kind: InsightKind;
    title: string;
    impactInr: number;
    reason: string;
  }[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export const CATEGORY_COLORS: Record<Category, string> = {
  'Food & Dining': '#0F766E',
  Groceries: '#15803D',
  Transport: '#0369A1',
  Shopping: '#7C3AED',
  'Bills & Utilities': '#B45309',
  Rent: '#334155',
  Subscriptions: '#BE123C',
  Entertainment: '#C2410C',
  Health: '#0D9488',
  Education: '#4338CA',
  Investments: '#047857',
  Transfers: '#64748B',
  Cash: '#52525B',
  Other: '#94A3B8',
};

export const CATEGORY_BUCKET: Record<Category, BucketType> = {
  Rent: 'Needs',
  Groceries: 'Needs',
  'Bills & Utilities': 'Needs',
  Transport: 'Needs',
  Health: 'Needs',
  Education: 'Needs',
  'Food & Dining': 'Wants',
  Shopping: 'Wants',
  Subscriptions: 'Wants',
  Entertainment: 'Wants',
  Cash: 'Wants',
  Transfers: 'Wants',
  Other: 'Wants',
  Investments: 'Savings',
};

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: showDecimals ? 2 : 0,
  }).format(abs);
  return `${sign}₹${formatted}`;
}

export function formatINRCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  }
  return formatINR(amount);
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
