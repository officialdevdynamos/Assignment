'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  LayoutDashboard,
  ListFilter,
  MessageSquareText,
  PiggyBank,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  BadRow,
  BudgetConfig,
  Category,
  ChatMessage,
  CustomRule,
  FlagStatus,
  Transaction,
} from '@/lib/types';
import { inspectCsv, mergeTransactionsWithDedup, parseCsvWithMapping } from '@/lib/parser';
import {
  AiClassificationItem,
  applyAiClassifications,
  categoriseAllLayer1,
  categoriseTransactionLayer1,
  cleanMerchantName,
  createCustomRuleFromTransaction,
  sanitizeNarrationForAI,
} from '@/lib/categoriser';
import { generateInsights } from '@/lib/insights';
import { computeBudgetPlan, DEFAULT_BUDGET_CONFIG } from '@/lib/budget';
import {
  buildChatSummaryContext,
  computeMonthlySummary,
  getAvailableMonths,
} from '@/lib/summary';
import { buildSyntheticIndianStatementCsv } from '@/lib/sampleData';
import { UploadPanel } from './UploadPanel';
import { DashboardView } from './DashboardView';
import { NewTransactionInput, TransactionsView } from './TransactionsView';
import { InsightsView } from './InsightsView';
import { BudgetView } from './BudgetView';
import { ChatView } from './ChatView';

type TabKey = 'overview' | 'transactions' | 'insights' | 'budget' | 'learn';

const STORAGE_KEY = 'rupeesense_state_v1';

interface PersistedState {
  transactions: Transaction[];
  customRules: CustomRule[];
  flagStatuses: Record<string, FlagStatus>;
  budgetConfig: BudgetConfig;
  isSimulatedData: boolean;
  sourceLabel: string;
}

const NAV_ITEMS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'transactions', label: 'Ledger', icon: ListFilter },
  { key: 'insights', label: 'Insights', icon: AlertTriangle },
  { key: 'budget', label: 'Budget', icon: PiggyBank },
  { key: 'learn', label: 'Coach', icon: MessageSquareText },
];

