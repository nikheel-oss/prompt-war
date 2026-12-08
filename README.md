# MarketMate AI — NAS Grocery Store

**MarketMate AI** is a full-stack, AI-powered online grocery shopping website and private owner management platform built for **NAS Grocery Store** (single grocery business in India, priced in Indian Rupees `₹`).

---

## Key Architecture & Features

### 1. Customer Shopping Storefront (No Customer Login)
- **Zero-Friction Guest Shopping**: Customers browse categories, search with instant autocomplete, filter by availability/discount/price, inspect product details, manage a persistent cart, apply promo coupons, and complete guest checkout without registering or logging in.
- **Guest Checkout & Delivery Slots**: Collects customer name, 10-digit Indian mobile number, optional email, delivery address, preferred delivery slot, and payment method (`Cash on Delivery` or configurable online `UPI / Card` via `ONLINE_PAYMENT_ENABLED`).
- **Privacy-Safe Public Order Tracking**: Customers track orders using their Order ID (`NAS-...`). Public tracking returns order status, delivery slot, line items, and totals while **strictly stripping customer PII** (names, phone numbers, emails, and delivery addresses).
- **MarketMate Customer AI Assistant**: Server-side Gemini agent (`gemini-4-hydrogen`) with function calling restricted exclusively to public storefront tools (product search, budget basket recommendations, category browsing, store delivery/coupon info, and privacy-safe order status lookup).

### 2. Private Owner Portal & Security (Single Login System)
- **Owner-Only Authentication**: Configured via `OWNER_EMAIL` and `OWNER_PASSWORD` environment variables (with a secure one-time first-run setup flow if environment credentials are not set).
- **Hardened Session & API Security**:
  - Passwords hashed with Node `crypto.scryptSync` and verified via constant-time `crypto.timingSafeEqual`.
  - Session tokens stored as SHA-256 hashes in `owner_sessions` and issued via `HttpOnly` cookies (`SameSite=None; Secure; Partitioned` over HTTPS; `SameSite=Lax` over local HTTP).
  - Every `/api/owner/*` and `/api/ai/owner` endpoint is protected by `requireOwnerAuth`.
  - State-changing endpoints enforce `verifySameOrigin` (`X-Requested-With: MarketMate-Client` or verified same-origin `Origin` header) and IP rate limiting (`express-rate-limit`).
  - CSV exports sanitize spreadsheet formula triggers (`=`, `+`, `-`, `@`).

### 3. Owner Dashboard Modules (`#owner`)
- **Dashboard Overview**: Live KPIs from SQLite (`Total Sales`, `Today's Sales`, `Monthly Revenue`, `Total Orders`, `Pending Orders`, `Completed Orders`, `Total Products`, `Low-Stock Alerts`), Chart.js daily sales trend & category revenue breakdown, recent orders, best sellers, and low-stock alerts.
- **Order Management**: Full customer contact & delivery address details, accept/reject/update order statuses (with automatic inventory restocking when rejecting/cancelling), update payment status, search/filter, and CSV export.
- **Product & Inventory Management**: Add/edit/delete products, upload product images via `multer` to `/uploads`, manage categories, adjust stock inline, configure low-stock alert thresholds, toggle product availability, and review the `inventory_transactions` audit log.
- **Customer Management**: Search customers aggregated from orders, inspect full customer purchase histories, and export private customer CSV reports.
- **Sales & Analytics**: Daily, weekly, and monthly Chart.js revenue & order volume reports, current inventory retail valuation, payment method split, best-selling products, and slow-moving stock alerts.
- **Marketing & Coupons**: Gemini-powered AI Marketing Content Studio (generates WhatsApp broadcast copy, social media captions, and margin-safe discount ideas), campaign tracker, and promo coupon CRUD.
- **Owner AI Agent**: Separate owner-only Gemini assistant connected to store database analysis tools (revenue metrics, top/slow products, low-stock checks, customer buying trends) plus **confirmation-gated action proposals** (restock product, apply discount, create coupon, create marketing campaign) requiring explicit owner approval (`Confirm & Apply`) before writing to the database.

---

## Project Structure

```text
├── server.ts                          # Express + Vite dev/prod entry point (port 3000)
├── backend/
│   ├── ai/
│   │   ├── geminiClient.ts            # Server-side @google/genai client (GEMINI_API_KEY)
│   │   └── agents.ts                  # Customer & Owner Gemini agents + function calling + Marketing Studio
│   ├── database/
│   │   ├── db.ts                      # SQLite connection (WAL mode) & 12-table schema initializer
│   │   ├── seed.ts                    # Idempotent starter catalog, coupons, campaigns & 14-day order history
│   │   └── postgres-schema.sql        # PostgreSQL production DDL upgrade script
│   ├── middleware/
│   │   └── auth.ts                    # requireOwnerAuth, verifySameOrigin, cookie options, rate limiters
│   ├── routes/
│   │   ├── publicRoutes.ts            # Guest storefront, cart coupon check, checkout, tracking, customer AI
│   │   └── ownerRoutes.ts             # Protected owner auth, CRUD, image upload, CSV exports, owner AI
│   ├── services/
│   │   ├── storeService.ts            # Transactional guest orders, stock deduction, privacy-safe tracking
│   │   └── ownerService.ts            # Dashboard KPIs, Chart.js series, inventory audit, marketing & CRM
│   └── utils/
│       └── crypto.ts                  # scrypt password hashing & SHA-256 session token utilities
├── src/
│   ├── App.tsx                        # Hash router (#owner vs storefront) & owner session bootstrap
│   ├── types.ts                       # Shared TypeScript interfaces
│   ├── lib/api.ts                     # Fetch wrapper (credentials + CSRF header) & INR formatter
│   └── components/
│       ├── storefront/                # StorefrontApp, GuestCheckoutModal, TrackOrderModal, CustomerAIChat
│       └── owner/                     # OwnerLogin, OwnerDashboard, OwnerAIAgent, ChartCanvas (Chart.js)
├── public/assets/products/            # Local SVG product illustrations
├── src/assets/images/                 # Local hero and category/product photography
└── data/                              # Auto-created SQLite database directory (gitignored)
```

