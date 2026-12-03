import { Category, CustomRule, Transaction } from './types';

interface KeywordRule {
  category: Category;
  keywords: string[];
  label: string;
}

/**
 * Layer 1: Deterministic keyword dictionary tailored to Indian UPI & bank narrations.
 * Order matters: specific merchants (e.g. Swiggy Instamart, Blinkit, SIP) precede broader terms.
 */
export const INDIAN_MERCHANT_RULES: KeywordRule[] = [
  {
    category: 'Groceries',
    label: 'Grocery / quick-commerce keyword',
    keywords: [
      'SWIGGY INSTAMART',
      'INSTAMART',
      'BLINKIT',
      'ZEPTO',
      'BIGBASKET',
      'BBDAILY',
      'DMART',
      'RELIANCE FRESH',
      'RELIANCE SMART',
      'MORE SUPERMARKET',
      'SPENCERS',
      'COUNTRY DELIGHT',
      'MILKBASKET',
      'KIRANA',
      'SUPERMARKET',
      'VEGETABLE',
      'FRUITS',
      'DAIRY',
    ],
  },
  {
    category: 'Food & Dining',
    label: 'Food delivery / cafe keyword',
    keywords: [
      'SWIGGY',
      'ZOMATO',
      'EATSURE',
      'DOMINOS',
      'PIZZA HUT',
      'MCDONALDS',
      'KFC',
      'BURGER KING',
      'STARBUCKS',
      'THIRD WAVE',
      'BLUE TOKAI',
      'CHAAYOS',
      'CHAI POINT',
      'CAFE',
      'BAKERY',
      'RESTAURANT',
      'BIRYANI',
      'TIFFIN',
      'CANTEEN',
      'MESS',
      'DARSHINI',
      'UDUPI',
    ],
  },
  {
    category: 'Rent',
    label: 'Rent / housing keyword',
    keywords: [
      'HOUSE RENT',
      'FLAT RENT',
      'PG RENT',
      'RENTAL',
      'NOBROKER',
      'STANZA LIVING',
      'ZOLO STAYS',
      'NESTAWAY',
      'LANDLORD',
      'SOCIETY MAINT',
      'RENT',
    ],
  },
  {
    category: 'Investments',
    label: 'SIP / mutual fund / investment keyword',
    keywords: [
      'ZERODHA',
      'GROWW',
      'KUVERA',
      'COIN BY ZERODHA',
      'UPSTOX',
      'INDMONEY',
      'MUTUAL FUND',
      'INDIAN CLEARING CORP',
      'ICCL',
      'BSE STAR',
      'NSE MF',
      'PPF',
      'NPS',
      'ELSS',
      'RECURRING DEPOSIT',
      'RD INSTALLMENT',
      'SIP',
    ],
  },
  {
    category: 'Subscriptions',
    label: 'Subscription service keyword',
    keywords: [
      'NETFLIX',
      'SPOTIFY',
      'YOUTUBE PREMIUM',
      'AMAZON PRIME',
      'HOTSTAR',
      'JIOHOTSTAR',
      'SONYLIV',
      'ZEE5',
      'APPLE.COM/BILL',
      'GOOGLE ONE',
      'ICLOUD',
      'CHATGPT',
      'LINKEDIN PREMIUM',
      'AUDIBLE',
      'CULT.FIT',
      'CULTFIT',
      'CUREFIT',
      'GYM MEMBERSHIP',
    ],
  },
  {
    category: 'Bills & Utilities',
    label: 'Telecom / utility / EMI keyword',
    keywords: [
      'JIOFIBER',
      'JIO PREPAID',
      'JIO POSTPAID',
      'RELIANCE JIO',
      'JIO',
      'AIRTEL',
      'VI POSTPAID',
      'VODAFONE',
      'ACT FIBERNET',
      'BSNL',
      'BESCOM',
      'TATA POWER',
      'ADANI ELECTRICITY',
      'MAHADISCOM',
      'ELECTRICITY',
      'GAS BILL',
      'INDANE',
      'HP GAS',
      'BHARAT GAS',
      'WATER BILL',
      'BROADBAND',
      'WIFI',
      'RECHARGE',
      'BBPS',
      'EMI',
      'CREDIT CARD BILL',
      'CRED CLUB',
    ],
  },
  {
    category: 'Transport',
    label: 'Commute / travel keyword',
    keywords: [
      'UBER',
      'OLA',
      'RAPIDO',
      'NAMMA YATRI',
      'BLUSMART',
      'IRCTC',
      'METRO RAIL',
      'NCMC',
      'DMRC',
      'BMRCL',
      'REDBUS',
      'MAKEMYTRIP',
      'GOIBIBO',
      'INDIGO',
      'AIR INDIA',
      'INDIAN OIL',
      'HPCL',
      'BPCL',
      'PETROL',
      'FUEL',
      'FASTAG',
      'AUTO FARE',
      'CAB',
    ],
  },
  {
    category: 'Shopping',
    label: 'E-commerce / retail keyword',
    keywords: [
      'AMAZON',
      'FLIPKART',
      'MYNTRA',
      'AJIO',
      'NYKAA',
      'MEESHO',
      'DECATHLON',
      'CROMA',
      'RELIANCE DIGITAL',
      'WESTSIDE',
      'ZUDIO',
      'UNIQLO',
      'H&M',
      'LENSKART',
      'IKEAS',
      'IKEA',
      'TATA CLIQ',
    ],
  },
  {
    category: 'Entertainment',
    label: 'Movies / outings keyword',
    keywords: [
      'BOOKMYSHOW',
      'PVR',
      'INOX',
      'CINEPOLIS',
      'DISTRICT BY ZOMATO',
      'BOWLING',
      'CONCERT',
      'EVENT',
      'GAMING',
      'STEAM',
      'PLAYSTATION',
    ],
  },
  {
    category: 'Health',
    label: 'Medical / pharmacy keyword',
    keywords: [
      'APOLLO PHARMACY',
      'APOLLO',
      '1MG',
      'PHARMEASY',
      'NETMEDS',
      'PRACTO',
      'MEDPLUS',
      'DIAGNOSTICS',
      'LAL PATH',
      'HOSPITAL',
      'CLINIC',
      'PHARMACY',
      'DENTAL',
      'DOCTOR',
    ],
  },
  {
    category: 'Education',
    label: 'Courses / books keyword',
    keywords: [
      'COURSERA',
      'UDEMY',
      'UNACADEMY',
      'SCALER',
      'UPGRAD',
      'BOOKS',
      'CROSSWORD',
      'EXAM FEE',
      'TUITION',
      'CERTIFICATION',
    ],
  },
  {
    category: 'Cash',
    label: 'ATM / cash withdrawal keyword',
    keywords: ['ATM WDL', 'ATM CASH', 'NFS/CASH', 'CASH WDL', 'ATM WITHDRAWAL', 'SELF CHEQUE'],
  },
  {
    category: 'Transfers',
    label: 'Bank transfer / salary / peer transfer keyword',
    keywords: [
      'NEFT SALARY',
      'SALARY',
      'PAYROLL',
      'NEFT',
      'IMPS',
      'RTGS',
      'TRANSFER TO',
      'FAMILY',
      'MOM',
      'DAD',
      'HOME TRANSFER',
      'SPLITWISE',
    ],
  },
];

