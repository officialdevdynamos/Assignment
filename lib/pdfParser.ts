import { BadRow, ParseResult, Transaction } from './types';
import { detectIndianBankName, parseIndianDate, parseInrNumber } from './parser';
import { cleanMerchantName } from './categoriser';

export interface PdfTextCell {
  text: string;
  x: number;
}

export interface PdfTextRow {
  pageNumber: number;
  text: string;
  cells: PdfTextCell[];
}

export interface PdfExtractionResult {
  rows: PdfTextRow[];
  pageCount: number;
}

export interface PdfParseResult extends ParseResult {
  pageCount: number;
  openingBalance?: number;
  extractedLineCount: number;
  detectedBank?: string;
}

export class PdfPasswordError extends Error {
  code: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD';

  constructor(code: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD', message: string) {
    super(message);
    this.name = 'PdfPasswordError';
    this.code = code;
  }
}

const LEADING_DATE_REGEX =
  /^(?:\d{1,4}\s+)?(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[\s-]+[A-Za-z]{3,4}[\s-]+\d{2,4})(?=\s|$)/;

const SKIP_LINE_PATTERNS: RegExp[] = [
  /^page\s+\d+(\s+of\s+\d+)?$/i,
  /statement\s+(of\s+account|period|summary|generated)/i,
  /account\s*(no|number|holder|type|summary)/i,
  /\b(ifsc|micr|branch\s+code|cust\s*id|customer\s*id|ckyc|nominee)\b/i,
  /^(total|grand\s+total|closing\s+balance|brought\s+forward|carried\s+forward)\b/i,
  /^date\s+(narration|description|particulars|value\s*date)/i,
  /computer\s+generated\s+statement/i,
  /end\s+of\s+statement/i,
];

interface AmountCandidate {
  raw: string;
  value: number;
  x: number;
  explicitType?: 'debit' | 'credit';
  startIdx: number;
}

function isHeaderRow(text: string): boolean {
  const lower = text.toLowerCase();
  const hasDate = /\bdate\b/.test(lower);
  const hasNarr = /\b(narration|description|particulars|remarks|details)\b/.test(lower);
  const hasAmt = /\b(withdrawal|debit|deposit|credit|amount|balance)\b/.test(lower);
  return hasDate && (hasNarr || hasAmt);
}

function shouldSkipLine(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/^[-_=*.\s]+$/.test(trimmed)) return true;
  return SKIP_LINE_PATTERNS.some((rx) => rx.test(trimmed));
}

