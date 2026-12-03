'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  PiggyBank,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import {
  BudgetPlan,
  Category,
  CATEGORY_COLORS,
  formatINR,
  formatMonthLabel,
  InsightFlag,
  MonthlySummary,
} from '@/lib/types';
import { CategoryDonutChart, DailySpendTrendChart } from './Charts';
import { FeatureBadge } from './FeatureBadge';

interface DashboardViewProps {
  months: string[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  summary: MonthlySummary;
  activeFlags: InsightFlag[];
  budgetPlan: BudgetPlan;
  isSimulatedData: boolean;
  unmatchedCount: number;
  onNavigateTab: (tab: 'transactions' | 'insights' | 'budget' | 'learn') => void;
  onFilterByCategory: (category: Category) => void;
}

export function DashboardView({
  months,
  selectedMonth,
  onSelectMonth,
  summary,
  activeFlags,
  budgetPlan,
  isSimulatedData,
  unmatchedCount,
  onNavigateTab,
  onFilterByCategory,
}: DashboardViewProps) {
  const monthFlags = activeFlags.filter(
    (f) => f.monthKey === selectedMonth || f.monthKey === 'all'
  );
  const topBudgetRows = budgetPlan.categoryRows
    .filter((r) => r.category !== 'Investments' && (r.actualInr > 0 || r.recommendedInr > 0))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header row with Month Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {summary.label} Overview
            </h1>
            <FeatureBadge kind={isSimulatedData ? 'Simulated' : 'Rule-based'} />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            {summary.transactionCount} transactions analysed locally in INR · SIPs counted under savings
          </p>
        </div>

        {/* Month Selector segmented control */}
        <div
          role="group"
          aria-label="Select statement month"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl overflow-x-auto max-w-full"
        >
          {months.map((m) => {
            const active = m === selectedMonth;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onSelectMonth(m)}
                aria-pressed={active}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {formatMonthLabel(m)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Prompt if unknown merchants are awaiting Layer 2 Gemini classification */}
      {unmatchedCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-teal-50/70 border border-teal-200">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-teal-950">
                {unmatchedCount} merchant{unmatchedCount > 1 ? 's' : ''} did not match Layer 1 rules
              </span>
              <FeatureBadge kind="Live AI (Gemini)" />
            </div>
            <p className="text-xs text-teal-900/80">
              Classify unknown narrations with Gemini — only merchant names are sent, never amounts or dates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('transactions')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Review & Classify</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary KPI Strip: Income, Spend, Net Savings */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Income</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900">
            {formatINR(summary.income)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Salary & credits received in {summary.label}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Spend</span>
            <TrendingDown className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900">
            {formatINR(summary.spend)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Excludes {formatINR(summary.investments)} invested via SIPs
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Net Savings + SIPs</span>
            <PiggyBank className="w-4 h-4 text-teal-700" />
          </div>
          <div
            className={`mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-bold ${
              summary.netSavings >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatINR(summary.netSavings)}
          </div>
          <p className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
            {summary.income > 0
              ? `${Math.round(summary.savingsRate)}% savings rate · SIPs ${formatINR(summary.investments)}`
              : `SIPs ${formatINR(summary.investments)}`}
          </p>
        </div>
      </div>

      {/* Charts Grid: Category Donut + Daily Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Spend by Category</h2>
              <p className="text-xs text-slate-500">Tap any category to inspect its transactions</p>
            </div>
            <FeatureBadge kind="Rule-based" />
          </div>
          <CategoryDonutChart
            items={summary.categoryTotals}
            totalOutflow={summary.spend + summary.investments}
            onSelectCategory={(cat) => {
              onFilterByCategory(cat);
              onNavigateTab('transactions');
            }}
          />
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Daily Spend Trend</h2>
              <p className="text-xs text-slate-500">Consumption outflow per day in {summary.label}</p>
            </div>
            <FeatureBadge kind="Rule-based" />
          </div>
          <DailySpendTrendChart points={summary.dailySpend} />
        </div>
      </div>

      {/* Bottom 3-Column Grid: Top Merchants, Flagged Alerts, Budget Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top Merchants */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Top Merchants</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
            >
              All txns <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.topMerchants.map((m) => (
              <div key={m.merchant} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">{m.merchant}</div>
                  <div className="text-xs text-slate-500">
                    {m.category} · {m.count} txn{m.count > 1 ? 's' : ''}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 shrink-0">
                  {formatINR(m.amount)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Flagged Transactions Preview */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Flagged Items</h2>
              <span className="font-mono tabular-nums text-xs font-semibold text-rose-700">
                ({monthFlags.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('insights')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
            >
              Inspect <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {monthFlags.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center py-6 text-xs text-slate-500">
              No active flags for {summary.label}. All anomalies have been reviewed.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {monthFlags.slice(0, 4).map((flag) => (
                <div key={flag.id} className="py-2.5 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          flag.kind === 'unusual' ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      />
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {flag.title}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 shrink-0">
                      {formatINR(flag.impactInr)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">{flag.formula}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Budget Progress Bars */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Budget Progress</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('budget')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-0.5"
            >
              Full plan <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5">
            {topBudgetRows.map((row) => {
              const pct =
                row.recommendedInr > 0
                  ? Math.min(100, Math.round((row.actualInr / row.recommendedInr) * 100))
                  : 100;
              const over = row.actualInr > row.recommendedInr;
              return (
                <div key={row.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 truncate">{row.category}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      <strong className={over ? 'text-rose-700' : 'text-slate-900'}>
                        {formatINR(row.actualInr)}
                      </strong>{' '}
                      / {formatINR(row.recommendedInr)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: over
                          ? '#BE123C'
                          : CATEGORY_COLORS[row.category] ?? '#0F766E',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