export function RupeeSenseApp() {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [showImportDrawer, setShowImportDrawer] = useState(false);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [customRules, setCustomRules] = useState<CustomRule[]>([]);
  const [flagStatuses, setFlagStatuses] = useState<Record<string, FlagStatus>>({});
  const [budgetConfig, setBudgetConfig] = useState<BudgetConfig>(DEFAULT_BUDGET_CONFIG);
  const [isSimulatedData, setIsSimulatedData] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('');
  const [lastBadRows, setLastBadRows] = useState<BadRow[]>([]);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [lastDeletedTx, setLastDeletedTx] = useState<Transaction | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [pendingCategoryFilter, setPendingCategoryFilter] = useState<Category | 'ALL'>('ALL');

  const [isClassifying, setIsClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const loadSampleDataset = useCallback((existingRules: CustomRule[] = []) => {
    const csv = buildSyntheticIndianStatementCsv();
    const preview = inspectCsv(csv);
    const parsed = parseCsvWithMapping(csv, preview.suggestedMapping);
    const categorised = categoriseAllLayer1(parsed.transactions, existingRules);
    setTransactions(categorised);
    setIsSimulatedData(true);
    setSourceLabel('Synthetic 3-Month Indian Statement');
    setLastBadRows(parsed.badRows);
    setFlagStatuses({});
    setBudgetConfig(DEFAULT_BUDGET_CONFIG);
    setImportNotice(null);
    setLastDeletedTx(null);
    setShowImportDrawer(false);
    setActiveTab('overview');
    const months = getAvailableMonths(categorised);
    if (months.length > 0) setSelectedMonth(months[0]);
  }, []);

  // Hydrate state from browser localStorage (or auto-load sample if ?autostart=1)
  useEffect(() => {
    let cancelled = false;
    const hydrate = () => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          if (Array.isArray(parsed.transactions) && parsed.transactions.length > 0) {
            setTransactions(parsed.transactions);
            setCustomRules(Array.isArray(parsed.customRules) ? parsed.customRules : []);
            setFlagStatuses(parsed.flagStatuses ?? {});
            setBudgetConfig(parsed.budgetConfig ?? DEFAULT_BUDGET_CONFIG);
            setIsSimulatedData(Boolean(parsed.isSimulatedData));
            setSourceLabel(parsed.sourceLabel ?? '');
            const loadedMonths = getAvailableMonths(parsed.transactions);
            if (loadedMonths.length > 0) setSelectedMonth(loadedMonths[0]);
            setHydrated(true);
            return;
          }
        }
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          loadSampleDataset([]);
        }
      } catch {
        // Ignore storage read issues in restricted contexts
      } finally {
        if (!cancelled) setHydrated(true);
      }
    };
    const timer = window.setTimeout(hydrate, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadSampleDataset]);

  // Persist to browser localStorage whenever data changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedState = {
        transactions,
        customRules,
        flagStatuses,
        budgetConfig,
        isSimulatedData,
        sourceLabel,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, transactions, customRules, flagStatuses, budgetConfig, isSimulatedData, sourceLabel]);

  const months = useMemo(() => getAvailableMonths(transactions), [transactions]);

  const effectiveMonth = useMemo(() => {
    if (selectedMonth && months.includes(selectedMonth)) return selectedMonth;
    return months[0] ?? '';
  }, [selectedMonth, months]);

  const monthlySummary = useMemo(
    () => (effectiveMonth ? computeMonthlySummary(transactions, effectiveMonth) : null),
    [transactions, effectiveMonth]
  );

  const allFlags = useMemo(() => generateInsights(transactions), [transactions]);

  const activeFlags = useMemo(
    () => allFlags.filter((f) => (flagStatuses[f.id] ?? 'active') === 'active'),
    [allFlags, flagStatuses]
  );

  const budgetPlan = useMemo(
    () => computeBudgetPlan(transactions, budgetConfig, effectiveMonth),
    [transactions, budgetConfig, effectiveMonth]
  );

  const unmatchedCount = useMemo(
    () => transactions.filter((t) => t.categorySource === 'uncategorised').length,
    [transactions]
  );

  const chatSummaryContext = useMemo(() => {
    if (transactions.length === 0 || !effectiveMonth) return null;
    return buildChatSummaryContext(
      transactions,
      effectiveMonth,
      budgetConfig,
      budgetPlan,
      activeFlags
    );
  }, [transactions, effectiveMonth, budgetConfig, budgetPlan, activeFlags]);

  const handleImportTransactions = (
    rawTxs: Transaction[],
    meta: {
      sourceLabel: string;
      isSimulated: boolean;
      badRows: BadRow[];
      importMode: 'merge' | 'replace';
      detectedBank?: string;
    }
  ) => {
    const categorised = categoriseAllLayer1(rawTxs, customRules);
    const bankPrefix = meta.detectedBank ? `${meta.detectedBank} · ` : '';

    if (meta.importMode === 'merge' && transactions.length > 0) {
      const { merged, addedCount, skippedDuplicates } = mergeTransactionsWithDedup(
        transactions,
        categorised
      );
      setTransactions(merged);
      setIsSimulatedData(false);
      setSourceLabel(`${bankPrefix}${meta.sourceLabel} (merged)`);
      setLastBadRows(meta.badRows);
      setLastDeletedTx(null);
      setShowImportDrawer(false);
      setImportNotice(
        `Merged ${addedCount} new transaction${addedCount === 1 ? '' : 's'}${
          meta.detectedBank ? ` from ${meta.detectedBank}` : ''
        }${
          skippedDuplicates > 0
            ? ` (${skippedDuplicates} overlapping row${skippedDuplicates === 1 ? '' : 's'} skipped)`
            : ''
        }.`
      );
      const available = getAvailableMonths(merged);
      if (available.length > 0 && !available.includes(selectedMonth)) {
        setSelectedMonth(available[0]);
      }
      return;
    }

    setTransactions(categorised);
    setIsSimulatedData(meta.isSimulated);
    setSourceLabel(`${bankPrefix}${meta.sourceLabel}`);
    setLastBadRows(meta.badRows);
    setFlagStatuses({});
    setLastDeletedTx(null);
    setShowImportDrawer(false);
    setActiveTab('overview');
    setImportNotice(
      `Imported ${categorised.length} transaction${categorised.length === 1 ? '' : 's'}${
        meta.detectedBank ? ` from ${meta.detectedBank}` : ''
      }.`
    );
    const available = getAvailableMonths(categorised);
    if (available.length > 0) {
      setSelectedMonth(available[0]);
      const latestSummary = computeMonthlySummary(categorised, available[0]);
      if (latestSummary.income >= 10000) {
        setBudgetConfig((prev) => ({ ...prev, monthlyIncome: latestSummary.income }));
      }
    }
  };

  const handleAddTransaction = (input: NewTransactionInput) => {
    const narration = input.merchant.trim();
    const cleaned = cleanMerchantName(narration) || narration;
    const baseTx: Transaction = {
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      narration,
      cleanMerchant: cleaned,
      amount: input.amount,
      type: input.type,
      category: 'Other',
      categorySource: 'uncategorised',
    };

    const finalTx: Transaction =
      input.category === 'AUTO'
        ? categoriseTransactionLayer1(baseTx, customRules)
        : {
            ...baseTx,
            category: input.category,
            categorySource: 'user',
            categoryReason: 'Added manually',
          };

    setTransactions((prev) =>
      [finalTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
    );
    setLastDeletedTx(null);
    const txMonth = input.date.slice(0, 7);
    if (txMonth && txMonth !== selectedMonth) {
      setSelectedMonth(txMonth);
    }
  };

  const handleUpdateTransaction = (updatedTx: Transaction) => {
    setTransactions((prev) =>
      prev
        .map((tx) => (tx.id === updatedTx.id ? updatedTx : tx))
        .sort((a, b) => b.date.localeCompare(a.date))
    );
  };

  const handleDeleteTransaction = (txId: string) => {
    const target = transactions.find((t) => t.id === txId) ?? null;
    if (target) {
      setLastDeletedTx(target);
      setTransactions((prev) => prev.filter((t) => t.id !== txId));
    }
  };

  const handleUndoDelete = () => {
    if (!lastDeletedTx) return;
    const restored = lastDeletedTx;
    setTransactions((prev) =>
      [restored, ...prev].sort((a, b) => b.date.localeCompare(a.date))
    );
    setLastDeletedTx(null);
  };

  const handleCorrectCategory = (tx: Transaction, newCategory: Category) => {
    const newRule = createCustomRuleFromTransaction(tx, newCategory);
    const updatedRules = [
      newRule,
      ...customRules.filter((r) => r.pattern !== newRule.pattern),
    ];
    setCustomRules(updatedRules);
    setTransactions((prev) => categoriseAllLayer1(prev, updatedRules));
  };

  const handleDeleteRule = (ruleId: string) => {
    const updatedRules = customRules.filter((r) => r.id !== ruleId);
    setCustomRules(updatedRules);
    // Re-run Layer 1 while resetting previously user-ruled items so they re-evaluate cleanly
    setTransactions((prev) =>
      categoriseAllLayer1(
        prev.map((tx) =>
          tx.categorySource === 'user' ? { ...tx, categorySource: 'uncategorised' } : tx
        ),
        updatedRules
      )
    );
  };

  const handleClassifyUnmatched = async () => {
    setClassifyError(null);
    const merchantNames = [
      ...new Set(
        transactions
          .filter((t) => t.categorySource === 'uncategorised')
          .map((t) => sanitizeNarrationForAI(t.narration))
          .filter((name) => name.length >= 2)
      ),
    ];

    if (merchantNames.length === 0) return;
    setIsClassifying(true);
    try {
      const res = await fetch('/api/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchants: merchantNames }),
      });
      const data = await res.json();
      if (!res.ok) {
        setClassifyError(data?.error || 'Classification request failed.');
        return;
      }
      const results: AiClassificationItem[] = Array.isArray(data?.results) ? data.results : [];
      setTransactions((prev) => applyAiClassifications(prev, results));
    } catch {
      setClassifyError('Network error while contacting Gemini classifier.');
    } finally {
      setIsClassifying(false);
    }
  };

  const handleSendChatMessage = async (text: string) => {
    setChatError(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setIsSendingChat(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: chatMessages.map((m) => ({ role: m.role, content: m.content })),
          summaryContext: chatSummaryContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatError(data?.error || 'Unable to get a response from Gemini.');
        return;
      }
      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: new Date().toISOString(),
      };
      setChatMessages([...nextHistory, assistantMsg]);
    } catch {
      setChatError('Network error while reaching the financial literacy coach.');
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleResetAll = () => {
    setTransactions([]);
    setCustomRules([]);
    setFlagStatuses({});
    setBudgetConfig(DEFAULT_BUDGET_CONFIG);
    setIsSimulatedData(false);
    setSourceLabel('');
    setLastBadRows([]);
    setImportNotice(null);
    setLastDeletedTx(null);
    setSelectedMonth('');
    setChatMessages([]);
    setShowImportDrawer(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const hasData = transactions.length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar — 3-Zone Contract on Desktop, Compact 52px on Mobile */}
      <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setShowImportDrawer(false);
              setActiveTab('overview');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            RupeeSense
          </button>

          {/* Zone 2: Desktop Navigation (5 single-line text links) */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.key && !showImportDrawer;
              const disabled = !hasData && item.key !== 'learn';
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setShowImportDrawer(false);
                    setActiveTab(item.key);
                  }}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-teal-700 text-slate-900 font-semibold'
                      : disabled
                        ? 'border-transparent text-slate-300 cursor-not-allowed'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {item.key === 'insights' && hasData && activeFlags.length > 0 && (
                    <span className="ml-1.5 font-mono text-xs text-rose-700">
                      ({activeFlags.length})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowImportDrawer((v) => !v)}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV / PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
        {importNotice && !showImportDrawer && hasData && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs sm:text-sm"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{importNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              aria-label="Dismiss import notice"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-teal-700 hover:bg-teal-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="py-20 text-center text-sm text-slate-500">Loading workspace…</div>
        ) : showImportDrawer || (!hasData && activeTab !== 'learn') ? (
          <motion.div
            key="import-view"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
          >
            <UploadPanel
              onImportTransactions={handleImportTransactions}
              onLoadSample={() => loadSampleDataset(customRules)}
              onClose={hasData ? () => setShowImportDrawer(false) : undefined}
              hasExistingData={hasData}
              lastBadRows={lastBadRows}
            />
          </motion.div>
        ) : (
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
          >
            {activeTab === 'overview' && monthlySummary && (
              <DashboardView
                months={months}
                selectedMonth={effectiveMonth}
                onSelectMonth={setSelectedMonth}
                summary={monthlySummary}
                activeFlags={activeFlags}
                budgetPlan={budgetPlan}
                isSimulatedData={isSimulatedData}
                unmatchedCount={unmatchedCount}
                onNavigateTab={(tab) => setActiveTab(tab)}
                onFilterByCategory={(cat) => setPendingCategoryFilter(cat)}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                months={months}
                selectedMonth={effectiveMonth}
                onSelectMonth={setSelectedMonth}
                categoryFilter={pendingCategoryFilter}
                onChangeCategoryFilter={setPendingCategoryFilter}
                customRules={customRules}
                onCorrectCategory={handleCorrectCategory}
                onDeleteRule={handleDeleteRule}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                lastDeletedTx={lastDeletedTx}
                onUndoDelete={handleUndoDelete}
                onClassifyUnmatched={handleClassifyUnmatched}
                isClassifying={isClassifying}
                classifyError={classifyError}
              />
            )}

            {activeTab === 'insights' && (
              <InsightsView
                flags={allFlags}
                flagStatuses={flagStatuses}
                onUpdateFlagStatus={(id, status) =>
                  setFlagStatuses((prev) => ({ ...prev, [id]: status }))
                }
              />
            )}

            {activeTab === 'budget' && (
              <BudgetView
                config={budgetConfig}
                onChangeConfig={setBudgetConfig}
                plan={budgetPlan}
                selectedMonth={effectiveMonth}
              />
            )}

            {activeTab === 'learn' && (
              <ChatView
                summaryContext={chatSummaryContext}
                messages={chatMessages}
                onSendMessage={handleSendChatMessage}
                isSending={isSendingChat}
                error={chatError}
              />
            )}
          </motion.div>
        )}

        {/* Quiet Footer with Local Data Reset Action */}
        {hasData && (
          <footer className="mt-10 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
            <div>
              Active dataset: <strong className="text-slate-700">{sourceLabel}</strong> · Stored
              locally in your browser only.
            </div>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-rose-700 font-medium self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear local data</span>
            </button>
          </footer>
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (64px; combined with 56px top bar = 120px < 15% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key && !showImportDrawer;
            const disabled = !hasData && item.key !== 'learn';
            return (
              <button
                key={item.key}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setShowImportDrawer(false);
                  setActiveTab(item.key);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive
                    ? 'text-teal-700'
                    : disabled
                      ? 'text-slate-300'
                      : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.key === 'insights' && hasData && activeFlags.length > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-4 rounded bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                      {activeFlags.length}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
