import { db, initSchema } from './db.ts';
import { hashPassword } from '../utils/crypto.ts';

export function syncEnvOwner(): void {
  const envEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const envPassword = process.env.OWNER_PASSWORD || '';
  if (!envEmail || !envPassword) return;

  const existing = db.prepare('SELECT id, email FROM owners WHERE email = ?').get(envEmail) as
    | { id: number; email: string }
    | undefined;
  const hashed = hashPassword(envPassword);

  if (existing) {
    db.prepare('UPDATE owners SET password_hash = ? WHERE id = ?').run(hashed, existing.id);
  } else {
    db.prepare('DELETE FROM owners').run();
    db.prepare('INSERT INTO owners (email, password_hash, name, store_name) VALUES (?, ?, ?, ?)').run(
      envEmail,
      hashed,
      'NAS Store Owner',
      'NAS Grocery Store',
    );
  }
}

export function seedDatabase(): void {
  initSchema();
  syncEnvOwner();

  const categoryCount = (db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number }).cnt;
  if (categoryCount > 0) return;

  const insertSeed = db.transaction(() => {
    const categories = [
      {
        name: 'Fruits & Vegetables',
        slug: 'fruits-vegetables',
        description: 'Farm-fresh daily vegetables, leafy greens, and seasonal fruits.',
        icon: 'leaf',
        sort_order: 1,
      },
      {
        name: 'Foodgrains & Staples',
        slug: 'staples',
        description: 'Aged Basmati rice, chakki atta, pulses, and cold-pressed oils.',
        icon: 'wheat',
        sort_order: 2,
      },
      {
        name: 'Dairy & Bakery',
        slug: 'dairy',
        description: 'Morning toned milk, fresh paneer, curd, and artisan cheese.',
        icon: 'milk',
        sort_order: 3,
      },
      {
        name: 'Snacks & Dry Fruits',
        slug: 'snacks',
        description: 'Roasted California almonds, cashews, and crispy masala snacks.',
        icon: 'cookie',
        sort_order: 4,
      },
      {
        name: 'Beverages & Tea',
        slug: 'beverages',
        description: 'Cold-pressed juices, Himalayan green tea, and Assam CTC.',
        icon: 'coffee',
        sort_order: 5,
      },
      {
        name: 'Household & Care',
        slug: 'household',
        description: 'Kitchen cleaners, liquid dishwash, and fabric detergents.',
        icon: 'sparkles',
        sort_order: 6,
      },
    ];

    const insertCat = db.prepare(
      'INSERT INTO categories (name, slug, description, icon, sort_order) VALUES (@name, @slug, @description, @icon, @sort_order)',
    );
    const catMap: Record<string, number> = {};
    for (const c of categories) {
      const info = insertCat.run(c);
      catMap[c.slug] = Number(info.lastInsertRowid);
    }

    const products = [
      {
        name: 'Fresh Vine Tomatoes',
        brand: 'NAS Farm Fresh',
        category_id: catMap['fruits-vegetables'],
        unit: '500 g',
        price: 28,
        mrp: 36,
        discount_percent: 22,
        stock: 68,
        low_stock_threshold: 15,
        is_available: 1,
        is_featured: 1,
        image_url: '/src/assets/images/prod_fresh_produce_1796714964949.jpg',
        description: 'Juicy, vine-ripened local hybrid tomatoes hand-sorted every morning.',
      },
      {
        name: 'Robusta Yellow Bananas',
        brand: 'NAS Farm Fresh',
        category_id: catMap['fruits-vegetables'],
        unit: '1 dozen',
        price: 48,
        mrp: 60,
        discount_percent: 20,
        stock: 42,
        low_stock_threshold: 12,
        is_available: 1,
        is_featured: 1,
        image_url: '/assets/products/bananas.svg',
        description: 'Naturally sweet Robusta bananas rich in potassium for daily energy.',
      },
      {
        name: 'Nashik Red Onions',
        brand: 'Farm Select',
        category_id: catMap['fruits-vegetables'],
        unit: '1 kg',
        price: 42,
        mrp: 52,
        discount_percent: 19,
        stock: 9,
        low_stock_threshold: 15,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/onions.svg',
        description: 'Crisp, pungent red onions directly sourced from Nashik farms.',
      },
      {
        name: 'Organic Palak Spinach',
        brand: 'NAS Farm Fresh',
        category_id: catMap['fruits-vegetables'],
        unit: '1 bunch (250 g)',
        price: 24,
        mrp: 30,
        discount_percent: 20,
        stock: 34,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/spinach.svg',
        description: 'Tender, triple-washed green spinach leaves packed with iron.',
      },
      {
        name: 'Royal Aged Basmati Rice',
        brand: 'Daily Choice',
        category_id: catMap['staples'],
        unit: '1 kg',
        price: 125,
        mrp: 150,
        discount_percent: 17,
        stock: 54,
        low_stock_threshold: 12,
        is_available: 1,
        is_featured: 1,
        image_url: '/src/assets/images/prod_basmati_staples_1796714965926.jpg',
        description: 'Extra-long slender Basmati grains aged 18 months for fluffy biryani and pulao.',
      },
      {
        name: 'Chakki Fresh Whole Wheat Atta',
        brand: 'Daily Choice',
        category_id: catMap['staples'],
        unit: '5 kg',
        price: 245,
        mrp: 280,
        discount_percent: 13,
        stock: 28,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 1,
        image_url: '/assets/products/atta.svg',
        description: 'Stone-ground MP Sharbati wheat flour for soft, puffy rotis all day.',
      },
      {
        name: 'Swarna Gold Sunflower Oil',
        brand: 'Kitchen Gold',
        category_id: catMap['staples'],
        unit: '1 L',
        price: 145,
        mrp: 168,
        discount_percent: 14,
        stock: 7,
        low_stock_threshold: 12,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/oil.svg',
        description: 'Light, cholesterol-free refined sunflower oil fortified with Vitamins A & D.',
      },
      {
        name: 'Unpolished Arhar Toor Dal',
        brand: 'Daily Choice',
        category_id: catMap['staples'],
        unit: '1 kg',
        price: 158,
        mrp: 185,
        discount_percent: 15,
        stock: 40,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/toor-dal.svg',
        description: 'Naturally protein-rich unpolished toor dal that cooks evenly and fast.',
      },
      {
        name: 'Farm Fresh Toned Milk',
        brand: 'Daily Dairy',
        category_id: catMap['dairy'],
        unit: '1 L',
        price: 58,
        mrp: 62,
        discount_percent: 6,
        stock: 60,
        low_stock_threshold: 18,
        is_available: 1,
        is_featured: 1,
        image_url: '/src/assets/images/prod_dairy_fresh_1796714965335.jpg',
        description: 'Pasteurized, farm-chilled toned milk delivered fresh every morning.',
      },
      {
        name: 'Fresh Malai Paneer Block',
        brand: 'Daily Dairy',
        category_id: catMap['dairy'],
        unit: '200 g',
        price: 88,
        mrp: 102,
        discount_percent: 14,
        stock: 8,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/paneer.svg',
        description: 'Soft, creamy cottage cheese made from pure cow milk with zero preservatives.',
      },
      {
        name: 'Classic Cheddar Cheese Slices',
        brand: 'Daily Dairy',
        category_id: catMap['dairy'],
        unit: '200 g (10 slices)',
        price: 118,
        mrp: 135,
        discount_percent: 13,
        stock: 25,
        low_stock_threshold: 8,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/cheese.svg',
        description: 'Smooth melting cheddar slices ideal for sandwiches, wraps, and toast.',
      },
      {
        name: 'Roasted Almonds & Cashews Mix',
        brand: 'Nutri Bites',
        category_id: catMap['snacks'],
        unit: '250 g',
        price: 225,
        mrp: 275,
        discount_percent: 18,
        stock: 30,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 1,
        image_url: '/src/assets/images/prod_snacks_nuts_1796714965233.jpg',
        description: 'Slow-roasted California almonds and whole W320 cashews with light sea salt.',
      },
      {
        name: 'Kettle Sea-Salted Potato Chips',
        brand: 'Crunch Time',
        category_id: catMap['snacks'],
        unit: '150 g pack',
        price: 35,
        mrp: 45,
        discount_percent: 22,
        stock: 52,
        low_stock_threshold: 12,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/chips.svg',
        description: 'Thick-cut crispy potato chips cooked in small batches with sea salt.',
      },
      {
        name: 'Cold-Pressed Valencia Orange Juice',
        brand: 'Fresh Sip',
        category_id: catMap['beverages'],
        unit: '1 L',
        price: 105,
        mrp: 130,
        discount_percent: 19,
        stock: 22,
        low_stock_threshold: 8,
        is_available: 1,
        is_featured: 1,
        image_url: '/src/assets/images/prod_beverages_tea_1796714965621.jpg',
        description: '100% pure cold-pressed orange juice with zero added sugar or concentrates.',
      },
      {
        name: 'Himalayan Tulsi Green Tea',
        brand: 'Leaf & Co',
        category_id: catMap['beverages'],
        unit: '25 tea bags',
        price: 135,
        mrp: 160,
        discount_percent: 16,
        stock: 6,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/green-tea.svg',
        description: 'Antioxidant-rich whole leaf green tea infused with fragrant holy basil.',
      },
      {
        name: 'Strong Assam CTC Leaf Tea',
        brand: 'Leaf & Co',
        category_id: catMap['beverages'],
        unit: '500 g',
        price: 210,
        mrp: 245,
        discount_percent: 14,
        stock: 36,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/assam-tea.svg',
        description: 'Rich malty Assam chai blend crafted for brisk morning masala chai.',
      },
      {
        name: 'Lemon Fresh Dishwash Gel',
        brand: 'Home Care',
        category_id: catMap['household'],
        unit: '750 ml',
        price: 112,
        mrp: 135,
        discount_percent: 17,
        stock: 31,
        low_stock_threshold: 10,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/dishwash.svg',
        description: 'Concentrated grease-cutting lemon gel gentle on hands and tough on oil.',
      },
      {
        name: 'Matic Liquid Laundry Detergent',
        brand: 'Home Care',
        category_id: catMap['household'],
        unit: '1 L',
        price: 165,
        mrp: 199,
        discount_percent: 17,
        stock: 19,
        low_stock_threshold: 8,
        is_available: 1,
        is_featured: 0,
        image_url: '/assets/products/detergent.svg',
        description: 'Low-foam high-efficiency detergent safe for front-load and top-load washers.',
      },
    ];

    const insertProd = db.prepare(`
      INSERT INTO products (
        name, brand, category_id, unit, price, mrp, discount_percent,
        stock, low_stock_threshold, is_available, is_featured, image_url, description
      ) VALUES (
        @name, @brand, @category_id, @unit, @price, @mrp, @discount_percent,
        @stock, @low_stock_threshold, @is_available, @is_featured, @image_url, @description
      )
    `);
    const prodMap: Record<string, { id: number; name: string; unit: string; price: number }> = {};
    for (const p of products) {
      const info = insertProd.run(p);
      const id = Number(info.lastInsertRowid);
      prodMap[p.name] = { id, name: p.name, unit: p.unit, price: p.price };
      db.prepare(
        'INSERT INTO inventory_transactions (product_id, change_amount, previous_stock, new_stock, reason, reference_id) VALUES (?, ?, 0, ?, ?, ?)',
      ).run(id, p.stock, p.stock, 'Initial store inventory', 'SEED');
    }

    const insertCoupon = db.prepare(`
      INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, is_active, usage_count)
      VALUES (@code, @description, @discount_type, @discount_value, @min_order_amount, @max_discount, @is_active, @usage_count)
    `);
    const coupons = [
      {
        code: 'NAS10',
        description: '10% off on orders above ₹199 (up to ₹150)',
        discount_type: 'percent',
        discount_value: 10,
        min_order_amount: 199,
        max_discount: 150,
        is_active: 1,
        usage_count: 6,
      },
      {
        code: 'FRESH50',
        description: 'Flat ₹50 off on orders above ₹499',
        discount_type: 'flat',
        discount_value: 50,
        min_order_amount: 499,
        max_discount: 50,
        is_active: 1,
        usage_count: 3,
      },
      {
        code: 'WEEKEND15',
        description: '15% off weekend family basket above ₹799 (up to ₹200)',
        discount_type: 'percent',
        discount_value: 15,
        min_order_amount: 799,
        max_discount: 200,
        is_active: 1,
        usage_count: 2,
      },
    ];
    for (const cp of coupons) {
      insertCoupon.run(cp);
    }

    const insertCampaign = db.prepare(`
      INSERT INTO marketing_campaigns (title, product_focus, target_audience, channel, goal, discount_offer, message_content, budget, status, impressions, clicks, conversions)
      VALUES (@title, @product_focus, @target_audience, @channel, @goal, @discount_offer, @message_content, @budget, @status, @impressions, @clicks, @conversions)
    `);
    const campaigns = [
      {
        title: 'Fresh Morning Produce Basket',
        product_focus: 'Fresh Vine Tomatoes, Organic Palak Spinach, Robusta Yellow Bananas',
        target_audience: 'Nearby families',
        channel: 'WhatsApp',
        goal: 'Increase morning grocery orders',
        discount_offer: 'NAS10 (10% off)',
        message_content:
          'Good morning neighbours! Fresh vine tomatoes, palak, and farm bananas just arrived at NAS Grocery. Use code NAS10 for 10% off orders above ₹199.',
        budget: 1200,
        status: 'Active',
        impressions: 1840,
        clicks: 312,
        conversions: 48,
      },
      {
        title: 'Monthly Staples Mega Saver',
        product_focus: 'Royal Aged Basmati Rice, Chakki Fresh Whole Wheat Atta, Swarna Gold Sunflower Oil',
        target_audience: 'Monthly pantry buyers',
        channel: 'Instagram + WhatsApp',
        goal: 'Increase average basket size',
        discount_offer: 'FRESH50 (Flat ₹50 off above ₹499)',
        message_content:
          'Stock up your monthly kitchen staples at NAS Grocery! Bundle Basmati Rice + 5kg Atta + Oil and save ₹50 instantly with code FRESH50.',
        budget: 2000,
        status: 'Active',
        impressions: 2420,
        clicks: 285,
        conversions: 34,
      },
      {
        title: 'Healthy Snack & Tea Break',
        product_focus: 'Roasted Almonds & Cashews Mix, Himalayan Tulsi Green Tea',
        target_audience: 'Working professionals',
        channel: 'Instagram',
        goal: 'Promote high-margin snacks & beverages',
        discount_offer: 'Up to 18% off MRP',
        message_content:
          'Upgrade your 4 PM tea break with roasted California almonds and Himalayan Tulsi Green Tea—delivered in 60 minutes from NAS Grocery.',
        budget: 900,
        status: 'Draft',
        impressions: 620,
        clicks: 74,
        conversions: 9,
      },
    ];
    for (const cm of campaigns) {
      insertCampaign.run(cm);
    }

    // Seed realistic historical orders across the last 10 days + today
    const demoOrders = [
      {
        code: 'NAS-1041',
        daysAgo: 9,
        name: 'Ananya Sharma',
        phone: '9849012341',
        email: 'ananya.s@example.in',
        address: 'Flat 302, Green Park Residency, Banjara Hills, Hyderabad 500034',
        slot: 'Morning 8 AM – 10 AM',
        payment: 'UPI',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: 'NAS10',
        items: [
          ['Royal Aged Basmati Rice', 2],
          ['Fresh Vine Tomatoes', 2],
          ['Farm Fresh Toned Milk', 2],
        ],
      },
      {
        code: 'NAS-1042',
        daysAgo: 8,
        name: 'Rohan Deshmukh',
        phone: '9849012342',
        email: 'rohan.d@example.in',
        address: 'House 14, Jubilee Enclave, Madhapur, Hyderabad 500081',
        slot: 'Evening 5 PM – 7 PM',
        payment: 'Cash on Delivery',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: '',
        items: [
          ['Chakki Fresh Whole Wheat Atta', 1],
          ['Unpolished Arhar Toor Dal', 2],
          ['Nashik Red Onions', 2],
        ],
      },
      {
        code: 'NAS-1043',
        daysAgo: 6,
        name: 'Priya Nair',
        phone: '9849012343',
        email: 'priya.nair@example.in',
        address: 'Plot 22, Srinagar Colony, Hyderabad 500073',
        slot: 'Morning 8 AM – 10 AM',
        payment: 'UPI',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: 'FRESH50',
        items: [
          ['Roasted Almonds & Cashews Mix', 2],
          ['Cold-Pressed Valencia Orange Juice', 1],
          ['Fresh Malai Paneer Block', 2],
        ],
      },
      {
        code: 'NAS-1044',
        daysAgo: 5,
        name: 'Mohammed Irfan',
        phone: '9849012344',
        email: 'irfan.m@example.in',
        address: '12-2-418, Mehdipatnam, Hyderabad 500028',
        slot: 'Evening 7 PM – 9 PM',
        payment: 'Cash on Delivery',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: '',
        items: [
          ['Royal Aged Basmati Rice', 3],
          ['Swarna Gold Sunflower Oil', 2],
          ['Strong Assam CTC Leaf Tea', 1],
        ],
      },
      {
        code: 'NAS-1045',
        daysAgo: 3,
        name: 'Sneha Reddy',
        phone: '9849012345',
        email: 'sneha.reddy@example.in',
        address: 'Villa 7, Kondapur Botanical Gardens Rd, Hyderabad 500084',
        slot: 'Afternoon 1 PM – 3 PM',
        payment: 'Card',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: 'NAS10',
        items: [
          ['Farm Fresh Toned Milk', 3],
          ['Robusta Yellow Bananas', 2],
          ['Classic Cheddar Cheese Slices', 2],
          ['Kettle Sea-Salted Potato Chips', 3],
        ],
      },
      {
        code: 'NAS-1046',
        daysAgo: 2,
        name: 'Ananya Sharma',
        phone: '9849012341',
        email: 'ananya.s@example.in',
        address: 'Flat 302, Green Park Residency, Banjara Hills, Hyderabad 500034',
        slot: 'Evening 5 PM – 7 PM',
        payment: 'UPI',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: '',
        items: [
          ['Fresh Vine Tomatoes', 3],
          ['Organic Palak Spinach', 2],
          ['Fresh Malai Paneer Block', 2],
        ],
      },
      {
        code: 'NAS-1047',
        daysAgo: 1,
        name: 'Karthik Rao',
        phone: '9849012346',
        email: 'karthik.r@example.in',
        address: 'Apt 504, Begumpet Metro Enclave, Hyderabad 500016',
        slot: 'Morning 8 AM – 10 AM',
        payment: 'UPI',
        paymentStatus: 'Paid',
        status: 'Delivered',
        coupon: 'FRESH50',
        items: [
          ['Chakki Fresh Whole Wheat Atta', 1],
          ['Royal Aged Basmati Rice', 2],
          ['Lemon Fresh Dishwash Gel', 1],
          ['Matic Liquid Laundry Detergent', 1],
        ],
      },
      {
        code: 'NAS-1048',
        daysAgo: 0,
        name: 'Meera Krishnan',
        phone: '9849012347',
        email: 'meera.k@example.in',
        address: '45, Film Nagar Main Rd, Hyderabad 500096',
        slot: 'Today, 5 PM – 7 PM',
        payment: 'UPI',
        paymentStatus: 'Paid',
        status: 'Out for delivery',
        coupon: 'NAS10',
        items: [
          ['Farm Fresh Toned Milk', 2],
          ['Fresh Vine Tomatoes', 2],
          ['Roasted Almonds & Cashews Mix', 1],
          ['Himalayan Tulsi Green Tea', 1],
        ],
      },
      {
        code: 'NAS-1049',
        daysAgo: 0,
        name: 'Vikram Patel',
        phone: '9849012348',
        email: 'vikram.p@example.in',
        address: 'B-12, Somajiguda Circle, Hyderabad 500082',
        slot: 'Today, 7 PM – 9 PM',
        payment: 'Cash on Delivery',
        paymentStatus: 'Pending',
        status: 'Preparing',
        coupon: '',
        items: [
          ['Swarna Gold Sunflower Oil', 1],
          ['Unpolished Arhar Toor Dal', 2],
          ['Nashik Red Onions', 2],
        ],
      },
      {
        code: 'NAS-1050',
        daysAgo: 0,
        name: 'Priya Nair',
        phone: '9849012343',
        email: 'priya.nair@example.in',
        address: 'Plot 22, Srinagar Colony, Hyderabad 500073',
        slot: 'Today, 7 PM – 9 PM',
        payment: 'Cash on Delivery',
        paymentStatus: 'Pending',
        status: 'Order received',
        coupon: '',
        items: [
          ['Robusta Yellow Bananas', 2],
          ['Fresh Vine Tomatoes', 2],
          ['Cold-Pressed Valencia Orange Juice', 1],
        ],
      },
    ];

    const findCustomer = db.prepare('SELECT id FROM customers WHERE phone = ?');
    const insertCustomer = db.prepare(
      'INSERT INTO customers (name, phone, email, address, total_orders, total_spent, last_order_at) VALUES (?, ?, ?, ?, 0, 0, ?)',
    );
    const updateCustomer = db.prepare(
      'UPDATE customers SET total_orders = total_orders + 1, total_spent = total_spent + ?, last_order_at = ? WHERE id = ?',
    );
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_code, customer_id, customer_name, customer_phone, customer_email,
        delivery_address, delivery_slot, payment_method, payment_status, order_status,
        coupon_code, subtotal, discount_amount, delivery_fee, total_amount, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, unit, quantity, unit_price, total_price)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insertPayment = db.prepare(
      'INSERT INTO payments (order_id, method, amount, status, transaction_ref, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );

    for (const o of demoOrders) {
      const createdAtSql =
        o.daysAgo === 0
          ? new Date().toISOString().slice(0, 19).replace('T', ' ')
          : new Date(Date.now() - o.daysAgo * 86400_000).toISOString().slice(0, 19).replace('T', ' ');

      let cust = findCustomer.get(o.phone) as { id: number } | undefined;
      if (!cust) {
        const info = insertCustomer.run(o.name, o.phone, o.email, o.address, createdAtSql);
        cust = { id: Number(info.lastInsertRowid) };
      }

      let subtotal = 0;
      const lineItems: Array<{ product_id: number; name: string; unit: string; qty: number; price: number }> = [];
      for (const [prodName, qty] of o.items) {
        const prod = prodMap[prodName as string];
        if (prod) {
          subtotal += prod.price * Number(qty);
          lineItems.push({
            product_id: prod.id,
            name: prod.name,
            unit: prod.unit,
            qty: Number(qty),
            price: prod.price,
          });
        }
      }

      let discountAmount = 0;
      if (o.coupon === 'NAS10' && subtotal >= 199) {
        discountAmount = Math.min(150, Math.round(subtotal * 0.1));
      } else if (o.coupon === 'FRESH50' && subtotal >= 499) {
        discountAmount = 50;
      }
      const deliveryFee = subtotal >= 499 ? 0 : 25;
      const totalAmount = Math.max(0, subtotal - discountAmount + deliveryFee);

      const ordInfo = insertOrder.run(
        o.code,
        cust.id,
        o.name,
        o.phone,
        o.email,
        o.address,
        o.slot,
        o.payment,
        o.paymentStatus,
        o.status,
        o.coupon,
        subtotal,
        discountAmount,
        deliveryFee,
        totalAmount,
        createdAtSql,
        createdAtSql,
      );
      const orderId = Number(ordInfo.lastInsertRowid);

      for (const item of lineItems) {
        insertOrderItem.run(
          orderId,
          item.product_id,
          item.name,
          item.unit,
          item.qty,
          item.price,
          item.price * item.qty,
        );
      }

      insertPayment.run(
        orderId,
        o.payment,
        totalAmount,
        o.paymentStatus,
        o.payment === 'Cash on Delivery' ? 'COD' : `TXN-${o.code}`,
        createdAtSql,
      );

      updateCustomer.run(totalAmount, createdAtSql, cust.id);
    }
  });

  insertSeed();
}