function isOpeningBalanceLine(text: string): number | null {
  if (!/opening\s+balance|balance\s+b\/f|b\/f\s+balance/i.test(text)) return null;
  const matches = text.match(/[+-]?(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?/gi);
  if (!matches || matches.length === 0) return null;
  const val = parseInrNumber(matches[matches.length - 1]);
  return val !== null ? Math.abs(val) : null;
}

/**
 * Extracts plausible monetary amount tokens from the right side of a row,
 * avoiding numeric UPI reference IDs (like UPI/DR/428910/SWIGGY) in the narration.
 */
function extractAmountCandidates(
  row: PdfTextRow,
  bodyAfterDate: string,
  minAmountX: number | null,
  includeFirstCell = false
): AmountCandidate[] {
  // Prefer cell-based extraction when PDF.js provided horizontal cell coordinates
  if (row.cells.length >= (includeFirstCell ? 1 : 2)) {
    const startCell = includeFirstCell ? 0 : 1;
    const cellCandidates: AmountCandidate[] = [];
    for (let i = startCell; i < row.cells.length; i++) {
      const cell = row.cells[i];
      const trimmed = cell.text.trim();
      if (!trimmed) continue;

      const moneyCellMatch = trimmed.match(
        /^([+-]?(?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?|\(\d[\d,]*(?:\.\d{1,2})?\))(?:\s*(dr|cr)\.?)?$/i
      );

      if (!moneyCellMatch) {
        // Check if a long narration cell absorbed a trailing decimal/comma amount (e.g. "HOUSE RENT 11,500.00")
        const trailingMoney = trimmed.match(
          /\s+([+-]?(?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2}))(?:\s*(dr|cr)\.?)?$/i
        );
        if (trailingMoney) {
          const parsedTrailing = parseInrNumber(trailingMoney[0]);
          if (parsedTrailing !== null) {
            const flag = trailingMoney[2]?.toLowerCase();
            let explicitType: 'debit' | 'credit' | undefined;
            if (flag === 'dr' || parsedTrailing < 0) explicitType = 'debit';
            else if (flag === 'cr') explicitType = 'credit';
            const rawToken = trailingMoney[0].trim();
            cellCandidates.push({
              raw: rawToken,
              value: Math.abs(parsedTrailing),
              x: cell.x,
              explicitType,
              startIdx: Math.max(0, bodyAfterDate.lastIndexOf(rawToken)),
            });
          }
        }
        continue;
      }

      const hasDecimalOrCommaOrMarker =
        /[.,₹()]|rs\.?|inr|\b(dr|cr)\b|^[+-]/i.test(trimmed);
      const inAmountZone = minAmountX !== null && cell.x >= minAmountX - 25;

      // Reject plain 6+ digit integer tokens outside the amount zone (likely UPI/cheque ref numbers)
      if (!hasDecimalOrCommaOrMarker && !inAmountZone) {
        continue;
      }
      if (!hasDecimalOrCommaOrMarker && /^\d{6,}$/.test(trimmed)) {
        continue;
      }

      const parsed = parseInrNumber(trimmed);
      if (parsed === null) continue;

      const explicitFlag = moneyCellMatch[2]?.toLowerCase();
      let explicitType: 'debit' | 'credit' | undefined;
      if (explicitFlag === 'dr' || parsed < 0) explicitType = 'debit';
      else if (explicitFlag === 'cr') explicitType = 'credit';

      cellCandidates.push({
        raw: trimmed,
        value: Math.abs(parsed),
        x: cell.x,
        explicitType,
        startIdx: Math.max(0, bodyAfterDate.lastIndexOf(trimmed)),
      });
    }

    if (cellCandidates.length > 0) {
      return cellCandidates;
    }
  }

  // Fallback regex extraction on plain text line (strictly requiring decimal, comma, ₹, sign, or Dr/Cr)
  const regex =
    /(?:^|\s)([+-]?(?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2})|\(\d[\d,]*(?:\.\d{1,2})?\))(?:\s*(dr|cr)\.?)?(?=\s|$)/gi;
  const results: AmountCandidate[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(bodyAfterDate)) !== null) {
    const fullRaw = m[0].trim();
    const parsed = parseInrNumber(fullRaw);
    if (parsed === null) continue;
    const flag = m[2]?.toLowerCase();
    let explicitType: 'debit' | 'credit' | undefined;
    if (flag === 'dr' || parsed < 0) explicitType = 'debit';
    else if (flag === 'cr') explicitType = 'credit';

    results.push({
      raw: fullRaw,
      value: Math.abs(parsed),
      x: 0,
      explicitType,
      startIdx: m.index,
    });
  }

  return results;
}

interface PendingEntry {
  rowNumber: number;
  date: string;
  rawLines: string[];
  narrationParts: string[];
  candidates: AmountCandidate[];
}

/**
 * Pure, deterministic parser that converts extracted PDF visual lines into Transactions + BadRows.
 * Works on HDFC, ICICI, SBI, Axis, Kotak, and generic tabular bank statements (ascending or descending).
 */
