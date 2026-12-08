import React, { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare, Plus, Send, Sparkles, X } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api.ts';
import { Product } from '../../types.ts';
import { ProductImage } from './ProductImage.tsx';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  suggestedProducts?: Product[];
}

interface CustomerAIChatProps {
  onAddToCart: (product: Product) => void;
  onTrackOrder: (code?: string) => void;
}

const STARTER_PROMPTS = [
  'Suggest weekly essentials under ₹600',
  'Which items have the best offers today?',
  'Check status of order NAS-1048',
  'What are your delivery slots and fees?',
];

export const CustomerAIChat: React.FC<CustomerAIChatProps> = ({ onAddToCart, onTrackOrder }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sessionId] = useState(() => `cust_${Math.random().toString(36).slice(2, 10)}`);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: 'Namaste! I am MarketMate, your NAS Grocery Assistant. Ask me for product recommendations, budget shopping lists, today’s discounts, delivery details, or check your order status with an Order ID.',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError('');
    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        reply: string;
        suggestedProducts?: Product[];
      }>('/api/ai/customer', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          sessionId,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: res.reply,
          suggestedProducts: res.suggestedProducts || [],
        },
      ]);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to MarketMate AI right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 bg-[#1B4D2E] hover:bg-[#143A23] text-white px-4 py-3 rounded-full shadow-lg transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
          aria-label="Open MarketMate Grocery Assistant"
        >
          <MessageSquare className="w-4 h-4 text-[#A4E43B]" />
          <span className="text-sm font-semibold whitespace-nowrap">Ask MarketMate</span>
        </button>
      )}

      {open && (
        <div className="fixed bottom-4 right-4 z-50 w-[min(410px,calc(100vw-2rem))] h-[min(600px,calc(100vh-3rem))] bg-white border border-[#DCE4D7] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-[#1B4D2E] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#68A800] flex items-center justify-center">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold leading-tight">MarketMate Assistant</div>
                <div className="text-[11px] text-[#CBE4CA]">NAS Grocery Store · Live Catalog & Order Help</div>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 cursor-pointer"
              aria-label="Close assistant"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F9FBF7]">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#1B4D2E] text-white rounded-br-sm'
                      : 'bg-white border border-[#E2EAE0] text-[#1E2B22] rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>

                {m.suggestedProducts && m.suggestedProducts.length > 0 && (
                  <div className="mt-2 w-full grid grid-cols-1 gap-1.5">
                    {m.suggestedProducts.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 bg-white border border-[#E2EAE0] rounded-lg p-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProductImage
                            src={p.image_url}
                            alt={p.name}
                            className="w-10 h-10 object-cover rounded-md shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1C2820] truncate">{p.name}</div>
                            <div className="text-[11px] text-[#5C6B5F] tabular-nums">
                              {formatINR(p.price)} · {p.unit}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => onAddToCart(p)}
                          disabled={p.stock <= 0}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#EEF6E7] hover:bg-[#68A800] hover:text-white text-[#1B4D2E] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-[#556B58] bg-white border border-[#E2EAE0] rounded-xl px-3.5 py-2.5 w-fit">
                <Sparkles className="w-3.5 h-3.5 text-[#68A800] animate-spin" />
                <span>Checking NAS Grocery inventory...</span>
              </div>
            )}

            {error && (
              <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {error}
              </div>
            )}
          </div>

          {messages.length <= 2 && (
            <div className="px-3 py-2 border-t border-[#E6ECE2] bg-white flex gap-1.5 overflow-x-auto shrink-0">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="shrink-0 text-[11px] font-medium px-2.5 py-1.5 rounded-md bg-[#F3F8EE] hover:bg-[#E4F1D8] text-[#1B4D2E] transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-[#E6ECE2] bg-white flex items-center gap-2 shrink-0"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about groceries, offers, or order ID..."
              className="flex-1 text-sm px-3 py-2 border border-[#D7E0D3] rounded-lg focus:outline-none focus:border-[#68A800]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2.5 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white disabled:opacity-40 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="px-3 py-1.5 bg-[#F4F7F2] border-t border-[#E6ECE2] flex items-center justify-between text-[11px] text-[#607063]">
            <span>No sign-in needed · Private data protected</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onTrackOrder();
              }}
              className="font-semibold text-[#1B4D2E] hover:underline cursor-pointer"
            >
              Track Order
            </button>
          </div>
        </div>
      )}
    </>
  );
};
