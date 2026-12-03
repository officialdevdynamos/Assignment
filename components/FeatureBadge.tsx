'use client';

export type BadgeKind = 'Rule-based' | 'Live AI (Gemini)' | 'Simulated';

interface FeatureBadgeProps {
  kind: BadgeKind;
}

const STYLES: Record<BadgeKind, string> = {
  'Rule-based': 'text-slate-700 bg-slate-100 border-slate-200',
  'Live AI (Gemini)': 'text-teal-800 bg-teal-50 border-teal-200',
  Simulated: 'text-amber-800 bg-amber-50 border-amber-200',
};

/**
 * Compact transparency label requested on every feature so users know
 * what is deterministic rule logic, live Gemini AI, or simulated demo data.
 */
export function FeatureBadge({ kind }: FeatureBadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium leading-4 rounded border whitespace-nowrap shrink-0 ${STYLES[kind]}`}
    >
      {kind}
    </span>
  );
}