/**
 * Strips UPI prefixes, bank routing codes, reference IDs, and VPA handles so we get a clean,
 * human-readable merchant name that NEVER contains account numbers, dates, or amounts.
 */
export function cleanMerchantName(narration: string): string {
  const raw = narration.trim();
  if (!raw) return 'Unknown Merchant';

  // Common UPI slash format: UPI/DR/123456789/MERCHANT NAME/BANK/vpa@okaxis/remark
  if (/^upi[\s/-]/i.test(raw)) {
    const parts = raw
      .split(/[/-]+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const candidate = parts.find((part) => {
      const upper = part.toUpperCase();
      if (['UPI', 'DR', 'CR', 'P2M', 'P2P', 'PAY', 'REV'].includes(upper)) return false;
      if (/^\d{5,}$/.test(part)) return false; // numeric reference id
      if (/@/.test(part)) return false; // VPA handle
      if (/^(HDFC|ICIC|SBIN|AXIS|UTIB|KKBK|YESB|PYTM|OKICICI|OKHDFCBANK|OKAXIS|OKSBI)$/.test(upper)) {
        return false;
      }
      return /[a-zA-Z]{2,}/.test(part);
    });

    if (candidate) {
      return toDisplayCase(candidate.replace(/\s+/g, ' ').trim());
    }
  }

  // Strip long digits, card numbers, dates, and trailing bank codes
  const sanitized = raw
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/\b(POS|ECOM|ACH|NACH|INB|MOB|TXN|REF|NO)\b/gi, ' ')
    .replace(/[@/*#_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return sanitized ? toDisplayCase(sanitized.slice(0, 42)) : 'Unknown Merchant';
}

function toDisplayCase(str: string): string {
  return str
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      if (['upi', 'atm', 'wdl', 'neft', 'imps', 'sip', 'emi', 'irctc', 'pvr', 'kfc', 'bbps'].includes(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Strips any potential numbers/dates before sending merchant text to Gemini Layer 2.
 * Enforces the privacy rule: ONLY merchant narration text goes to Gemini.
 */
export function sanitizeNarrationForAI(narration: string): string {
  const cleaned = cleanMerchantName(narration);
  return cleaned
    .replace(/\d+/g, '')
    .replace(/[₹$]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesKeyword(haystackUpper: string, keywordUpper: string): boolean {
  if (keywordUpper.length <= 4) {
    // Word-boundary match for short keywords like JIO, OLA, SIP, EMI, RENT, CAB, PPF, NPS
    const escaped = keywordUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`).test(haystackUpper);
  }
  return haystackUpper.includes(keywordUpper);
}

/**
 * Categorises a single transaction using:
 * 1. User's custom remembered rules (highest priority)
 * 2. Layer 1 deterministic Indian merchant keyword dictionary
 * Otherwise leaves it as 'uncategorised' (Category: 'Other') for optional Layer 2 Gemini classification.
 */
export function categoriseTransactionLayer1(
  tx: Transaction,
  customRules: CustomRule[]
): Transaction {
  const haystack = `${tx.narration} ${tx.cleanMerchant}`.toUpperCase();

  // Priority 1: User-remembered custom rules
  for (const rule of customRules) {
    if (rule.pattern && haystack.includes(rule.pattern.toUpperCase())) {
      return {
        ...tx,
        category: rule.category,
        categorySource: 'user',
        categoryReason: `Matched your saved rule "${rule.pattern}"`,
      };
    }
  }

  // Keep existing AI classification if no custom rule overrides it
  if (tx.categorySource === 'ai') {
    return tx;
  }

  // Priority 2: Layer 1 Indian merchant keyword dictionary
  for (const group of INDIAN_MERCHANT_RULES) {
    for (const kw of group.keywords) {
      if (matchesKeyword(haystack, kw)) {
        return {
          ...tx,
          category: group.category,
          categorySource: 'rule',
          categoryReason: `Matched "${kw}" (${group.label})`,
        };
      }
    }
  }

  return {
    ...tx,
    category: 'Other',
    categorySource: 'uncategorised',
    categoryReason: 'No rule match — ready for Gemini Layer 2 classification',
  };
}

export function categoriseAllLayer1(
  transactions: Transaction[],
  customRules: CustomRule[]
): Transaction[] {
  return transactions.map((tx) => categoriseTransactionLayer1(tx, customRules));
}

export interface AiClassificationItem {
  merchantText: string;
  category: Category;
  reason: string;
}

/**
 * Applies Layer 2 Gemini classifications onto unmatched transactions without overwriting user rules.
 */
export function applyAiClassifications(
  transactions: Transaction[],
  results: AiClassificationItem[]
): Transaction[] {
  const byMerchant = new Map<string, AiClassificationItem>();
  for (const r of results) {
    byMerchant.set(r.merchantText.toUpperCase().trim(), r);
  }

  return transactions.map((tx) => {
    if (tx.categorySource === 'user') return tx;
    const key = sanitizeNarrationForAI(tx.narration).toUpperCase().trim();
    const match = byMerchant.get(key);
    if (!match) return tx;
    return {
      ...tx,
      category: match.category,
      categorySource: 'ai',
      categoryReason: match.reason,
    };
  });
}

/**
 * Creates a reusable custom rule from a user's manual correction on a transaction.
 */
export function createCustomRuleFromTransaction(
  tx: Transaction,
  newCategory: Category
): CustomRule {
  const pattern = tx.cleanMerchant.trim().toUpperCase();
  return {
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    pattern,
    category: newCategory,
    createdAt: new Date().toISOString(),
  };
}
