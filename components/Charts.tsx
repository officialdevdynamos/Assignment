'use client';

import React, { useState } from 'react';
import { Category, CATEGORY_COLORS, formatINR, formatINRCompact } from '@/lib/types';

interface DonutItem {
  category: Category;
  amount: number;
  count: number;
  share: number;
}

interface CategoryDonutChartProps {
  items: DonutItem[];
  totalOutflow: number;
  onSelectCategory?: (category: Category) => void;
}

export function CategoryDonutChart({
  items,
  totalOutflow,
  onSelectCategory,
}: CategoryDonutChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (items.length === 0 || totalOutflow <= 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        No spending transactions recorded for this month yet.
      </div>
    );
  }

  // Group tail categories cleanly without ever duplicating "Other"
  const nonOtherTop = items.filter((i) => i.category !== 'Other').slice(0, 7);
  const topNames = new Set(nonOtherTop.map((i) => i.category));
  const remainder = items.filter((i) => !topNames.has(i.category));
  const slices: DonutItem[] =
    remainder.length > 0
      ? [
          ...nonOtherTop,
          {
            category: 'Other',
            amount: remainder.reduce((s, x) => s + x.amount, 0),
            count: remainder.reduce((s, x) => s + x.count, 0),
            share: remainder.reduce((s, x) => s + x.share, 0),
          },
        ]
      : nonOtherTop;

  const size = 188;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const slicesWithOffsets = slices.reduce<
    Array<DonutItem & { dashLength: number; dashOffset: number }>
  >((acc, slice) => {
    const prevOffset =
      acc.length > 0
        ? -acc[acc.length - 1].dashOffset + acc[acc.length - 1].share * circumference
        : 0;
    acc.push({
      ...slice,
      dashLength: Math.max(2, slice.share * circumference - 1.5),
      dashOffset: -prevOffset,
    });
    return acc;
  }, []);

  const activeItem = activeIndex !== null ? slicesWithOffsets[activeIndex] : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
      <div className="sm:col-span-5 flex justify-center">
        <div className="relative w-[188px] h-[188px]">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="w-full h-full -rotate-90"
            role="img"
            aria-label="Spending breakdown by category"
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={strokeWidth}
            />
            {slicesWithOffsets.map((slice, idx) => {
              const isSelected = activeIndex === idx;
              return (
                <circle
                  key={`${slice.category}-${idx}`}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={CATEGORY_COLORS[slice.category] ?? '#64748B'}
                  strokeWidth={isSelected ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${slice.dashLength} ${circumference}`}
                  strokeDashoffset={slice.dashOffset}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onClick={() => {
                    setActiveIndex(idx === activeIndex ? null : idx);
                    onSelectCategory?.(slice.category);
                  }}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
            <span className="text-[11px] font-medium text-slate-500 truncate max-w-[115px]">
              {activeItem ? activeItem.category : 'Total Outflow'}
            </span>
            <span className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
              {formatINR(activeItem ? activeItem.amount : totalOutflow)}
            </span>
            {activeItem && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {Math.round(activeItem.share * 100)}% · {activeItem.count} txns
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Interactive accessible legend */}
      <div className="sm:col-span-7 space-y-1">
        {slices.map((slice, idx) => (
          <button
            key={`${slice.category}-${idx}`}
            type="button"
            onMouseEnter={() => setActiveIndex(idx)}
            onMouseLeave={() => setActiveIndex(null)}
            onClick={() => onSelectCategory?.(slice.category)}
            className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
              activeIndex === idx ? 'bg-slate-100' : 'hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: CATEGORY_COLORS[slice.category] ?? '#64748B' }}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">
                {slice.category === 'Other' && remainder.length > 1
                  ? 'Other & Remaining'
                  : slice.category}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                {slice.count}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
              <span className="text-xs text-slate-500">{Math.round(slice.share * 100)}%</span>
              <span className="text-xs sm:text-sm font-semibold text-slate-900 min-w-[68px] text-right">
                {formatINR(slice.amount)}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

interface DailyPoint {
  date: string;
  day: number;
  amount: number;
}

interface DailySpendTrendChartProps {
  points: DailyPoint[];
}

export function DailySpendTrendChart({ points }: DailySpendTrendChartProps) {
  const [selectedDay, setSelectedDay] = useState<DailyPoint | null>(null);

  if (points.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        No daily spend data available for this month.
      </div>
    );
  }

  const maxAmount = Math.max(1000, ...points.map((p) => p.amount));
  const totalMonthSpend = points.reduce((s, p) => s + p.amount, 0);
  const avgDaily = Math.round(totalMonthSpend / points.length);
  const peakDay = points.reduce((best, p) => (p.amount > best.amount ? p : best), points[0]);
  const activePoint = selectedDay ?? peakDay;

  const avgYPercent = Math.min(92, Math.max(12, (avgDaily / maxAmount) * 100));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-600">
        <div>
          <span className="text-slate-500">
            {selectedDay ? `Selected (${activePoint.date})` : `Peak day (${peakDay.date})`}:
          </span>{' '}
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {formatINR(activePoint.amount)}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Daily avg:</span>{' '}
          <span className="font-mono tabular-nums font-semibold text-teal-800">
            {formatINR(avgDaily)}/day
          </span>
        </div>
      </div>

      {/* Bar chart area */}
      <div className="relative h-44 pt-5 pb-6 border-b border-slate-200">
        {/* Daily average dashed reference line */}
        <div
          className="absolute left-0 right-0 border-t border-dashed border-teal-600/60 pointer-events-none z-10"
          style={{ bottom: `calc(24px + ${avgYPercent * 0.76}%)` }}
        >
          <span className="absolute right-0 -top-4.5 text-[10px] font-mono tabular-nums text-teal-800 bg-white/95 px-1.5 py-0.5 rounded">
            avg {formatINRCompact(avgDaily)}
          </span>
        </div>

        <div className="h-full flex items-end gap-[3px] sm:gap-1">
          {points.map((pt) => {
            const pct = pt.amount > 0 ? Math.max(4, (pt.amount / maxAmount) * 100) : 1.5;
            const isActive = activePoint.date === pt.date;
            const isSpike = pt.amount >= avgDaily * 3 && pt.amount >= 3000;
            return (
              <button
                key={pt.date}
                type="button"
                aria-label={`${pt.date}: ${formatINR(pt.amount)}`}
                onMouseEnter={() => setSelectedDay(pt)}
                onFocus={() => setSelectedDay(pt)}
                onClick={() => setSelectedDay(pt)}
                className="group relative flex-1 h-full flex flex-col justify-end items-center focus:outline-none"
              >
                <div
                  className={`w-full rounded-t transition-colors duration-150 ${
                    isActive
                      ? 'bg-slate-900'
                      : isSpike
                        ? 'bg-rose-600/85 group-hover:bg-rose-700'
                        : pt.amount > 0
                          ? 'bg-teal-600/80 group-hover:bg-teal-700'
                          : 'bg-slate-200'
                  }`}
                  style={{ height: `${pct}%` }}
                />
                {(pt.day === 1 || pt.day % 5 === 0 || pt.day === points.length) && (
                  <span className="absolute -bottom-5 text-[10px] font-mono tabular-nums text-slate-500">
                    {pt.day}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>Day of month (tap or hover a bar to inspect)</span>
        <span className="text-rose-700 font-medium">Crimson bars = ≥ 3× daily average</span>
      </div>
    </div>
  );
}
