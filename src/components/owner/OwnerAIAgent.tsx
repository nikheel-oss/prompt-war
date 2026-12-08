import React, { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, Database, Send, ShieldAlert, Sparkles, XCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { PendingOwnerAction } from '../../types.ts';

interface OwnerMessage {
  role: 'user' | 'model';
  text: string;
  toolsCalled?: string[];
  pendingActions?: PendingOwnerAction[];
}

interface OwnerAIAgentProps {
  onDataMutated: () => void;
}

const OWNER_PROMPTS = [
  "Show today's sales.",
  'Which products are selling the most?',
  'Which products are running low on stock?',
  'Generate a weekend grocery promotion.',
  "Analyze this month's revenue.",
  'Suggest ways to increase sales.',
  'Create a promotional message for WhatsApp.',
  'Show pending orders.',
];

export const OwnerAIAgent: React.FC<OwnerAIAgentProps> = ({ onDataMutated }) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resolvedActions, setResolvedActions] = useState<Record<string, 'confirmed' | 'dismissed'>>({});
  const [actionFeedback, setActionFeedback] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<OwnerMessage[]>([
    {
      role: 'model',
      text: 'Hello! I am MarketMate Owner AI, connected directly to the NAS Grocery Store SQLite database. Ask me about live sales, best/slow-moving products, low-stock restocking, customer trends, or ask me to prepare a campaign, coupon, price change, or order update (I will always ask for your confirmation before modifying store data).',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    setError('');
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        reply: string;
        toolsCalled?: string[];
        pendingActions?: PendingOwnerAction[];
      }>('/api/ai/owner', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: res.reply,
          toolsCalled: res.toolsCalled || [],
          pendingActions: res.pendingActions || [],
        },
      ]);
    } catch (err: any) {
      setError(err?.message || 'Unable to reach MarketMate Owner AI.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmAction(action: PendingOwnerAction) {
    try {
      const res = await apiFetch<{ message: string }>('/api/owner/ai/confirm-action', {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setResolvedActions((prev) => ({ ...prev, [action.actionId]: 'confirmed' }));
      setActionFeedback((prev) => ({ ...prev, [action.actionId]: res.message }));
      onDataMutated();
    } catch (err: any) {
      setActionFeedback((prev) => ({
        ...prev,
        [action.actionId]: err?.message || 'Failed to apply action.',
      }));
    }
  }

  function handleDismissAction(actionId: string) {
    setResolvedActions((prev) => ({ ...prev, [actionId]: 'dismissed' }));
    setActionFeedback((prev) => ({ ...prev, [actionId]: 'Action dismissed without changes.' }));
  }

  return (
    <div className="bg-white border border-[#DCE4D7] rounded-2xl overflow-hidden flex flex-col h-[calc(100vh-11rem)] min-h-[540px]">
      <div className="px-5 py-4 border-b border-[#E5ECE0] bg-[#163D25] text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#68A800] flex items-center justify-center">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">MarketMate Owner AI Agent</h2>
            <p className="text-xs text-[#C8E0C7]">
              Tool-connected business analyst · Mutations require owner confirmation
            </p>
          </div>
        </div>
      </div>

      <div className="px-4 py-2.5 bg-[#F8FAF5] border-b border-[#E5ECE0] flex gap-2 overflow-x-auto shrink-0">
        {OWNER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => sendMessage(prompt)}
            className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-[#D8E2D4] hover:border-[#68A800] hover:bg-[#F1F8EA] text-[#1B4D2E] transition-colors cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FAFBF9]">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[#1B4D2E] text-white rounded-br-sm'
                  : 'bg-white border border-[#E2EAE0] text-[#1C2820] rounded-bl-sm'
              }`}
            >
              {m.text}
            </div>

            {m.toolsCalled && m.toolsCalled.length > 0 && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#5B6E5E]">
                <Database className="w-3 h-3 text-[#68A800]" />
                <span>Database tools queried: {Array.from(new Set(m.toolsCalled)).join(', ')}</span>
              </div>
            )}

            {m.pendingActions && m.pendingActions.length > 0 && (
              <div className="mt-2.5 w-full max-w-lg space-y-2">
                {m.pendingActions.map((act) => {
                  const status = resolvedActions[act.actionId];
                  const feedback = actionFeedback[act.actionId];
                  return (
                    <div
                      key={act.actionId}
                      className="bg-white border border-[#D5E3CC] rounded-xl p-4 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-bold text-[#1B4D2E]">{act.title}</div>
                          <div className="text-xs text-[#4C5C4F] mt-0.5">{act.summary}</div>
                        </div>
                      </div>

                      {!status ? (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={() => handleConfirmAction(act)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirm & Apply
                          </button>
                          <button
                            onClick={() => handleDismissAction(act.actionId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F4EF] hover:bg-[#E4E9E1] text-[#455648] text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Dismiss
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
                            status === 'confirmed'
                              ? 'bg-[#E8F5D9] text-[#286B2B]'
                              : 'bg-[#F3F4F6] text-[#4B5563]'
                          }`}
                        >
                          {feedback}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="inline-flex items-center gap-2 text-xs text-[#556B58] bg-white border border-[#E2EAE0] rounded-xl px-4 py-2.5">
            <Sparkles className="w-4 h-4 text-[#68A800] animate-spin" />
            <span>Querying store database and analyzing metrics...</span>
          </div>
        )}

        {error && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-3.5 py-2.5 rounded-lg">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-4 border-t border-[#E5ECE0] bg-white flex items-center gap-2.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about sales, low stock, customer trends, or propose a price/campaign change..."
          className="flex-1 text-sm px-4 py-2.5 border border-[#D4DDD0] rounded-xl focus:outline-none focus:border-[#68A800]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B4D2E] hover:bg-[#143A23] text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
};