export function parseBankStatementLines(
  rows: PdfTextRow[],
  pageCount = 1
): PdfParseResult {
  let withdrawalX: number | null = null;
  let depositX: number | null = null;
  let balanceX: number | null = null;
  let minAmountX: number | null = null;
  let openingBalance: number | undefined;

  // Pass 1: Detect column X positions from statement header row and optional opening balance
  for (const row of rows) {
    if (openingBalance === undefined) {
      const ob = isOpeningBalanceLine(row.text);
      if (ob !== null) openingBalance = ob;
    }

    if (isHeaderRow(row.text)) {
      for (const cell of row.cells) {
        const lower = cell.text.toLowerCase();
        if (/(withdrawal|debit|dr\s*amt)/.test(lower) && withdrawalX === null) {
          withdrawalX = cell.x;
        } else if (/(deposit|credit|cr\s*amt)/.test(lower) && depositX === null) {
          depositX = cell.x;
        } else if (/balance/.test(lower) && balanceX === null) {
          balanceX = cell.x;
        } else if (/amount/.test(lower) && minAmountX === null) {
          minAmountX = cell.x;
        }
      }
      const xs = [withdrawalX, depositX, balanceX, minAmountX].filter(
        (v): v is number => v !== null
      );
      if (xs.length > 0) {
        minAmountX = Math.min(...xs);
      }
    }
  }

  // Pass 2: Group lines into logical transaction entries (supporting multi-line wrapped narrations & amounts)
  const entries: PendingEntry[] = [];
  let current: PendingEntry | null = null;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const trimmed = row.text.trim();
    if (!trimmed) continue;

    if (isHeaderRow(trimmed) || shouldSkipLine(trimmed)) {
      if (current) {
        entries.push(current);
        current = null;
      }
      continue;
    }

    const ob = isOpeningBalanceLine(trimmed);
    if (ob !== null) {
      if (openingBalance === undefined) openingBalance = ob;
      if (current) {
        entries.push(current);
        current = null;
      }
      continue;
    }

    const dateMatch = trimmed.match(LEADING_DATE_REGEX);
    const parsedDate = dateMatch ? parseIndianDate(dateMatch[1]) : null;

    if (dateMatch && parsedDate) {
      if (current) {
        entries.push(current);
      }

      let rest = trimmed.slice(dateMatch[0].length).trim();
      // Strip optional second Value Date (common in HDFC/ICICI/SBI statements)
      const secondDateMatch = rest.match(LEADING_DATE_REGEX);
      if (secondDateMatch && parseIndianDate(secondDateMatch[1])) {
        rest = rest.slice(secondDateMatch[0].length).trim();
      }

      const candidates = extractAmountCandidates(row, rest, minAmountX, false);
      let narrationText = rest;
      if (candidates.length > 0) {
        const firstAmtIdx = candidates[0].startIdx;
        if (firstAmtIdx > 0) {
          narrationText = rest.slice(0, firstAmtIdx).trim();
        } else {
          for (const c of candidates) {
            narrationText = narrationText.replace(c.raw, ' ').trim();
          }
        }
      }

      narrationText = narrationText
        .replace(/\s+\b\d{10,}\b\s*$/, '')
        .replace(/\s+\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b\s*$/, '')
        .trim();

      current = {
        rowNumber: i + 1,
        date: parsedDate,
        rawLines: [trimmed],
        narrationParts: narrationText ? [narrationText] : [],
        candidates,
      };
    } else if (current) {
      // Continuation line of a wrapped narration or split-line amount cell (up to 4 lines per txn)
      if (current.rawLines.length < 5 && trimmed.length <= 160) {
        current.rawLines.push(trimmed);
        if (current.candidates.length < 2) {
          const moreCandidates = extractAmountCandidates(row, trimmed, minAmountX, true);
          if (moreCandidates.length > 0) {
            current.candidates.push(...moreCandidates);
            let leftover = trimmed;
            for (const c of moreCandidates) {
              leftover = leftover.replace(c.raw, ' ').trim();
            }
            if (leftover) current.narrationParts.push(leftover);
            continue;
          }
        }
        current.narrationParts.push(trimmed);
      }
    }
  }

  if (current) {
    entries.push(current);
  }

  // Pass 3: Walk entries in chronological order for accurate running-balance inference
  const isDescending =
    entries.length >= 2 && entries[0].date > entries[entries.length - 1].date;
  const orderedEntries = isDescending ? [...entries].reverse() : entries;

  const transactions: Transaction[] = [];
  const badRows: BadRow[] = [];
  let prevBalance: number | undefined = isDescending ? undefined : openingBalance;

  for (let i = 0; i < orderedEntries.length; i++) {
    const entry = orderedEntries[i];
    const narration = entry.narrationParts.join(' ').replace(/\s+/g, ' ').trim();

    if (!narration) {
      badRows.push({
        rowNumber: entry.rowNumber,
        raw: entry.rawLines.join(' | '),
        reason: 'Missing narration text on dated PDF row',
      });
      continue;
    }

    if (entry.candidates.length === 0) {
      badRows.push({
        rowNumber: entry.rowNumber,
        raw: entry.rawLines.join(' | '),
        reason: 'No recognisable INR amount found on this row',
      });
      continue;
    }

    let amountCandidate = entry.candidates[0];
    let closingBalance: number | undefined;

    if (entry.candidates.length >= 2) {
      // Handle Axis/SBI trailing branch code column after Balance by matching balanceX when known
      let balanceIdx = entry.candidates.length - 1;
      if (balanceX !== null) {
        let bestDist = Infinity;
        for (let ci = 0; ci < entry.candidates.length; ci++) {
          if (entry.candidates[ci].x <= 0) continue;
          const dist = Math.abs(entry.candidates[ci].x - balanceX);
          if (dist < bestDist) {
            bestDist = dist;
            balanceIdx = ci;
          }
        }
        if (bestDist <= 75 && entry.candidates.length >= 2) {
          closingBalance = entry.candidates[balanceIdx].value;
          const others = entry.candidates.filter((_, ci) => ci !== balanceIdx);
          const nonZero = others.find((c) => c.value > 0) ?? others[0];
          if (nonZero) amountCandidate = nonZero;
        }
      } else {
        closingBalance = entry.candidates[balanceIdx].value;
        const preceding = entry.candidates.slice(0, -1);
        const nonZero = preceding.find((c) => c.value > 0) ?? preceding[0];
        if (nonZero) amountCandidate = nonZero;
      }
    }

    if (amountCandidate.value <= 0) {
      badRows.push({
        rowNumber: entry.rowNumber,
        raw: entry.rawLines.join(' | '),
        reason: 'Zero transaction amount',
      });
      continue;
    }

    // Determine debit vs credit with high accuracy
    let txType: 'debit' | 'credit' | undefined = amountCandidate.explicitType;

    // 1. Running balance delta inference (most reliable for Indian bank PDFs)
    if (!txType && prevBalance !== undefined && closingBalance !== undefined) {
      const debitDelta = Math.abs(prevBalance - amountCandidate.value - closingBalance);
      const creditDelta = Math.abs(prevBalance + amountCandidate.value - closingBalance);
      if (debitDelta <= 1.5 && debitDelta < creditDelta) {
        txType = 'debit';
      } else if (creditDelta <= 1.5 && creditDelta < debitDelta) {
        txType = 'credit';
      }
    }

    // 2. Column X-coordinate comparison against Withdrawal / Deposit headers
    if (!txType && withdrawalX !== null && depositX !== null && amountCandidate.x > 0) {
      const distW = Math.abs(amountCandidate.x - withdrawalX);
      const distD = Math.abs(amountCandidate.x - depositX);
      txType = distD < distW ? 'credit' : 'debit';
    }

    // 3. Fallback keyword heuristic
    if (!txType) {
      const lower = narration.toLowerCase();
      if (
        /\b(salary|neft\s*cr|imps\s*cr|rtgs\s*cr|upi\/cr|refund|cashback|interest\s*cr|dividend|credit\s+int|reversal)\b/.test(
          lower
        )
      ) {
        txType = 'credit';
      } else {
        txType = 'debit';
      }
    }

    if (closingBalance !== undefined) {
      prevBalance = closingBalance;
    }

    transactions.push({
      id: `pdf_${entry.date}_${i}_${Math.round(amountCandidate.value)}`,
      date: entry.date,
      narration,
      cleanMerchant: cleanMerchantName(narration),
      amount: Math.round(amountCandidate.value * 100) / 100,
      type: txType,
      balance: closingBalance,
      category: 'Other',
      categorySource: 'uncategorised',
    });
  }

  transactions.sort((a, b) => b.date.localeCompare(a.date));

  const detectedBank = detectIndianBankName(
    rows
      .slice(0, 15)
      .map((r) => r.text)
      .join('\n')
  );

  return {
    transactions,
    badRows,
    totalDataRows: entries.length,
    pageCount,
    openingBalance,
    extractedLineCount: rows.length,
    detectedBank,
  };
}

