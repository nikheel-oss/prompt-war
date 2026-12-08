import React, { useEffect, useMemo, useState } from 'react';
import {
  Apple,
  Coffee,
  Cookie,
  Leaf,
  Lock,
  MapPin,
  Milk,
  Minus,
  PackageSearch,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Trash2,
  Truck,
  Wheat,
  X,
} from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api.ts';
import { CartItem, Category, Product, StoreConfig } from '../../types.ts';
import { CustomerAIChat } from './CustomerAIChat.tsx';
import { GuestCheckoutModal } from './GuestCheckoutModal.tsx';
import { ProductImage } from './ProductImage.tsx';
import { TrackOrderModal } from './TrackOrderModal.tsx';

interface StorefrontAppProps {
  onOpenOwnerPortal: () => void;
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  leaf: <Leaf className="w-6 h-6 text-[#2E7D32]" />,
  wheat: <Wheat className="w-6 h-6 text-[#B45309]" />,
  milk: <Milk className="w-6 h-6 text-[#0369A1]" />,
  cookie: <Cookie className="w-6 h-6 text-[#B91C1C]" />,
  coffee: <Coffee className="w-6 h-6 text-[#7C2D12]" />,
  sparkles: <Sparkles className="w-6 h-6 text-[#0F766E]" />,
};

