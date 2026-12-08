import { Content, FunctionDeclaration, Type } from '@google/genai';
import crypto from 'node:crypto';
import { db } from '../database/db.ts';
import {
  createCampaign,
  createCoupon,
  getBestSellingProducts,
  getDashboardOverview,
  getLowStockProducts,
  getSalesAnalytics,
  getSlowMovingProducts,
  listOwnerOrders,
  listOwnerProducts,
  updateOwnerOrderStatus,
  updateProduct,
} from '../services/ownerService.ts';
import {
  listPublicActiveCoupons,
  listPublicCategories,
  listPublicProducts,
  trackPublicOrder,
} from '../services/storeService.ts';
import { GEMINI_MODEL, getGeminiClient } from './geminiClient.ts';

function formatGeminiError(err: any): string {
  const raw = String(err?.message || 'AI request failed.');
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const msg = parsed?.error?.message || parsed?.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim();
      }
    } catch {
      // ignore JSON parse failure
    }
  }
  return raw;
}

async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [600, 1400];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || '');
      const status = Number(err?.status || 0);
      const isTransient =
        status === 429 ||
        status === 503 ||
        msg.includes('"code":503') ||
        msg.includes('"code":429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand');
      if (!isTransient || attempt === delays.length) {
        throw new Error(formatGeminiError(err));
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw new Error(formatGeminiError(lastErr));
}

export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface PendingOwnerAction {
  actionId: string;
  type: 'update_price' | 'update_stock' | 'update_order_status' | 'create_campaign' | 'create_coupon';
  title: string;
  summary: string;
  payload: Record<string, unknown>;
}

const customerToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'searchProducts',
    description:
      'Search available grocery products in NAS Grocery Store by keyword, category, maximum price in INR, or offers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Product name, brand, or keyword (optional).' },
        category: {
          type: Type.STRING,
          description:
            'Category name such as Fruits & Vegetables, Foodgrains & Staples, Dairy & Bakery, Snacks & Dry Fruits, Beverages & Tea, Household & Care, or All.',
        },
        maxPrice: { type: Type.NUMBER, description: 'Maximum price in Indian Rupees (optional).' },
        offersOnly: { type: Type.BOOLEAN, description: 'If true, return discounted offer items (15%+ off).' },
      },
    },
  },
  {
    name: 'getActiveCoupons',
    description: 'Get currently active promotional coupon codes and discount terms for NAS Grocery Store.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'trackOrderStatus',
    description:
      'Look up public order status, items, delivery slot, and totals using a valid NAS order ID (e.g. NAS-1048). Never exposes private customer details.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderCode: { type: Type.STRING, description: 'Order code such as NAS-1048.' },
      },
      required: ['orderCode'],
    },
  },
  {
    name: 'getStoreDeliveryInfo',
    description: 'Get NAS Grocery Store delivery slots, delivery fee rules, and supported payment methods.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

const ownerToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'getSalesSummary',
    description:
      'Retrieve real sales totals (total sales, today sales, monthly revenue, order counts, low-stock count) from the store database.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'getOrderStatistics',
    description: 'Retrieve recent orders, pending orders, and order breakdown by status from the database.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        statusFilter: {
          type: Type.STRING,
          description: 'Optional status filter: All, Order received, Confirmed, Preparing, Out for delivery, Delivered.',
        },
      },
    },
  },
  {
    name: 'getLowStockProducts',
    description: 'List all products whose stock is at or below their low-stock alert threshold.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'getBestSellingProducts',
    description: 'Return top-selling products ranked by units sold and revenue.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Max number of products to return (default 6).' },
      },
    },
  },
  {
    name: 'getSlowMovingProducts',
    description: 'Return slow-moving products with lowest sales volume so the owner can plan bundles or discounts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Max number of products to return (default 6).' },
      },
    },
  },
  {
    name: 'searchProducts',
    description: 'Search store catalog including stock levels, prices, MRP, discounts, and availability.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Keyword to match product name, brand, or category.' },
      },
    },
  },
  {
    name: 'getCustomerInsights',
    description: 'Get aggregated customer buying trends, repeat buyer counts, and top order values (owner-only).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'createSalesReport',
    description: 'Generate a structured daily, weekly, or monthly sales and inventory valuation report.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description: 'Report granularity: daily, weekly, or monthly.',
        },
      },
    },
  },
  {
    name: 'proposePriceUpdate',
    description:
      'Propose updating a product price and discount. Does NOT apply immediately; returns a confirmation card for the owner.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.INTEGER, description: 'Numeric ID of the product.' },
        newPrice: { type: Type.NUMBER, description: 'New selling price in ₹.' },
        reason: { type: Type.STRING, description: 'Short explanation for the price adjustment.' },
      },
      required: ['productId', 'newPrice', 'reason'],
    },
  },
  {
    name: 'proposeStockUpdate',
    description:
      'Propose updating inventory stock quantity for a product. Requires owner confirmation before applying.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.INTEGER, description: 'Numeric ID of the product.' },
        newStock: { type: Type.INTEGER, description: 'Updated stock quantity.' },
        reason: { type: Type.STRING, description: 'Reason such as restock or inventory audit.' },
      },
      required: ['productId', 'newStock', 'reason'],
    },
  },
  {
    name: 'proposeOrderStatusUpdate',
    description: 'Propose changing an order status (requires owner confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderCode: { type: Type.STRING, description: 'Order code such as NAS-1050.' },
        newStatus: {
          type: Type.STRING,
          description: 'Confirmed, Preparing, Out for delivery, Delivered, Rejected, or Cancelled.',
        },
        reason: { type: Type.STRING, description: 'Reason for status update.' },
      },
      required: ['orderCode', 'newStatus'],
    },
  },
  {
    name: 'proposeMarketingCampaign',
    description:
      'Propose saving a new marketing campaign to the Marketing Manager (requires owner confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Campaign title.' },
        productFocus: { type: Type.STRING, description: 'Products promoted.' },
        targetAudience: { type: Type.STRING, description: 'Target customer group.' },
        channel: { type: Type.STRING, description: 'WhatsApp, Instagram, Facebook, or In-store.' },
        discountOffer: { type: Type.STRING, description: 'Promotional discount or bundle offer.' },
        messageContent: { type: Type.STRING, description: 'Ready-to-send promotional copy.' },
        budget: { type: Type.NUMBER, description: 'Estimated budget in ₹.' },
      },
      required: ['title', 'productFocus', 'channel', 'messageContent'],
    },
  },
  {
    name: 'proposeCreateCoupon',
    description: 'Propose creating a new store coupon code (requires owner confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: 'Uppercase alphanumeric coupon code.' },
        description: { type: Type.STRING, description: 'Short customer-facing description.' },
        discountType: { type: Type.STRING, description: 'percent or flat' },
        discountValue: { type: Type.NUMBER, description: 'Percentage (e.g. 15) or flat rupees (e.g. 50).' },
        minOrderAmount: { type: Type.NUMBER, description: 'Minimum cart subtotal in ₹.' },
      },
      required: ['code', 'description', 'discountType', 'discountValue'],
    },
  },
];

