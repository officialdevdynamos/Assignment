'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  Category,
  CustomRule,
  formatINR,
  formatMonthLabel,
  Transaction,
} from '@/lib/types';
import { sanitizeNarrationForAI } from '@/lib/categoriser';
import { exportTransactionsToCsv } from '@/lib/parser';
import { FeatureBadge } from './FeatureBadge';

export interface NewTransactionInput {
  date: string;
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  category: Category | 'AUTO';
}

interface TransactionsViewProps {
  transactions: Transaction[];
  months: string[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  categoryFilter: Category | 'ALL';
  onChangeCategoryFilter: (category: Category | 'ALL') => void;
  customRules: CustomRule[];
  onCorrectCategory: (tx: Transaction, newCategory: Category) => void;
  onDeleteRule: (ruleId: string) => void;
  onAddTransaction: (input: NewTransactionInput) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  lastDeletedTx: Transaction | null;
  onUndoDelete: () => void;
  onClassifyUnmatched: () => Promise<void>;
  isClassifying: boolean;
  classifyError: string | null;
}

export function TransactionsView({
  transactions,
  months,
  selectedMonth,
  onSelectMonth,
  categoryFilter,
  onChangeCategoryFilter,
  customRules,
  onCorrectCategory,
  onDeleteRule,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  lastDeletedTx,
  onUndoDelete,
  onClassifyUnmatched,
  isClassifying,
  classifyError,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'rule' | 'ai' | 'user' | 'uncategorised'>(
    'ALL'
  );
  const [monthScope, setMonthScope] = useState<'selected' | 'all'>('selected');
  const [showRules, setShowRules] = useState(false);

  // Add-transaction inline form state
  const defaultNewDate = useMemo(() => {
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      return `${selectedMonth}-15`;
    }
    return new Date().toISOString().slice(0, 10);
  }, [selectedMonth]);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newMerchant, setNewMerchant] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newType, setNewType] = useState<'debit' | 'credit'>('debit');
  const [newCategory, setNewCategory] = useState<Category | 'AUTO'>('AUTO');
  const [addError, setAddError] = useState<string | null>(null);

  // Inline row editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editType, setEditType] = useState<'debit' | 'credit'>('debit');
  const [editCategory, setEditCategory] = useState<Category>('Other');
  const [editError, setEditError] = useState<string | null>(null);

  const unmatchedMerchants = useMemo(() => {
    const names = new Set<string>();
    for (const tx of transactions) {
      if (tx.categorySource === 'uncategorised') {
        const clean = sanitizeNarrationForAI(tx.narration);
        if (clean) names.add(clean);
      }
    }
    return [...names];
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (monthScope === 'selected' && selectedMonth && !tx.date.startsWith(selectedMonth)) {
        return false;
      }
      if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) {
        return false;
      }
      if (sourceFilter !== 'ALL' && tx.categorySource !== sourceFilter) {
        return false;
      }
      if (q) {
        const hay = `${tx.cleanMerchant} ${tx.narration} ${tx.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, monthScope, selectedMonth, categoryFilter, sourceFilter, search]);

  const openAddForm = () => {
    setShowAddForm((prev) => {
      const next = !prev;
      if (next) {
        setNewDate(defaultNewDate);
        setNewMerchant('');
        setNewAmount('');
        setNewType('debit');
        setNewCategory('AUTO');
        setAddError(null);
      }
      return next;
    });
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const trimmedMerchant = newMerchant.trim();
    const parsedAmt = Number(newAmount);
    const chosenDate = newDate || defaultNewDate;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(chosenDate)) {
      setAddError('Choose a valid transaction date.');
      return;
    }
    if (!trimmedMerchant) {
      setAddError('Enter a merchant name or description.');
      return;
    }
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setAddError('Enter an amount greater than ₹0.');
      return;
    }

    onAddTransaction({
      date: chosenDate,
      merchant: trimmedMerchant,
      amount: Math.round(parsedAmt * 100) / 100,
      type: newType,
      category: newCategory,
    });

    setNewMerchant('');
    setNewAmount('');
    setNewCategory('AUTO');
    setShowAddForm(false);
  };

  const startEditing = (tx: Transaction) => {
    setEditingId(tx.id);
    setEditDate(tx.date);
    setEditMerchant(tx.cleanMerchant);
    setEditAmount(String(tx.amount));
    setEditType(tx.type);
    setEditCategory(tx.category);
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditError(null);
  };

  const saveEdit = (originalTx: Transaction) => {
    setEditError(null);
    const trimmed = editMerchant.trim();
    const parsedAmt = Number(editAmount);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
      setEditError('Invalid date.');
      return;
    }
    if (!trimmed) {
      setEditError('Merchant name cannot be empty.');
      return;
    }
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setEditError('Amount must be greater than ₹0.');
      return;
    }

    const categoryChanged = editCategory !== originalTx.category;
    const merchantChanged = trimmed !== originalTx.cleanMerchant;

    onUpdateTransaction({
      ...originalTx,
      date: editDate,
      cleanMerchant: trimmed,
      narration: merchantChanged ? trimmed : originalTx.narration,
      amount: Math.round(parsedAmt * 100) / 100,
      type: editType,
      category: editCategory,
      categorySource: categoryChanged ? 'user' : originalTx.categorySource,
      categoryReason: categoryChanged ? 'Edited manually' : originalTx.categoryReason,
    });
    setEditingId(null);
  };

  const handleExportCsv = () => {
    const csvContent = exportTransactionsToCsv(transactions);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rupeesense-tracker-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header + Primary Tracker Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Transactions & Tracker
            </h1>
            <FeatureBadge kind="Rule-based" />
            <FeatureBadge kind="Live AI (Gemini)" />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            Add cash/UPI entries, edit amounts or dates inline, delete duplicates, or re-categorise
            merchants to teach RupeeSense new rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Transaction</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={transactions.length === 0}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <BookmarkCheck className="w-4 h-4 text-teal-700" />
            <span>Rules ({customRules.length})</span>
          </button>
        </div>
      </div>

      {/* Undo Deleted Transaction Banner */}
      {lastDeletedTx && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
            <span>
              Removed <strong>{lastDeletedTx.cleanMerchant}</strong> (
              <span className="font-mono tabular-nums">{formatINR(lastDeletedTx.amount)}</span>)
              from your tracker.
            </span>
          </span>
          <button
            type="button"
            onClick={onUndoDelete}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Inline Add Transaction Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmitAdd}
          className="bg-white border border-slate-300 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Add a manual transaction</h2>
              <p className="text-xs text-slate-500">
                Record cash spends, split bills, or extra income directly in your local tracker.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close add transaction form"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <label className="lg:col-span-2 flex flex-col gap-1 text-xs font-medium text-slate-700">
              Date
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono"
              />
            </label>

            <label className="lg:col-span-4 flex flex-col gap-1 text-xs font-medium text-slate-700">
              Merchant / Description
              <input
                type="text"
                value={newMerchant}
                onChange={(e) => setNewMerchant(e.target.value)}
                placeholder="e.g. Auto rickshaw, Chai Tapri, Freelance"
                required
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
              />
            </label>

            <label className="lg:col-span-2 flex flex-col gap-1 text-xs font-medium text-slate-700">
              Amount (INR)
              <input
                type="number"
                min="1"
                step="0.01"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                placeholder="250"
                required
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums"
              />
            </label>

            <label className="lg:col-span-2 flex flex-col gap-1 text-xs font-medium text-slate-700">
              Type
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as 'debit' | 'credit')}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
              >
                <option value="debit">Debit (Expense)</option>
                <option value="credit">Credit (Income)</option>
              </select>
            </label>

            <label className="lg:col-span-2 flex flex-col gap-1 text-xs font-medium text-slate-700">
              Category
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as Category | 'AUTO')}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
              >
                <option value="AUTO">Auto-detect</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {addError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {addError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Save to Tracker</span>
            </button>
          </div>
        </form>
      )}

      {/* Layer 2 Gemini Classifier Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Layer 2 Unknown Merchant Classifier
            </h2>
            <FeatureBadge kind="Live AI (Gemini)" />
          </div>
          {unmatchedMerchants.length > 0 ? (
            <>
              <p className="text-xs text-slate-600">
                {unmatchedMerchants.length} unique unmatched merchant
                {unmatchedMerchants.length > 1 ? 's' : ''} found:{' '}
                <span className="font-mono text-slate-900">
                  {unmatchedMerchants.slice(0, 5).join(', ')}
                  {unmatchedMerchants.length > 5 ? ` +${unmatchedMerchants.length - 5} more` : ''}
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                Privacy check: ONLY the cleaned merchant names above are sent — zero amounts, dates,
                or balances.
              </p>
            </>
          ) : (
            <p className="text-xs text-slate-600">
              All merchants are currently classified by Layer 1 rules, Gemini AI, or your custom rules.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void onClassifyUnmatched()}
          disabled={isClassifying || unmatchedMerchants.length === 0}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          {isClassifying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Classifying with Gemini…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>
                Classify{' '}
                {unmatchedMerchants.length > 0 ? `${unmatchedMerchants.length} Unknown` : 'Unknown'}{' '}
                with Gemini
              </span>
            </>
          )}
        </button>
      </div>

      {classifyError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{classifyError}</span>
        </div>
      )}

      {/* Saved Custom Rules Manager */}
      {showRules && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Your Remembered Category Rules
            </h2>
            <FeatureBadge kind="Rule-based" />
          </div>
          {customRules.length === 0 ? (
            <p className="text-xs text-slate-500">
              No custom rules yet. Change the category dropdown on any transaction below and
              RupeeSense will automatically remember it for all matching transactions.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {customRules.map((rule) => (
                <div
                  key={rule.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-slate-900 font-semibold">
                      {rule.pattern}
                    </span>
                    <span className="mx-2 text-slate-400">→</span>
                    <span className="text-teal-800 font-medium">{rule.category}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRule(rule.id)}
                    aria-label={`Delete custom rule for ${rule.pattern}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search */}
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant or UPI narration…"
              aria-label="Search transactions"
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
            />
          </div>

          {/* Month scope */}
          <div className="lg:col-span-3 flex gap-2">
            <select
              aria-label="Filter by month"
              value={monthScope === 'all' ? 'ALL' : selectedMonth}
              onChange={(e) => {
                if (e.target.value === 'ALL') {
                  setMonthScope('all');
                } else {
                  setMonthScope('selected');
                  onSelectMonth(e.target.value);
                }
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
            >
              <option value="ALL">All months ({months.length})</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          {/* Category filter */}
          <div className="lg:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => onChangeCategoryFilter(e.target.value as Category | 'ALL')}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
            >
              <option value="ALL">All categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Source filter */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by classification source"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(
                  e.target.value as 'ALL' | 'rule' | 'ai' | 'user' | 'uncategorised'
                )
              }
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
            >
              <option value="ALL">All sources</option>
              <option value="rule">Rule-based</option>
              <option value="ai">AI-classified</option>
              <option value="user">Custom / Edited</option>
              <option value="uncategorised">Unmatched</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span>
            Showing <strong className="text-slate-800 tabular-nums">{filtered.length}</strong> of{' '}
            <span className="tabular-nums">{transactions.length}</span> transactions
          </span>
          {(search || categoryFilter !== 'ALL' || sourceFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                onChangeCategoryFilter('ALL');
                setSourceFilter('ALL');
              }}
              className="text-teal-700 font-semibold hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Transaction Ledger List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No transactions match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((tx) => {
              const isEditing = editingId === tx.id;

              if (isEditing) {
                return (
                  <div key={tx.id} className="p-4 bg-slate-50/90 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                      <label className="lg:col-span-2 flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                        Date
                        <input
                          type="date"
                          aria-label="Edit date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                        />
                      </label>

                      <label className="lg:col-span-4 flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                        Merchant / Description
                        <input
                          type="text"
                          aria-label="Edit merchant"
                          value={editMerchant}
                          onChange={(e) => setEditMerchant(e.target.value)}
                          className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </label>

                      <label className="lg:col-span-2 flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                        Amount (INR)
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          aria-label="Edit amount"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums text-slate-900"
                        />
                      </label>

                      <label className="lg:col-span-2 flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                        Type
                        <select
                          aria-label="Edit type"
                          value={editType}
                          onChange={(e) => setEditType(e.target.value as 'debit' | 'credit')}
                          className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        >
                          <option value="debit">Debit</option>
                          <option value="credit">Credit</option>
                        </select>
                      </label>

                      <label className="lg:col-span-2 flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                        Category
                        <select
                          aria-label="Edit category"
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as Category)}
                          className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-rose-700 font-medium">{editError ?? ''}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEdit(tx)}
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save changes</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              const sourceLabel =
                tx.categorySource === 'ai'
                  ? 'AI-classified'
                  : tx.categorySource === 'user'
                    ? 'Custom / Edited'
                    : tx.categorySource === 'rule'
                      ? 'Rule-based'
                      : 'Unmatched';

              const sourceClass =
                tx.categorySource === 'ai'
                  ? 'text-teal-800 font-semibold'
                  : tx.categorySource === 'user'
                    ? 'text-indigo-700 font-semibold'
                    : tx.categorySource === 'uncategorised'
                      ? 'text-amber-700 font-semibold'
                      : 'text-slate-500';

              return (
                <div
                  key={tx.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between sm:justify-start gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {tx.cleanMerchant}
                      </span>
                      <span
                        className={`sm:hidden font-mono tabular-nums text-sm font-bold shrink-0 ${
                          tx.type === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}
                        {formatINR(tx.amount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{tx.date}</span>
                      <span aria-hidden="true">·</span>
                      <span className={sourceClass}>{sourceLabel}</span>
                      {tx.categoryReason && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-600 truncate max-w-[360px]">
                            {tx.categoryReason}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-[11px] font-mono text-slate-400 truncate">
                      {tx.narration}
                    </p>
                  </div>

                  {/* Right controls: Category override + Desktop Amount + Edit / Delete */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
                    <select
                      aria-label={`Category for ${tx.cleanMerchant} on ${tx.date}`}
                      value={tx.category}
                      onChange={(e) => onCorrectCategory(tx, e.target.value as Category)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>

                    <div
                      className={`hidden sm:block font-mono tabular-nums text-sm font-bold min-w-[88px] text-right ${
                        tx.type === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditing(tx)}
                        aria-label={`Edit transaction ${tx.cleanMerchant} on ${tx.date}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        aria-label={`Delete transaction ${tx.cleanMerchant} on ${tx.date}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