---

## Database Architecture & PostgreSQL Upgrade Path

Development uses **SQLite** via `better-sqlite3` (`data/nas_grocery.db`) with 12 relational tables:
1. `owners` — Owner credentials (`scrypt` salted password hash) and store metadata.
2. `owner_sessions` — Hashed bearer/cookie session tokens with automatic expiry.
3. `categories` — Grocery department metadata and display order.
4. `products` — Pricing, MRP, computed discounts, stock levels, thresholds, availability.
5. `customers` — Private customer directory updated atomically during guest checkout.
6. `orders` — Order totals, delivery slots, payment method/status, and order lifecycle state.
7. `order_items` — Line-item product snapshots, unit prices, and quantities.
8. `payments` — Payment ledger tied to each order.
9. `coupons` — Percentage/flat promo rules, minimum order amounts, usage counters.
10. `marketing_campaigns` — Campaign briefs, copy, channel, budget, and tracking counters.
11. `inventory_transactions` — Immutable audit log for every stock deduction, restock, or edit.
12. `ai_conversation_logs` — Scope-separated (`customer` vs `owner`) AI tool usage logs.

### Upgrading from SQLite to PostgreSQL
1. Provision a PostgreSQL instance and run `backend/database/postgres-schema.sql` to create all 12 tables with native `SERIAL`, `NUMERIC(10,2)`, `TIMESTAMPTZ`, `BOOLEAN`, and `JSONB` columns.
2. Install `pg` (`npm install pg @types/pg`) and configure `DATABASE_URL` in your environment.
3. Replace the `better-sqlite3` synchronous `db.prepare(...)` calls in `backend/services/storeService.ts`, `backend/services/ownerService.ts`, `backend/routes/ownerRoutes.ts`, and `backend/middleware/auth.ts` with async `pg.Pool` parameterized queries (`$1`, `$2`, ...).

---

## Environment Variables

Configure these in your `.env` file or hosting secrets panel (see `.env.example`):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI features) | Server-side Google Gemini API key (`@google/genai`). Never exposed to the browser. |
| `OWNER_EMAIL` | Recommended | Store owner sign-in email. If omitted on first launch, `/#owner` presents a one-time setup form. |
| `OWNER_PASSWORD` | Recommended | Store owner password (automatically `scrypt`-hashed into SQLite on startup). |
| `ONLINE_PAYMENT_ENABLED` | Optional (`true`) | Enables the online UPI / Card checkout option alongside Cash on Delivery. |
| `APP_URL` | Optional | Public origin URL in hosted environments. |
| `PORT` | Optional (`3000`) | HTTP port for the Express server. |

---

## Windows 11 Installation & Local Setup

1. **Install Prerequisites**:
   - Install **Node.js 22 LTS** (or Node.js 20+) from [nodejs.org](https://nodejs.org/).
   - Because `better-sqlite3` includes a native addon (prebuilt binaries are downloaded automatically for standard Node LTS versions on Windows x64), ensure you use an official LTS release. If building from source, install Visual Studio Build Tools (`Desktop development with C++`).
2. **Install Dependencies**:
   ```powershell
   npm install
   ```
3. **Configure Environment**:
   Copy `.env.example` to `.env` and fill in your secrets:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env`:
   ```env
   GEMINI_API_KEY="your_actual_gemini_api_key"
   OWNER_EMAIL="owner@nasgrocery.in"
   OWNER_PASSWORD="YourStrongPassword123!"
   ONLINE_PAYMENT_ENABLED="true"
   ```
4. **Start Development Server**:
   ```powershell
   npm run dev
   ```
   Open **http://localhost:3000** for the NAS customer storefront, and **http://localhost:3000/#owner** for the private Owner Dashboard.

---

## Production Build & Deployment

1. **Type-check and build the React frontend**:
   ```bash
   npm run lint
   npm run build
   ```
2. **Run the production server**:
   ```bash
   npm start
   ```
   (`npm start` runs `NODE_ENV=production tsx server.ts`, serving the compiled `dist/` bundle alongside `/api/*` and `/uploads/*` on port `3000`.)
3. **Reverse Proxy / HTTPS Notes**:
   - `server.ts` configures `app.set('trust proxy', 1)` so `express-rate-limit` and `Secure` session cookies work cleanly behind Nginx, Caddy, Cloudflare, or Cloud Run TLS termination.
   - Persist the `data/` (SQLite DB) and `uploads/` (uploaded product images) directories across container restarts, or switch to PostgreSQL + object storage for multi-instance deployments.
4. **Deploying on Vercel**:
   - `vercel.json` builds the Vite frontend into `dist/` and rewrites `/api/*` and `/uploads/*` to the Express serverless entrypoint at `api/index.ts`.
   - Set `GEMINI_API_KEY`, `OWNER_EMAIL`, and `OWNER_PASSWORD` in **Vercel Project Settings → Environment Variables** before deploying.
   - On Vercel's read-only filesystem, `backend/utils/storagePaths.ts` automatically stores the SQLite database and uploaded images under `/tmp`, seeded on cold start. For durable multi-instance persistence in production, migrate to PostgreSQL using `backend/database/postgres-schema.sql`.

