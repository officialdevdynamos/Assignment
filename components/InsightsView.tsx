'use client';

import React, { useState } from 'react';
import {
  AlertOctagon,
  Check,
  Eye,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { FlagStatus, formatINR, formatMonthLabel, InsightFlag } from '@/lib/types';
import { FeatureBadge } from './FeatureBadge';

interface InsightsViewProps {
  flags: InsightFlag[];
  flagStatuses: Record<string, FlagStatus>;
  onUpdateFlagStatus: (flagId: string, status: FlagStatus) => void;
}

const SUBTYPE_LABELS: Record<InsightFlag['subtype'], string> = {
  possible_duplicate: 'Duplicate within 24h',
  category_outlier: 'Category outlier (IQR + Z-score)',
  new_large_merchant: 'Large first-time merchant',
  recurring_subscription: 'Recurring subscription',
  high_freq_small_spend: 'High-frequency habit',
  small_spends_total: 'Small spends add up',
};

export function InsightsView({
  flags,
  flagStatuses,
  onUpdateFlagStatus,
}: InsightsViewProps) {
  const [showResolved, setShowResolved] = useState(false);

  const activeFlags = flags.filter((f) => (flagStatuses[f.id] ?? 'active') === 'active');
  const resolvedFlags = flags.filter((f) => (flagStatuses[f.id] ?? 'active') !== 'active');

  const unusualActive = activeFlags.filter((f) => f.kind === 'unusual');
  const unnecessaryActive = activeFlags.filter((f) => f.kind === 'unnecessary');

  const renderCard = (flag: InsightFlag, isResolved = false) => {
    const status = flagStatuses[flag.id] ?? 'active';
    const isUnusual = flag.kind === 'unusual';

    return (
      <article
        key={flag.id}
        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span
                  className={`font-semibold inline-flex items-center gap-1 ${
                    isUnusual ? 'text-rose-700' : 'text-amber-700'
                  }`}
                >
                  {isUnusual ? (
                    <AlertOctagon className="w-3.5 h-3.5" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5" />
                  )}
                  {SUBTYPE_LABELS[flag.subtype]}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500">
                  {flag.monthKey === 'all' ? 'Across months' : formatMonthLabel(flag.monthKey)}
                </span>
                {isResolved && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-medium text-teal-800 capitalize">
                      Marked {status}
                    </span>
                  </>
                )}
              </div>

              <h3 className="text-base font-semibold text-slate-900 leading-snug">
                {flag.title}
              </h3>
            </div>

            <div className="font-mono tabular-nums text-base font-bold text-slate-900 shrink-0">
              {formatINR(flag.impactInr)}
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">{flag.reason}</p>

          {/* Transparent calculation block */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs font-mono text-slate-700 leading-relaxed">
            <span className="text-slate-500 mr-1.5">Math:</span>
            {flag.formula}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {!isResolved ? (
            <>
              <button
                type="button"
                onClick={() => onUpdateFlagStatus(flag.id, 'expected')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5 text-teal-700" />
                <span>Mark expected</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateFlagStatus(flag.id, 'dismissed')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Dismiss</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onUpdateFlagStatus(flag.id, 'active')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore flag</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Explainable Spending Insights
            </h1>
            <FeatureBadge kind="Rule-based" />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            100% deterministic checks — zero model-generated numbers. Every flag shows the exact
            formula behind it.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowResolved((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Eye className="w-4 h-4 text-slate-500" />
          <span>
            {showResolved ? 'Hide' : 'Show'} Resolved ({resolvedFlags.length})
          </span>
        </button>
      </div>

      {/* Unusual Spends Section */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Unusual Activity ({unusualActive.length})
            </h2>
            <p className="text-xs text-slate-500">
              Possible 24h duplicates, category outliers (IQR + Z-score), and large first-time merchants
            </p>
          </div>
        </div>

        {unusualActive.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
            No active unusual flags remaining.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {unusualActive.map((flag) => renderCard(flag, false))}
          </div>
        )}
      </section>

      {/* Unnecessary Spends Section */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Habits & Recurring Leaks ({unnecessaryActive.length})
          </h2>
          <p className="text-xs text-slate-500">
            Recurring subscriptions, high-frequency food orders, and sub-₹300 UPI spends that quietly add up
          </p>
        </div>

        {unnecessaryActive.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
            No active habit or subscription flags remaining.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {unnecessaryActive.map((flag) => renderCard(flag, false))}
          </div>
        )}
      </section>

      {/* Resolved Flags Drawer */}
      {showResolved && resolvedFlags.length > 0 && (
        <section className="space-y-3 pt-4 border-t border-slate-200">
          <h2 className="text-base font-semibold text-slate-700">
            Dismissed or Marked Expected ({resolvedFlags.length})
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 opacity-90">
            {resolvedFlags.map((flag) => renderCard(flag, true))}
          </div>
        </section>
      )}
    </div>
  );
}