function executeCustomerTool(
  name: string,
  args: Record<string, unknown>,
  collectedProducts: unknown[],
): Record<string, unknown> {
  switch (name) {
    case 'searchProducts': {
      const results = listPublicProducts({
        search: typeof args.query === 'string' ? args.query : undefined,
        category: typeof args.category === 'string' ? args.category : undefined,
        maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
        offersOnly: Boolean(args.offersOnly),
        inStockOnly: true,
      }).slice(0, 10);
      for (const p of results.slice(0, 4)) {
        if (!collectedProducts.some((x: any) => x.id === p.id)) {
          collectedProducts.push(p);
        }
      }
      return {
        count: results.length,
        products: results.map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brand,
          category: p.category_name,
          unit: p.unit,
          priceInINR: p.price,
          mrpInINR: p.mrp,
          discountPercent: p.discount_percent,
          inStock: p.stock > 0,
          stockCount: p.stock,
        })),
      };
    }
    case 'getActiveCoupons': {
      return { coupons: listPublicActiveCoupons() };
    }
    case 'trackOrderStatus': {
      const code = String(args.orderCode || '');
      const tracked = trackPublicOrder(code);
      if (!tracked) {
        return { found: false, message: `No order found with ID ${code}.` };
      }
      return { found: true, order: tracked };
    }
    case 'getStoreDeliveryInfo': {
      return {
        storeName: 'NAS Grocery Store',
        currency: 'INR (₹)',
        deliveryFee: 'Free delivery on orders ₹499 and above; ₹25 flat fee below ₹499.',
        deliverySlots: [
          'Today, 5 PM – 7 PM',
          'Today, 7 PM – 9 PM',
          'Tomorrow, 8 AM – 10 AM',
          'Tomorrow, 1 PM – 3 PM',
        ],
        paymentMethods:
          process.env.ONLINE_PAYMENT_ENABLED !== 'false'
            ? ['Cash on Delivery', 'UPI Online', 'Card Online']
            : ['Cash on Delivery'],
        categories: listPublicCategories().map((c: any) => c.name),
      };
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function executeOwnerTool(
  name: string,
  args: Record<string, unknown>,
  pendingActions: PendingOwnerAction[],
): Record<string, unknown> {
  switch (name) {
    case 'getSalesSummary': {
      const overview = getDashboardOverview();
      return {
        metrics: overview.metrics,
        categoryBreakdown: overview.categoryBreakdown,
        dailyTrend: overview.dailyTrend,
      };
    }
    case 'getOrderStatistics': {
      const status = typeof args.statusFilter === 'string' ? args.statusFilter : 'All';
      const orders = listOwnerOrders({ status });
      const statusCounts: Record<string, number> = {};
      for (const o of orders as any[]) {
        statusCounts[o.order_status] = (statusCounts[o.order_status] || 0) + 1;
      }
      return {
        totalMatched: orders.length,
        statusCounts,
        orders: orders.slice(0, 12).map((o: any) => ({
          orderCode: o.order_code,
          customerName: o.customer_name,
          status: o.order_status,
          paymentMethod: o.payment_method,
          paymentStatus: o.payment_status,
          totalAmount: o.total_amount,
          deliverySlot: o.delivery_slot,
          createdAt: o.created_at,
          itemCount: Array.isArray(o.items) ? o.items.length : 0,
        })),
      };
    }
    case 'getLowStockProducts': {
      return { lowStockProducts: getLowStockProducts() };
    }
    case 'getBestSellingProducts': {
      const limit = typeof args.limit === 'number' ? Math.min(15, Math.max(1, args.limit)) : 6;
      return { bestSellingProducts: getBestSellingProducts(limit) };
    }
    case 'getSlowMovingProducts': {
      const limit = typeof args.limit === 'number' ? Math.min(15, Math.max(1, args.limit)) : 6;
      return { slowMovingProducts: getSlowMovingProducts(limit) };
    }
    case 'searchProducts': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const all = listOwnerProducts() as any[];
      const matched = q
        ? all.filter((p) => `${p.name} ${p.brand} ${p.category_name}`.toLowerCase().includes(q))
        : all.slice(0, 18);
      return { products: matched.slice(0, 15) };
    }
    case 'getCustomerInsights': {
      const summary = db
        .prepare(
          `SELECT COUNT(*) as totalCustomers,
                  SUM(CASE WHEN total_orders > 1 THEN 1 ELSE 0 END) as repeatCustomers,
                  COALESCE(AVG(total_spent), 0) as avgCustomerLifetimeSpend,
                  COALESCE(MAX(total_spent), 0) as topCustomerSpend
           FROM customers`,
        )
        .get();
      const topCustomers = db
        .prepare('SELECT id, name, total_orders, total_spent, last_order_at FROM customers ORDER BY total_spent DESC LIMIT 5')
        .all();
      return { summary, topCustomers };
    }
    case 'createSalesReport': {
      const p = args.period === 'weekly' || args.period === 'monthly' ? args.period : 'daily';
      return getSalesAnalytics(p);
    }
    case 'proposePriceUpdate': {
      const productId = Number(args.productId);
      const newPrice = Number(args.newPrice);
      const prod = db.prepare('SELECT id, name, price, mrp, unit FROM products WHERE id = ?').get(productId) as
        | { id: number; name: string; price: number; mrp: number; unit: string }
        | undefined;
      if (!prod) return { error: `Product ID ${productId} not found.` };
      const action: PendingOwnerAction = {
        actionId: crypto.randomUUID(),
        type: 'update_price',
        title: `Update price: ${prod.name}`,
        summary: `Change ${prod.name} (${prod.unit}) from ₹${prod.price} to ₹${newPrice}. Reason: ${String(args.reason || 'Owner request')}`,
        payload: { productId, newPrice, reason: String(args.reason || 'AI-assisted price update') },
      };
      pendingActions.push(action);
      return {
        status: 'PENDING_OWNER_CONFIRMATION',
        message: 'Confirmation card queued for the owner.',
        action,
      };
    }
    case 'proposeStockUpdate': {
      const productId = Number(args.productId);
      const newStock = Math.max(0, Math.floor(Number(args.newStock)));
      const prod = db.prepare('SELECT id, name, stock, unit FROM products WHERE id = ?').get(productId) as
        | { id: number; name: string; stock: number; unit: string }
        | undefined;
      if (!prod) return { error: `Product ID ${productId} not found.` };
      const action: PendingOwnerAction = {
        actionId: crypto.randomUUID(),
        type: 'update_stock',
        title: `Update stock: ${prod.name}`,
        summary: `Update ${prod.name} (${prod.unit}) stock from ${prod.stock} to ${newStock} units. Reason: ${String(args.reason || 'Restock')}`,
        payload: { productId, newStock, reason: String(args.reason || 'AI-assisted restock') },
      };
      pendingActions.push(action);
      return {
        status: 'PENDING_OWNER_CONFIRMATION',
        message: 'Confirmation card queued for the owner.',
        action,
      };
    }
    case 'proposeOrderStatusUpdate': {
      const orderCode = String(args.orderCode || '').trim().toUpperCase();
      const newStatus = String(args.newStatus || '');
      const order = db.prepare('SELECT id, order_code, order_status FROM orders WHERE UPPER(order_code) = ?').get(orderCode) as
        | { id: number; order_code: string; order_status: string }
        | undefined;
      if (!order) return { error: `Order ${orderCode} not found.` };
      const action: PendingOwnerAction = {
        actionId: crypto.randomUUID(),
        type: 'update_order_status',
        title: `Update order ${order.order_code}`,
        summary: `Change status of ${order.order_code} from "${order.order_status}" to "${newStatus}".`,
        payload: { orderId: order.id, orderCode: order.order_code, newStatus },
      };
      pendingActions.push(action);
      return {
        status: 'PENDING_OWNER_CONFIRMATION',
        message: 'Confirmation card queued for the owner.',
        action,
      };
    }
    case 'proposeMarketingCampaign': {
      const action: PendingOwnerAction = {
        actionId: crypto.randomUUID(),
        type: 'create_campaign',
        title: `Save campaign: ${String(args.title || 'NAS Promotion')}`,
        summary: `Channel: ${String(args.channel || 'WhatsApp')} · Focus: ${String(args.productFocus || 'Store essentials')}`,
        payload: {
          title: String(args.title || 'NAS Promotion'),
          productFocus: String(args.productFocus || ''),
          targetAudience: String(args.targetAudience || 'Nearby families'),
          channel: String(args.channel || 'WhatsApp'),
          discountOffer: String(args.discountOffer || ''),
          messageContent: String(args.messageContent || ''),
          budget: Number(args.budget || 500),
        },
      };
      pendingActions.push(action);
      return {
        status: 'PENDING_OWNER_CONFIRMATION',
        message: 'Campaign confirmation card queued for the owner.',
        action,
      };
    }
    case 'proposeCreateCoupon': {
      const code = String(args.code || '').trim().toUpperCase();
      const discountType = args.discountType === 'flat' ? 'flat' : 'percent';
      const discountValue = Number(args.discountValue || 10);
      const minOrderAmount = Number(args.minOrderAmount || 199);
      const action: PendingOwnerAction = {
        actionId: crypto.randomUUID(),
        type: 'create_coupon',
        title: `Create coupon: ${code}`,
        summary: `${discountType === 'percent' ? `${discountValue}% off` : `₹${discountValue} off`} on orders above ₹${minOrderAmount}`,
        payload: {
          code,
          description: String(args.description || `${code} promotional offer`),
          discountType,
          discountValue,
          minOrderAmount,
        },
      };
      pendingActions.push(action);
      return {
        status: 'PENDING_OWNER_CONFIRMATION',
        message: 'Coupon confirmation card queued for the owner.',
        action,
      };
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export async function runCustomerAgent(
  message: string,
  history: ChatHistoryTurn[] = [],
  sessionId = 'guest',
) {
  const ai = getGeminiClient();
  const toolsCalled: string[] = [];
  const collectedProducts: unknown[] = [];

  const contents: Content[] = [
    ...history.slice(-8).map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const systemInstruction = `You are MarketMate Customer Assistant for NAS Grocery Store, a friendly local grocery store in India (currency: Indian Rupees ₹).
Your role:
- Help shoppers find groceries, check prices/discounts, compare options, plan shopping lists within a budget, explain delivery slots & payment options, and check order status by Order ID.
- Always call your store tools (searchProducts, getActiveCoupons, trackOrderStatus, getStoreDeliveryInfo) so prices, stock, and order statuses are 100% accurate from the live store database.
- Privacy rule: NEVER reveal or speculate about customer phone numbers, emails, addresses, store sales totals, or other shoppers' orders. Order tracking only shares status, items, delivery slot, and total.
- Keep responses concise, helpful, and easy to scan with bullet points and ₹ prices.`;

  let finalText = '';
  for (let step = 0; step < 4; step++) {
    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: customerToolDeclarations }],
        },
      }),
    );

    const candidateContent = response.candidates?.[0]?.content;
    const calls = response.functionCalls;

    if (!calls || calls.length === 0) {
      finalText = (response.text || '').trim();
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = calls.map((call) => {
      const toolName = call.name || '';
      toolsCalled.push(toolName);
      const result = executeCustomerTool(
        toolName,
        (call.args || {}) as Record<string, unknown>,
        collectedProducts,
      );
      return {
        functionResponse: {
          id: call.id,
          name: toolName,
          response: result,
        },
      };
    });

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  if (!finalText) {
    finalText = 'I checked our store catalog for you. Let me know what groceries you would like to find!';
  }

  db.prepare(
    'INSERT INTO ai_conversation_logs (role_scope, session_id, user_message, assistant_reply, tools_called) VALUES (?, ?, ?, ?, ?)',
  ).run('customer', sessionId.slice(0, 64), message.slice(0, 2000), finalText.slice(0, 4000), JSON.stringify(toolsCalled));

  return {
    reply: finalText,
    toolsCalled,
    suggestedProducts: collectedProducts.slice(0, 4),
  };
}