export const StorefrontApp: React.FC<StorefrontAppProps> = ({ onOpenOwnerPortal }) => {
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('featured');
  const [maxPrice, setMaxPrice] = useState<string>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [cart, setCart] = useState<Record<number, number>>(() => {
    try {
      const saved = localStorage.getItem('nas_guest_cart');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [trackModalCode, setTrackModalCode] = useState<string | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [deliveryArea, setDeliveryArea] = useState(() => localStorage.getItem('nas_area') || 'Banjara Hills, Hyderabad');
  const [editingArea, setEditingArea] = useState(false);
  const [areaDraft, setAreaDraft] = useState(deliveryArea);
  const [toast, setToast] = useState('');

  async function loadStoreData() {
    setLoading(true);
    setLoadError('');
    try {
      const [cfgRes, catRes, prodRes] = await Promise.all([
        apiFetch<StoreConfig>('/api/store/config'),
        apiFetch<{ categories: Category[] }>('/api/categories'),
        apiFetch<{ products: Product[] }>('/api/products'),
      ]);
      setConfig(cfgRes);
      setCategories(catRes.categories);
      setProducts(prodRes.products);
    } catch (err: any) {
      console.error('Failed to load storefront data', err);
      setLoadError(err?.message || 'Unable to reach the store API. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStoreData();
  }, []);

  useEffect(() => {
    localStorage.setItem('nas_guest_cart', JSON.stringify(cart));
  }, [cart]);

  function showBannerToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2400);
  }

  function updateQty(product: Product, delta: number) {
    setCart((prev) => {
      const current = prev[product.id] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      if (next > product.stock) {
        showBannerToast(`Only ${product.stock} in stock for ${product.name}`);
        return prev;
      }
      return { ...prev, [product.id]: next };
    });
  }

  const cartItems: CartItem[] = useMemo(() => {
    return Object.entries(cart)
      .map(([idStr, qty]) => {
        const product = products.find((p) => p.id === Number(idStr));
        return product && qty > 0 ? { product, quantity: qty } : null;
      })
      .filter((x): x is CartItem => Boolean(x));
  }, [cart, products]);

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => `${p.name} ${p.brand} ${p.category_name}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchQuery, products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory === 'Offers' && p.discount_percent < 15) return false;
      if (
        selectedCategory !== 'All' &&
        selectedCategory !== 'Offers' &&
        p.category_slug !== selectedCategory &&
        p.category_name !== selectedCategory
      ) {
        return false;
      }
      if (inStockOnly && p.stock <= 0) return false;
      if (maxPrice !== 'all' && p.price > Number(maxPrice)) return false;
      if (q && !`${p.name} ${p.brand} ${p.category_name} ${p.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'price-low') sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price-high') sorted.sort((a, b) => b.price - a.price);
    else if (sortBy === 'discount') sorted.sort((a, b) => b.discount_percent - a.discount_percent);
    else if (sortBy === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else sorted.sort((a, b) => b.is_featured - a.is_featured || b.discount_percent - a.discount_percent);
    return sorted;
  }, [products, selectedCategory, searchQuery, sortBy, maxPrice, inStockOnly]);

  function scrollToCatalog() {
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9F5] text-[#1C2820]">
      {/* Slim Top Delivery Info Bar */}
      <div className="bg-[#143A23] text-white/90 text-xs py-2 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 truncate">
            <Truck className="w-3.5 h-3.5 text-[#A4E43B] shrink-0" />
            <span className="truncate">
              NAS Grocery Store · Free delivery above ₹{config?.freeDeliveryThreshold ?? 499}
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              onClick={() => setTrackModalCode('')}
              className="hover:text-white underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
            >
              Track Order
            </button>
            <button
              onClick={onOpenOwnerPortal}
              className="inline-flex items-center gap-1 text-[#D9F2B4] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3 h-3" />
              Owner Login
            </button>
          </div>
        </div>
      </div>

      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E3EAE0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('All');
              setSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-xl font-extrabold tracking-tight text-[#1B4D2E] whitespace-nowrap shrink-0"
          >
            NAS Grocery
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#445547]">
            {[
              { label: 'Shop All', value: 'All' },
              { label: 'Produce', value: 'fruits-vegetables' },
              { label: 'Staples', value: 'staples' },
              { label: 'Dairy', value: 'dairy' },
              { label: 'Offers', value: 'Offers' },
            ].map((item) => (
              <button
                key={item.value}
                onClick={() => {
                  setSelectedCategory(item.value);
                  scrollToCatalog();
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  selectedCategory === item.value
                    ? 'border-[#68A800] text-[#1B4D2E] font-semibold'
                    : 'border-transparent hover:text-[#1B4D2E]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBasket className="w-4 h-4 text-[#A4E43B]" />
              <span>Basket</span>
              <span className="font-mono-num bg-[#68A800] text-white text-xs px-1.5 py-0.5 rounded">
                {totalCartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-10">
        {/* Search & Location Bar */}
        <section className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5D6E60] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              placeholder="Search for basmati rice, tomatoes, milk, almonds, green tea..."
              className="w-full pl-10 pr-24 py-2.5 bg-white border border-[#D4DDD0] rounded-xl text-sm focus:outline-none focus:border-[#68A800]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-20 top-1/2 -translate-y-1/2 text-xs text-[#6B7C6E] hover:text-[#1C2820] px-2 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              onClick={scrollToCatalog}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-lg bg-[#68A800] hover:bg-[#578D00] text-white text-xs font-bold cursor-pointer"
            >
              Search
            </button>

            {showSuggestions && searchSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D4DDD0] rounded-xl shadow-lg z-20 overflow-hidden">
                {searchSuggestions.map((p) => (
                  <button
                    key={p.id}
                    onMouseDown={() => {
                      setDetailProduct(p);
                      setShowSuggestions(false);
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center justify-between hover:bg-[#F3F8EE] border-b border-[#EEF2EB] last:border-b-0 cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#1C2820]">
                      {p.name}{' '}
                      <span className="text-xs text-[#68786B]">· {p.category_name}</span>
                    </span>
                    <span className="font-mono-num text-xs font-bold text-[#1B4D2E]">{formatINR(p.price)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 bg-white border border-[#D4DDD0] rounded-xl px-3.5 py-2 text-xs text-[#4C5C4F] shrink-0">
            <MapPin className="w-4 h-4 text-[#68A800] shrink-0" />
            {editingArea ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = areaDraft.trim() || 'Hyderabad';
                  setDeliveryArea(clean);
                  localStorage.setItem('nas_area', clean);
                  setEditingArea(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={areaDraft}
                  onChange={(e) => setAreaDraft(e.target.value)}
                  className="border border-[#CFD8CB] rounded px-2 py-0.5 text-xs w-40 focus:outline-none"
                  autoFocus
                />
                <button type="submit" className="text-[#1B4D2E] font-bold cursor-pointer">
                  Save
                </button>
              </form>
            ) : (
              <button onClick={() => setEditingArea(true)} className="text-left cursor-pointer">
                <span className="text-[#6E7E70]">Delivering to </span>
                <span className="font-semibold text-[#1B4D2E]">{deliveryArea}</span>
              </button>
            )}
          </div>
        </section>

        {/* Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 relative rounded-2xl overflow-hidden bg-[#1B4D2E] min-h-[280px] flex items-center">
            <img
              src="/src/assets/images/hero_nas_groceries_1796714963552.jpg"
              alt="Fresh vegetables, fruits, and pantry staples at NAS Grocery Store"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#11311D]/90 via-[#11311D]/70 to-transparent" />
            <div className="relative z-10 p-7 sm:p-10 max-w-lg text-white space-y-4">
              <div className="text-xs font-semibold tracking-wider text-[#BBE870]">
                NAS GROCERY STORE · LOCAL INDIA DELIVERY
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-balance">
                Fresh neighbourhood groceries at everyday value.
              </h1>
              <p className="text-sm text-white/85 leading-relaxed">
                Handpicked farm vegetables, aged Basmati rice, morning dairy, and household essentials—order without creating an account.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  onClick={scrollToCatalog}
                  className="px-5 py-2.5 rounded-xl bg-[#68A800] hover:bg-[#5A9300] text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  Shop Groceries
                </button>
                <button
                  onClick={() => {
                    setSelectedCategory('Offers');
                    scrollToCatalog();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold backdrop-blur-xs transition-colors cursor-pointer"
                >
                  View Today’s Offers
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            <div className="bg-white border border-[#E2EAE0] rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold text-[#68A800]">ACTIVE STORE COUPONS</div>
                <h3 className="text-lg font-bold text-[#1B4D2E] mt-1">Instant Checkout Savings</h3>
                <p className="text-xs text-[#596A5C] mt-1">
                  Apply verified store coupons directly at guest checkout.
                </p>
              </div>
              <div className="mt-4 space-y-1.5 text-xs">
                {(config?.coupons || []).slice(0, 2).map((c) => (
                  <div
                    key={c.code}
                    className="flex items-center justify-between bg-[#F4F8F0] px-3 py-2 rounded-lg"
                  >
                    <span className="font-mono-num font-bold text-[#1B4D2E]">{c.code}</span>
                    <span className="text-[#4F6152] truncate ml-2">{c.description}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#EEF6E7] border border-[#D4E6C7] rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold text-[#1B4D2E]">NO LOGIN NEEDED</div>
                <h3 className="text-lg font-bold text-[#1B4D2E] mt-1">Fast Guest Checkout & Tracking</h3>
                <p className="text-xs text-[#495D4D] mt-1">
                  Pay via Cash on Delivery or Online UPI/Card. Track any order with your Order ID.
                </p>
              </div>
              <button
                onClick={() => setTrackModalCode('')}
                className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#1B4D2E] hover:underline cursor-pointer"
              >
                <PackageSearch className="w-4 h-4" />
                Track Existing Order
              </button>
            </div>
          </div>
        </section>

        {/* Shop by Category */}
        <section>
          <div className="flex items-end justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-[#1B4D2E]">Shop by Category</h2>
              <p className="text-xs text-[#5E6E61] mt-0.5">
                Browse fresh produce, kitchen staples, dairy, snacks, and home care
              </p>
            </div>
            <button
              onClick={() => {
                setSelectedCategory('All');
                scrollToCatalog();
              }}
              className="text-xs font-semibold text-[#1B4D2E] hover:underline cursor-pointer"
            >
              Show All
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {categories.map((cat) => {
              const active = selectedCategory === cat.slug || selectedCategory === cat.name;
              return (
                <button
                  key={cat.id}
                  onClick={() => {
                    setSelectedCategory(active ? 'All' : cat.slug);
                    scrollToCatalog();
                  }}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#EEF6E7] border-[#68A800]'
                      : 'bg-white border-[#E2EAE0] hover:border-[#B5C9AD]'
                  }`}
                >
                  <div className="w-11 h-11 rounded-lg bg-[#F5F9F1] flex items-center justify-center mb-3">
                    {CATEGORY_ICONS[cat.icon] || <Apple className="w-6 h-6 text-[#2E7D32]" />}
                  </div>
                  <div className="text-sm font-semibold text-[#1C2820] line-clamp-1">{cat.name}</div>
                  <div className="text-[11px] text-[#68786B] mt-0.5 tabular-nums">
                    {cat.product_count ?? 0} items
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Catalog & Filter Bar */}
        <section id="catalog-section" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#E2EAE0] rounded-xl p-4">
            <div>
              <h2 className="text-lg font-bold text-[#1B4D2E]">
                {selectedCategory === 'All'
                  ? 'Everyday Grocery Essentials'
                  : selectedCategory === 'Offers'
                    ? 'Best Discount Offers (15%+ Off)'
                    : categories.find((c) => c.slug === selectedCategory || c.name === selectedCategory)
                        ?.name || selectedCategory}
              </h2>
              <p className="text-xs text-[#647467] tabular-nums">
                {filteredProducts.length} products available
                {searchQuery ? ` matching "${searchQuery}"` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 border border-[#D4DDD0] rounded-lg bg-white text-[#1C2820] focus:outline-none"
                aria-label="Sort products"
              >
                <option value="featured">Sort: Featured</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="discount">Biggest Discount</option>
                <option value="name">Name: A to Z</option>
              </select>

              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="px-3 py-2 border border-[#D4DDD0] rounded-lg bg-white text-[#1C2820] focus:outline-none"
                aria-label="Filter by maximum price"
              >
                <option value="all">Price: Any</option>
                <option value="50">Under ₹50</option>
                <option value="100">Under ₹100</option>
                <option value="200">Under ₹200</option>
                <option value="300">Under ₹300</option>
              </select>

              <label className="inline-flex items-center gap-2 px-3 py-2 border border-[#D4DDD0] rounded-lg bg-[#F9FBF7] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="accent-[#68A800]"
                />
                <span>In-stock only</span>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="bg-white border border-[#E2EAE0] rounded-xl p-3.5 h-72 animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-[#991B1B]">
                Unable to load store inventory
              </p>
              <p className="text-xs text-[#B91C1C] max-w-md mx-auto">
                {loadError}
              </p>
              <button
                onClick={loadStoreData}
                className="px-4 py-2 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-semibold cursor-pointer"
              >
                Retry Loading Store
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#E2EAE0] rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#47584A]">
                No groceries match your current filters.
              </p>
              <button
                onClick={() => {
                  setSelectedCategory('All');
                  setSearchQuery('');
                  setMaxPrice('all');
                  setInStockOnly(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#1B4D2E] text-white text-xs font-semibold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {filteredProducts.map((p) => {
                const inCartQty = cart[p.id] || 0;
                const outOfStock = p.stock <= 0;
                return (
                  <article
                    key={p.id}
                    className="bg-white border border-[#E2EAE0] rounded-xl p-3.5 flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div>
                      <div
                        onClick={() => setDetailProduct(p)}
                        className="relative aspect-[4/3] w-full bg-[#F8FAF5] rounded-lg overflow-hidden mb-3 cursor-pointer"
                      >
                        <ProductImage
                          src={p.image_url}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                        {p.discount_percent > 0 && (
                          <span className="absolute top-2 left-2 bg-[#1B4D2E] text-white text-[10px] font-bold px-2 py-0.5 rounded">
                            {Math.round(p.discount_percent)}% OFF
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-[#667769] truncate">
                        {p.brand} · {p.unit}
                      </div>
                      <h3
                        onClick={() => setDetailProduct(p)}
                        className="text-sm font-semibold text-[#1C2820] mt-1 line-clamp-2 min-h-[40px] cursor-pointer hover:text-[#1B4D2E]"
                      >
                        {p.name}
                      </h3>
                    </div>

                    <div className="mt-3 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono-num text-base font-bold text-[#1C2820]">
                            {formatINR(p.price)}
                          </span>
                          {p.mrp > p.price && (
                            <span className="font-mono-num text-xs text-[#8D9A8E] line-through">
                              {formatINR(p.mrp)}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-medium ${
                            outOfStock
                              ? 'text-[#B91C1C]'
                              : p.stock <= p.low_stock_threshold
                                ? 'text-[#B45309]'
                                : 'text-[#2E7D32]'
                          }`}
                        >
                          {outOfStock ? 'Out of stock' : `${p.stock} left`}
                        </span>
                      </div>

                      {inCartQty > 0 ? (
                        <div className="flex items-center justify-between border border-[#68A800] bg-[#F2F9EB] rounded-lg overflow-hidden">
                          <button
                            onClick={() => updateQty(p, -1)}
                            className="px-3 py-2 text-[#1B4D2E] hover:bg-[#E1F0D3] cursor-pointer"
                            aria-label={`Decrease quantity of ${p.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono-num text-xs font-bold text-[#1B4D2E]">
                            {inCartQty}
                          </span>
                          <button
                            onClick={() => updateQty(p, 1)}
                            className="px-3 py-2 text-[#1B4D2E] hover:bg-[#E1F0D3] cursor-pointer"
                            aria-label={`Increase quantity of ${p.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => updateQty(p, 1)}
                          disabled={outOfStock}
                          className="w-full py-2 px-3 rounded-lg border border-[#68A800] text-[#1B4D2E] hover:bg-[#68A800] hover:text-white text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {outOfStock ? 'Unavailable' : 'Add to Basket'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#143A23] text-white/85 mt-14 py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="text-lg font-bold text-white">NAS Grocery Store</div>
            <p className="text-xs text-[#B9D1BB] mt-1">
              Fresh produce, pantry staples, and local delivery powered by MarketMate AI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <button
              onClick={() => setTrackModalCode('')}
              className="hover:text-white underline-offset-2 hover:underline cursor-pointer"
            >
              Track Order
            </button>
            <button
              onClick={onOpenOwnerPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Store Owner Dashboard
            </button>
          </div>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailProduct(null);
          }}
        >
          <div className="bg-white w-full max-w-xl rounded-2xl border border-[#DCE4D7] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E7EDE3] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5E6E61]">
                {detailProduct.category_name} · {detailProduct.brand}
              </span>
              <button
                onClick={() => setDetailProduct(null)}
                className="p-1.5 rounded-lg hover:bg-[#F1F5EE] cursor-pointer"
                aria-label="Close product details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <div className="aspect-[4/3] bg-[#F8FAF5] rounded-xl overflow-hidden">
                <ProductImage
                  src={detailProduct.image_url}
                  alt={detailProduct.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-3">
                <h2 className="text-xl font-bold text-[#1B4D2E]">{detailProduct.name}</h2>
                <div className="text-xs text-[#647467]">Pack size: {detailProduct.unit}</div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-num text-2xl font-bold text-[#1C2820]">
                    {formatINR(detailProduct.price)}
                  </span>
                  {detailProduct.mrp > detailProduct.price && (
                    <span className="font-mono-num text-sm text-[#8D9A8E] line-through">
                      {formatINR(detailProduct.mrp)}
                    </span>
                  )}
                  {detailProduct.discount_percent > 0 && (
                    <span className="text-xs font-bold text-[#286B2B]">
                      {Math.round(detailProduct.discount_percent)}% OFF
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4C5C4F] leading-relaxed">
                  {detailProduct.description || 'Fresh quality grocery essential from NAS Grocery Store.'}
                </p>
                <div className="text-xs font-medium text-[#2E7D32]">
                  {detailProduct.stock > 0
                    ? `In stock (${detailProduct.stock} units available)`
                    : 'Currently out of stock'}
                </div>
                <div className="pt-2 flex gap-2">
                  <button
                    onClick={() => {
                      updateQty(detailProduct, 1);
                      setDetailProduct(null);
                      setCartOpen(true);
                    }}
                    disabled={detailProduct.stock <= 0}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Add & Open Basket
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
        >
          <aside className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E5ECE0] flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1B4D2E]">My Basket</h2>
                <p className="text-xs text-[#607063] tabular-nums">{totalCartCount} items selected</p>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="p-2 rounded-lg hover:bg-[#F1F5EE] cursor-pointer"
                aria-label="Close basket"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cartItems.length === 0 ? (
                <div className="text-center py-14 space-y-3">
                  <ShoppingBasket className="w-10 h-10 text-[#9BAE9D] mx-auto" />
                  <div className="text-sm font-semibold text-[#3C4E3F]">Your basket is empty</div>
                  <p className="text-xs text-[#6B7C6E]">
                    Add fresh vegetables, rice, milk, or snacks to begin checkout.
                  </p>
                </div>
              ) : (
                cartItems.map(({ product, quantity }) => (
                  <div
                    key={product.id}
                    className="flex items-center gap-3 pb-3 border-b border-[#EEF2EB]"
                  >
                    <ProductImage
                      src={product.image_url}
                      alt={product.name}
                      className="w-14 h-14 object-cover rounded-lg shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-[#1C2820] truncate">{product.name}</div>
                      <div className="text-xs text-[#647467]">
                        {product.unit} · {formatINR(product.price)}
                      </div>
                      <div className="mt-1.5 inline-flex items-center border border-[#D4DDD0] rounded-lg">
                        <button
                          onClick={() => updateQty(product, -1)}
                          className="px-2 py-1 text-[#1B4D2E] hover:bg-[#F1F5EE] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono-num px-2.5 text-xs font-bold">{quantity}</span>
                        <button
                          onClick={() => updateQty(product, 1)}
                          className="px-2 py-1 text-[#1B4D2E] hover:bg-[#F1F5EE] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-sm font-bold text-[#1C2820]">
                        {formatINR(product.price * quantity)}
                      </div>
                      <button
                        onClick={() => updateQty(product, -quantity)}
                        className="text-[#8E9B90] hover:text-[#B91C1C] mt-1 p-1 cursor-pointer"
                        aria-label={`Remove ${product.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cartItems.length > 0 && config && (
              <div className="p-5 border-t border-[#E5ECE0] bg-[#F9FBF7] space-y-3">
                <div className="space-y-1 text-xs text-[#546457]">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono-num font-semibold text-[#1C2820]">
                      {formatINR(cartSubtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery</span>
                    <span className="font-mono-num font-semibold text-[#286B2B]">
                      {cartSubtotal >= config.freeDeliveryThreshold
                        ? 'FREE'
                        : `${formatINR(config.deliveryFee)} (Free above ₹${config.freeDeliveryThreshold})`}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setCartOpen(false);
                    setCheckoutOpen(true);
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-[#68A800] hover:bg-[#578D00] text-white font-bold text-sm transition-colors cursor-pointer"
                >
                  Proceed to Guest Checkout · {formatINR(cartSubtotal)}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Guest Checkout Modal */}
      {checkoutOpen && config && (
        <GuestCheckoutModal
          items={cartItems}
          config={config}
          onClose={() => setCheckoutOpen(false)}
          onOrderSuccess={() => {
            setCart({});
            loadStoreData();
          }}
          onTrackOrder={(code) => setTrackModalCode(code)}
        />
      )}

      {/* Order Tracking Modal */}
      {trackModalCode !== null && (
        <TrackOrderModal initialCode={trackModalCode} onClose={() => setTrackModalCode(null)} />
      )}

      {/* Customer AI Chat */}
      <CustomerAIChat
        onAddToCart={(p) => {
          updateQty(p, 1);
          showBannerToast(`Added ${p.name} to basket`);
        }}
        onTrackOrder={(code) => setTrackModalCode(code || '')}
      />

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#1B4D2E] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
