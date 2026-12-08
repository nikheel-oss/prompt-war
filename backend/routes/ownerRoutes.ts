import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  executeConfirmedOwnerAction,
  generateMarketingStudioCopy,
  PendingOwnerAction,
  runOwnerAgent,
} from '../ai/agents.ts';
import { db } from '../database/db.ts';
import {
  aiLimiter,
  extractSessionToken,
  getCookieOptions,
  loginLimiter,
  OWNER_SESSION_COOKIE,
  requireOwnerAuth,
} from '../middleware/auth.ts';
import {
  createCampaign,
  createCategory,
  createCoupon,
  createProduct,
  deleteCampaign,
  deleteCategory,
  deleteCoupon,
  deleteProduct,
  getCustomerPurchaseHistory,
  getDashboardOverview,
  getSalesAnalytics,
  listAllCoupons,
  listCampaigns,
  listCategoriesWithCount,
  listInventoryTransactions,
  listOwnerCustomers,
  listOwnerOrders,
  listOwnerProducts,
  toggleCouponStatus,
  updateCampaignStatus,
  updateOwnerOrderStatus,
  updateOwnerPaymentStatus,
  updateProduct,
} from '../services/ownerService.ts';
import { generateSessionToken, hashPassword, hashToken, verifyPassword } from '../utils/crypto.ts';

export const ownerRouter = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.png';
    cb(null, `prod_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, WEBP, or GIF images up to 5MB are allowed.'));
  },
});

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const escaped = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${escaped.replace(/"/g, '""')}"`;
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers.map(csvSafeCell).join(','), ...rows.map((r) => r.map(csvSafeCell).join(','))].join('\n');
}

function createOwnerSession(ownerId: number): string {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  db.prepare(
    "INSERT INTO owner_sessions (token_hash, owner_id, expires_at) VALUES (?, ?, datetime('now', '+12 hours'))",
  ).run(tokenHash, ownerId);
  db.prepare("DELETE FROM owner_sessions WHERE expires_at <= datetime('now')").run();
  return token;
}

function envOwnerConfigured(): boolean {
  return Boolean((process.env.OWNER_EMAIL || '').trim() && (process.env.OWNER_PASSWORD || '').trim());
}

