import { db } from '../database/db.ts';

export interface PublicProduct {
  id: number;
  name: string;
  brand: string;
  category_id: number;
  category_name: string;
  category_slug: string;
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

export function listPublicCategories() {
  return db
    .prepare(
      `SELECT c.id, c.name, c.slug, c.description, c.icon, c.sort_order,
              COUNT(CASE WHEN p.is_available = 1 THEN 1 END) as product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`,
    )
    .all();
}

export function listPublicProducts(filters?: {
  category?: string;
  search?: string;
  offersOnly?: boolean;
  inStockOnly?: boolean;
  maxPrice?: number;
  sort?: string;
}): PublicProduct[] {
  const conditions: string[] = ['p.is_available = 1'];
  const params: Array<string | number> = [];

  if (filters?.category && filters.category !== 'All') {
    if (filters.category === 'Offers') {
      conditions.push('p.discount_percent >= 15');
    } else {
      conditions.push('(c.slug = ? OR c.name = ?)');
      params.push(filters.category, filters.category);
    }
  }

  if (filters?.offersOnly) {
    conditions.push('p.discount_percent >= 15');
  }

  if (filters?.inStockOnly) {
    conditions.push('p.stock > 0');
  }

  if (typeof filters?.maxPrice === 'number' && filters.maxPrice > 0) {
    conditions.push('p.price <= ?');
    params.push(filters.maxPrice);
  }

  if (filters?.search && filters.search.trim()) {
    const term = `%${filters.search.trim()}%`;
    conditions.push('(p.name LIKE ? OR p.brand LIKE ? OR c.name LIKE ? OR p.description LIKE ?)');
    params.push(term, term, term, term);
  }

  let orderBy = 'p.is_featured DESC, p.id ASC';
  switch (filters?.sort) {
    case 'price-low':
      orderBy = 'p.price ASC, p.id ASC';
      break;
    case 'price-high':
      orderBy = 'p.price DESC, p.id ASC';
      break;
    case 'discount':
      orderBy = 'p.discount_percent DESC, p.price ASC';
      break;
    case 'name':
      orderBy = 'p.name ASC';
      break;
    default:
      orderBy = 'p.is_featured DESC, p.discount_percent DESC, p.id ASC';
  }

  const sql = `
    SELECT p.id, p.name, p.brand, p.category_id, c.name as category_name, c.slug as category_slug,
           p.unit, p.price, p.mrp, p.discount_percent, p.stock, p.low_stock_threshold,
           p.is_available, p.is_featured, p.image_url, p.description
    FROM products p
    JOIN categories c ON c.id = p.category_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${orderBy}
  `;
  return db.prepare(sql).all(...params) as PublicProduct[];
}

export function getPublicProductById(id: number): PublicProduct | undefined {
  return db
    .prepare(
      `SELECT p.id, p.name, p.brand, p.category_id, c.name as category_name, c.slug as category_slug,
              p.unit, p.price, p.mrp, p.discount_percent, p.stock, p.low_stock_threshold,
              p.is_available, p.is_featured, p.image_url, p.description
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? AND p.is_available = 1`,
    )
    .get(id) as PublicProduct | undefined;
}

export function validateCouponForSubtotal(code: string, subtotal: number) {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return { valid: false, message: 'Enter a coupon code.', discountAmount: 0 };

  const coupon = db
    .prepare(
      `SELECT * FROM coupons
       WHERE UPPER(code) = ? AND is_active = 1
         AND (expires_at IS NULL OR expires_at > datetime('now'))`,
    )
    .get(cleanCode) as
    | {
        id: number;
        code: string;
        description: string;
        discount_type: 'percent' | 'flat';
        discount_value: number;
        min_order_amount: number;
        max_discount: number;
      }
    | undefined;

  if (!coupon) {
    return { valid: false, message: 'Coupon code is invalid or expired.', discountAmount: 0 };
  }

  if (subtotal < coupon.min_order_amount) {
    return {
      valid: false,
      message: `Minimum order of ₹${coupon.min_order_amount} required for ${coupon.code}.`,
      discountAmount: 0,
    };
  }

  let discountAmount = 0;
  if (coupon.discount_type === 'percent') {
    discountAmount = Math.round((subtotal * coupon.discount_value) / 100);
    if (coupon.max_discount > 0) {
      discountAmount = Math.min(discountAmount, coupon.max_discount);
    }
  } else {
    discountAmount = Math.min(subtotal, coupon.discount_value);
  }

  return {
    valid: true,
    couponId: coupon.id,
    code: coupon.code,
    description: coupon.description,
    discountAmount,
    message: `${coupon.code} applied: ₹${discountAmount} saved.`,
  };
}

export function listPublicActiveCoupons() {
  return db
    .prepare(
      `SELECT code, description, discount_type, discount_value, min_order_amount, max_discount
       FROM coupons
       WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > datetime('now'))
       ORDER BY min_order_amount ASC`,
    )
    .all();
}

export interface GuestOrderInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryAddress: string;
  deliverySlot: string;
  paymentMethod: string;
  couponCode?: string;
  notes?: string;
  items: Array<{ productId: number; quantity: number }>;
}

