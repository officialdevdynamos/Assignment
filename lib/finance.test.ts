import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCsv, parseCsvWithMapping, parseIndianDate, parseInrNumber } from './parser';
import {
  applyAiClassifications,
  categoriseAllLayer1,
  cleanMerchantName,
  createCustomRuleFromTransaction,
  sanitizeNarrationForAI,
} from './categoriser';
import { generateInsights } from './insights';
import { computeBudgetPlan, DEFAULT_BUDGET_CONFIG } from './budget';
import { buildSyntheticIndianStatementCsv } from './sampleData';
import { buildChatSummaryContext, computeMonthlySummary, getAvailableMonths } from './summary';
import { parseBankStatementLines, PdfTextRow } from './pdfParser';

test('parseIndianDate handles DD/MM/YYYY, YYYY-MM-DD, and DD-MMM-YYYY', () => {
  assert.equal(parseIndianDate('14/11/2026'), '2026-11-14');
  assert.equal(parseIndianDate('2026-09-01'), '2026-09-01');
  assert.equal(parseIndianDate('05-Oct-2026'), '2026-10-05');
  assert.equal(parseIndianDate('31/02/2026'), null);
  assert.equal(parseIndianDate('not-a-date'), null);
});

test('parseInrNumber parses Indian formatted commas, ₹ symbol, and negatives', () => {
  assert.equal(parseInrNumber('1,25,000.50'), 125000.5);
  assert.equal(parseInrNumber('₹ 485'), 485);
  assert.equal(parseInrNumber('(1,200)'), -1200);
  assert.equal(parseInrNumber(''), null);
  assert.equal(parseInrNumber('abc'), null);
});

test('CSV parser handles generic schema, custom column mapping, and bad rows gracefully', () => {
  const messyCsv = [
    'TxnDay,Particulars,INR_Val',
    '12/11/2026,"UPI/DR/123456/SWIGGY/HDFC",-350',
    'BAD_DATE,"UPI/DR/123457/ZOMATO/HDFC",-400',
    '13/11/2026,"",500',
    '14/11/2026,"NEFT SALARY ACME",38000',
  ].join('\n');

  const preview = inspectCsv(messyCsv);
  assert.equal(preview.autoDetected, false);
  assert.equal(preview.headers.length, 3);

  const result = parseCsvWithMapping(messyCsv, {
    dateCol: 0,
    narrationCol: 1,
    mode: 'single',
    amountCol: 2,
  });

  assert.equal(result.transactions.length, 2);
  assert.equal(result.badRows.length, 2);
  const salary = result.transactions.find((t) => t.narration.includes('SALARY'));
  assert.equal(salary?.type, 'credit');
  assert.equal(salary?.amount, 38000);
});

test('categoriser Layer 1 matches Indian merchants, cleans UPI noise, and respects custom rules', () => {
  assert.equal(
    cleanMerchantName('UPI/DR/428910/SWIGGY INSTAMART/HDFC/pay@okhdfcbank'),
    'Swiggy Instamart'
  );
  assert.equal(
    sanitizeNarrationForAI('UPI/DR/941822/KALA ATELIER STUDIO 4650/YESB'),
    'Kala Atelier Studio'
  );

  const csv = [
    'Date,Narration,Withdrawal,Deposit,Balance',
    '01/11/2026,"UPI/DR/111111/SWIGGY INSTAMART/HDFC",520,,20000',
    '02/11/2026,"UPI/DR/222222/SWIGGY/HDFC",320,,19680',
    '03/11/2026,"UPI/DR/333333/KALA ATELIER STUDIO/YESB",4650,,15030',
  ].join('\n');

  const parsed = parseCsvWithMapping(csv, inspectCsv(csv).suggestedMapping);
  const categorised = categoriseAllLayer1(parsed.transactions, []);

  const instamart = categorised.find((t) => t.narration.includes('INSTAMART'));
  const swiggy = categorised.find((t) => t.cleanMerchant === 'Swiggy');
  const unknown = categorised.find((t) => t.narration.includes('KALA ATELIER'));

  assert.equal(instamart?.category, 'Groceries');
  assert.equal(swiggy?.category, 'Food & Dining');
  assert.equal(unknown?.categorySource, 'uncategorised');

  // Apply Layer 2 AI result
  const withAi = applyAiClassifications(categorised, [
    {
      merchantText: 'Kala Atelier Studio',
      category: 'Shopping',
      reason: 'Boutique studio / craft retail merchant',
    },
  ]);
  const aiTx = withAi.find((t) => t.narration.includes('KALA ATELIER'));
  assert.equal(aiTx?.category, 'Shopping');
  assert.equal(aiTx?.categorySource, 'ai');

  // User overrides category -> remembered as custom rule overriding AI
  const rule = createCustomRuleFromTransaction(aiTx!, 'Entertainment');
  const withRule = categoriseAllLayer1(withAi, [rule]);
  const overridden = withRule.find((t) => t.narration.includes('KALA ATELIER'));
  assert.equal(overridden?.category, 'Entertainment');
  assert.equal(overridden?.categorySource, 'user');
});

