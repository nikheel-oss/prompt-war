import React, { useEffect, useState } from 'react';
import { Check, Package, Search, X } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api.ts';
import { PublicOrderTracking } from '../../types.ts';

interface TrackOrderModalProps {
  initialCode?: string;
  onClose: () => void;
}

const STAGES = ['Order received', 'Confirmed', 'Preparing', 'Out for delivery', 'Delivered'];

export const TrackOrderModal: React.FC<TrackOrderModalProps> = ({ initialCode = '', onClose }) => {
  const [orderCode, setOrderCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<PublicOrderTracking | null>(null);

  async function lookupOrder(code: string) {
    const clean = code.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ order: PublicOrderTracking }>(
        `/api/orders/track/${encodeURIComponent(clean)}`,
      );
      setOrder(res.order);
    } catch (err: any) {
      setOrder(null);
      setError(err?.message || 'Order not found.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialCode) {
      lookupOrder(initialCode);
    }
  }, [initialCode]);

  const currentStageIndex = order ? STAGES.indexOf(order.orderStatus) : -1;
  const isRejectedOrCancelled =
    order && (order.orderStatus === 'Cancelled' || order.orderStatus === 'Rejected');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-lg rounded-2xl border border-[#DCE4D7] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E7EDE3] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#1B4D2E]">Track Your Order</h2>
            <p className="text-xs text-[#5E6E61]">
              Enter your NAS Order ID (e.g. NAS-1048). Personal details stay private.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[#F1F5EE] text-[#455648] cursor-pointer"
            aria-label="Close order tracking"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupOrder(orderCode);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B7C6E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value.toUpperCase())}
                placeholder="Enter Order ID (e.g. NAS-1048)"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#D4DDD0] rounded-xl font-mono-num uppercase focus:outline-none focus:border-[#68A800]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !orderCode.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#1B4D2E] hover:bg-[#143A23] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Checking...' : 'Track'}
            </button>
          </form>

          {error && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-3.5 py-2.5 rounded-lg">
              {error}
            </div>
          )}

          {order && (
            <div className="space-y-4">
              <div className="bg-[#F8FAF5] border border-[#E2EAE0] rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#5D6E60]">Order Reference</div>
                  <div className="font-mono-num text-base font-bold text-[#1B4D2E]">{order.orderCode}</div>
                  <div className="text-xs text-[#5D6E60] mt-0.5">Slot: {order.deliverySlot}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-[#1B4D2E] bg-[#E8F5D9] px-2.5 py-1 rounded-md inline-block">
                    {order.orderStatus}
                  </div>
                  <div className="text-xs text-[#5D6E60] mt-1 font-mono-num">
                    {formatINR(order.totalAmount)} · {order.paymentMethod}
                  </div>
                </div>
              </div>

              {isRejectedOrCancelled ? (
                <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-xl p-3.5 text-xs">
                  This order is marked as <strong>{order.orderStatus}</strong>. Please reach out to NAS Grocery support if you need assistance.
                </div>
              ) : (
                <div className="space-y-2.5 px-1">
                  {STAGES.map((stage, idx) => {
                    const completed = idx <= currentStageIndex;
                    return (
                      <div key={stage} className="flex items-center gap-3">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 ${
                            completed
                              ? 'bg-[#68A800] text-white'
                              : 'bg-[#EEF2EB] text-[#839185]'
                          }`}
                        >
                          {completed ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                        </div>
                        <span
                          className={`text-sm ${
                            completed ? 'font-semibold text-[#1B4D2E]' : 'text-[#7B8A7E]'
                          }`}
                        >
                          {stage}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="border-t border-[#E6ECE2] pt-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#455648] mb-2">
                  <Package className="w-3.5 h-3.5 text-[#68A800]" />
                  Ordered Items ({order.items.length})
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {order.items.map((item, i) => (
                    <div key={i} className="flex justify-between text-xs text-[#2E3F31]">
                      <span>
                        {item.product_name} ({item.unit}) × {item.quantity}
                      </span>
                      <span className="font-mono-num font-semibold">{formatINR(item.total_price)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