export async function runOwnerAgent(
  message: string,
  history: ChatHistoryTurn[] = [],
  sessionId = 'owner',
) {
  const ai = getGeminiClient();
  const toolsCalled: string[] = [];
  const pendingActions: PendingOwnerAction[] = [];

  const contents: Content[] = [
    ...history.slice(-10).map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const systemInstruction = `You are MarketMate Owner AI, the business analyst, inventory advisor, and marketing strategist for NAS Grocery Store (India, ₹).
Strict rules:
- NEVER invent sales numbers, order counts, product prices, or stock levels. ALWAYS call the appropriate database tools first (getSalesSummary, getOrderStatistics, getLowStockProducts, getBestSellingProducts, getSlowMovingProducts, searchProducts, getCustomerInsights, createSalesReport).
- When the owner asks to modify store data (update a price, restock/change stock, update an order status, save a marketing campaign, or create a coupon), call the corresponding propose* tool (proposePriceUpdate, proposeStockUpdate, proposeOrderStatusUpdate, proposeMarketingCampaign, proposeCreateCoupon). Tell the owner clearly that a confirmation card has been prepared for their approval.
- Format numbers clearly in Indian Rupees (₹) and provide actionable recommendations grounded in the real store data.`;

  let finalText = '';
  for (let step = 0; step < 5; step++) {
    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: ownerToolDeclarations }],
        },
      }),
    );

    const candidateContent = response.candidates?.[0]?.content;
    const calls = response.functionCalls;

    if (!calls || calls.length === 0) {
      finalText = (response.text || '').trim();
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = calls.map((call) => {
      const toolName = call.name || '';
      toolsCalled.push(toolName);
      const result = executeOwnerTool(
        toolName,
        (call.args || {}) as Record<string, unknown>,
        pendingActions,
      );
      return {
        functionResponse: {
          id: call.id,
          name: toolName,
          response: result,
        },
      };
    });

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  if (!finalText) {
    finalText = 'I have analyzed the latest NAS Grocery Store data for you.';
  }

  db.prepare(
    'INSERT INTO ai_conversation_logs (role_scope, session_id, user_message, assistant_reply, tools_called) VALUES (?, ?, ?, ?, ?)',
  ).run('owner', sessionId.slice(0, 64), message.slice(0, 2000), finalText.slice(0, 4000), JSON.stringify(toolsCalled));

  return {
    reply: finalText,
    toolsCalled,
    pendingActions,
  };
}