test('synthetic 3-month dataset satisfies volume, anomaly, insights, and budget invariants', () => {
  const csv = buildSyntheticIndianStatementCsv();
  const preview = inspectCsv(csv);
  assert.equal(preview.autoDetected, true);

  const parsed = parseCsvWithMapping(csv, preview.suggestedMapping);
  assert.equal(parsed.badRows.length, 0);
  assert.ok(
    parsed.transactions.length >= 150 && parsed.transactions.length <= 210,
    `Expected 150-210 transactions, got ${parsed.transactions.length}`
  );

  const categorised = categoriseAllLayer1(parsed.transactions, []);
  const months = getAvailableMonths(categorised);
  assert.equal(months.length, 3);

  // Check unmatched unknown merchants exist for Layer 2 Gemini demo
  const unmatched = categorised.filter((t) => t.categorySource === 'uncategorised');
  assert.ok(unmatched.length >= 2, `Expected >=2 unmatched merchants, got ${unmatched.length}`);

  // Check deterministic insights catch duplicate, outlier, new large merchant, subscriptions, frequent food, small spends
  const flags = generateInsights(categorised);
  assert.ok(flags.some((f) => f.subtype === 'possible_duplicate'), 'Missing duplicate flag');
  assert.ok(flags.some((f) => f.subtype === 'category_outlier'), 'Missing outlier flag');
  assert.ok(flags.some((f) => f.subtype === 'new_large_merchant'), 'Missing new merchant flag');
  assert.ok(
    flags.filter((f) => f.subtype === 'recurring_subscription').length >= 3,
    'Missing recurring subscriptions'
  );
  assert.ok(flags.some((f) => f.subtype === 'high_freq_small_spend'), 'Missing high-freq food flag');
  assert.ok(flags.some((f) => f.subtype === 'small_spends_total'), 'Missing small-spends total flag');

  // Check Budget & Recommendations math
  const plan = computeBudgetPlan(categorised, DEFAULT_BUDGET_CONFIG, months[0]);
  assert.equal(plan.baselineBuckets.needs, 19000);
  assert.equal(plan.baselineBuckets.wants, 11400);
  assert.equal(plan.baselineBuckets.savings, 7600);
  assert.ok(plan.recommendations.length >= 3 && plan.recommendations.length <= 5);
  assert.ok(plan.projectedMonthlySavings > plan.currentMonthlySavings);
  assert.ok(plan.monthsToGoalProjected !== null && plan.monthsToGoalProjected > 0);

  // Check Chat Summary Context contains aggregates only (no raw narration strings)
  const summary = computeMonthlySummary(categorised, months[0]);
  assert.equal(summary.income, 38000);
  const ctx = buildChatSummaryContext(categorised, months[0], DEFAULT_BUDGET_CONFIG, plan, flags);
  assert.equal(ctx.monthlyStats.length, 3);
  assert.equal(JSON.stringify(ctx).includes('UPI/DR/'), false);
});

