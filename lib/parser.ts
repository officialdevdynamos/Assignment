import {
  BadRow,
  ColumnMapping,
  ParsedCsvPreview,
  ParseResult,
  Transaction,
} from './types';
import { cleanMerchantName } from './categoriser';

/**
 * Detects the dominant field delimiter (comma, tab, semicolon, or pipe) used by Indian bank exports.
 */
export function detectDelimiter(text: string): string {
  const sampleLines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 25);

  const candidates = [',', '\t', ';', '|'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let score = 0;
    for (const line of sampleLines) {
      const count = line.split(delim).length - 1;
      if (count >= 2) score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

/**
 * Splits raw CSV/TSV/PSV text into rows of cells while respecting quoted fields and escaped quotes.
 */
export function splitCsvRows(csvText: string, explicitDelimiter?: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const delimiter = explicitDelimiter ?? detectDelimiter(cleaned);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * Parses common Indian bank statement and generic CSV date formats into YYYY-MM-DD.
 * Supports: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY, DD-MMM-YYYY, DD MMM YYYY, and timestamps.
 */
export function parseIndianDate(raw: string): string | null {
  // Strip optional trailing time component like "14/11/2026 18:22:01"
  const value = raw.trim().replace(/\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i, '');
  if (!value) return null;

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return formatValidatedDate(y, m, d);
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YY
  const dmyMatch = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return formatValidatedDate(y, m, d);
  }

  // DD-MMM-YYYY or DD MMM YY (e.g. 14-Nov-2026 or 14 Nov 26 or 14/Nov/2026)
  const textMonthMatch = value.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,4})[\s/-]+(\d{2,4})$/);
  if (textMonthMatch) {
    const d = Number(textMonthMatch[1]);
    const m = MONTH_MAP[textMonthMatch[2].toLowerCase()];
    let y = Number(textMonthMatch[3]);
    if (!m) return null;
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return formatValidatedDate(y, m, d);
  }

  return null;
}

function formatValidatedDate(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return null;
  }
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

/**
 * Parses INR currency values with commas, ₹ / INR prefix, (Dr)/(Cr), or (negative) parentheses.
 */
export function parseInrNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--' || trimmed.toLowerCase() === 'nil') {
    return null;
  }

  let negative = false;
  let cleaned = trimmed;

  // Handle explicit (Dr) / (Cr) markers before negative-parentheses check
  const isDr = /\(?\bdr\.?\)?$/i.test(cleaned);
  cleaned = cleaned.replace(/\(?\b(dr|cr)\.?\s*\)?$/i, '').trim();

  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }

  cleaned = cleaned
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  if (negative || (isDr && parsed > 0)) {
    return -Math.abs(parsed);
  }
  return parsed;
}

const DATE_HEADER_PATTERNS = [
  /^date$/,
  /txn\s*date/,
  /tran(?:saction)?\s*date/,
  /post\s*date/,
  /value\s*d(?:a)?t/,
];
const NARRATION_HEADER_PATTERNS = [
  /^narration$/,
  /^description$/,
  /^particulars$/,
  /transaction\s*(?:remarks|details|description)/,
  /merchant/,
  /remark/,
  /details/,
];
const WITHDRAWAL_HEADER_PATTERNS = [
  /withdrawal/,
  /^debit/,
  /debit\s*amt/,
  /debit\s*amount/,
  /dr\s*amt/,
  /paid\s*out/,
  /^dr$/,
];
const DEPOSIT_HEADER_PATTERNS = [
  /deposit/,
  /^credit/,
  /credit\s*amt/,
  /credit\s*amount/,
  /cr\s*amt/,
  /paid\s*in/,
  /^cr$/,
];
const AMOUNT_HEADER_PATTERNS = [/^amount/, /txn\s*amount/, /transaction\s*amount/, /^value$/, /^inr$/];
const TYPE_HEADER_PATTERNS = [/^dr\s*\/\s*cr$/, /^cr\s*\/\s*dr$/, /^type$/, /txn\s*type/, /transaction\s*type/];
const BALANCE_HEADER_PATTERNS = [/balance/, /closing\s*bal/];

