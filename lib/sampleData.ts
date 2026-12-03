/**
 * Generates a realistic, deterministic 3-month synthetic Indian bank CSV statement
 * tailored to a first-job salaried graduate earning INR 38,000/month in Bengaluru.
 *
 * Includes:
 * - ~174 transactions across Sep, Oct, Nov 2026
 * - Realistic Indian narrations ("UPI/DR/.../SWIGGY/...", "ATM WDL", "NEFT SALARY")
 * - 4 recurring subscriptions (Netflix, Spotify, YouTube Premium, Cult.fit)
 * - 1 exact duplicate charge within 24h (Swiggy ₹485 on 12 & 13 Nov)
 * - 1 unusually large outlier spend (Amazon Electronics ₹11,499)
 * - 1 large spend at a new unknown merchant (Kala Atelier Studio ₹4,650) + 2 smaller unknown merchants
 *   to showcase both Layer 2 Gemini classification and the New Merchant anomaly detector.
 */

interface RawRow {
  date: string; // DD/MM/YYYY
  narration: string;
  withdrawal: number;
  deposit: number;
}

export function buildSyntheticIndianStatementCsv(): string {
  const rows: RawRow[] = [];

  const months = [
    { year: 2026, month: 9, label: 'SEP' },
    { year: 2026, month: 10, label: 'OCT' },
    { year: 2026, month: 11, label: 'NOV' },
  ];

  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (y: number, m: number, d: number) => `${pad(d)}/${pad(m)}/${y}`;

  // Deterministic pseudo-random helper so every load produces identical verifiable numbers
  let seed = 202611;
  const nextInt = (min: number, max: number) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return min + (seed % (max - min + 1));
  };

  let refCounter = 428100;
  const nextRef = () => {
    refCounter += 137;
    return String(refCounter);
  };

  for (let mIdx = 0; mIdx < months.length; mIdx++) {
    const { year, month, label } = months[mIdx];

    // 1. Monthly Salary Credit (INR 38,000)
    rows.push({
      date: fmtDate(year, month, 1),
      narration: `NEFT SALARY/ACME TECH LABS PVT LTD/${label}${year}`,
      withdrawal: 0,
      deposit: 38000,
    });

    // 2. Fixed Monthly Rent (INR 11,500)
    rows.push({
      date: fmtDate(year, month, 2),
      narration: `UPI/DR/${nextRef()}/NOBROKER HOUSE RENT/HDFC/landlord@okhdfcbank`,
      withdrawal: 11500,
      deposit: 0,
    });

    // 3. Monthly Mutual Fund SIP (INR 4,000)
    rows.push({
      date: fmtDate(year, month, 5),
      narration: `ACH/ZERODHA COIN SIP/ICCL/NIFTY50`,
      withdrawal: 4000,
      deposit: 0,
    });

    // 4. Bills & Utilities (JioFiber, Airtel Mobile, BESCOM Electricity)
    rows.push({
      date: fmtDate(year, month, 4),
      narration: `UPI/DR/${nextRef()}/JIOFIBER BROADBAND/BBPS/jio@okicici`,
      withdrawal: 825,
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 7),
      narration: `UPI/DR/${nextRef()}/AIRTEL PREPAID RECHARGE/AXIS/airtel@okaxis`,
      withdrawal: 349,
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 11),
      narration: `BBPS/BESCOM ELECTRICITY BILL/${label}`,
      withdrawal: 780 + mIdx * 45,
      deposit: 0,
    });

    // 5. Four Recurring Subscriptions every month
    rows.push({
      date: fmtDate(year, month, 6),
      narration: `SI/NETFLIX INDIA/AUTOPAY/SUB`,
      withdrawal: 199,
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 9),
      narration: `UPI/DR/${nextRef()}/SPOTIFY INDIA/AUTOPAY/spotify@okhdfcbank`,
      withdrawal: 119,
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 14),
      narration: `SI/YOUTUBE PREMIUM/GOOGLE PLAY`,
      withdrawal: 149,
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 18),
      narration: `UPI/DR/${nextRef()}/CULT.FIT MEMBERSHIP/ICIC/cultfit@okicici`,
      withdrawal: 1299,
      deposit: 0,
    });

    // 6. Groceries (6 orders/month: Blinkit, Zepto, Swiggy Instamart, DMart)
    const groceryMerchants = [
      'BLINKIT',
      'ZEPTO',
      'SWIGGY INSTAMART',
      'DMART READY',
      'BLINKIT',
      'ZEPTO',
    ];
    const groceryDays = [3, 8, 12, 17, 22, 27];
    for (let g = 0; g < groceryDays.length; g++) {
      rows.push({
        date: fmtDate(year, month, groceryDays[g]),
        narration: `UPI/DR/${nextRef()}/${groceryMerchants[g]}/HDFC/pay@okhdfcbank`,
        withdrawal: nextInt(260, 740),
        deposit: 0,
      });
    }

    // 7. High-Frequency Food & Dining (15 orders/month: Swiggy, Zomato, Third Wave, Chaayos, Udupi Darshini)
    const foodMerchants = [
      { name: 'SWIGGY', min: 210, max: 440 },
      { name: 'ZOMATO', min: 230, max: 470 },
      { name: 'CHAAYOS CAFE', min: 130, max: 240 },
      { name: 'UDUPI DARSHINI', min: 95, max: 180 },
      { name: 'THIRD WAVE COFFEE', min: 190, max: 295 },
    ];
    const foodDays = [2, 4, 6, 8, 9, 11, 13, 15, 16, 18, 20, 22, 24, 26, 28];
    for (let f = 0; f < foodDays.length; f++) {
      const m = foodMerchants[f % foodMerchants.length];
      rows.push({
        date: fmtDate(year, month, foodDays[f]),
        narration: `UPI/DR/${nextRef()}/${m.name}/AXIS/merchant@okaxis`,
        withdrawal: nextInt(m.min, m.max),
        deposit: 0,
      });
    }

    // 8. Transport / Commute (10 rides/month: Uber, Rapido, Ola, Namma Metro)
    const commuteMerchants = [
      { name: 'UBER INDIA', min: 145, max: 290 },
      { name: 'RAPIDO BIKE', min: 65, max: 140 },
      { name: 'BMRCL METRO RAIL', min: 50, max: 90 },
      { name: 'OLA CABS', min: 160, max: 310 },
    ];
    const commuteDays = [3, 5, 7, 10, 12, 15, 19, 21, 24, 27];
    for (let c = 0; c < commuteDays.length; c++) {
      const cm = commuteMerchants[c % commuteMerchants.length];
      rows.push({
        date: fmtDate(year, month, commuteDays[c]),
        narration: `UPI/DR/${nextRef()}/${cm.name}/SBIN/ride@oksbi`,
        withdrawal: nextInt(cm.min, cm.max),
        deposit: 0,
      });
    }

    // 9. Shopping (4 regular purchases/month: Amazon, Flipkart, Myntra, Zudio)
    const shopMerchants = ['AMAZON PAY INDIA', 'FLIPKART INTERNET', 'MYNTRA DESIGNS', 'ZUDIO RETAIL'];
    const shopDays = [6, 14, 21, 26];
    for (let s = 0; s < shopDays.length; s++) {
      rows.push({
        date: fmtDate(year, month, shopDays[s]),
        narration: `UPI/DR/${nextRef()}/${shopMerchants[s]}/ICIC/shop@okicici`,
        withdrawal: nextInt(390, 1180),
        deposit: 0,
      });
    }

    // 10. Entertainment (2 outings/month: BookMyShow, PVR)
    rows.push({
      date: fmtDate(year, month, 10),
      narration: `UPI/DR/${nextRef()}/BOOKMYSHOW/HDFC/bms@okhdfcbank`,
      withdrawal: nextInt(380, 620),
      deposit: 0,
    });
    rows.push({
      date: fmtDate(year, month, 23),
      narration: `UPI/DR/${nextRef()}/PVR CINEMAS/AXIS/pvr@okaxis`,
      withdrawal: nextInt(420, 690),
      deposit: 0,
    });

    // 11. Health & Pharmacy (1–2/month)
    rows.push({
      date: fmtDate(year, month, 16),
      narration: `UPI/DR/${nextRef()}/APOLLO PHARMACY/SBIN/apollo@oksbi`,
      withdrawal: nextInt(220, 480),
      deposit: 0,
    });

    // 12. ATM Cash Withdrawal (1/month)
    rows.push({
      date: fmtDate(year, month, 19),
      narration: `ATM WDL/HDFC KORAMANGALA BLR/${nextRef()}`,
      withdrawal: 1500,
      deposit: 0,
    });

    // 13. Small Local UPI Spends (tea, snacks, laundry)
    rows.push({
      date: fmtDate(year, month, 25),
      narration: `UPI/DR/${nextRef()}/CHAI POINT/HDFC/chai@okhdfcbank`,
      withdrawal: 115,
      deposit: 0,
    });
  }

  // --- SPECIAL ANOMALIES & UNKNOWN MERCHANTS FOR DEMO VERIFICATION ---

  // A. Exact duplicate charge within 24 hours (Swiggy ₹485 on 12 Nov and 13 Nov)
  rows.push({
    date: fmtDate(2026, 11, 12),
    narration: `UPI/DR/891044/SWIGGY/HDFC/swiggy@okhdfcbank`,
    withdrawal: 485,
    deposit: 0,
  });
  rows.push({
    date: fmtDate(2026, 11, 13),
    narration: `UPI/DR/891192/SWIGGY/HDFC/swiggy@okhdfcbank`,
    withdrawal: 485,
    deposit: 0,
  });

  // B. Unusually large category outlier in Shopping (Amazon ₹11,499 when typical shopping is ₹400–₹1,200)
  rows.push({
    date: fmtDate(2026, 11, 15),
    narration: `UPI/DR/902411/AMAZON PAY INDIA/ICIC/amazon@okicici`,
    withdrawal: 11499,
    deposit: 0,
  });

  // C. New unknown merchant with large first-time spend (unmatched by Layer 1 -> triggers BOTH Gemini Layer 2 + New Merchant flag)
  rows.push({
    date: fmtDate(2026, 11, 20),
    narration: `UPI/DR/941822/KALA ATELIER STUDIO/YESB/kala@okyes`,
    withdrawal: 4650,
    deposit: 0,
  });

  // D. Two additional unmatched Indian merchants for Layer 2 Gemini classification
  rows.push({
    date: fmtDate(2026, 11, 17),
    narration: `UPI/DR/930115/BLISS LAUNDRY PRO/ICIC/bliss@okicici`,
    withdrawal: 420,
    deposit: 0,
  });
  rows.push({
    date: fmtDate(2026, 10, 24),
    narration: `UPI/DR/882310/SHARMA STATIONERS/SBIN/sharma@oksbi`,
    withdrawal: 245,
    deposit: 0,
  });

  // E. Education course purchase in Oct
  rows.push({
    date: fmtDate(2026, 10, 11),
    narration: `UPI/DR/870512/UDEMY INDIA/HDFC/udemy@okhdfcbank`,
    withdrawal: 599,
    deposit: 0,
  });

  // F. Small cashback / refund credit
  rows.push({
    date: fmtDate(2026, 10, 29),
    narration: `IMPS CR/AMAZON REFUND/${nextRef()}`,
    withdrawal: 0,
    deposit: 450,
  });

  // Sort chronologically by date to compute realistic running balance
  rows.sort((a, b) => {
    const [da, ma, ya] = a.date.split('/').map(Number);
    const [db, mb, yb] = b.date.split('/').map(Number);
    return (
      Date.UTC(ya, ma - 1, da) - Date.UTC(yb, mb - 1, db)
    );
  });

  let balance = 24500;
  const lines = ['Date,Narration,Withdrawal,Deposit,Balance'];

  for (const r of rows) {
    balance = balance - r.withdrawal + r.deposit;
    const wStr = r.withdrawal > 0 ? r.withdrawal.toFixed(2) : '';
    const dStr = r.deposit > 0 ? r.deposit.toFixed(2) : '';
    lines.push(`${r.date},"${r.narration}",${wStr},${dStr},${balance.toFixed(2)}`);
  }

  return lines.join('\n');
}
