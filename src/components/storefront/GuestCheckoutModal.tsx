import React, { useState } from 'react';
import { CheckCircle2, CreditCard, MapPin, ShieldCheck, Tag, Truck, X } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api.ts';
import { CartItem, StoreConfig } from '../../types.ts';

interface GuestCheckoutModalProps {
  items: CartItem[];
  config: StoreConfig;
  onClose: () => void;
  onOrderSuccess: (orderCode: string) => void;
  onTrackOrder: (orderCode: string) => void;
}

export const GuestCheckoutModal: React.FC<GuestCheckoutModalProps> = ({
  items,
  config,
  onClose,
  onOrderSuccess,
  onTrackOrder,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliverySlot, setDeliverySlot] = useState(config.deliverySlots[0] || 'Today, 5:00 PM – 7:00 PM');
  const [paymentMethod, setPaymentMethod] = useState('Cash on Delivery');
  const [notes, setNotes] = useState('');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number; message: string } | null>(
    null,
  );
  const [couponError, setCouponError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<any>(null);

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const discountAmount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const deliveryFee = subtotal >= config.freeDeliveryThreshold ? 0 : config.deliveryFee;
  const grandTotal = Math.max(0, subtotal - discountAmount + deliveryFee);

  async function handleApplyCoupon() {
    setCouponError('');
    if (!couponInput.trim()) return;
    try {
      const res = await apiFetch<{
        valid: boolean;
        code?: string;
        discountAmount: number;
        message: string;
      }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponInput.trim(), subtotal }),
      });
      if (res.valid && res.code) {
        setAppliedCoupon({ code: res.code, discountAmount: res.discountAmount, message: res.message });
      } else {
        setAppliedCoupon(null);
        setCouponError(res.message);
      }
    } catch (err: any) {
      setCouponError(err?.message || 'Unable to validate coupon.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await apiFetch<{ order: any }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          deliveryAddress,
          deliverySlot,
          paymentMethod,
          couponCode: appliedCoupon?.code || '',
          notes,
          items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
        }),
      });
      setConfirmedOrder(res.order);
      onOrderSuccess(res.order.orderCode);
    } catch (err: any) {
      setError(err?.message || 'Could not place order. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#DCE4D7] shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-[#E7EDE3] px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-[#1B4D2E]">
              {confirmedOrder ? 'Order Confirmed' : 'Guest Checkout'}
            </h2>
            <p className="text-xs text-[#5E6E61]">
              {confirmedOrder
                ? 'Save your Order ID to track delivery status anytime'
                : 'No account or login required · NAS Grocery Store'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[#F1F5EE] text-[#455648] cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmedOrder ? (
          <div className="p-6 space-y-5">
            <div className="flex items-start gap-3.5 bg-[#EFF8E9] border border-[#CBE4BC] rounded-xl p-4">
              <CheckCircle2 className="w-6 h-6 text-[#2B6B2E] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-[#1B4D2E]">
                  Thank you! Your order has been received.
                </div>
                <div className="mt-1 text-xs text-[#3F5742]">
                  Order ID:{' '}
                  <span className="font-mono-num font-bold text-sm text-[#1B4D2E]">
                    {confirmedOrder.orderCode}
                  </span>{' '}
                  · Slot: {confirmedOrder.deliverySlot}
                </div>
              </div>
            </div>

            <div className="border border-[#E4EAE0] rounded-xl overflow-hidden">
              <div className="bg-[#F8FAF5] px-4 py-2.5 border-b border-[#E4EAE0] text-xs font-semibold text-[#455648]">
                Order Receipt Summary
              </div>
              <div className="divide-y divide-[#EEF2EB] px-4">
                {confirmedOrder.items?.map((item: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-medium text-[#1C2820]">{item.productName}</span>
                      <span className="text-xs text-[#647467] ml-2">
                        {item.unit} × {item.quantity}
                      </span>
                    </div>
                    <span className="font-mono-num font-semibold text-[#1C2820]">
                      {formatINR(item.totalPrice)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="bg-[#F8FAF5] px-4 py-3 border-t border-[#E4EAE0] space-y-1 text-xs text-[#556458]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatINR(confirmedOrder.subtotal)}</span>
                </div>
                {confirmedOrder.discountAmount > 0 && (
                  <div className="flex justify-between text-[#286B2B] font-medium">
                    <span>Coupon Discount ({confirmedOrder.couponCode})</span>
                    <span className="font-mono-num">-{formatINR(confirmedOrder.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span className="font-mono-num">
                    {confirmedOrder.deliveryFee === 0 ? 'FREE' : formatINR(confirmedOrder.deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#E4EAE0] text-sm font-bold text-[#1C2820]">
                  <span>Total ({confirmedOrder.paymentMethod})</span>
                  <span className="font-mono-num">{formatINR(confirmedOrder.totalAmount)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => {
                  onClose();
                  onTrackOrder(confirmedOrder.orderCode);
                }}
                className="flex-1 bg-[#1B4D2E] hover:bg-[#143A23] text-white font-semibold py-2.5 px-4 rounded-xl text-sm cursor-pointer"
              >
                Track Order Status
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-[#D7E0D3] text-sm font-semibold text-[#2E3F31] hover:bg-[#F5F8F2] cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-3.5 py-2.5 rounded-lg">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                  Full Name *
                </label>
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Aarav Verma"
                  className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg focus:outline-none focus:border-[#68A800]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                  Mobile Number (10 digits) *
                </label>
                <input
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg focus:outline-none focus:border-[#68A800]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                Email Address (optional, for order updates)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg focus:outline-none focus:border-[#68A800]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3B4C3E] mb-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#68A800]" />
                Complete Delivery Address *
              </label>
              <textarea
                required
                rows={2}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="House/Flat No., Building, Street, Landmark, Pincode"
                className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg focus:outline-none focus:border-[#68A800]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3B4C3E] mb-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#68A800]" />
                  Preferred Delivery Slot
                </label>
                <select
                  value={deliverySlot}
                  onChange={(e) => setDeliverySlot(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg bg-white focus:outline-none focus:border-[#68A800]"
                >
                  {config.deliverySlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3B4C3E] mb-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#68A800]" />
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg bg-white focus:outline-none focus:border-[#68A800]"
                >
                  <option value="Cash on Delivery">Cash on Delivery (COD)</option>
                  {config.onlinePaymentEnabled && (
                    <>
                      <option value="UPI Online">UPI Online (GPay / PhonePe / Paytm)</option>
                      <option value="Card Online">Debit / Credit Card Online</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3B4C3E] mb-1.5">
                <Tag className="w-3.5 h-3.5 text-[#68A800]" />
                Apply Coupon Code
              </label>
              <div className="flex gap-2">
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Try NAS10 or FRESH50"
                  className="flex-1 px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg uppercase focus:outline-none focus:border-[#68A800]"
                />
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  className="px-4 py-2 rounded-lg bg-[#EEF6E7] hover:bg-[#DFECCF] text-[#1B4D2E] text-xs font-bold cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {appliedCoupon && (
                <p className="text-xs text-[#286B2B] mt-1 font-medium">{appliedCoupon.message}</p>
              )}
              {couponError && <p className="text-xs text-[#B91C1C] mt-1">{couponError}</p>}
              {config.coupons.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-[#5B6B5E]">
                  <span>Available:</span>
                  {config.coupons.map((c) => (
                    <button
                      type="button"
                      key={c.code}
                      onClick={() => setCouponInput(c.code)}
                      className="font-mono-num font-semibold text-[#1B4D2E] underline cursor-pointer"
                    >
                      {c.code}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                Delivery Instructions (optional)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Ring doorbell once, leave at gate"
                className="w-full px-3 py-2 text-sm border border-[#D4DDD0] rounded-lg focus:outline-none focus:border-[#68A800]"
              />
            </div>

            <div className="bg-[#F8FAF5] border border-[#E2EAE0] rounded-xl p-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-[#536456]">
                <span>Items Subtotal ({items.reduce((s, i) => s + i.quantity, 0)} items)</span>
                <span className="font-mono-num">{formatINR(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#286B2B] font-medium">
                  <span>Coupon Savings</span>
                  <span className="font-mono-num">-{formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#536456]">
                <span>Delivery Fee (Free above ₹{config.freeDeliveryThreshold})</span>
                <span className="font-mono-num">{deliveryFee === 0 ? 'FREE' : formatINR(deliveryFee)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#DDE6D8] text-base font-bold text-[#1B4D2E]">
                <span>Payable Total</span>
                <span className="font-mono-num">{formatINR(grandTotal)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#5C6C5E]">
              <ShieldCheck className="w-4 h-4 text-[#286B2B] shrink-0" />
              <span>Your contact and address details are private and visible only to the NAS store owner.</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#68A800] hover:bg-[#578D00] text-white font-bold py-3 px-4 rounded-xl text-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Confirming Order...' : `Place Order · ${formatINR(grandTotal)}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