function findHeaderIndex(headers: string[], patterns: RegExp[]): number {
  for (let i = 0; i < headers.length; i++) {
    const normalized = headers[i].toLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (patterns.some((p) => p.test(normalized))) {
      return i;
    }
  }
  return -1;
}

export function detectIndianBankName(text: string): string | undefined {
  const sample = text.slice(0, 2500).toUpperCase();
  if (sample.includes('HDFC BANK')) return 'HDFC Bank';
  if (sample.includes('STATE BANK OF INDIA') || sample.includes('SBI')) return 'SBI';
  if (sample.includes('ICICI BANK')) return 'ICICI Bank';
  if (sample.includes('AXIS BANK')) return 'Axis Bank';
  if (sample.includes('KOTAK MAHINDRA') || sample.includes('KOTAK BANK')) return 'Kotak Mahindra Bank';
  if (sample.includes('IDFC FIRST')) return 'IDFC FIRST Bank';
  if (sample.includes('INDUSIND')) return 'IndusInd Bank';
  if (sample.includes('YES BANK')) return 'Yes Bank';
  if (sample.includes('PUNJAB NATIONAL') || sample.includes('PNB')) return 'PNB';
  if (sample.includes('BANK OF BARODA')) return 'Bank of Baroda';
  if (sample.includes('CANARA BANK')) return 'Canara Bank';
  if (sample.includes('PAYTM PAYMENTS') || sample.includes('PAYTM')) return 'Paytm Statement';
  return undefined;
}

function isBankFooterOrNoiseRow(row: string[]): boolean {
  const joined = row.join(' ').trim();
  if (!joined) return true;
  if (/^[*=\-_.\s]+$/.test(joined)) return true;
  return /^(statement\s+summary|opening\s+balance|closing\s+balance|total\s+withdrawal|total\s+deposit|dr\s+count|cr\s+count|end\s+of\s+statement|generated\s+on|page\s+\d+)/i.test(
    joined
  );
}

/**
 * Scans the first 35 rows to locate the true statement header row (skipping bank account preamble lines)
 * and builds either an auto-detected mapping or suggested columns for the manual column mapper.
 */
export function inspectCsv(csvText: string): ParsedCsvPreview {
  const rows = splitCsvRows(csvText);
  if (rows.length === 0) {
    return {
      headers: [],
      sampleRows: [],
      totalRows: 0,
      autoDetected: false,
      suggestedMapping: { dateCol: 0, narrationCol: 1, mode: 'single', amountCol: 2, headerRowIndex: 0 },
      headerRowIndex: 0,
    };
  }

  const detectedBank = detectIndianBankName(csvText);

  // Locate the real bank table header row (real HDFC/SBI/ICICI exports often have 5–20 metadata rows first)
  let headerRowIndex = 0;
  let bestHeaderScore = -1;
  const maxScan = Math.min(rows.length, 35);

  for (let r = 0; r < maxScan; r++) {
    const candidate = rows[r];
    if (candidate.length < 3) continue;
    const dIdx = findHeaderIndex(candidate, DATE_HEADER_PATTERNS);
    const nIdx = findHeaderIndex(candidate, NARRATION_HEADER_PATTERNS);
    const wIdx = findHeaderIndex(candidate, WITHDRAWAL_HEADER_PATTERNS);
    const depIdx = findHeaderIndex(candidate, DEPOSIT_HEADER_PATTERNS);
    const aIdx = findHeaderIndex(candidate, AMOUNT_HEADER_PATTERNS);
    const bIdx = findHeaderIndex(candidate, BALANCE_HEADER_PATTERNS);

    let score = 0;
    if (dIdx !== -1) score += 3;
    if (nIdx !== -1) score += 3;
    if (wIdx !== -1 && depIdx !== -1) score += 4;
    else if (aIdx !== -1) score += 3;
    if (bIdx !== -1) score += 1;

    if (score > bestHeaderScore && score >= 6) {
      bestHeaderScore = score;
      headerRowIndex = r;
    }
  }

  const headers = rows[headerRowIndex];
  const dataRows = rows.slice(headerRowIndex + 1).filter((r) => !isBankFooterOrNoiseRow(r));

  const dateCol = findHeaderIndex(headers, DATE_HEADER_PATTERNS);
  const narrationCol = findHeaderIndex(headers, NARRATION_HEADER_PATTERNS);
  const withdrawalCol = findHeaderIndex(headers, WITHDRAWAL_HEADER_PATTERNS);
  const depositCol = findHeaderIndex(headers, DEPOSIT_HEADER_PATTERNS);
  const amountCol = findHeaderIndex(headers, AMOUNT_HEADER_PATTERNS);
  const typeCol = findHeaderIndex(headers, TYPE_HEADER_PATTERNS);
  const balanceCol = findHeaderIndex(headers, BALANCE_HEADER_PATTERNS);

  const hasSplit = withdrawalCol !== -1 && depositCol !== -1;
  const hasSingle = amountCol !== -1;
  const autoDetected = dateCol !== -1 && narrationCol !== -1 && (hasSplit || hasSingle);

  const suggestedMapping: ColumnMapping = hasSplit
    ? {
        dateCol: dateCol !== -1 ? dateCol : 0,
        narrationCol: narrationCol !== -1 ? narrationCol : Math.min(1, headers.length - 1),
        mode: 'split',
        withdrawalCol,
        depositCol,
        balanceCol: balanceCol !== -1 ? balanceCol : undefined,
        headerRowIndex,
      }
    : {
        dateCol: dateCol !== -1 ? dateCol : 0,
        narrationCol: narrationCol !== -1 ? narrationCol : Math.min(1, headers.length - 1),
        mode: 'single',
        amountCol: amountCol !== -1 ? amountCol : Math.min(2, headers.length - 1),
        typeCol: typeCol !== -1 ? typeCol : undefined,
        balanceCol: balanceCol !== -1 ? balanceCol : undefined,
        headerRowIndex,
      };

  return {
    headers,
    sampleRows: dataRows.slice(0, 4),
    totalRows: dataRows.length,
    autoDetected,
    suggestedMapping,
    headerRowIndex,
    detectedBank,
  };
}

