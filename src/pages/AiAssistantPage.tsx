import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send, Trash2, Loader2, Sparkles, AlertCircle, ArrowRight, RotateCcw } from 'lucide-react';
import { api } from '../services/api';
import { useHealthData } from '../contexts/HealthDataContext';
import type { ChatMessage } from '../types/health';

const SUGGESTED_QUESTIONS = [
  'Summarize my available health data.',
  'How was my heart rate recently?',
  'Show my SpO2 history.',
  'Compare my activity this week and last week.',
  'What is my most active day?',
  'Have my recorded activity levels changed?',
];

export function AiAssistantPage() {
  const navigate = useNavigate();
  const { summaries, records, experiments } = useHealthData();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);

  const sendMessage = async (text: string, opts?: { skipAppendUserMsg?: boolean }) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    setLastFailedText(null);

    if (!opts?.skipAppendUserMsg) {
      const userMessage: ChatMessage = {
        id: `${Date.now()}-u`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMessage]);
      setInput('');
    }
    setLoading(true);

    try {
      const historyPayload = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
      const res = await api.aiChat({
        message: trimmed,
        history: historyPayload,
        pageContext: 'AI Assistant',
        localHealthContext: {
          summaries,
          recentRecords: records.slice(0, 1500),
          experiments: experiments.slice(0, 10),
        },
      });

      const assistantMsg: ChatMessage = {
        id: `${Date.now()}-a`,
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toISOString(),
        navigationTarget: res.navigationTarget,
        supportingData: res.supportingData,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setLastFailedText(trimmed);
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessage(input);
  };

  return (
    <div className="flex h-[calc(100vh-11rem)] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Personal Health AI Assistant
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in your imported health records ({records.length.toLocaleString()} pts) via Gemini · Wellness analysis only
            </p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError(null);
              setLastFailedText(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Chat
          </button>
        )}
      </div>

      {/* Chat Viewport */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/40 dark:bg-slate-950/30">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl py-8 text-center space-y-6">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Ask anything about your personal health records
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Every answer separates actual measured records from calculated summaries and highlights missing data honestly.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 text-left">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-cyan-400 transition-colors"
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
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.supportingData && msg.supportingData.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                    {msg.supportingData.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs"
                      >
                        <p className="text-slate-500 dark:text-slate-400">{item.label}</p>
                        <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {item.value}
                        </p>
                        <p className="text-[11px] text-slate-400">{item.period}</p>
                      </div>
                    ))}
                  </div>
                )}

                {msg.navigationTarget && (
                  <button
                    type="button"
                    onClick={() => navigate(msg.navigationTarget!)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline"
                  >
                    <span>Open {msg.navigationTarget}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <span className="mt-1 px-1 font-mono text-[11px] text-slate-400">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Querying verified records and analyzing with Gemini...</span>
          </div>
        )}

        {error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {lastFailedText && (
              <button
                type="button"
                onClick={() => void sendMessage(lastFailedText, { skipAppendUserMsg: true })}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Retry
              </button>
            )}
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your heart rate, SpO2, steps, trends, or experiments..."
          className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