test('parseBankStatementLines parses HDFC/ICICI PDF rows with running balance inference and wrapped narrations', () => {
  const rows: PdfTextRow[] = [
    {
      pageNumber: 1,
      text: 'HDFC BANK STATEMENT OF ACCOUNT',
      cells: [{ text: 'HDFC BANK STATEMENT OF ACCOUNT', x: 40 }],
    },
    {
      pageNumber: 1,
      text: 'Opening Balance 20,000.00',
      cells: [
        { text: 'Opening Balance', x: 40 },
        { text: '20,000.00', x: 480 },
      ],
    },
    {
      pageNumber: 1,
      text: 'Date Narration Withdrawal Deposit Balance',
      cells: [
        { text: 'Date', x: 40 },
        { text: 'Narration', x: 110 },
        { text: 'Withdrawal', x: 320 },
        { text: 'Deposit', x: 400 },
        { text: 'Balance', x: 480 },
      ],
    },
    {
      pageNumber: 1,
      text: '01/11/2026 NEFT SALARY ACME TECH 38,000.00 58,000.00',
      cells: [
        { text: '01/11/2026', x: 40 },
        { text: 'NEFT SALARY ACME TECH', x: 110 },
        { text: '38,000.00', x: 400 },
        { text: '58,000.00', x: 480 },
      ],
    },
    {
      pageNumber: 1,
      text: '02/11/2026 UPI/DR/428910/SWIGGY/HDFC 485.00 57,515.00',
      cells: [
        { text: '02/11/2026', x: 40 },
        { text: 'UPI/DR/428910/SWIGGY/HDFC', x: 110 },
        { text: '485.00', x: 320 },
        { text: '57,515.00', x: 480 },
      ],
    },
    {
      pageNumber: 1,
      text: 'swiggy@okhdfcbank FOOD ORDER',
      cells: [{ text: 'swiggy@okhdfcbank FOOD ORDER', x: 110 }],
    },
    {
      pageNumber: 1,
      text: '05-Nov-2026 ACH/ZERODHA COIN SIP 4,000.00 Dr 53,515.00',
      cells: [
        { text: '05-Nov-2026', x: 40 },
        { text: 'ACH/ZERODHA COIN SIP', x: 110 },
        { text: '4,000.00 Dr', x: 320 },
        { text: '53,515.00', x: 480 },
      ],
    },
    {
      pageNumber: 1,
      text: '07/11/2026 CORRUPTED ROW WITHOUT AMOUNT',
      cells: [
        { text: '07/11/2026', x: 40 },
        { text: 'CORRUPTED ROW WITHOUT AMOUNT', x: 110 },
      ],
    },
    {
      pageNumber: 1,
      text: 'Page 1 of 1',
      cells: [{ text: 'Page 1 of 1', x: 250 }],
    },
  ];

  const parsed = parseBankStatementLines(rows, 1);
  assert.equal(parsed.openingBalance, 20000);
  assert.equal(parsed.transactions.length, 3);
  assert.equal(parsed.badRows.length, 1);

  const salary = parsed.transactions.find((t) => t.narration.includes('SALARY'));
  const swiggy = parsed.transactions.find((t) => t.narration.includes('SWIGGY'));
  const sip = parsed.transactions.find((t) => t.narration.includes('ZERODHA'));

  assert.equal(salary?.type, 'credit');
  assert.equal(salary?.amount, 38000);
  assert.equal(swiggy?.type, 'debit');
  assert.equal(swiggy?.amount, 485);
  assert.ok(swiggy?.narration.includes('FOOD ORDER'), 'Wrapped narration line should be joined');
  assert.equal(sip?.type, 'debit');
  assert.equal(sip?.amount, 4000);
});

test('parseBankStatementLines handles split-line mobile PDFs and reverse-chronological order', () => {
  const rows: PdfTextRow[] = [
    { pageNumber: 1, text: '09/11/2026', cells: [{ text: '09/11/2026', x: 40 }] },
    { pageNumber: 1, text: 'UPI/DR/9911/ZOMATO', cells: [{ text: 'UPI/DR/9911/ZOMATO', x: 110 }] },
    { pageNumber: 1, text: '320.00 41,680.00', cells: [{ text: '320.00', x: 320 }, { text: '41,680.00', x: 480 }] },
    { pageNumber: 1, text: '01/11/2026 NEFT SALARY 42,000.00 42,000.00', cells: [
      { text: '01/11/2026', x: 40 },
      { text: 'NEFT SALARY', x: 110 },
      { text: '42,000.00', x: 400 },
      { text: '42,000.00', x: 480 },
    ] },
  ];

  const parsed = parseBankStatementLines(rows, 1);
  assert.equal(parsed.transactions.length, 2);
  const zomato = parsed.transactions.find((t) => t.narration.includes('ZOMATO'));
  const salary = parsed.transactions.find((t) => t.narration.includes('SALARY'));
  assert.equal(zomato?.type, 'debit');
  assert.equal(zomato?.amount, 320);
  assert.equal(salary?.type, 'credit');
  assert.equal(salary?.amount, 42000);
});