/**
 * Parses CSV/TSV bank statement text using the supplied column mapping.
 * Cleanly skips bank preamble/footer rows and collects malformed data rows with explicit reasons.
 */
export function parseCsvWithMapping(csvText: string, mapping: ColumnMapping): ParseResult {
  const rows = splitCsvRows(csvText);
  const startIdx = (mapping.headerRowIndex ?? 0) + 1;
  if (rows.length <= startIdx) {
    return { transactions: [], badRows: [], totalDataRows: 0 };
  }

  const dataRows = rows.slice(startIdx);
  const transactions: Transaction[] = [];
  const badRows: BadRow[] = [];
  let countedDataRows = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    if (isBankFooterOrNoiseRow(row)) {
      continue;
    }

    countedDataRows++;
    const rowNumber = startIdx + i + 1;
    const rawLine = row.join(', ');

    const rawDate = row[mapping.dateCol] ?? '';
    const rawNarration = (row[mapping.narrationCol] ?? '').trim();

    const parsedDate = parseIndianDate(rawDate);
    if (!parsedDate) {
      badRows.push({
        rowNumber,
        raw: rawLine,
        reason: `Unrecognised date "${rawDate || '(empty)'}"`,
      });
      continue;
    }

    if (!rawNarration) {
      badRows.push({
        rowNumber,
        raw: rawLine,
        reason: 'Missing narration / description',
      });
      continue;
    }

    let amount = 0;
    let type: 'debit' | 'credit' = 'debit';

    if (mapping.mode === 'split') {
      const wRaw = mapping.withdrawalCol !== undefined ? row[mapping.withdrawalCol] : '';
      const dRaw = mapping.depositCol !== undefined ? row[mapping.depositCol] : '';
      const withdrawal = parseInrNumber(wRaw);
      const deposit = parseInrNumber(dRaw);

      const hasW = withdrawal !== null && Math.abs(withdrawal) > 0;
      const hasD = deposit !== null && Math.abs(deposit) > 0;

      if (!hasW && !hasD) {
        badRows.push({
          rowNumber,
          raw: rawLine,
          reason: 'Both withdrawal and deposit amounts are empty or invalid',
        });
        continue;
      }

      if (hasD && !hasW) {
        amount = Math.abs(deposit!);
        type = 'credit';
      } else {
        amount = Math.abs(withdrawal!);
        type = 'debit';
      }
    } else {
      const aRaw = mapping.amountCol !== undefined ? row[mapping.amountCol] : '';
      const parsedAmount = parseInrNumber(aRaw);
      if (parsedAmount === null || parsedAmount === 0) {
        badRows.push({
          rowNumber,
          raw: rawLine,
          reason: `Invalid amount "${aRaw || '(empty)'}"`,
        });
        continue;
      }

      const typeCell =
        mapping.typeCol !== undefined ? (row[mapping.typeCol] ?? '').trim().toLowerCase() : '';
      const isExplicitCredit =
        /\(?\bcr\.?\)?$/i.test(aRaw.trim()) || /^(cr|credit|deposit|in)$/.test(typeCell);
      const isExplicitDebit =
        /\(?\bdr\.?\)?$/i.test(aRaw.trim()) || /^(dr|debit|withdrawal|out)$/.test(typeCell);

      if (isExplicitCredit) {
        type = 'credit';
        amount = Math.abs(parsedAmount);
      } else if (isExplicitDebit || parsedAmount < 0) {
        type = 'debit';
        amount = Math.abs(parsedAmount);
      } else {
        const lower = rawNarration.toLowerCase();
        if (
          /\b(salary|neft\s*cr|imps\s*cr|rtgs\s*cr|upi\/cr|refund|cashback|interest\s*cr|dividend)\b/.test(
            lower
          )
        ) {
          type = 'credit';
        } else {
          type = 'debit';
        }
        amount = Math.abs(parsedAmount);
      }
    }

    const balanceVal =
      mapping.balanceCol !== undefined ? parseInrNumber(row[mapping.balanceCol]) : null;

    transactions.push({
      id: `tx_${parsedDate}_${i}_${Math.round(amount)}`,
      date: parsedDate,
      narration: rawNarration,
      cleanMerchant: cleanMerchantName(rawNarration),
      amount: Math.round(amount * 100) / 100,
      type,
      balance: balanceVal !== null ? balanceVal : undefined,
      category: 'Other',
      categorySource: 'uncategorised',
    });
  }

  transactions.sort((a, b) => b.date.localeCompare(a.date));

  return {
    transactions,
    badRows,
    totalDataRows: countedDataRows,
  };
}

