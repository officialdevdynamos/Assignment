'use client';

import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  Laptop,
  Plane,
  Shield,
  TrendingUp,
} from 'lucide-react';
import {
  BudgetConfig,
  BudgetPlan,
  CATEGORY_COLORS,
  formatINR,
  formatMonthLabel,
  GoalType,
} from '@/lib/types';
import { GOAL_PRESETS } from '@/lib/budget';
import { FeatureBadge } from './FeatureBadge';

interface BudgetViewProps {
  config: BudgetConfig;
  onChangeConfig: (next: BudgetConfig) => void;
  plan: BudgetPlan;
  selectedMonth: string;
}

const GOAL_ICONS: Record<GoalType, React.ReactNode> = {
  emergency: <Shield className="w-4 h-4" />,
  gadget: <Laptop className="w-4 h-4" />,
  trip: <Plane className="w-4 h-4" />,
};

export function BudgetView({
  config,
  onChangeConfig,
  plan,
  selectedMonth,
}: BudgetViewProps) {
  const handleSelectGoalType = (goalType: GoalType) => {
    const preset = GOAL_PRESETS[goalType];
    onChangeConfig({
      ...config,
      goalType,
      goalName: preset.defaultName,
      goalAmount: preset.defaultAmount,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Budget & Savings Planner
          </h1>
          <FeatureBadge kind="Rule-based" />
        </div>
        <p className="text-sm text-slate-600 mt-0.5">
          50/30/20 baseline adjusted to your {formatMonthLabel(selectedMonth)} spending, with
          ranked INR savings levers and transparent calculations.
        </p>
      </div>

      {/* Income + Goal Setup Form & Projected Outcome */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">
            1. Your Monthly Income & Priority Goal
          </h2>

          {/* Goal Type Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-600 block">Choose one goal</span>
            <div className="grid grid-cols-3 gap-2">
              {(['emergency', 'gadget', 'trip'] as GoalType[]).map((gType) => {
                const active = config.goalType === gType;
                return (
                  <button
                    key={gType}
                    type="button"
                    onClick={() => handleSelectGoalType(gType)}
                    aria-pressed={active}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {GOAL_ICONS[gType]}
                    <span className="truncate">{GOAL_PRESETS[gType].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Numeric Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              Monthly In-Hand Income (₹)
              <input
                type="number"
                min={5000}
                step={1000}
                value={config.monthlyIncome}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    monthlyIncome: Math.max(1000, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              Goal Target Amount (₹)
              <input
                type="number"
                min={1000}
                step={5000}
                value={config.goalAmount}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    goalAmount: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              Already Saved (₹)
              <input
                type="number"
                min={0}
                step={1000}
                value={config.currentSaved}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    currentSaved: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
              />
            </label>
          </div>
        </div>

        {/* Projected Goal Timeline Card */}
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-teal-300 text-xs font-medium">
              <CalendarClock className="w-4 h-4" />
              <span>Goal Projection · {config.goalName}</span>
            </div>
            <div className="text-xs text-slate-400">
              Remaining to save:{' '}
              <span className="font-mono tabular-nums text-white font-semibold">
                {formatINR(plan.remainingGoalInr)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-800">
            <div>
              <div className="text-xs text-slate-400">Current monthly savings</div>
              <div className="font-mono tabular-nums text-xl font-bold mt-1">
                {formatINR(plan.currentMonthlySavings)}
              </div>
              <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {plan.monthsToGoalCurrent !== null
                  ? `${plan.monthsToGoalCurrent} months to goal`
                  : 'Spending exceeds income'}
              </div>
            </div>

            <div>
              <div className="text-xs text-teal-300">With top 3 changes</div>
              <div className="font-mono tabular-nums text-xl font-bold text-teal-300 mt-1">
                {formatINR(plan.projectedMonthlySavings)}
              </div>
              <div className="text-xs text-teal-200 mt-1 font-mono tabular-nums">
                {plan.monthsToGoalProjected !== null
                  ? `${plan.monthsToGoalProjected} months to goal`
                  : 'Adjust target or income'}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {plan.monthsToGoalCurrent !== null &&
            plan.monthsToGoalProjected !== null &&
            plan.monthsToGoalCurrent > plan.monthsToGoalProjected
              ? `Applying the top 3 recommendations trims ${
                  plan.monthsToGoalCurrent - plan.monthsToGoalProjected
                } month${
                  plan.monthsToGoalCurrent - plan.monthsToGoalProjected > 1 ? 's' : ''
                } off your timeline to reach ${formatINR(config.goalAmount)}.`
              : `Formula: ceil(${formatINR(plan.remainingGoalInr)} ÷ ${formatINR(
                  Math.max(1, plan.projectedMonthlySavings)
                )}/mo).`}
          </p>
        </div>
      </div>

      {/* 50/30/20 Bucket Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          {
            label: 'Needs (50% target)',
            actual: plan.actualBuckets.needs,
            target: plan.baselineBuckets.needs,
            hint: 'Rent, groceries, utilities, commute, health',
          },
          {
            label: 'Wants (30% target)',
            actual: plan.actualBuckets.wants,
            target: plan.baselineBuckets.wants,
            hint: 'Food delivery, shopping, subscriptions, outings',
          },
          {
            label: 'Savings & SIPs (20% target)',
            actual: plan.currentMonthlySavings,
            target: plan.baselineBuckets.savings,
            hint: 'SIPs + unspent cash left from income',
            isSavings: true,
          },
        ].map((bucket) => {
          const isHealthy = bucket.isSavings
            ? bucket.actual >= bucket.target
            : bucket.actual <= bucket.target;
          const pct =
            bucket.target > 0
              ? Math.min(100, Math.round((Math.max(0, bucket.actual) / bucket.target) * 100))
              : 0;
          return (
            <div key={bucket.label} className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
                <span>{bucket.label}</span>
                <span className={isHealthy ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {isHealthy ? 'On track' : bucket.isSavings ? 'Below target' : 'Over target'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-xl font-bold text-slate-900">{formatINR(bucket.actual)}</span>
                <span className="text-xs text-slate-500">/ {formatINR(bucket.target)}</span>
              </div>
              <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${isHealthy ? 'bg-teal-600' : 'bg-rose-600'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{bucket.hint}</p>
            </div>
          );
        })}
      </div>

      {/* Bottom 2-Column Split: Ranked Savings Recommendations + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Ranked Recommendations */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Top {plan.recommendations.length} Ranked Savings Actions
              </h2>
              <p className="text-xs text-slate-500">
                Ordered by monthly INR impact with every calculation shown
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
          </div>

          <div className="divide-y divide-slate-100">
            {plan.recommendations.map((rec, idx) => (
              <div key={rec.id} className="py-4 first:pt-1 last:pb-0 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-medium text-slate-500">
                      #{idx + 1} · {rec.category}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                      {rec.title}
                    </h3>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-emerald-700 shrink-0 whitespace-nowrap">
                    +{formatINR(rec.monthlyImpactInr)}/mo
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs font-mono text-slate-700">
                  {rec.formula}
                </div>
                <p className="text-xs text-slate-600">{rec.rationale}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Current vs Recommended per Category */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Current vs Recommended by Category
              </h2>
              <p className="text-xs text-slate-500">
                Adjusted targets based on your {formatINR(config.monthlyIncome)} monthly income
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <div className="space-y-4">
            {plan.categoryRows.map((row) => {
              const isSavings = row.bucket === 'Savings';
              const over = !isSavings && row.actualInr > row.recommendedInr;
              const pct =
                row.recommendedInr > 0
                  ? Math.min(100, Math.round((row.actualInr / row.recommendedInr) * 100))
                  : 100;

              return (
                <div key={row.category} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-slate-900 truncate">{row.category}</span>
                      <span className="text-[11px] text-slate-400 shrink-0">{row.bucket}</span>
                    </div>
                    <div className="font-mono tabular-nums text-xs shrink-0">
                      <span className={over ? 'text-rose-700 font-semibold' : 'text-slate-900 font-semibold'}>
                        {formatINR(row.actualInr)}
                      </span>
                      <span className="text-slate-400"> / </span>
                      <span className="text-slate-600">{formatINR(row.recommendedInr)}</span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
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