export function executeConfirmedOwnerAction(action: PendingOwnerAction) {
  const p = action.payload || {};
  switch (action.type) {
    case 'update_price': {
      const productId = Number(p.productId);
      const newPrice = Number(p.newPrice);
      if (!Number.isFinite(newPrice) || newPrice <= 0) throw new Error('Invalid price.');
      const updated = updateProduct(productId, { price: newPrice }, String(p.reason || 'AI price update'));
      return { message: 'Product price updated successfully.', data: updated };
    }
    case 'update_stock': {
      const productId = Number(p.productId);
      const newStock = Math.max(0, Math.floor(Number(p.newStock)));
      const updated = updateProduct(productId, { stock: newStock }, String(p.reason || 'AI restock confirmed'));
      return { message: 'Inventory stock updated successfully.', data: updated };
    }
    case 'update_order_status': {
      const orderId = Number(p.orderId);
      const newStatus = String(p.newStatus || '');
      const updated = updateOwnerOrderStatus(orderId, newStatus);
      return { message: `Order ${String(p.orderCode || '')} updated to ${newStatus}.`, data: updated };
    }
    case 'create_campaign': {
      const created = createCampaign({
        title: String(p.title || 'NAS Campaign'),
        product_focus: String(p.productFocus || ''),
        target_audience: String(p.targetAudience || 'Nearby families'),
        channel: String(p.channel || 'WhatsApp'),
        discount_offer: String(p.discountOffer || ''),
        message_content: String(p.messageContent || ''),
        budget: Number(p.budget || 500),
        status: 'Active',
      });
      return { message: 'Marketing campaign saved and activated.', data: created };
    }
    case 'create_coupon': {
      const created = createCoupon({
        code: String(p.code || ''),
        description: String(p.description || ''),
        discount_type: p.discountType === 'flat' ? 'flat' : 'percent',
        discount_value: Number(p.discountValue || 10),
        min_order_amount: Number(p.minOrderAmount || 199),
      });
      return { message: `Coupon ${String(p.code || '')} created and activated.`, data: created };
    }
    default:
      throw new Error('Unsupported action type.');
  }
}