export function createGuestOrder(input: GuestOrderInput) {
  const cleanName = input.customerName.trim();
  const cleanPhone = input.customerPhone.replace(/\D/g, '');
  const cleanEmail = (input.customerEmail || '').trim().toLowerCase();
  const cleanAddress = input.deliveryAddress.trim();
  const cleanSlot = input.deliverySlot.trim();
  const cleanPayment = input.paymentMethod.trim();

  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new Error('Please enter a valid full name.');
  }
  if (!/^[6-9]\d{9}$/.test(cleanPhone) && !/^\d{10}$/.test(cleanPhone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (cleanAddress.length < 8 || cleanAddress.length > 500) {
    throw new Error('Please provide a complete delivery address.');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Your basket is empty.');
  }

  const allowedPaymentMethods = ['Cash on Delivery', 'UPI Online', 'Card Online'];
  const normalizedPayment = allowedPaymentMethods.includes(cleanPayment)
    ? cleanPayment
    : 'Cash on Delivery';

  const onlineEnabled = process.env.ONLINE_PAYMENT_ENABLED !== 'false';
  if (normalizedPayment !== 'Cash on Delivery' && !onlineEnabled) {
    throw new Error('Online payment is currently disabled. Please choose Cash on Delivery.');
  }

  const runTx = db.transaction(() => {
    let subtotal = 0;
    const resolvedItems: Array<{
      productId: number;
      name: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      previousStock: number;
      newStock: number;
    }> = [];

    for (const reqItem of input.items) {
      const qty = Math.floor(Number(reqItem.quantity));
      if (!Number.isFinite(qty) || qty <= 0 || qty > 100) {
        throw new Error('Invalid product quantity.');
      }

      const product = db
        .prepare('SELECT id, name, unit, price, stock, is_available FROM products WHERE id = ?')
        .get(reqItem.productId) as
        | { id: number; name: string; unit: string; price: number; stock: number; is_available: number }
        | undefined;

      if (!product || !product.is_available) {
        throw new Error('One of the selected products is currently unavailable.');
      }
      if (product.stock < qty) {
        throw new Error(`Only ${product.stock} left in stock for ${product.name}.`);
      }

      subtotal += product.price * qty;
      resolvedItems.push({
        productId: product.id,
        name: product.name,
        unit: product.unit,
        quantity: qty,
        unitPrice: product.price,
        previousStock: product.stock,
        newStock: product.stock - qty,
      });
    }

    let discountAmount = 0;
    let appliedCouponCode = '';
    if (input.couponCode && input.couponCode.trim()) {
      const couponRes = validateCouponForSubtotal(input.couponCode, subtotal);
      if (!couponRes.valid) {
        throw new Error(couponRes.message);
      }
      discountAmount = couponRes.discountAmount;
      appliedCouponCode = couponRes.code || '';
      db.prepare('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = ?').run(couponRes.couponId);
    }

    const deliveryFee = subtotal >= 499 ? 0 : 25;
    const totalAmount = Math.max(0, subtotal - discountAmount + deliveryFee);

    // Upsert private customer record
    let customer = db.prepare('SELECT id FROM customers WHERE phone = ?').get(cleanPhone) as
      | { id: number }
      | undefined;
    if (!customer) {
      const cInfo = db
        .prepare(
          `INSERT INTO customers (name, phone, email, address, total_orders, total_spent, last_order_at)
           VALUES (?, ?, ?, ?, 1, ?, datetime('now'))`,
        )
        .run(cleanName, cleanPhone, cleanEmail, cleanAddress, totalAmount);
      customer = { id: Number(cInfo.lastInsertRowid) };
    } else {
      db.prepare(
        `UPDATE customers
         SET name = ?, email = CASE WHEN ? != '' THEN ? ELSE email END,
             address = ?, total_orders = total_orders + 1,
             total_spent = total_spent + ?, last_order_at = datetime('now')
         WHERE id = ?`,
      ).run(cleanName, cleanEmail, cleanEmail, cleanAddress, totalAmount, customer.id);
    }

    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const orderCode = `NAS-${Date.now().toString().slice(-4)}${randomDigits}`;
    const paymentStatus = normalizedPayment === 'Cash on Delivery' ? 'Pending' : 'Paid';
    const orderStatus = 'Order received';

    const orderInfo = db
      .prepare(
        `INSERT INTO orders (
          order_code, customer_id, customer_name, customer_phone, customer_email,
          delivery_address, delivery_slot, payment_method, payment_status, order_status,
          coupon_code, subtotal, discount_amount, delivery_fee, total_amount, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        orderCode,
        customer.id,
        cleanName,
        cleanPhone,
        cleanEmail,
        cleanAddress,
        cleanSlot,
        normalizedPayment,
        paymentStatus,
        orderStatus,
        appliedCouponCode,
        subtotal,
        discountAmount,
        deliveryFee,
        totalAmount,
        (input.notes || '').trim().slice(0, 300),
      );
    const orderId = Number(orderInfo.lastInsertRowid);

    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, product_name, unit, quantity, unit_price, total_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const updateStock = db.prepare("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?");
    const insertInvTx = db.prepare(
      'INSERT INTO inventory_transactions (product_id, change_amount, previous_stock, new_stock, reason, reference_id) VALUES (?, ?, ?, ?, ?, ?)',
    );

    for (const item of resolvedItems) {
      insertItem.run(
        orderId,
        item.productId,
        item.name,
        item.unit,
        item.quantity,
        item.unitPrice,
        item.unitPrice * item.quantity,
      );
      updateStock.run(item.newStock, item.productId);
      insertInvTx.run(
        item.productId,
        -item.quantity,
        item.previousStock,
        item.newStock,
        'Customer order checkout',
        orderCode,
      );
    }

    const txnRef =
      normalizedPayment === 'Cash on Delivery' ? 'COD-PENDING' : `PAY-${orderCode}-${Date.now().toString().slice(-4)}`;
    db.prepare('INSERT INTO payments (order_id, method, amount, status, transaction_ref) VALUES (?, ?, ?, ?, ?)').run(
      orderId,
      normalizedPayment,
      totalAmount,
      paymentStatus,
      txnRef,
    );

    return {
      orderCode,
      orderStatus,
      deliverySlot: cleanSlot,
      paymentMethod: normalizedPayment,
      paymentStatus,
      subtotal,
      discountAmount,
      deliveryFee,
      totalAmount,
      couponCode: appliedCouponCode,
      items: resolvedItems.map((i) => ({
        productName: i.name,
        unit: i.unit,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        totalPrice: i.unitPrice * i.quantity,
      })),
    };
  });

  return runTx();
}

/**
 * Public order tracking: NEVER returns customer name, phone, email, or delivery address.
 */
export function trackPublicOrder(orderCode: string) {
  const cleanCode = orderCode.trim().toUpperCase();
  if (!cleanCode) return null;

  const order = db
    .prepare(
      `SELECT id, order_code, delivery_slot, payment_method, payment_status, order_status,
              coupon_code, subtotal, discount_amount, delivery_fee, total_amount, created_at, updated_at
       FROM orders
       WHERE UPPER(order_code) = ?`,
    )
    .get(cleanCode) as
    | {
        id: number;
        order_code: string;
        delivery_slot: string;
        payment_method: string;
        payment_status: string;
        order_status: string;
        coupon_code: string;
        subtotal: number;
        discount_amount: number;
        delivery_fee: number;
        total_amount: number;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!order) return null;

  const items = db
    .prepare('SELECT product_name, unit, quantity, unit_price, total_price FROM order_items WHERE order_id = ?')
    .all(order.id);

  return {
    orderCode: order.order_code,
    orderStatus: order.order_status,
    deliverySlot: order.delivery_slot,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    subtotal: order.subtotal,
    discountAmount: order.discount_amount,
    deliveryFee: order.delivery_fee,
    totalAmount: order.total_amount,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items,
  };
}
