'use client';

import React, { useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ChatMessage, ChatSummaryContext } from '@/lib/types';
import { FeatureBadge } from './FeatureBadge';

interface ChatViewProps {
  summaryContext: ChatSummaryContext | null;
  messages: ChatMessage[];
  onSendMessage: (text: string) => Promise<void>;
  isSending: boolean;
  error: string | null;
}

const STARTER_PROMPTS = [
  'How much did I spend on Food & Dining in my latest month?',
  'How do I build a 6-month emergency fund on a ₹38k salary?',
  'Explain how a SIP works in India and why starting early matters.',
  'How can I build a strong CIBIL credit score on my first job?',
  'Explain Section 80C vs the New Tax Regime simply.',
  'What is a practical UPI safety checklist for daily payments?',
];

export function ChatView({
  summaryContext,
  messages,
  onSendMessage,
  isSending,
  error,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [showContext, setShowContext] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Financial Literacy Coach
            </h1>
            <FeatureBadge kind="Live AI (Gemini)" />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            Ask India-specific personal finance questions or check totals from your computed monthly
            summary.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowContext((v) => !v)}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          <span>Data shared with AI</span>
          {showContext ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Permanent Mandatory Educational / Non-SEBI Disclaimer */}
      <div
        role="note"
        className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm font-medium"
      >
        <ShieldAlert className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
        <span>
          Educational information only. Not investment, tax or legal advice. Not SEBI-registered.
        </span>
      </div>

      {/* Optional transparent view of exact computed stats sent */}
      {showContext && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="text-xs text-slate-600">
            Only these pre-computed aggregate totals are passed as context to Gemini — never raw
            bank CSV rows or individual transaction narrations.
          </p>
          <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-52 overflow-auto text-slate-700">
            {summaryContext ? JSON.stringify(summaryContext, null, 2) : 'No statement loaded yet.'}
          </pre>
        </div>
      )}

      {/* Chat Thread Container */}
      <div className="bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[460px] lg:min-h-[520px]">
        <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto max-h-[540px]">
          {messages.length === 0 ? (
            <div className="space-y-5 py-2">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Start with a common first-job question
                </h2>
                <p className="text-xs text-slate-500">
                  RupeeSense explains SIPs, emergency funds, CIBIL scores, 80C, credit card debt,
                  and UPI safety without recommending specific funds or stocks.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => void onSendMessage(q)}
                    className="min-h-[48px] text-left px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-teal-50/60 hover:border-teal-300 text-xs sm:text-sm font-medium text-slate-800 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <div className="prose prose-sm prose-slate max-w-none prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5">
                      <Markdown>{msg.content}</Markdown>
                    </div>
                  ) : (
                    <p>{msg.content}</p>
                  )}
                </div>
              </div>
            ))
          )}

          {isSending && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 bg-slate-50 border border-slate-200 text-xs text-slate-600 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                <span>Thinking with Gemini…</span>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 border-t border-slate-200 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your food spend, SIPs, 80C, CIBIL, or UPI safety…"
            aria-label="Ask a financial literacy question"
            disabled={isSending}
            className="flex-1 min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Send message"
            className="min-h-[46px] px-4 sm:px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