export async function generateMarketingStudioCopy(params: {
  productFocus: string;
  targetAudience: string;
  channel: string;
  tone: string;
  offerDetails: string;
}) {
  const ai = getGeminiClient();
  const topProducts = getBestSellingProducts(5);
  const lowStock = getLowStockProducts();

  const prompt = `Create promotional marketing content for NAS Grocery Store (India, ₹ currency).
Product/Bundle Focus: ${params.productFocus}
Target Audience: ${params.targetAudience}
Channel: ${params.channel}
Tone: ${params.tone}
Offer / Call-to-action: ${params.offerDetails}

Current Store Context (real DB data):
Best-selling items: ${JSON.stringify(topProducts)}
Low-stock items (avoid over-discounting these): ${JSON.stringify(lowStock)}

Return JSON with keys:
- headline (short catchy campaign title)
- whatsappMessage (ready-to-send WhatsApp message with formatting & local appeal)
- socialCaption (Instagram/Facebook caption with hashtags)
- discountIdea (1 smart margin-safe discount/bundle recommendation)`;

  const response = await generateWithRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            whatsappMessage: { type: Type.STRING },
            socialCaption: { type: Type.STRING },
            discountIdea: { type: Type.STRING },
          },
          required: ['headline', 'whatsappMessage', 'socialCaption', 'discountIdea'],
        },
      },
    }),
  );

  const text = (response.text || '{}').trim();
  return JSON.parse(text);
}
