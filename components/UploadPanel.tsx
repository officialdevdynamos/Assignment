'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { inspectCsv, parseCsvWithMapping } from '@/lib/parser';
import { parseBankPdfFile, PdfParseResult, PdfPasswordError } from '@/lib/pdfParser';
import { BadRow, ColumnMapping, formatINR, ParsedCsvPreview, Transaction } from '@/lib/types';
import { FeatureBadge } from './FeatureBadge';

interface UploadPanelProps {
  onImportTransactions: (
    transactions: Transaction[],
    meta: {
      sourceLabel: string;
      isSimulated: boolean;
      badRows: BadRow[];
      importMode: 'merge' | 'replace';
      detectedBank?: string;
    }
  ) => void;
  onLoadSample: () => void;
  onClose?: () => void;
  hasExistingData: boolean;
  lastBadRows: BadRow[];
}

export function UploadPanel({
  onImportTransactions,
  onLoadSample,
  onClose,
  hasExistingData,
  lastBadRows,
}: UploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>(
    hasExistingData ? 'merge' : 'replace'
  );

  // CSV column-mapping state
  const [rawCsv, setRawCsv] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [preview, setPreview] = useState<ParsedCsvPreview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);

  // PDF local parsing, password-unlock, and review state
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [needsPdfPassword, setNeedsPdfPassword] = useState(false);
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfPreview, setPdfPreview] = useState<PdfParseResult | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBadRows, setShowBadRows] = useState(false);

  const effectiveImportMode: 'merge' | 'replace' = hasExistingData ? importMode : 'replace';

  const resetPendingStates = () => {
    setPreview(null);
    setMapping(null);
    setPendingPdfFile(null);
    setNeedsPdfPassword(false);
    setPdfPassword('');
    setPdfPreview(null);
    setErrorMsg(null);
  };

  const handleCsvText = (text: string, name: string) => {
    setErrorMsg(null);
    const inspected = inspectCsv(text);
    if (inspected.headers.length < 2 || inspected.totalRows === 0) {
      setErrorMsg(
        'This file does not look like a valid bank statement CSV/TSV with headers and rows. Check the file format.'
      );
      return;
    }

    setRawCsv(text);
    setFileName(name);

    if (inspected.autoDetected) {
      const result = parseCsvWithMapping(text, inspected.suggestedMapping);
      if (result.transactions.length === 0) {
        setErrorMsg(
          'No valid transactions could be parsed automatically. Try mapping the columns manually below.'
        );
        setPreview(inspected);
        setMapping(inspected.suggestedMapping);
        return;
      }
      onImportTransactions(result.transactions, {
        sourceLabel: name,
        isSimulated: false,
        badRows: result.badRows,
        importMode: effectiveImportMode,
        detectedBank: inspected.detectedBank,
      });
      resetPendingStates();
    } else {
      setPreview(inspected);
      setMapping(inspected.suggestedMapping);
    }
  };

  const processPdfFile = async (file: File, password?: string) => {
    setIsParsingPdf(true);
    setErrorMsg(null);
    setFileName(file.name);

    try {
      const parsed = await parseBankPdfFile(file, password);
      setNeedsPdfPassword(false);
      setPdfPassword('');

      if (parsed.transactions.length === 0) {
        setPdfPreview(null);
        setPendingPdfFile(null);
        setErrorMsg(
          parsed.extractedLineCount === 0
            ? 'No selectable text was found in this PDF. Image-only scanned statements are not supported without OCR — please upload a text-based e-statement PDF or CSV from netbanking.'
            : `Read ${parsed.extractedLineCount} text lines across ${parsed.pageCount} page${parsed.pageCount > 1 ? 's' : ''}, but none matched standard Indian bank date + INR amount rows. Try exporting a CSV from netbanking.`
        );
        return;
      }

      setPdfPreview(parsed);
      setPendingPdfFile(file);
    } catch (err: unknown) {
      if (err instanceof PdfPasswordError) {
        setPendingPdfFile(file);
        setNeedsPdfPassword(true);
        setPdfPreview(null);
        setErrorMsg(err.code === 'INCORRECT_PASSWORD' ? err.message : null);
      } else {
        setPendingPdfFile(null);
        setNeedsPdfPassword(false);
        setPdfPreview(null);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to parse this PDF statement. Check that it is a valid text-based PDF.'
        );
      }
    } finally {
      setIsParsingPdf(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    resetPendingStates();

    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
    const isDelimited =
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.tsv') ||
      file.type.includes('csv') ||
      file.type.includes('tab-separated') ||
      file.type === 'text/plain';

    if (isPdf) {
      await processPdfFile(file);
      return;
    }

    if (isDelimited) {
      const text = await file.text();
      handleCsvText(text, file.name);
      return;
    }

    setErrorMsg('Please upload a .csv, .txt/.tsv, or .pdf bank statement file.');
  };

  const handleApplyMapping = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawCsv || !mapping) return;
    setErrorMsg(null);

    const result = parseCsvWithMapping(rawCsv, mapping);
    if (result.transactions.length === 0) {
      setErrorMsg(
        'Zero valid rows parsed with this column mapping. Double-check the Date and Amount columns.'
      );
      return;
    }

    onImportTransactions(result.transactions, {
      sourceLabel: fileName || 'Uploaded Statement',
      isSimulated: false,
      badRows: result.badRows,
      importMode: effectiveImportMode,
      detectedBank: preview?.detectedBank,
    });
    resetPendingStates();
  };

  const handleUnlockPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPdfFile || !pdfPassword.trim()) {
      setErrorMsg('Please enter the PDF password to unlock this statement.');
      return;
    }
    await processPdfFile(pendingPdfFile, pdfPassword);
  };

  const handleConfirmPdfImport = () => {
    if (!pdfPreview) return;
    onImportTransactions(pdfPreview.transactions, {
      sourceLabel: fileName || 'Uploaded PDF Statement',
      isSimulated: false,
      badRows: pdfPreview.badRows,
      importMode: effectiveImportMode,
      detectedBank: pdfPreview.detectedBank,
    });
    resetPendingStates();
  };

  const inSubFlow = Boolean(preview || needsPdfPassword || pdfPreview);

  const pdfDebitTotal = pdfPreview
    ? pdfPreview.transactions
        .filter((t) => t.type === 'debit')
        .reduce((s, t) => s + t.amount, 0)
    : 0;
  const pdfCreditTotal = pdfPreview
    ? pdfPreview.transactions
        .filter((t) => t.type === 'credit')
        .reduce((s, t) => s + t.amount, 0)
    : 0;

  return (
    <section className="w-full">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              {hasExistingData
                ? 'Import or merge a bank statement'
                : 'Make sense of your salary, UPI spends & SIPs'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
              Built for first-job salaried graduates in India (₹25k–₹50k/month). Upload HDFC, SBI,
              ICICI, Axis, Kotak, or IDFC bank CSV/TSV/PDF statements, or load a 3-month synthetic
              statement to explore categorisation, explainable alerts, and 50/30/20 budgeting.
            </p>
          </div>
          {onClose && hasExistingData && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close import panel"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Merge vs Replace Mode Selector (only shown when tracker already has transactions) */}
        {hasExistingData && (
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-slate-900">Import behaviour</p>
              <p className="text-xs text-slate-500">
                {importMode === 'merge'
                  ? 'Adds new transactions to your current tracker and skips exact overlapping rows.'
                  : 'Replaces all existing tracker rows with this new statement.'}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Statement import mode"
              className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shrink-0 self-start sm:self-auto"
            >
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'merge'}
                onClick={() => setImportMode('merge')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  importMode === 'merge'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Merge with tracker
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'replace'}
                onClick={() => setImportMode('replace')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  importMode === 'replace'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Replace tracker
              </button>
            </div>
          </div>
        )}

        {/* Main Two-Column Upload / Sample Demo View */}
        {!inSubFlow && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* CSV + PDF Dropzone */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-sm font-semibold text-slate-900">
                  Upload Bank Statement (CSV, TXT/TSV, or PDF)
                </span>
                <FeatureBadge kind="Rule-based" />
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  void handleFileChange(e.dataTransfer.files?.[0]);
                }}
                className={`flex-1 flex flex-col items-center justify-center text-center rounded-2xl border-2 border-dashed p-6 sm:p-8 transition-colors ${
                  dragActive
                    ? 'border-teal-600 bg-teal-50/50'
                    : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-teal-700 mb-3">
                  {isParsingPdf ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>

                {isParsingPdf ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Reading {fileName || 'PDF'} locally in your browser…
                    </p>
                    <p className="text-xs text-slate-500">
                      Extracting statement lines and running balances — nothing is uploaded.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-sm font-semibold text-slate-900 mb-1">
                      Drop your HDFC, SBI, ICICI, Axis, or Kotak statement here
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mb-4 leading-relaxed">
                      Supports <span className="font-mono">.csv</span>,{' '}
                      <span className="font-mono">.txt/.tsv</span> (auto-skips bank headers &amp;
                      footers), and text-based <span className="font-mono">.pdf</span> e-statements
                      (including password-protected bank PDFs), parsed 100% locally.
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.pdf,.txt,.tsv,text/csv,text/tab-separated-values,text/plain,application/pdf"
                      aria-label="Choose CSV, TXT, or PDF bank statement file"
                      className="sr-only"
                      onChange={(e) => {
                        void handleFileChange(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      Choose CSV, TXT, or PDF File
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Synthetic Sample Data Card */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-sm font-semibold text-slate-900">Try Instant Demo</span>
                <FeatureBadge kind="Simulated" />
              </div>

              <div className="flex-1 flex flex-col justify-between rounded-2xl bg-slate-900 text-white p-6">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-teal-300 text-xs font-medium">
                    <Database className="w-4 h-4" />
                    <span>Synthetic 3-month Indian graduate dataset</span>
                  </div>
                  <h2 className="text-lg font-semibold leading-snug text-white">
                    ₹38,000/month salary · ~165 UPI & bank rows
                  </h2>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    <li>• Sep–Nov 2026 realistic Indian narrations (Swiggy, Blinkit, SIP, ATM WDL)</li>
                    <li>• 4 recurring subscriptions + high-frequency food orders</li>
                    <li>• 1 duplicate charge within 24h & 1 unusually large purchase</li>
                    <li>• 3 unknown merchants ready for live Gemini classification</li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onLoadSample}
                  className="mt-6 w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Load sample data</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Password-protected Bank PDF Local Unlock Form */}
        {needsPdfPassword && pendingPdfFile && (
          <form onSubmit={handleUnlockPdf} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <Lock className="w-5 h-5 text-teal-700" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Unlock password-protected PDF
                  </h2>
                  <p className="text-xs text-slate-500">
                    {pendingPdfFile.name} is encrypted. Your password is used strictly in your
                    browser and never leaves this device.
                  </p>
                </div>
              </div>
              <FeatureBadge kind="Rule-based" />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 max-w-lg">
              <label className="flex-1 flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                Statement PDF Password
                <input
                  type="password"
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder="e.g. first 4 letters of name + DDMM"
                  autoFocus
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetPendingStates}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isParsingPdf}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                >
                  {isParsingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>Unlock PDF</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* PDF Extraction Review & Confirm Step */}
        {pdfPreview && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-teal-700" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Review extracted PDF statement ({fileName})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {pdfPreview.detectedBank ? `${pdfPreview.detectedBank} detected · ` : ''}
                    Parsed {pdfPreview.pageCount} page{pdfPreview.pageCount > 1 ? 's' : ''} locally
                    in your browser · {pdfPreview.transactions.length} transactions ready
                    {pdfPreview.badRows.length > 0
                      ? ` · ${pdfPreview.badRows.length} skipped`
                      : ''}
                  </p>
                </div>
              </div>
              <FeatureBadge kind="Rule-based" />
            </div>

            {/* Quick Totals Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <span className="text-xs text-slate-500">Transactions Extracted</span>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  {pdfPreview.transactions.length}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <span className="text-xs text-slate-500">Total Credits</span>
                <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-0.5">
                  +{formatINR(pdfCreditTotal)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <span className="text-xs text-slate-500">Total Debits</span>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  -{formatINR(pdfDebitTotal)}
                </div>
              </div>
            </div>

            {/* Extracted Rows Sample Preview */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Date</th>
                    <th className="px-3 py-2.5 font-semibold">Merchant / Narration</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Type</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pdfPreview.transactions.slice(0, 6).map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td className="px-3 py-2 text-slate-800 max-w-[320px] truncate">
                        <span className="font-medium text-slate-900">{tx.cleanMerchant}</span>
                        <span className="ml-2 font-mono text-[11px] text-slate-400">
                          {tx.narration}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap capitalize text-slate-600">
                        {tx.type}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          tx.type === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}
                        {formatINR(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={resetPendingStates}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPdfImport}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {effectiveImportMode === 'merge' ? 'Merge' : 'Import'}{' '}
                  {pdfPreview.transactions.length} Transactions
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Column-mapping step for unrecognised CSV headers */}
        {preview && mapping && (
          <form onSubmit={handleApplyMapping} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-5 h-5 text-teal-700" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Map columns for {fileName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {preview.detectedBank ? `${preview.detectedBank} detected · ` : ''}
                    Headers were not auto-recognised. Match each field below ({preview.totalRows}{' '}
                    data rows found).
                  </p>
                </div>
              </div>
              <FeatureBadge kind="Rule-based" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                Date column
                <select
                  value={mapping.dateCol}
                  onChange={(e) => setMapping({ ...mapping, dateCol: Number(e.target.value) })}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {preview.headers.map((h, i) => (
                    <option key={`${h}-${i}`} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                Narration / Description
                <select
                  value={mapping.narrationCol}
                  onChange={(e) => setMapping({ ...mapping, narrationCol: Number(e.target.value) })}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {preview.headers.map((h, i) => (
                    <option key={`${h}-${i}`} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                Amount format
                <select
                  value={mapping.mode}
                  onChange={(e) => {
                    const mode = e.target.value as 'split' | 'single';
                    setMapping({
                      ...mapping,
                      mode,
                      withdrawalCol: mode === 'split' ? mapping.withdrawalCol ?? 2 : undefined,
                      depositCol:
                        mode === 'split'
                          ? mapping.depositCol ?? Math.min(3, preview.headers.length - 1)
                          : undefined,
                      amountCol: mode === 'single' ? mapping.amountCol ?? 2 : undefined,
                    });
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="single">Single Amount column</option>
                  <option value="split">Separate Withdrawal & Deposit</option>
                </select>
              </label>

              {mapping.mode === 'single' ? (
                <>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                    Amount column
                    <select
                      value={mapping.amountCol ?? 0}
                      onChange={(e) => setMapping({ ...mapping, amountCol: Number(e.target.value) })}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      {preview.headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                    Dr / Cr Type column (optional)
                    <select
                      value={mapping.typeCol ?? -1}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMapping({ ...mapping, typeCol: val === -1 ? undefined : val });
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      <option value={-1}>None (auto / signed amount)</option>
                      {preview.headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                    Withdrawal / Debit column
                    <select
                      value={mapping.withdrawalCol ?? 0}
                      onChange={(e) =>
                        setMapping({ ...mapping, withdrawalCol: Number(e.target.value) })
                      }
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      {preview.headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                    Deposit / Credit column
                    <select
                      value={mapping.depositCol ?? 0}
                      onChange={(e) =>
                        setMapping({ ...mapping, depositCol: Number(e.target.value) })
                      }
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      {preview.headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>

            {/* Preview table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    {preview.headers.map((h, idx) => (
                      <th key={`${h}-${idx}`} className="px-3 py-2 font-semibold whitespace-nowrap">
                        {h || `Col ${idx + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.sampleRows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {preview.headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3 py-2 text-slate-700 max-w-[200px] truncate font-mono"
                        >
                          {row[cIdx] ?? '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={resetPendingStates}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {effectiveImportMode === 'merge' ? 'Merge Mapped Statement' : 'Import Mapped Statement'}
                </span>
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Graceful bad rows notice from last import */}
        {lastBadRows.length > 0 && (
          <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">
                {lastBadRows.length} malformed row{lastBadRows.length > 1 ? 's' : ''} skipped
                cleanly during last import.
              </span>
              <button
                type="button"
                onClick={() => setShowBadRows((v) => !v)}
                className="underline font-semibold whitespace-nowrap"
              >
                {showBadRows ? 'Hide details' : 'View skipped rows'}
              </button>
            </div>
            {showBadRows && (
              <ul className="mt-2 space-y-1 font-mono text-[11px] max-h-36 overflow-y-auto">
                {lastBadRows.map((b) => (
                  <li key={b.rowNumber}>
                    Row {b.rowNumber}: {b.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Privacy bar */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            Browser-only storage
          </span>
          <span>Raw CSV & PDF statements are parsed locally and never leave your browser.</span>
          <span>Only unmatched merchant names & aggregate totals are sent to Gemini when you ask.</span>
        </div>
      </div>
    </section>
  );
}
