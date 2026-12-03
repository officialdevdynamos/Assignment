import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel, Type } from '@google/genai';
import { CATEGORIES, Category } from '@/lib/types';
import {
  extractGeminiErrorMessage,
  GEMINI_MODEL,
  getGeminiClient,
  withGeminiRetry,
} from '@/lib/gemini';

/**
 * Layer 2 Merchant Categorisation Endpoint.
 * Privacy guarantee: Accepts ONLY merchant narration strings (no amounts, dates, or balances).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawMerchants: unknown = body?.merchants;

    if (!Array.isArray(rawMerchants) || rawMerchants.length === 0) {
      return NextResponse.json(
        { error: 'Please supply a non-empty array of merchant narration texts.' },
        { status: 400 }
      );
    }

    // Defensive server-side sanitization: strip digits, currency symbols, and cap length
    const merchants = [...new Set(
      rawMerchants
        .filter((m): m is string => typeof m === 'string')
        .map((m) => m.replace(/[\d₹$]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60))
        .filter((m) => m.length >= 2)
    )].slice(0, 30);

    if (merchants.length === 0) {
      return NextResponse.json({ results: [] });
    }

    const ai = getGeminiClient();

    const prompt = [
      'Classify each Indian merchant narration into exactly one category from this allowed list:',
      CATEGORIES.join(', '),
      '',
      'Rules:',
      '- Return one entry per merchantText in the same spelling provided.',
      '- category MUST be an exact string from the allowed list.',
      '- reason MUST be a plain-English one-line explanation (max 14 words).',
      '- If genuinely ambiguous, pick "Other" and briefly state why.',
      '',
      'Merchants to classify:',
      ...merchants.map((m, i) => `${i + 1}. ${m}`),
    ].join('\n');

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a precise Indian bank-statement merchant classifier. You only see merchant names and never financial amounts. Always respond with valid JSON matching the schema.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                merchantText: {
                  type: Type.STRING,
                  description: 'Exact merchant name from the input list.',
                },
                category: {
                  type: Type.STRING,
                  description: `One of: ${CATEGORIES.join(', ')}`,
                },
                reason: {
                  type: Type.STRING,
                  description: 'A single concise sentence (max 14 words) explaining why.',
                },
              },
              required: ['merchantText', 'category', 'reason'],
            },
          },
        },
      })
    );

    const rawText = (response.text ?? '[]').trim();
    const parsed = JSON.parse(rawText) as Array<{
      merchantText?: string;
      category?: string;
      reason?: string;
    }>;

    const validCategorySet = new Set<string>(CATEGORIES);
    const results = parsed
      .filter((item) => typeof item.merchantText === 'string' && item.merchantText.trim().length > 0)
      .map((item) => {
        const matchedCat: Category = validCategorySet.has(item.category ?? '')
          ? (item.category as Category)
          : 'Other';
        return {
          merchantText: item.merchantText!.trim(),
          category: matchedCat,
          reason:
            typeof item.reason === 'string' && item.reason.trim().length > 0
              ? item.reason.trim()
              : 'Classified by Gemini from merchant name.',
        };
      });

    return NextResponse.json({ results });
  } catch (err) {
    const { status, message } = extractGeminiErrorMessage(err);
    return NextResponse.json({ error: message }, { status });
  }
}
