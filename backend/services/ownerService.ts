import { db } from '../database/db.ts';

export function getDashboardOverview() {
  const salesTotals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount ELSE 0 END), 0) as totalSales,
         COALESCE(SUM(CASE WHEN date(created_at) = date('now', 'localtime') AND order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount ELSE 0 END), 0) as todaySales,
         COALESCE(SUM(CASE WHEN strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime') AND order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount ELSE 0 END), 0) as monthlyRevenue,
         COUNT(*) as totalOrders,
         SUM(CASE WHEN order_status IN ('Order received', 'Confirmed', 'Preparing', 'Out for delivery') THEN 1 ELSE 0 END) as pendingOrders,
         SUM(CASE WHEN order_status = 'Delivered' THEN 1 ELSE 0 END) as completedOrders
       FROM orders`,
    )
    .get() as {
    totalSales: number;
    todaySales: number;
    monthlyRevenue: number;
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
  };

  const productStats = db
    .prepare(
      `SELECT
         COUNT(*) as totalProducts,
         SUM(CASE WHEN stock <= low_stock_threshold THEN 1 ELSE 0 END) as lowStockProducts,
         SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) as outOfStockProducts
       FROM products`,
    )
    .get() as { totalProducts: number; lowStockProducts: number; outOfStockProducts: number };

  const recentOrders = db
    .prepare(
      `SELECT id, order_code, customer_name, customer_phone, delivery_slot,
              payment_method, payment_status, order_status, total_amount, created_at
       FROM orders
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 8`,
    )
    .all();

  const bestSelling = getBestSellingProducts(6);
  const lowStockList = getLowStockProducts();

  const dailyTrend = db
    .prepare(
      `SELECT date(created_at) as day,
              COUNT(*) as orders,
              COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount ELSE 0 END), 0) as revenue
       FROM orders
       WHERE created_at >= datetime('now', '-14 days')
       GROUP BY date(created_at)
       ORDER BY day ASC`,
    )
    .all();

  const categoryBreakdown = db
    .prepare(
      `SELECT c.name as category,
              COALESCE(SUM(oi.total_price), 0) as revenue,
              COALESCE(SUM(oi.quantity), 0) as unitsSold
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY c.id
       ORDER BY revenue DESC`,
    )
    .all();

  return {
    metrics: {
      ...salesTotals,
      ...productStats,
    },
    recentOrders,
    bestSelling,
    lowStockList,
    dailyTrend,
    categoryBreakdown,
  };
}

export function getBestSellingProducts(limit = 8) {
  return db
    .prepare(
      `SELECT p.id, p.name, p.brand, c.name as category_name, p.unit, p.price, p.stock, p.low_stock_threshold,
              COALESCE(SUM(oi.quantity), 0) as units_sold,
              COALESCE(SUM(oi.total_price), 0) as total_revenue
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY p.id
       ORDER BY units_sold DESC, total_revenue DESC
       LIMIT ?`,
    )
    .all(limit);
}

export function getSlowMovingProducts(limit = 6) {
  return db
    .prepare(
      `SELECT p.id, p.name, p.brand, c.name as category_name, p.unit, p.price, p.stock,
              COALESCE(SUM(oi.quantity), 0) as units_sold,
              COALESCE(SUM(oi.total_price), 0) as total_revenue
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY p.id
       ORDER BY units_sold ASC, p.stock DESC
       LIMIT ?`,
    )
    .all(limit);
}

export function getLowStockProducts() {
  return db
    .prepare(
      `SELECT p.id, p.name, p.brand, c.name as category_name, p.unit, p.price, p.stock, p.low_stock_threshold
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.stock <= p.low_stock_threshold
       ORDER BY p.stock ASC, p.name ASC`,
    )
    .all();
}

export function getSalesAnalytics(period: 'daily' | 'weekly' | 'monthly' = 'daily') {
  let groupExpr = "date(created_at)";
  let lookback = "-14 days";
  if (period === 'weekly') {
    groupExpr = "strftime('%Y-W%W', created_at)";
    lookback = "-90 days";
  } else if (period === 'monthly') {
    groupExpr = "strftime('%Y-%m', created_at)";
    lookback = "-365 days";
  }

  const series = db
    .prepare(
      `SELECT ${groupExpr} as label,
              COUNT(*) as orders,
              COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount ELSE 0 END), 0) as revenue,
              COALESCE(AVG(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN total_amount END), 0) as avgOrderValue
       FROM orders
       WHERE created_at >= datetime('now', ?)
       GROUP BY ${groupExpr}
       ORDER BY label ASC`,
    )
    .all(lookback);

  const inventoryValue = db
    .prepare('SELECT COALESCE(SUM(price * stock), 0) as retailValue, COALESCE(SUM(stock), 0) as totalUnits FROM products')
    .get();

  const paymentBreakdown = db
    .prepare(
      `SELECT payment_method as method, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as amount
       FROM orders
       WHERE order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY payment_method`,
    )
    .all();

  return {
    period,
    series,
    bestSelling: getBestSellingProducts(10),
    slowMoving: getSlowMovingProducts(6),
    lowStock: getLowStockProducts(),
    inventoryValue,
    paymentBreakdown,
  };
}

// Product & Category CRUD
export function listOwnerProducts() {
  return db
    .prepare(
      `SELECT p.*, c.name as category_name, c.slug as category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ORDER BY p.id DESC`,
    )
    .all();
}

export function createProduct(data: {
  name: string;
  brand?: string;
  category_id: number;
  unit: string;
  price: number;
  mrp: number;
  discount_percent?: number;
  stock: number;
  low_stock_threshold?: number;
  is_available?: boolean;
  is_featured?: boolean;
  image_url?: string;
  description?: string;
}) {
  const price = Number(data.price);
  const mrp = Math.max(price, Number(data.mrp || price));
  const discount =
    data.discount_percent !== undefined
      ? Number(data.discount_percent)
      : mrp > price
        ? Math.round(((mrp - price) / mrp) * 100)
        : 0;
  const stock = Math.max(0, Math.floor(Number(data.stock || 0)));

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO products (
          name, brand, category_id, unit, price, mrp, discount_percent,
          stock, low_stock_threshold, is_available, is_featured, image_url, description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.name.trim(),
        (data.brand || 'NAS Fresh').trim(),
        Number(data.category_id),
        data.unit.trim(),
        price,
        mrp,
        discount,
        stock,
        Math.max(0, Math.floor(Number(data.low_stock_threshold ?? 10))),
        data.is_available === false ? 0 : 1,
        data.is_featured ? 1 : 0,
        (data.image_url || '/assets/products/bananas.svg').trim(),
        (data.description || '').trim(),
      );
    const id = Number(info.lastInsertRowid);
    db.prepare(
      'INSERT INTO inventory_transactions (product_id, change_amount, previous_stock, new_stock, reason, reference_id) VALUES (?, ?, 0, ?, ?, ?)',
    ).run(id, stock, stock, 'New product created', `PROD-${id}`);
    return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  });
  return tx();
}

export function updateProduct(
  id: number,
  data: Partial<{
    name: string;
    brand: string;
    category_id: number;
    unit: string;
    price: number;
    mrp: number;
    discount_percent: number;
    stock: number;
    low_stock_threshold: number;
    is_available: boolean | number;
    is_featured: boolean | number;
    image_url: string;
    description: string;
  }>,
  reason = 'Owner product update',
) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
    | {
        id: number;
        name: string;
        brand: string;
        category_id: number;
        unit: string;
        price: number;
        mrp: number;
        discount_percent: number;
        stock: number;
        low_stock_threshold: number;
        is_available: number;
        is_featured: number;
        image_url: string;
        description: string;
      }
    | undefined;
  if (!existing) throw new Error('Product not found.');

  const nextPrice = data.price !== undefined ? Number(data.price) : existing.price;
  const nextMrp = data.mrp !== undefined ? Number(data.mrp) : existing.mrp;
  const nextDiscount =
    data.discount_percent !== undefined
      ? Number(data.discount_percent)
      : nextMrp > nextPrice
        ? Math.round(((nextMrp - nextPrice) / nextMrp) * 100)
        : 0;
  const nextStock = data.stock !== undefined ? Math.max(0, Math.floor(Number(data.stock))) : existing.stock;

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE products
       SET name = ?, brand = ?, category_id = ?, unit = ?, price = ?, mrp = ?,
           discount_percent = ?, stock = ?, low_stock_threshold = ?,
           is_available = ?, is_featured = ?, image_url = ?, description = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      data.name !== undefined ? data.name.trim() : existing.name,
      data.brand !== undefined ? data.brand.trim() : existing.brand,
      data.category_id !== undefined ? Number(data.category_id) : existing.category_id,
      data.unit !== undefined ? data.unit.trim() : existing.unit,
      nextPrice,
      nextMrp,
      nextDiscount,
      nextStock,
      data.low_stock_threshold !== undefined
        ? Math.max(0, Math.floor(Number(data.low_stock_threshold)))
        : existing.low_stock_threshold,
      data.is_available !== undefined ? (data.is_available ? 1 : 0) : existing.is_available,
      data.is_featured !== undefined ? (data.is_featured ? 1 : 0) : existing.is_featured,
      data.image_url !== undefined ? data.image_url.trim() : existing.image_url,
      data.description !== undefined ? data.description.trim() : existing.description,
      id,
    );

    if (nextStock !== existing.stock) {
      db.prepare(
        'INSERT INTO inventory_transactions (product_id, change_amount, previous_stock, new_stock, reason, reference_id) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, nextStock - existing.stock, existing.stock, nextStock, reason, `PROD-${id}`);
    }
    return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  });

  return tx();
}

export function deleteProduct(id: number) {
  const usedInOrders = (
    db.prepare('SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?').get(id) as { cnt: number }
  ).cnt;
  if (usedInOrders > 0) {
    // Archive by marking unavailable if linked to historical orders, preserving referential integrity
    db.prepare("UPDATE products SET is_available = 0, stock = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    return { archived: true };
  }
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  return { deleted: true };
}

export function listCategoriesWithCount() {
  return db
    .prepare(
      `SELECT c.*, COUNT(p.id) as product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`,
    )
    .all();
}

export function createCategory(name: string, description = '', icon = 'leaf') {
  const cleanName = name.trim();
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const info = db
    .prepare('INSERT INTO categories (name, slug, description, icon) VALUES (?, ?, ?, ?)')
    .run(cleanName, slug || `cat-${Date.now()}`, description.trim(), icon);
  return db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
}

export function deleteCategory(id: number) {
  const count = (
    db.prepare('SELECT COUNT(*) as cnt FROM products WHERE category_id = ?').get(id) as { cnt: number }
  ).cnt;
  if (count > 0) {
    throw new Error('Cannot delete a category that still contains products.');
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
}

// Orders Management
export function listOwnerOrders(filters?: { status?: string; paymentStatus?: string; search?: string }) {
  const conditions: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (filters?.status && filters.status !== 'All') {
    conditions.push('o.order_status = ?');
    params.push(filters.status);
  }
  if (filters?.paymentStatus && filters.paymentStatus !== 'All') {
    conditions.push('o.payment_status = ?');
    params.push(filters.paymentStatus);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push('(o.order_code LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)');
    params.push(q, q, q);
  }

  const orders = db
    .prepare(
      `SELECT o.*
       FROM orders o
       WHERE ${conditions.join(' AND ')}
       ORDER BY datetime(o.created_at) DESC, o.id DESC`,
    )
    .all(...params) as Array<Record<string, unknown> & { id: number }>;

  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  return orders.map((o) => ({
    ...o,
    items: getItems.all(o.id),
  }));
}

export function updateOwnerOrderStatus(orderId: number, orderStatus: string) {
  const allowed = [
    'Order received',
    'Confirmed',
    'Preparing',
    'Out for delivery',
    'Delivered',
    'Rejected',
    'Cancelled',
  ];
  if (!allowed.includes(orderStatus)) throw new Error('Invalid order status.');

  const existing = db.prepare('SELECT id, order_code, order_status FROM orders WHERE id = ?').get(orderId) as
    | { id: number; order_code: string; order_status: string }
    | undefined;
  if (!existing) throw new Error('Order not found.');

  const tx = db.transaction(() => {
    db.prepare("UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?").run(
      orderStatus,
      orderId,
    );

    // Restock items if transitioning into Cancelled or Rejected from an active state
    const wasCancelled = ['Cancelled', 'Rejected'].includes(existing.order_status);
    const nowCancelled = ['Cancelled', 'Rejected'].includes(orderStatus);
    if (!wasCancelled && nowCancelled) {
      const items = db
        .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
        .all(orderId) as Array<{ product_id: number; quantity: number }>;
      for (const item of items) {
        const prod = db.prepare('SELECT stock FROM products WHERE id = ?').get(item.product_id) as
          | { stock: number }
          | undefined;
        if (prod) {
          const newStock = prod.stock + item.quantity;
          db.prepare("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?").run(
            newStock,
            item.product_id,
          );
          db.prepare(
            'INSERT INTO inventory_transactions (product_id, change_amount, previous_stock, new_stock, reason, reference_id) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(item.product_id, item.quantity, prod.stock, newStock, `Order ${orderStatus}`, existing.order_code);
        }
      }
    }
  });
  tx();

  return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
}

export function updateOwnerPaymentStatus(orderId: number, paymentStatus: string) {
  const allowed = ['Pending', 'Paid', 'Failed', 'Refunded'];
  if (!allowed.includes(paymentStatus)) throw new Error('Invalid payment status.');

  const tx = db.transaction(() => {
    db.prepare("UPDATE orders SET payment_status = ?, updated_at = datetime('now') WHERE id = ?").run(
      paymentStatus,
      orderId,
    );
    db.prepare('UPDATE payments SET status = ? WHERE order_id = ?').run(paymentStatus, orderId);
  });
  tx();
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
}

// Customers Management (Owner-only)
export function listOwnerCustomers(search = '') {
  const q = search.trim();
  const rows = q
    ? db
        .prepare(
          `SELECT * FROM customers
           WHERE name LIKE ? OR phone LIKE ? OR email LIKE ? OR address LIKE ?
           ORDER BY total_spent DESC, last_order_at DESC`,
        )
        .all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
    : db.prepare('SELECT * FROM customers ORDER BY total_spent DESC, last_order_at DESC').all();
  return rows;
}

export function getCustomerPurchaseHistory(customerId: number) {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  if (!customer) return null;
  const orders = db
    .prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY datetime(created_at) DESC')
    .all(customerId) as Array<{ id: number } & Record<string, unknown>>;
  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  return {
    customer,
    orders: orders.map((o) => ({ ...o, items: getItems.all(o.id) })),
  };
}

// Marketing Campaigns & Coupons
export function listCampaigns() {
  return db.prepare('SELECT * FROM marketing_campaigns ORDER BY id DESC').all();
}

export function createCampaign(data: {
  title: string;
  product_focus?: string;
  target_audience?: string;
  channel?: string;
  goal?: string;
  discount_offer?: string;
  message_content?: string;
  budget?: number;
  status?: string;
}) {
  const info = db
    .prepare(
      `INSERT INTO marketing_campaigns (
        title, product_focus, target_audience, channel, goal,
        discount_offer, message_content, budget, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      data.title.trim(),
      (data.product_focus || '').trim(),
      (data.target_audience || 'Nearby families').trim(),
      (data.channel || 'WhatsApp').trim(),
      (data.goal || 'Increase store orders').trim(),
      (data.discount_offer || '').trim(),
      (data.message_content || '').trim(),
      Math.max(0, Number(data.budget || 0)),
      data.status || 'Active',
    );
  return db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').get(info.lastInsertRowid);
}