// --- Auth Status, First-Run Setup, Login, Logout ---
ownerRouter.get('/owner/auth/status', (req, res) => {
  const token = extractSessionToken(req);
  let owner: { id: number; email: string; name: string; store_name: string } | undefined;

  if (token) {
    const tokenHash = hashToken(token);
    owner = db
      .prepare(
        `SELECT o.id, o.email, o.name, o.store_name
         FROM owner_sessions s
         JOIN owners o ON o.id = s.owner_id
         WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
      )
      .get(tokenHash) as { id: number; email: string; name: string; store_name: string } | undefined;
  }

  const ownerCount = (db.prepare('SELECT COUNT(*) as cnt FROM owners').get() as { cnt: number }).cnt;
  const needsFirstRunSetup = !envOwnerConfigured() && ownerCount === 0;

  res.json({
    authenticated: Boolean(owner),
    needsFirstRunSetup,
    owner: owner || null,
  });
});

ownerRouter.post('/owner/auth/setup', loginLimiter, (req, res) => {
  if (envOwnerConfigured()) {
    res.status(403).json({ error: 'Owner account is configured via environment variables.' });
    return;
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const name = String(req.body?.name || 'NAS Store Owner').trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Enter a valid owner email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const tx = db.transaction(() => {
    const count = (db.prepare('SELECT COUNT(*) as cnt FROM owners').get() as { cnt: number }).cnt;
    if (count > 0) {
      throw new Error('Owner account has already been claimed.');
    }
    const hashed = hashPassword(password);
    const info = db
      .prepare('INSERT INTO owners (email, password_hash, name, store_name) VALUES (?, ?, ?, ?)')
      .run(email, hashed, name || 'NAS Store Owner', 'NAS Grocery Store');
    return Number(info.lastInsertRowid);
  });

  try {
    const ownerId = tx();
    const token = createOwnerSession(ownerId);
    res.cookie(OWNER_SESSION_COOKIE, token, getCookieOptions(req));
    res.status(201).json({
      owner: { id: ownerId, email, name: name || 'NAS Store Owner', store_name: 'NAS Grocery Store' },
    });
  } catch (err: any) {
    res.status(409).json({ error: err?.message || 'Setup already completed.' });
  }
});

ownerRouter.post('/owner/auth/login', loginLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const owner = db
    .prepare('SELECT id, email, password_hash, name, store_name FROM owners WHERE email = ?')
    .get(email) as
    | { id: number; email: string; password_hash: string; name: string; store_name: string }
    | undefined;

  if (!owner || !verifyPassword(password, owner.password_hash)) {
    res.status(401).json({ error: 'Invalid owner email or password.' });
    return;
  }

  const token = createOwnerSession(owner.id);
  res.cookie(OWNER_SESSION_COOKIE, token, getCookieOptions(req));
  res.json({
    owner: {
      id: owner.id,
      email: owner.email,
      name: owner.name,
      store_name: owner.store_name,
    },
  });
});

ownerRouter.post('/owner/auth/logout', (req, res) => {
  const token = extractSessionToken(req);
  if (token) {
    db.prepare('DELETE FROM owner_sessions WHERE token_hash = ?').run(hashToken(token));
  }
  const { maxAge: _omit, ...clearOpts } = getCookieOptions(req);
  res.clearCookie(OWNER_SESSION_COOKIE, clearOpts);
  res.json({ ok: true });
});

// --- All routes below require Owner Auth ---
ownerRouter.get('/owner/dashboard', requireOwnerAuth, (_req, res) => {
  res.json(getDashboardOverview());
});

ownerRouter.get('/owner/analytics', requireOwnerAuth, (req, res) => {
  const p = req.query.period;
  const period = p === 'weekly' || p === 'monthly' ? p : 'daily';
  res.json(getSalesAnalytics(period));
});

// Products & Uploads
ownerRouter.get('/owner/products', requireOwnerAuth, (_req, res) => {
  res.json({ products: listOwnerProducts() });
});

ownerRouter.post('/owner/products', requireOwnerAuth, (req, res) => {
  try {
    const b = req.body || {};
    if (!b.name || !b.unit || b.price === undefined || !b.category_id) {
      res.status(400).json({ error: 'Product name, category, unit, and price are required.' });
      return;
    }
    const product = createProduct(b);
    res.status(201).json({ product });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to create product.' });
  }
});

ownerRouter.put('/owner/products/:id', requireOwnerAuth, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const product = updateProduct(id, req.body || {});
    res.json({ product });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to update product.' });
  }
});

ownerRouter.delete('/owner/products/:id', requireOwnerAuth, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const result = deleteProduct(id);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to delete product.' });
  }
});

ownerRouter.post('/owner/upload', requireOwnerAuth, (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Image upload failed.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided.' });
      return;
    }
    res.status(201).json({ imageUrl: `/uploads/${req.file.filename}` });
  });
});

// Categories
ownerRouter.get('/owner/categories', requireOwnerAuth, (_req, res) => {
  res.json({ categories: listCategoriesWithCount() });
});

ownerRouter.post('/owner/categories', requireOwnerAuth, (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const category = createCategory(name, String(req.body?.description || ''), String(req.body?.icon || 'leaf'));
    res.status(201).json({ category });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to create category.' });
  }
});

ownerRouter.delete('/owner/categories/:id', requireOwnerAuth, (req, res) => {
  try {
    deleteCategory(Number(req.params.id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to delete category.' });
  }
});

// Orders
ownerRouter.get('/owner/orders', requireOwnerAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'All';
  const paymentStatus = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'All';
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  res.json({ orders: listOwnerOrders({ status, paymentStatus, search }) });
});

ownerRouter.patch('/owner/orders/:id/status', requireOwnerAuth, (req, res) => {
  try {
    const order = updateOwnerOrderStatus(Number(req.params.id), String(req.body?.status || ''));
    res.json({ order });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to update order status.' });
  }
});

ownerRouter.patch('/owner/orders/:id/payment', requireOwnerAuth, (req, res) => {
  try {
    const order = updateOwnerPaymentStatus(Number(req.params.id), String(req.body?.paymentStatus || ''));
    res.json({ order });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to update payment status.' });
  }
});

ownerRouter.get('/owner/orders/export', requireOwnerAuth, (_req, res) => {
  const orders = listOwnerOrders() as Array<Record<string, any>>;
  const csv = buildCsv(
    [
      'Order ID',
      'Date',
      'Customer Name',
      'Phone',
      'Email',
      'Delivery Address',
      'Delivery Slot',
      'Items',
      'Subtotal (INR)',
      'Discount (INR)',
      'Delivery Fee (INR)',
      'Total (INR)',
      'Payment Method',
      'Payment Status',
      'Order Status',
    ],
    orders.map((o) => [
      o.order_code,
      o.created_at,
      o.customer_name,
      o.customer_phone,
      o.customer_email,
      o.delivery_address,
      o.delivery_slot,
      (o.items || []).map((i: any) => `${i.product_name} x${i.quantity}`).join('; '),
      o.subtotal,
      o.discount_amount,
      o.delivery_fee,
      o.total_amount,
      o.payment_method,
      o.payment_status,
      o.order_status,
    ]),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nas-orders-report.csv"');
  res.send(csv);
});

// Customers
ownerRouter.get('/owner/customers', requireOwnerAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  res.json({ customers: listOwnerCustomers(search) });
});

ownerRouter.get('/owner/customers/export', requireOwnerAuth, (_req, res) => {
  const customers = listOwnerCustomers() as Array<Record<string, any>>;
  const csv = buildCsv(
    ['Customer ID', 'Name', 'Phone', 'Email', 'Address', 'Total Orders', 'Total Spent (INR)', 'Last Order'],
    customers.map((c) => [
      c.id,
      c.name,
      c.phone,
      c.email,
      c.address,
      c.total_orders,
      c.total_spent,
      c.last_order_at,
    ]),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nas-customers-report.csv"');
  res.send(csv);
});

ownerRouter.get('/owner/customers/:id', requireOwnerAuth, (req, res) => {
  const detail = getCustomerPurchaseHistory(Number(req.params.id));
  if (!detail) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  res.json(detail);
});

// Inventory Audit Logs
ownerRouter.get('/owner/inventory-logs', requireOwnerAuth, (_req, res) => {
  res.json({ logs: listInventoryTransactions(50) });
});

// Marketing Campaigns & Coupons
ownerRouter.get('/owner/marketing/campaigns', requireOwnerAuth, (_req, res) => {
  res.json({ campaigns: listCampaigns() });
});

ownerRouter.post('/owner/marketing/campaigns', requireOwnerAuth, (req, res) => {
  try {
    const b = req.body || {};
    if (!b.title) {
      res.status(400).json({ error: 'Campaign title is required.' });
      return;
    }
    res.status(201).json({ campaign: createCampaign(b) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to create campaign.' });
  }
});

ownerRouter.patch('/owner/marketing/campaigns/:id', requireOwnerAuth, (req, res) => {
  const status = String(req.body?.status || 'Active');
  res.json({ campaign: updateCampaignStatus(Number(req.params.id), status) });
});

ownerRouter.delete('/owner/marketing/campaigns/:id', requireOwnerAuth, (req, res) => {
  deleteCampaign(Number(req.params.id));
  res.json({ ok: true });
});

ownerRouter.post('/owner/marketing/generate', requireOwnerAuth, aiLimiter, async (req, res) => {
  try {
    const b = req.body || {};
    const content = await generateMarketingStudioCopy({
      productFocus: String(b.productFocus || 'Weekly Fresh Produce & Daily Staples'),
      targetAudience: String(b.targetAudience || 'Nearby families'),
      channel: String(b.channel || 'WhatsApp + Instagram'),
      tone: String(b.tone || 'Warm and trustworthy'),
      offerDetails: String(b.offerDetails || '10% off with code NAS10 above ₹199'),
    });
    res.json({ generated: content });
  } catch (err: any) {
    const msg = err?.message || 'Failed to generate marketing content.';
    const status =
      msg.includes('GEMINI_API_KEY') || msg.includes('high demand') || msg.includes('UNAVAILABLE')
        ? 503
        : 500;
    res.status(status).json({ error: msg });
  }
});

ownerRouter.get('/owner/coupons', requireOwnerAuth, (_req, res) => {
  res.json({ coupons: listAllCoupons() });
});

ownerRouter.post('/owner/coupons', requireOwnerAuth, (req, res) => {
  try {
    const coupon = createCoupon(req.body || {});
    res.status(201).json({ coupon });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to create coupon.' });
  }
});

ownerRouter.patch('/owner/coupons/:id/toggle', requireOwnerAuth, (req, res) => {
  res.json({ coupon: toggleCouponStatus(Number(req.params.id)) });
});

ownerRouter.delete('/owner/coupons/:id', requireOwnerAuth, (req, res) => {
  deleteCoupon(Number(req.params.id));
  res.json({ ok: true });
});

// Owner AI Agent & Action Confirmation
ownerRouter.post('/ai/owner', requireOwnerAuth, aiLimiter, async (req, res) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Please enter a valid message.' });
      return;
    }
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (h: any) =>
              h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string',
          )
          .slice(-10)
      : [];
    const sessionId = `owner-${req.owner?.id || 1}`;
    const result = await runOwnerAgent(message, history, sessionId);
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || 'Owner AI assistant error.';
    const status =
      msg.includes('GEMINI_API_KEY') || msg.includes('high demand') || msg.includes('UNAVAILABLE')
        ? 503
        : 500;
    res.status(status).json({ error: msg });
  }
});

ownerRouter.post('/owner/ai/confirm-action', requireOwnerAuth, (req, res) => {
  try {
    const action = req.body?.action as PendingOwnerAction | undefined;
    if (!action || !action.type || !action.payload) {
      res.status(400).json({ error: 'Invalid pending action.' });
      return;
    }
    const result = executeConfirmedOwnerAction(action);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to apply confirmed action.' });
  }
});