/**
 * Merges newly imported transactions into an existing tracker without creating exact duplicates.
 * Keeps existing user/AI categorisations intact and returns counts of added vs skipped duplicates.
 */
export function mergeTransactionsWithDedup(
  existing: Transaction[],
  incoming: Transaction[]
): { merged: Transaction[]; addedCount: number; skippedDuplicates: number } {
  const fingerprint = (tx: Transaction) =>
    `${tx.date}|${tx.type}|${tx.amount.toFixed(2)}|${tx.narration.trim().toUpperCase()}`;

  // Use multiset counts so genuine same-day duplicate charges in a single statement are preserved
  const existingCounts = new Map<string, number>();
  for (const tx of existing) {
    const key = fingerprint(tx);
    existingCounts.set(key, (existingCounts.get(key) ?? 0) + 1);
  }

  const seenIncoming = new Map<string, number>();
  const added: Transaction[] = [];
  let skippedDuplicates = 0;

  for (const tx of incoming) {
    const key = fingerprint(tx);
    const seen = (seenIncoming.get(key) ?? 0) + 1;
    seenIncoming.set(key, seen);

    if (seen <= (existingCounts.get(key) ?? 0)) {
      skippedDuplicates++;
      continue;
    }
    added.push({
      ...tx,
      id: `${tx.id}_m${added.length}`,
    });
  }

  const merged = [...added, ...existing].sort((a, b) => b.date.localeCompare(a.date));
  return { merged, addedCount: added.length, skippedDuplicates };
}

/**
 * Serialises current tracker transactions into a clean downloadable CSV string.
 */
export function exportTransactionsToCsv(transactions: Transaction[]): string {
  const esc = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const lines = ['Date,Merchant,Narration,Category,Source,Type,Amount (INR)'];
  for (const tx of transactions) {
    lines.push(
      [
        tx.date,
        esc(tx.cleanMerchant),
        esc(tx.narration),
        esc(tx.category),
        tx.categorySource,
        tx.type,
        tx.amount.toFixed(2),
      ].join(',')
    );
  }
  return lines.join('\n');
}