export function updateCampaignStatus(id: number, status: string) {
  db.prepare('UPDATE marketing_campaigns SET status = ? WHERE id = ?').run(status, id);
  return db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').get(id);
}

export function deleteCampaign(id: number) {
  db.prepare('DELETE FROM marketing_campaigns WHERE id = ?').run(id);
}

export function listAllCoupons() {
  return db.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
}

export function createCoupon(data: {
  code: string;
  description?: string;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order_amount?: number;
  max_discount?: number;
}) {
  const cleanCode = data.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleanCode) throw new Error('Invalid coupon code.');
  const info = db
    .prepare(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
    )
    .run(
      cleanCode,
      (data.description || '').trim(),
      data.discount_type,
      Number(data.discount_value),
      Math.max(0, Number(data.min_order_amount || 0)),
      Math.max(0, Number(data.max_discount || 500)),
    );
  return db.prepare('SELECT * FROM coupons WHERE id = ?').get(info.lastInsertRowid);
}

export function toggleCouponStatus(id: number) {
  db.prepare('UPDATE coupons SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?').run(id);
  return db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
}

export function deleteCoupon(id: number) {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
}

export function listInventoryTransactions(limit = 40) {
  return db
    .prepare(
      `SELECT it.*, p.name as product_name, p.unit
       FROM inventory_transactions it
       JOIN products p ON p.id = it.product_id
       ORDER BY it.id DESC
       LIMIT ?`,
    )
    .all(limit);
}
