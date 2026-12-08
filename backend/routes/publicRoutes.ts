import { Router } from 'express';
import { runCustomerAgent } from '../ai/agents.ts';
import { aiLimiter, orderLimiter } from '../middleware/auth.ts';
import {
  createGuestOrder,
  getPublicProductById,
  listPublicActiveCoupons,
  listPublicCategories,
  listPublicProducts,
  trackPublicOrder,
  validateCouponForSubtotal,
} from '../services/storeService.ts';

export const publicRouter = Router();

publicRouter.get('/store/config', (_req, res) => {
  res.json({
    storeName: 'NAS Grocery Store',
    currency: 'INR',
    currencySymbol: '₹',
    freeDeliveryThreshold: 499,
    deliveryFee: 25,
    onlinePaymentEnabled: process.env.ONLINE_PAYMENT_ENABLED !== 'false',
    coupons: listPublicActiveCoupons(),
    deliverySlots: [
      'Today, 5:00 PM – 7:00 PM',
      'Today, 7:00 PM – 9:00 PM',
      'Tomorrow, 8:00 AM – 10:00 AM',
      'Tomorrow, 1:00 PM – 3:00 PM',
      'Tomorrow, 5:00 PM – 7:00 PM',
    ],
  });
});

publicRouter.get('/categories', (_req, res) => {
  res.json({ categories: listPublicCategories() });
});

publicRouter.get('/products', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const offersOnly = req.query.offers === 'true';
  const inStockOnly = req.query.inStock === 'true';
  const maxPriceRaw = typeof req.query.maxPrice === 'string' ? Number(req.query.maxPrice) : undefined;
  const maxPrice = maxPriceRaw && Number.isFinite(maxPriceRaw) ? maxPriceRaw : undefined;
  const sort = typeof req.query.sort === 'string' ? req.query.sort : undefined;

  const products = listPublicProducts({
    category,
    search,
    offersOnly,
    inStockOnly,
    maxPrice,
    sort,
  });
  res.json({ products });
});

publicRouter.get('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  const product = getPublicProductById(id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ product });
});

publicRouter.post('/coupons/validate', (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const subtotal = Number(req.body?.subtotal || 0);
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    res.status(400).json({ error: 'Invalid subtotal.' });
    return;
  }
  const result = validateCouponForSubtotal(code, subtotal);
  res.json(result);
});

publicRouter.post('/orders', orderLimiter, (req, res) => {
  try {
    const body = req.body || {};
    const order = createGuestOrder({
      customerName: String(body.customerName || ''),
      customerPhone: String(body.customerPhone || ''),
      customerEmail: typeof body.customerEmail === 'string' ? body.customerEmail : '',
      deliveryAddress: String(body.deliveryAddress || ''),
      deliverySlot: String(body.deliverySlot || 'Today, 5:00 PM – 7:00 PM'),
      paymentMethod: String(body.paymentMethod || 'Cash on Delivery'),
      couponCode: typeof body.couponCode === 'string' ? body.couponCode : '',
      notes: typeof body.notes === 'string' ? body.notes : '',
      items: Array.isArray(body.items) ? body.items : [],
    });
    res.status(201).json({ order });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to place order.' });
  }
});

publicRouter.get('/orders/track/:orderCode', (req, res) => {
  const orderCode = String(req.params.orderCode || '').trim();
  if (!orderCode || orderCode.length > 32) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const order = trackPublicOrder(orderCode);
  if (!order) {
    res.status(404).json({ error: 'No order found with that Order ID.' });
    return;
  }
  res.json({ order });
});

publicRouter.post('/ai/customer', aiLimiter, async (req, res) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 1500) {
      res.status(400).json({ error: 'Please enter a message (up to 1500 characters).' });
      return;
    }
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (h: any) =>
              h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string',
          )
          .slice(-8)
      : [];
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : 'guest';
    const result = await runCustomerAgent(message, history, sessionId);
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || 'AI assistant error.';
    const status =
      msg.includes('GEMINI_API_KEY') || msg.includes('high demand') || msg.includes('UNAVAILABLE')
        ? 503
        : 500;
    res.status(status).json({ error: msg });
  }
});
