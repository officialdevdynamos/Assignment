import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import { ChatSummaryContext } from '@/lib/types';
import {
  extractGeminiErrorMessage,
  GEMINI_MODEL,
  getGeminiClient,
  withGeminiRetry,
} from '@/lib/gemini';

const SYSTEM_INSTRUCTION = `You are RupeeSense, a warm, practical financial literacy coach built specifically for first-job salaried graduates in India (typically earning INR 25,000 to 50,000/month).

STRICT RULES — FOLLOW ALWAYS:
1. India-specific, plain-English explanations: Explain concepts like SIPs (Systematic Investment Plans), 3–6 month emergency funds (liquid funds / high-interest savings / sweep FD concepts), CIBIL credit score hygiene (on-time bills, <30% utilisation), UPI safety (never enter UPI PIN to receive money, verify collect requests, disable unused autopay mandates), Section 80C vs New Tax Regime basics, EPF/PPF, and paying off high-interest credit card debt (36–42% APR) before investing.
2. Personal spending questions: Use ONLY the pre-computed JSON summary statistics supplied in the context block below. NEVER perform new calculations, never estimate missing months, and never invent numbers that are not explicitly in the provided stats. If a figure is not in the stats, say so plainly.
3. No product or stock recommendations: NEVER recommend specific stocks, mutual fund schemes, ETFs, broker apps, credit cards, insurers, or tax-saving products. Explain asset classes and principles generically instead.
4. Honesty on limits: If a question asks for individual tax filing advice, legal advice, stock picking, or anything outside general financial literacy and the provided summary stats, politely state that it is out of scope rather than guessing.
5. Formatting: Keep answers concise (short paragraphs or 3–4 crisp bullets), use INR (₹) formatting, and end naturally without repeating the disclaimer (the UI displays the permanent disclaimer bar).`;

interface IncomingHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message: unknown = body?.message;
    const history: IncomingHistoryItem[] = Array.isArray(body?.history) ? body.history : [];
    const summaryContext: ChatSummaryContext | null = body?.summaryContext ?? null;

    if (typeof message !== 'string' || message.trim().length === 0) {
      return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });
    }

    const ai = getGeminiClient();

    const contextBlock = summaryContext
      ? [
          'COMPUTED USER SUMMARY STATS (pre-calculated in browser; do NOT recalculate or invent figures):',
          JSON.stringify(summaryContext, null, 2),
        ].join('\n')
      : 'No bank statement data has been loaded yet. Answer general Indian personal finance literacy questions and remind the user they can load sample data or upload a CSV to ask about their own spending.';

    const recentHistory = history
      .slice(-8)
      .filter((h) => (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
      .map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.content.slice(0, 1200) }],
      }));

    const contents = [
      ...recentHistory,
      {
        role: 'user',
        parts: [{ text: message.trim().slice(0, 1000) }],
      },
    ];

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: `${SYSTEM_INSTRUCTION}\n\n${contextBlock}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const reply = (response.text ?? '').trim();
    if (!reply) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response. Please try rephrasing your question.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ reply });
  } catch (err) {
    const { status, message } = extractGeminiErrorMessage(err);
    return NextResponse.json({ error: message }, { status });
  }
}