/**
 * Extracts visual text rows from a PDF File 100% locally inside the browser using pdfjs-dist.
 * Never transmits the raw PDF or password over the network.
 */
export async function extractPdfTextRows(
  file: File,
  password?: string
): Promise<PdfExtractionResult> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await file.arrayBuffer();
  const data = new Uint8Array(arrayBuffer);

  let pdfDoc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data,
      password: password || undefined,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name;
    const code = (err as { code?: number })?.code;
    if (name === 'PasswordException') {
      if (code === 2) {
        throw new PdfPasswordError(
          'INCORRECT_PASSWORD',
          'Incorrect PDF password. Please check your bank statement password and try again.'
        );
      }
      throw new PdfPasswordError(
        'PASSWORD_REQUIRED',
        'This bank statement PDF is password-protected. Enter the password to unlock it locally in your browser.'
      );
    }
    throw new Error(
      'Unable to read this PDF file. Ensure it is a valid, uncorrupted bank statement PDF.'
    );
  }

  const allRows: PdfTextRow[] = [];
  const pageCount = pdfDoc.numPages;

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();

    interface PositionedChunk {
      str: string;
      x: number;
      y: number;
      width: number;
    }

    const chunks: PositionedChunk[] = [];
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str.trim();
      if (!str) continue;
      const x = Array.isArray(item.transform) ? Number(item.transform[4]) || 0 : 0;
      const y = Array.isArray(item.transform) ? Number(item.transform[5]) || 0 : 0;
      const width = typeof item.width === 'number' ? item.width : str.length * 5;
      chunks.push({ str, x, y, width });
    }

    // Group chunks into visual lines by Y-coordinate (top-to-bottom: higher Y first in PDF space)
    chunks.sort((a, b) => {
      if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
      return a.x - b.x;
    });

    const lineGroups: PositionedChunk[][] = [];
    for (const chunk of chunks) {
      const existing = lineGroups.find(
        (group) => Math.abs(group[0].y - chunk.y) <= 4.5
      );
      if (existing) {
        existing.push(chunk);
      } else {
        lineGroups.push([chunk]);
      }
    }

    for (const group of lineGroups) {
      group.sort((a, b) => a.x - b.x);

      // Merge adjacent text chunks only for tight word gaps (<8px) and never fuse standalone amounts into narration text
      const isMoneyChunk = (s: string) =>
        /^[+-]?(?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2})(?:\s*(?:dr|cr)\.?)?$/i.test(
          s.trim()
        );

      const cells: PdfTextCell[] = [];
      for (let ci = 0; ci < group.length; ci++) {
        const chunk = group[ci];
        const prev = cells[cells.length - 1];
        const prevChunk = ci > 0 ? group[ci - 1] : undefined;
        const gap = prevChunk ? chunk.x - (prevChunk.x + prevChunk.width) : Infinity;
        const canMerge =
          Boolean(prev && prevChunk) &&
          gap < 8 &&
          !isMoneyChunk(chunk.str) &&
          !isMoneyChunk(prevChunk!.str);

        if (canMerge && prev) {
          prev.text = `${prev.text} ${chunk.str}`.replace(/\s+/g, ' ').trim();
        } else {
          cells.push({ text: chunk.str, x: Math.round(chunk.x) });
        }
      }

      const text = cells.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim();
      if (text) {
        allRows.push({ pageNumber: p, text, cells });
      }
    }
  }

  return { rows: allRows, pageCount };
}

/**
 * Convenience wrapper combining browser PDF extraction + deterministic Indian bank statement parsing.
 */
export async function parseBankPdfFile(
  file: File,
  password?: string
): Promise<PdfParseResult> {
  const { rows, pageCount } = await extractPdfTextRows(file, password);
  return parseBankStatementLines(rows, pageCount);
}