test('CSV parser auto-skips HDFC/SBI bank statement preambles, footers, and supports Kotak Dr/Cr column', () => {
  const hdfcWithPreamble = [
    'HDFC BANK LIMITED',
    'Account Statement for Account No: XXXXXXXX4821',
    'Branch: Koramangala Bengaluru',
    'Statement Period: 01/11/2026 to 30/11/2026',
    '***********************************************',
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '01/11/2026,"NEFT SALARY ACME TECH",REF001,01/11/2026,,38000.00,58000.00',
    '03/11/2026,"UPI/DR/123456/SWIGGY/HDFC",REF002,03/11/2026,420.00,,57580.00',
    'STATEMENT SUMMARY',
    'Opening Balance,20000.00',
    'Closing Balance,57580.00',
  ].join('\n');

  const preview = inspectCsv(hdfcWithPreamble);
  assert.equal(preview.autoDetected, true);
  assert.equal(preview.detectedBank, 'HDFC Bank');
  assert.equal(preview.headerRowIndex, 5);

  const parsed = parseCsvWithMapping(hdfcWithPreamble, preview.suggestedMapping);
  assert.equal(parsed.transactions.length, 2);
  assert.equal(parsed.badRows.length, 0);

  // Kotak / ICICI style single Amount + separate Dr/Cr column
  const kotakCsv = [
    'Kotak Mahindra Bank Statement',
    'Transaction Date,Description,Amount,Dr/Cr,Balance',
    '01-11-2026,"NEFT SALARY",35000.00,CR,45000.00',
    '02-11-2026,"UPI/ZOMATO/ORDER",390.00,DR,44610.00',
  ].join('\n');

  const kPreview = inspectCsv(kotakCsv);
  assert.equal(kPreview.autoDetected, true);
  assert.equal(kPreview.detectedBank, 'Kotak Mahindra Bank');
  const kParsed = parseCsvWithMapping(kotakCsv, kPreview.suggestedMapping);
  assert.equal(kParsed.transactions.length, 2);
  assert.equal(kParsed.transactions.find((t) => t.narration.includes('SALARY'))?.type, 'credit');
  assert.equal(kParsed.transactions.find((t) => t.narration.includes('ZOMATO'))?.type, 'debit');
});

test('PDF parser handles Axis trailing branch column and mergeTransactionsWithDedup avoids double-counting', async () => {
  const { mergeTransactionsWithDedup } = await import('./parser');
  const axisRows: PdfTextRow[] = [
    { pageNumber: 1, text: 'AXIS BANK STATEMENT', cells: [{ text: 'AXIS BANK STATEMENT', x: 40 }] },
    {
      pageNumber: 1,
      text: 'Tran Date Particulars Debit Credit Balance Init. Br',
      cells: [
        { text: 'Tran Date', x: 40 },
        { text: 'Particulars', x: 100 },
        { text: 'Debit', x: 290 },
        { text: 'Credit', x: 350 },
        { text: 'Balance', x: 420 },
        { text: 'Init. Br', x: 500 },
      ],
    },
    {
      pageNumber: 1,
      text: '02-11-2026 UPI/P2M/BLINKIT 640.00 41,360.00 0421',
      cells: [
        { text: '02-11-2026', x: 40 },
        { text: 'UPI/P2M/BLINKIT', x: 100 },
        { text: '640.00', x: 290 },
        { text: '41,360.00', x: 420 },
        { text: '0421', x: 500 },
      ],
    },
  ];

  const axisParsed = parseBankStatementLines(axisRows, 1);
  assert.equal(axisParsed.detectedBank, 'Axis Bank');
  assert.equal(axisParsed.transactions.length, 1);
  assert.equal(axisParsed.transactions[0].amount, 640);
  assert.equal(axisParsed.transactions[0].type, 'debit');
  assert.equal(axisParsed.transactions[0].balance, 41360);

  // Merge deduplication test
  const second = { ...axisParsed.transactions[0], id: 'tx_new_1', date: '2026-11-05', amount: 250 };
  const mergedRes = mergeTransactionsWithDedup(axisParsed.transactions, [
    axisParsed.transactions[0], // duplicate of existing
    second, // brand new
  ]);
  assert.equal(mergedRes.addedCount, 1);
  assert.equal(mergedRes.skippedDuplicates, 1);
  assert.equal(mergedRes.merged.length, 2);
});



