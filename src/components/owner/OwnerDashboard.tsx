import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api.ts';
import { Category, OwnerProfile, Product } from '../../types.ts';
import { ProductImage } from '../storefront/ProductImage.tsx';
import { ChartCanvas } from './ChartCanvas.tsx';
import { OwnerAIAgent } from './OwnerAIAgent.tsx';

type TabKey =
  | 'overview'
  | 'orders'
  | 'products'
  | 'customers'
  | 'analytics'
  | 'marketing'
  | 'ai';

interface OwnerDashboardProps {
  owner: OwnerProfile;
  onViewStorefront: () => void;
  onLogout: () => void;
}

const ORDER_STATUSES = [
  'Order received',
  'Confirmed',
  'Preparing',
  'Out for delivery',
  'Delivered',
  'Rejected',
  'Cancelled',
];

const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  owner,
  onViewStorefront,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState('');

  // Overview state
  const [overview, setOverview] = useState<any>(null);
  // Orders state
  const [orders, setOrders] = useState<any[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState('All');
  // Products & Categories state
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  // Customers state
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<any>(null);
  // Analytics state
  const [analyticsPeriod, setAnalyticsPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [analytics, setAnalytics] = useState<any>(null);
  // Marketing & Coupons state
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [studioProduct, setStudioProduct] = useState('Weekend Fresh Produce & Pantry Combo');
  const [studioAudience, setStudioAudience] = useState('Nearby families');
  const [studioChannel, setStudioChannel] = useState('WhatsApp + Instagram');
  const [studioTone, setStudioTone] = useState('Warm, local, value-focused');
  const [studioOffer, setStudioOffer] = useState('Use code NAS10 for 10% off orders above ₹199');
  const [generatedCopy, setGeneratedCopy] = useState<any>(null);
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    description: '',
    discount_type: 'percent' as 'percent' | 'flat',
    discount_value: 10,
    min_order_amount: 199,
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function downloadCsv(url: string, filename: string) {
    try {
      const csvText = await apiFetch<string>(url);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      showToast(`Exported ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'CSV export failed');
    }
  }

  const refreshAll = useCallback(async () => {
    try {
      const [ov, ord, prod, cat, inv, cust, cmp, cpn] = await Promise.all([
        apiFetch('/api/owner/dashboard'),
        apiFetch<{ orders: any[] }>('/api/owner/orders'),
        apiFetch<{ products: Product[] }>('/api/owner/products'),
        apiFetch<{ categories: Category[] }>('/api/owner/categories'),
        apiFetch<{ logs: any[] }>('/api/owner/inventory-logs'),
        apiFetch<{ customers: any[] }>('/api/owner/customers'),
        apiFetch<{ campaigns: any[] }>('/api/owner/marketing/campaigns'),
        apiFetch<{ coupons: any[] }>('/api/owner/coupons'),
      ]);
      setOverview(ov);
      setOrders(ord.orders);
      setProducts(prod.products);
      setCategories(cat.categories);
      setInventoryLogs(inv.logs);
      setCustomers(cust.customers);
      setCampaigns(cmp.campaigns);
      setCoupons(cpn.coupons);
    } catch (err: any) {
      if (String(err?.message || '').includes('authentication')) {
        onLogout();
      }
    }
  }, [onLogout]);

  const loadAnalytics = useCallback(async (period: 'daily' | 'weekly' | 'monthly') => {
    try {
      const data = await apiFetch(`/api/owner/analytics?period=${period}`);
      setAnalytics(data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    loadAnalytics(analyticsPeriod);
  }, [analyticsPeriod, loadAnalytics]);

  // Filtered views
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'All' && o.order_status !== orderStatusFilter) return false;
      if (orderPaymentFilter !== 'All' && o.payment_status !== orderPaymentFilter) return false;
      if (
        q &&
        !`${o.order_code} ${o.customer_name} ${o.customer_phone} ${o.delivery_address}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, orderSearch, orderStatusFilter, orderPaymentFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (showLowStockOnly && p.stock > p.low_stock_threshold) return false;
      if (q && !`${p.name} ${p.brand} ${p.category_name}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, productSearch, showLowStockOnly]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q || `${c.name} ${c.phone} ${c.email} ${c.address}`.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  // Chart configs
  const overviewTrendConfig = useMemo(() => {
    const trend = overview?.dailyTrend || [];
    return {
      type: 'line' as const,
      data: {
        labels: trend.map((d: any) => d.day),
        datasets: [
          {
            label: 'Revenue (₹)',
            data: trend.map((d: any) => Number(d.revenue)),
            borderColor: '#1B4D2E',
            backgroundColor: 'rgba(104, 168, 0, 0.16)',
            fill: true,
            tension: 0.3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true },
        },
      },
    };
  }, [overview]);

  const categoryChartConfig = useMemo(() => {
    const cats = overview?.categoryBreakdown || [];
    return {
      type: 'doughnut' as const,
      data: {
        labels: cats.map((c: any) => c.category),
        datasets: [
          {
            data: cats.map((c: any) => Number(c.revenue)),
            backgroundColor: ['#1B4D2E', '#68A800', '#0284C7', '#D97706', '#7C2D12', '#0F766E'],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' as const, labels: { boxWidth: 12, font: { size: 11 } } },
        },
      },
    };
  }, [overview]);

  const analyticsBarConfig = useMemo(() => {
    const series = analytics?.series || [];
    return {
      type: 'bar' as const,
      data: {
        labels: series.map((s: any) => s.label),
        datasets: [
          {
            label: 'Revenue (₹)',
            data: series.map((s: any) => Number(s.revenue)),
            backgroundColor: '#1B4D2E',
            borderRadius: 6,
          },
          {
            label: 'Orders',
            data: series.map((s: any) => Number(s.orders)),
            backgroundColor: '#68A800',
            borderRadius: 6,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, title: { display: true, text: 'Revenue (₹)' } },
          y1: {
            beginAtZero: true,
            position: 'right' as const,
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Orders' },
          },
        },
      },
    };
  }, [analytics]);

  // Handlers
  async function handleOrderStatusChange(orderId: number, status: string) {
    try {
      await apiFetch(`/api/owner/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Order updated to ${status}`);
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Failed to update order');
    }
  }

  async function handlePaymentStatusChange(orderId: number, paymentStatus: string) {
    try {
      await apiFetch(`/api/owner/orders/${orderId}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus }),
      });
      showToast(`Payment marked ${paymentStatus}`);
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Failed to update payment');
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      if (editingProduct.id) {
        await apiFetch(`/api/owner/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingProduct),
        });
        showToast('Product updated');
      } else {
        await apiFetch('/api/owner/products', {
          method: 'POST',
          body: JSON.stringify(editingProduct),
        });
        showToast('Product added');
      }
      setEditingProduct(null);
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Could not save product');
    }
  }

  async function handleImageUpload(file: File) {
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await apiFetch<{ imageUrl: string }>('/api/owner/upload', {
        method: 'POST',
        body: form,
      });
      setEditingProduct((prev) => (prev ? { ...prev, image_url: res.imageUrl } : prev));
      showToast('Product image uploaded');
    } catch (err: any) {
      showToast(err?.message || 'Image upload failed');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleQuickStockUpdate(product: Product, nextStock: number) {
    try {
      await apiFetch(`/api/owner/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify({ stock: Math.max(0, nextStock) }),
      });
      showToast(`Updated ${product.name} stock`);
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Stock update failed');
    }
  }

  async function handleDeleteProduct(id: number) {
    try {
      const res = await apiFetch<{ archived?: boolean }>(`/api/owner/products/${id}`, {
        method: 'DELETE',
      });
      showToast(res.archived ? 'Product archived (linked to past orders)' : 'Product deleted');
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Delete failed');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await apiFetch('/api/owner/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      setNewCategoryName('');
      showToast('Category added');
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Could not create category');
    }
  }

  async function handleGenerateMarketing() {
    setGeneratingCopy(true);
    setStudioError('');
    try {
      const res = await apiFetch<{ generated: any }>('/api/owner/marketing/generate', {
        method: 'POST',
        body: JSON.stringify({
          productFocus: studioProduct,
          targetAudience: studioAudience,
          channel: studioChannel,
          tone: studioTone,
          offerDetails: studioOffer,
        }),
      });
      setGeneratedCopy(res.generated);
    } catch (err: any) {
      setStudioError(err?.message || 'Marketing generation failed.');
    } finally {
      setGeneratingCopy(false);
    }
  }

  async function handleSaveGeneratedCampaign() {
    if (!generatedCopy) return;
    try {
      await apiFetch('/api/owner/marketing/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          title: generatedCopy.headline,
          product_focus: studioProduct,
          target_audience: studioAudience,
          channel: studioChannel,
          discount_offer: studioOffer,
          message_content: `${generatedCopy.whatsappMessage}\n\n${generatedCopy.socialCaption}`,
          budget: 1000,
          status: 'Active',
        }),
      });
      showToast('Campaign saved to Marketing Manager');
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Could not save campaign');
    }
  }

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/coupons', {
        method: 'POST',
        body: JSON.stringify(newCoupon),
      });
      setNewCoupon({
        code: '',
        description: '',
        discount_type: 'percent',
        discount_value: 10,
        min_order_amount: 199,
      });
      showToast('Coupon created');
      refreshAll();
    } catch (err: any) {
      showToast(err?.message || 'Failed to create coupon');
    }
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: 'orders', label: 'Orders', icon: <ShoppingBag className="w-4 h-4" /> },
    { key: 'products', label: 'Products & Stock', icon: <Package className="w-4 h-4" /> },
    { key: 'customers', label: 'Customers', icon: <Users className="w-4 h-4" /> },
    { key: 'analytics', label: 'Sales & Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'marketing', label: 'Marketing & Coupons', icon: <Megaphone className="w-4 h-4" /> },
    { key: 'ai', label: 'Owner AI Agent', icon: <Bot className="w-4 h-4" /> },
  ];

  const metrics = overview?.metrics || {};

  return (
    <div className="min-h-screen bg-[#F5F7F4] text-[#1C2820] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#143A23] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-lg font-extrabold tracking-tight">NAS Owner Portal</div>
            <div className="text-[11px] text-[#BBD7BB]">MarketMate AI Management</div>
          </div>
          <button
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => {
                setActiveTab(item.key);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                activeTab === item.key
                  ? 'bg-[#68A800] text-white font-semibold'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2 text-xs">
          <div className="text-white/75 truncate">{owner.email}</div>
          <button
            onClick={onViewStorefront}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Customer Store
          </button>
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#7F1D1D]/60 hover:bg-[#991B1B] text-white font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#E2EAE0] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#D4DDD0] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-semibold text-[#1B4D2E]">
              NAS Grocery Store /{' '}
              <span className="text-[#5C6D5F]">
                {navItems.find((n) => n.key === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => {
                refreshAll();
                loadAnalytics(analyticsPeriod);
                showToast('Dashboard data refreshed');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4DDD0] hover:bg-[#F5F8F3] text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={() => setActiveTab('ai')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-semibold cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5 text-[#A4E43B]" />
              Ask Owner AI
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Total Sales', value: formatINR(metrics.totalSales) },
                  { label: "Today's Sales", value: formatINR(metrics.todaySales) },
                  { label: 'Monthly Revenue', value: formatINR(metrics.monthlyRevenue) },
                  { label: 'Total Orders', value: String(metrics.totalOrders ?? 0) },
                  { label: 'Pending Orders', value: String(metrics.pendingOrders ?? 0) },
                  { label: 'Completed Orders', value: String(metrics.completedOrders ?? 0) },
                  { label: 'Total Products', value: String(metrics.totalProducts ?? 0) },
                  {
                    label: 'Low-Stock Alerts',
                    value: String(metrics.lowStockProducts ?? 0),
                    warn: Number(metrics.lowStockProducts || 0) > 0,
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white border border-[#E2EAE0] rounded-xl p-4"
                  >
                    <div className="text-xs text-[#607063]">{kpi.label}</div>
                    <div
                      className={`font-mono-num text-2xl font-bold mt-1.5 ${
                        kpi.warn ? 'text-[#B45309]' : 'text-[#1B4D2E]'
                      }`}
                    >
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-base font-bold text-[#1B4D2E]">Daily Sales Trend</h3>
                      <p className="text-xs text-[#607063]">Last 14 days revenue from SQLite orders</p>
                    </div>
                  </div>
                  <ChartCanvas config={overviewTrendConfig} heightClass="h-64" />
                </div>

                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <h3 className="text-base font-bold text-[#1B4D2E] mb-1">Revenue by Category</h3>
                  <p className="text-xs text-[#607063] mb-4">Share across grocery departments</p>
                  <ChartCanvas config={categoryChartConfig} heightClass="h-64" />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-base font-bold text-[#1B4D2E]">Recent Orders</h3>
                    <button
                      onClick={() => setActiveTab('orders')}
                      className="text-xs font-semibold text-[#1B4D2E] hover:underline cursor-pointer"
                    >
                      Manage All Orders
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[#637466] border-b border-[#E5ECE0]">
                          <th className="py-2 pr-3">Order ID</th>
                          <th className="py-2 pr-3">Customer</th>
                          <th className="py-2 pr-3">Total</th>
                          <th className="py-2 pr-3">Payment</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFF3EC]">
                        {(overview?.recentOrders || []).map((o: any) => (
                          <tr key={o.id}>
                            <td className="py-2.5 pr-3 font-mono-num font-semibold text-[#1B4D2E]">
                              {o.order_code}
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium">{o.customer_name}</div>
                              <div className="text-[11px] text-[#6B7C6E]">{o.customer_phone}</div>
                            </td>
                            <td className="py-2.5 pr-3 font-mono-num font-semibold">
                              {formatINR(o.total_amount)}
                            </td>
                            <td className="py-2.5 pr-3">
                              {o.payment_method} · {o.payment_status}
                            </td>
                            <td className="py-2.5 font-medium text-[#286B2B]">{o.order_status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                    <h3 className="text-base font-bold text-[#1B4D2E] mb-3">Best-Selling Products</h3>
                    <div className="space-y-2.5">
                      {(overview?.bestSelling || []).slice(0, 5).map((p: any) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between text-xs pb-2 border-b border-[#F0F4ED] last:border-b-0"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="font-semibold truncate">{p.name}</div>
                            <div className="text-[#68786B] tabular-nums">
                              {p.units_sold} units sold
                            </div>
                          </div>
                          <div className="font-mono-num font-bold text-[#1B4D2E] shrink-0">
                            {formatINR(p.total_revenue)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-base font-bold text-[#B45309] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        Low-Stock Alerts
                      </h3>
                      <button
                        onClick={() => {
                          setShowLowStockOnly(true);
                          setActiveTab('products');
                        }}
                        className="text-xs font-semibold text-[#1B4D2E] hover:underline cursor-pointer"
                      >
                        Restock
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {(overview?.lowStockList || []).length === 0 ? (
                        <p className="text-[#5E6E61]">All products are well stocked.</p>
                      ) : (
                        overview.lowStockList.map((p: any) => (
                          <div key={p.id} className="flex justify-between">
                            <span className="font-medium truncate pr-2">{p.name}</span>
                            <span className="font-mono-num font-bold text-[#B45309] shrink-0">
                              {p.stock} / {p.low_stock_threshold} min
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ORDERS MANAGEMENT */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E2EAE0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  <div className="relative min-w-[220px] flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-[#6B7C6E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order ID, customer, phone..."
                      className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4DDD0] rounded-lg focus:outline-none"
                    />
                  </div>
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="px-3 py-2 text-xs border border-[#D4DDD0] rounded-lg bg-white"
                  >
                    <option value="All">All Order Statuses</option>
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={orderPaymentFilter}
                    onChange={(e) => setOrderPaymentFilter(e.target.value)}
                    className="px-3 py-2 text-xs border border-[#D4DDD0] rounded-lg bg-white"
                  >
                    <option value="All">All Payment Statuses</option>
                    {PAYMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => downloadCsv('/api/owner/orders/export', 'nas-orders-report.csv')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Orders CSV
                </button>
              </div>

              <div className="bg-white border border-[#E2EAE0] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAF5] border-b border-[#E2EAE0] text-[#57685A]">
                      <tr className="text-left">
                        <th className="py-3 px-4">Order & Slot</th>
                        <th className="py-3 px-4">Customer & Contact</th>
                        <th className="py-3 px-4">Delivery Address</th>
                        <th className="py-3 px-4">Items</th>
                        <th className="py-3 px-4">Total & Payment</th>
                        <th className="py-3 px-4">Order Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EB]">
                      {filteredOrders.map((o) => (
                        <tr key={o.id} className="align-top hover:bg-[#FAFBF9]">
                          <td className="py-3 px-4">
                            <div className="font-mono-num font-bold text-[#1B4D2E]">{o.order_code}</div>
                            <div className="text-[11px] text-[#667769] mt-0.5">{o.created_at}</div>
                            <div className="text-[11px] text-[#3B4C3E] mt-1">{o.delivery_slot}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#1C2820]">{o.customer_name}</div>
                            <div className="font-mono-num text-[#4C5C4F]">{o.customer_phone}</div>
                            {o.customer_email && (
                              <div className="text-[11px] text-[#6B7C6E]">{o.customer_email}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 max-w-[210px] text-[#3B4C3E]">{o.delivery_address}</td>
                          <td className="py-3 px-4 max-w-[220px]">
                            <div className="space-y-0.5">
                              {(o.items || []).map((item: any, idx: number) => (
                                <div key={idx} className="text-[#2E3F31]">
                                  {item.product_name} × {item.quantity}
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 space-y-1.5">
                            <div className="font-mono-num font-bold text-sm text-[#1C2820]">
                              {formatINR(o.total_amount)}
                            </div>
                            <div className="text-[11px] text-[#647467]">{o.payment_method}</div>
                            <select
                              value={o.payment_status}
                              onChange={(e) => handlePaymentStatusChange(o.id, e.target.value)}
                              className="px-2 py-1 border border-[#D4DDD0] rounded bg-white text-[11px]"
                            >
                              {PAYMENT_STATUSES.map((ps) => (
                                <option key={ps} value={ps}>
                                  {ps}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 space-y-1.5">
                            <select
                              value={o.order_status}
                              onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-[#D4DDD0] rounded-lg bg-white text-xs font-medium"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            {o.order_status === 'Order received' && (
                              <div className="flex gap-1.5">
                                <button
                                  onClick={() => handleOrderStatusChange(o.id, 'Confirmed')}
                                  className="px-2 py-1 rounded bg-[#E8F5D9] text-[#1B4D2E] font-semibold cursor-pointer"
                                >
                                  Accept
                                </button>
                                <button
                                  onClick={() => handleOrderStatusChange(o.id, 'Rejected')}
                                  className="px-2 py-1 rounded bg-[#FEE2E2] text-[#991B1B] font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* PRODUCTS & INVENTORY */}
          {activeTab === 'products' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E2EAE0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <div className="relative min-w-[220px] flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-[#6B7C6E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search products, brand, category..."
                      className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4DDD0] rounded-lg focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showLowStockOnly}
                      onChange={(e) => setShowLowStockOnly(e.target.checked)}
                      className="accent-[#B45309]"
                    />
                    Low-stock items only
                  </label>
                </div>

                <button
                  onClick={() =>
                    setEditingProduct({
                      name: '',
                      brand: 'NAS Fresh',
                      category_id: categories[0]?.id || 1,
                      unit: '500 g',
                      price: 50,
                      mrp: 60,
                      stock: 25,
                      low_stock_threshold: 10,
                      is_available: 1,
                      is_featured: 0,
                      image_url: '/assets/products/bananas.svg',
                      description: '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#68A800] hover:bg-[#578D00] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Product
                </button>
              </div>

              <div className="bg-white border border-[#E2EAE0] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAF5] border-b border-[#E2EAE0] text-[#57685A]">
                      <tr className="text-left">
                        <th className="py-3 px-4">Product</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Price / MRP</th>
                        <th className="py-3 px-4">Stock</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EB]">
                      {filteredProducts.map((p) => {
                        const isLow = p.stock <= p.low_stock_threshold;
                        return (
                          <tr key={p.id} className="hover:bg-[#FAFBF9]">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <ProductImage
                                  src={p.image_url}
                                  alt={p.name}
                                  className="w-10 h-10 object-cover rounded-lg shrink-0"
                                />
                                <div>
                                  <div className="font-semibold text-[#1C2820]">{p.name}</div>
                                  <div className="text-[11px] text-[#667769]">
                                    {p.brand} · {p.unit}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">{p.category_name}</td>
                            <td className="py-3 px-4 font-mono-num">
                              <span className="font-bold">{formatINR(p.price)}</span>{' '}
                              <span className="text-[#869287] line-through">{formatINR(p.mrp)}</span>
                              <div className="text-[11px] text-[#286B2B]">
                                {Math.round(p.discount_percent)}% off
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  defaultValue={p.stock}
                                  onBlur={(e) => {
                                    const val = Number(e.target.value);
                                    if (Number.isFinite(val) && val !== p.stock) {
                                      handleQuickStockUpdate(p, val);
                                    }
                                  }}
                                  className={`w-16 px-2 py-1 border rounded font-mono-num ${
                                    isLow ? 'border-[#D97706] bg-[#FFFBEB]' : 'border-[#D4DDD0]'
                                  }`}
                                />
                                <span className="text-[11px] text-[#68786B]">
                                  min {p.low_stock_threshold}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <button
                                onClick={async () => {
                                  await apiFetch(`/api/owner/products/${p.id}`, {
                                    method: 'PUT',
                                    body: JSON.stringify({ is_available: !p.is_available }),
                                  });
                                  refreshAll();
                                }}
                                className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                  p.is_available
                                    ? 'bg-[#E8F5D9] text-[#1B4D2E]'
                                    : 'bg-[#F3F4F6] text-[#4B5563]'
                                }`}
                              >
                                {p.is_available ? 'Available' : 'Hidden'}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                onClick={() => setEditingProduct(p)}
                                className="px-2.5 py-1 rounded bg-[#EEF6E7] text-[#1B4D2E] font-semibold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteProduct(p.id)}
                                className="px-2.5 py-1 rounded bg-[#FEE2E2] text-[#991B1B] font-semibold cursor-pointer"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5 space-y-4">
                  <h3 className="text-base font-bold text-[#1B4D2E]">Manage Categories</h3>
                  <form onSubmit={handleAddCategory} className="flex gap-2">
                    <input
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="New category name (e.g. Organic Spices)"
                      className="flex-1 px-3 py-2 text-xs border border-[#D4DDD0] rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-[#1B4D2E] text-white text-xs font-semibold cursor-pointer"
                    >
                      Add Category
                    </button>
                  </form>
                  <div className="divide-y divide-[#EEF2EB] text-xs">
                    {categories.map((c) => (
                      <div key={c.id} className="py-2 flex items-center justify-between">
                        <div>
                          <span className="font-semibold">{c.name}</span>
                          <span className="text-[#6B7C6E] ml-2">({c.product_count ?? 0} products)</span>
                        </div>
                        {(c.product_count ?? 0) === 0 && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/owner/categories/${c.id}`, { method: 'DELETE' });
                              refreshAll();
                            }}
                            className="text-[#991B1B] hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <h3 className="text-base font-bold text-[#1B4D2E] mb-3">Recent Inventory Audit Log</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                    {inventoryLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between py-1.5 border-b border-[#F0F4ED] last:border-b-0"
                      >
                        <div>
                          <div className="font-medium">{log.product_name}</div>
                          <div className="text-[11px] text-[#6B7C6E]">
                            {log.reason} · {log.reference_id}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <span
                            className={`font-bold ${
                              log.change_amount >= 0 ? 'text-[#286B2B]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {log.change_amount >= 0 ? `+${log.change_amount}` : log.change_amount}
                          </span>
                          <div className="text-[11px] text-[#6B7C6E]">
                            {log.previous_stock} → {log.new_stock}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* CUSTOMERS MANAGEMENT */}
          {activeTab === 'customers' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E2EAE0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[240px] flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-[#6B7C6E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search customers by name, mobile, email..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4DDD0] rounded-lg focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv('/api/owner/customers/export', 'nas-customers-report.csv')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Customers CSV
                </button>
              </div>

              <div className="bg-white border border-[#E2EAE0] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAF5] border-b border-[#E2EAE0] text-[#57685A]">
                      <tr className="text-left">
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Phone & Email</th>
                        <th className="py-3 px-4">Delivery Address</th>
                        <th className="py-3 px-4">Orders</th>
                        <th className="py-3 px-4">Total Spent</th>
                        <th className="py-3 px-4 text-right">History</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EB]">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id} className="hover:bg-[#FAFBF9]">
                          <td className="py-3 px-4 font-semibold">{c.name}</td>
                          <td className="py-3 px-4">
                            <div className="font-mono-num">{c.phone}</div>
                            <div className="text-[11px] text-[#6B7C6E]">{c.email || '—'}</div>
                          </td>
                          <td className="py-3 px-4 max-w-xs text-[#4C5C4F]">{c.address}</td>
                          <td className="py-3 px-4 font-mono-num font-semibold">{c.total_orders}</td>
                          <td className="py-3 px-4 font-mono-num font-bold text-[#1B4D2E]">
                            {formatINR(c.total_spent)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={async () => {
                                const detail = await apiFetch(`/api/owner/customers/${c.id}`);
                                setSelectedCustomerDetail(detail);
                              }}
                              className="px-3 py-1 rounded bg-[#EEF6E7] text-[#1B4D2E] font-semibold cursor-pointer"
                            >
                              View Orders
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SALES & ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E2EAE0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B4D2E]">Sales & Inventory Analytics</h3>
                  <p className="text-xs text-[#607063]">
                    Live performance computed from SQLite order and inventory records
                  </p>
                </div>
                <div className="inline-flex bg-[#F1F5EE] p-1 rounded-lg gap-1 text-xs">
                  {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setAnalyticsPeriod(p)}
                      className={`px-3 py-1.5 rounded-md font-semibold capitalize cursor-pointer ${
                        analyticsPeriod === p
                          ? 'bg-white text-[#1B4D2E] shadow-xs'
                          : 'text-[#5A6B5D]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <h4 className="text-sm font-bold text-[#1B4D2E] mb-3 capitalize">
                    {analyticsPeriod} Revenue & Order Volume
                  </h4>
                  <ChartCanvas config={analyticsBarConfig} heightClass="h-72" />
                </div>

                <div className="space-y-4">
                  <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                    <div className="text-xs text-[#607063]">Current Inventory Retail Valuation</div>
                    <div className="font-mono-num text-2xl font-bold text-[#1B4D2E] mt-1">
                      {formatINR(analytics?.inventoryValue?.retailValue)}
                    </div>
                    <div className="text-xs text-[#6B7C6E] mt-1 tabular-nums">
                      {analytics?.inventoryValue?.totalUnits ?? 0} total units on shelf
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                    <h4 className="text-sm font-bold text-[#1B4D2E] mb-3">Payment Methods</h4>
                    <div className="space-y-2 text-xs">
                      {(analytics?.paymentBreakdown || []).map((pm: any) => (
                        <div key={pm.method} className="flex justify-between">
                          <span>
                            {pm.method} ({pm.count} orders)
                          </span>
                          <span className="font-mono-num font-bold">{formatINR(pm.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <h4 className="text-sm font-bold text-[#1B4D2E] mb-3">Top-Performing Products</h4>
                  <div className="space-y-2 text-xs">
                    {(analytics?.bestSelling || []).slice(0, 6).map((p: any) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between py-1.5 border-b border-[#EFF3EC] last:border-b-0"
                      >
                        <div>
                          <span className="font-semibold">{p.name}</span>
                          <span className="text-[#6B7C6E] ml-2">{p.units_sold} sold</span>
                        </div>
                        <span className="font-mono-num font-bold">{formatINR(p.total_revenue)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5">
                  <h4 className="text-sm font-bold text-[#B45309] mb-3">Slow-Moving Products</h4>
                  <div className="space-y-2 text-xs">
                    {(analytics?.slowMoving || []).map((p: any) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between py-1.5 border-b border-[#EFF3EC] last:border-b-0"
                      >
                        <div>
                          <span className="font-semibold">{p.name}</span>
                          <span className="text-[#6B7C6E] ml-2">Stock: {p.stock}</span>
                        </div>
                        <span className="font-mono-num text-[#68786B]">{p.units_sold} sold</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MARKETING & COUPONS */}
          {activeTab === 'marketing' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5 space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-[#1B4D2E]">
                      AI Marketing Content Studio
                    </h3>
                    <p className="text-xs text-[#607063]">
                      Generate WhatsApp promos, social captions, and margin-safe discount ideas via Gemini
                    </p>
                  </div>

                  {studioError && (
                    <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-3 py-2 rounded-lg">
                      {studioError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold mb-1">Product / Bundle Focus</label>
                      <input
                        value={studioProduct}
                        onChange={(e) => setStudioProduct(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Target Audience</label>
                      <input
                        value={studioAudience}
                        onChange={(e) => setStudioAudience(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Channel</label>
                      <select
                        value={studioChannel}
                        onChange={(e) => setStudioChannel(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg bg-white"
                      >
                        <option>WhatsApp + Instagram</option>
                        <option>WhatsApp</option>
                        <option>Instagram</option>
                        <option>Facebook</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Tone</label>
                      <input
                        value={studioTone}
                        onChange={(e) => setStudioTone(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Offer / Coupon</label>
                      <input
                        value={studioOffer}
                        onChange={(e) => setStudioOffer(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleGenerateMarketing}
                    disabled={generatingCopy}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B4D2E] hover:bg-[#143A23] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#A4E43B]" />
                    {generatingCopy ? 'Generating with Gemini...' : 'Generate Campaign Copy'}
                  </button>
                </div>

                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5 flex flex-col justify-between space-y-4">
                  {generatedCopy ? (
                    <>
                      <div className="space-y-3 text-xs">
                        <div className="font-bold text-sm text-[#1B4D2E]">{generatedCopy.headline}</div>
                        <div className="bg-[#F8FAF5] border border-[#E2EAE0] rounded-lg p-3">
                          <div className="flex justify-between items-center mb-1 font-semibold">
                            <span>WhatsApp Broadcast Message</span>
                            <button
                              onClick={() => {
                                navigator.clipboard?.writeText(generatedCopy.whatsappMessage);
                                showToast('Copied WhatsApp message');
                              }}
                              className="text-[#1B4D2E] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                          <p className="whitespace-pre-wrap text-[#3B4C3E]">
                            {generatedCopy.whatsappMessage}
                          </p>
                        </div>

                        <div className="bg-[#F8FAF5] border border-[#E2EAE0] rounded-lg p-3">
                          <div className="flex justify-between items-center mb-1 font-semibold">
                            <span>Instagram / Facebook Caption</span>
                            <button
                              onClick={() => {
                                navigator.clipboard?.writeText(generatedCopy.socialCaption);
                                showToast('Copied social caption');
                              }}
                              className="text-[#1B4D2E] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                          <p className="whitespace-pre-wrap text-[#3B4C3E]">
                            {generatedCopy.socialCaption}
                          </p>
                        </div>

                        <div className="text-[#286B2B] bg-[#EFF8E9] rounded-lg p-3">
                          <strong>Discount Strategy Idea:</strong> {generatedCopy.discountIdea}
                        </div>
                      </div>

                      <button
                        onClick={handleSaveGeneratedCampaign}
                        className="w-full py-2.5 rounded-xl bg-[#68A800] hover:bg-[#578D00] text-white text-xs font-bold cursor-pointer"
                      >
                        Save to Active Campaigns
                      </button>
                    </>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#6B7C6E] py-10">
                      <Megaphone className="w-8 h-8 text-[#9BAE9D] mb-2" />
                      Fill out the brief and click Generate Campaign Copy to get AI-crafted WhatsApp & social posts.
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5 space-y-3">
                  <h3 className="text-base font-bold text-[#1B4D2E]">Promotional Campaigns</h3>
                  <div className="space-y-2.5 text-xs">
                    {campaigns.map((c) => (
                      <div key={c.id} className="border border-[#E5ECE0] rounded-xl p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm text-[#1C2820]">{c.title}</div>
                            <div className="text-[#647467]">
                              {c.channel} · {c.target_audience} · Budget {formatINR(c.budget)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={c.status}
                              onChange={async (e) => {
                                await apiFetch(`/api/owner/marketing/campaigns/${c.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: e.target.value }),
                                });
                                refreshAll();
                              }}
                              className="px-2 py-1 border border-[#D4DDD0] rounded bg-white text-[11px]"
                            >
                              <option>Active</option>
                              <option>Draft</option>
                              <option>Paused</option>
                              <option>Completed</option>
                            </select>
                            <button
                              onClick={async () => {
                                await apiFetch(`/api/owner/marketing/campaigns/${c.id}`, {
                                  method: 'DELETE',
                                });
                                refreshAll();
                              }}
                              className="p-1 text-[#991B1B] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[#445547] whitespace-pre-wrap">{c.message_content}</p>
                        <div className="text-[11px] text-[#6B7C6E] font-mono-num">
                          Impressions: {c.impressions} · Clicks: {c.clicks} · Conversions: {c.conversions}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E2EAE0] rounded-xl p-5 space-y-4">
                  <h3 className="text-base font-bold text-[#1B4D2E]">Store Coupons</h3>
                  <form onSubmit={handleCreateCoupon} className="grid grid-cols-2 gap-2.5 text-xs">
                    <input
                      required
                      placeholder="Code (e.g. SAVE20)"
                      value={newCoupon.code}
                      onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                      className="px-3 py-2 border border-[#D4DDD0] rounded-lg uppercase font-mono-num"
                    />
                    <select
                      value={newCoupon.discount_type}
                      onChange={(e) =>
                        setNewCoupon({
                          ...newCoupon,
                          discount_type: e.target.value as 'percent' | 'flat',
                        })
                      }
                      className="px-3 py-2 border border-[#D4DDD0] rounded-lg bg-white"
                    >
                      <option value="percent">Percentage (%)</option>
                      <option value="flat">Flat Amount (₹)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      required
                      placeholder="Value"
                      value={newCoupon.discount_value}
                      onChange={(e) =>
                        setNewCoupon({ ...newCoupon, discount_value: Number(e.target.value) })
                      }
                      className="px-3 py-2 border border-[#D4DDD0] rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Min order ₹"
                      value={newCoupon.min_order_amount}
                      onChange={(e) =>
                        setNewCoupon({ ...newCoupon, min_order_amount: Number(e.target.value) })
                      }
                      className="px-3 py-2 border border-[#D4DDD0] rounded-lg"
                    />
                    <input
                      required
                      placeholder="Description (e.g. 20% off orders above ₹399)"
                      value={newCoupon.description}
                      onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })}
                      className="col-span-2 px-3 py-2 border border-[#D4DDD0] rounded-lg"
                    />
                    <button
                      type="submit"
                      className="col-span-2 py-2 rounded-lg bg-[#1B4D2E] text-white font-bold cursor-pointer"
                    >
                      Create Coupon
                    </button>
                  </form>

                  <div className="divide-y divide-[#EEF2EB] text-xs">
                    {coupons.map((cp) => (
                      <div key={cp.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-num font-bold text-[#1B4D2E]">{cp.code}</div>
                          <div className="text-[#647467]">{cp.description}</div>
                          <div className="text-[11px] text-[#7B8A7E]">Used {cp.usage_count} times</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/owner/coupons/${cp.id}/toggle`, { method: 'PATCH' });
                              refreshAll();
                            }}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              cp.is_active
                                ? 'bg-[#E8F5D9] text-[#1B4D2E]'
                                : 'bg-[#F3F4F6] text-[#4B5563]'
                            }`}
                          >
                            {cp.is_active ? 'Active' : 'Disabled'}
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/owner/coupons/${cp.id}`, { method: 'DELETE' });
                              refreshAll();
                            }}
                            className="p-1 text-[#991B1B] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* OWNER AI AGENT */}
          {activeTab === 'ai' && <OwnerAIAgent onDataMutated={refreshAll} />}
        </main>
      </div>

      {/* Add/Edit Product Modal */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingProduct(null);
          }}
        >
          <div className="bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#DCE4D7] shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E5ECE0] flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#1B4D2E]">
                {editingProduct.id ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg hover:bg-[#F1F5EE] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Product Name *</label>
                  <input
                    required
                    value={editingProduct.name || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <select
                    value={editingProduct.category_id || categories[0]?.id}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category_id: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Brand</label>
                  <input
                    value={editingProduct.brand || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Pack / Unit *</label>
                  <input
                    required
                    value={editingProduct.unit || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Selling Price (₹) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingProduct.price ?? ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">MRP (₹) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingProduct.mrp ?? ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, mrp: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stock Quantity</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingProduct.stock ?? 0}
                    onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Low-Stock Alert Threshold</label>
                  <input
                    type="number"
                    min={0}
                    value={editingProduct.low_stock_threshold ?? 10}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        low_stock_threshold: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Product Image URL or Upload</label>
                  <div className="flex gap-2 items-center">
                    <input
                      value={editingProduct.image_url || ''}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, image_url: e.target.value })
                      }
                      className="flex-1 px-3 py-2 border border-[#D4DDD0] rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EEF6E7] text-[#1B4D2E] font-semibold cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingImage ? 'Uploading...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImageUpload(file);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={editingProduct.description || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, description: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#D4DDD0] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 rounded-lg border border-[#D4DDD0] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#1B4D2E] text-white font-bold cursor-pointer"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Purchase History Modal */}
      {selectedCustomerDetail && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCustomerDetail(null);
          }}
        >
          <div className="bg-white w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#DCE4D7] shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E5ECE0] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#1B4D2E]">
                  {selectedCustomerDetail.customer.name}
                </h3>
                <p className="text-xs text-[#647467]">
                  {selectedCustomerDetail.customer.phone} ·{' '}
                  {selectedCustomerDetail.customer.email || 'No email'}
                </p>
              </div>
              <button
                onClick={() => setSelectedCustomerDetail(null)}
                className="p-1.5 rounded-lg hover:bg-[#F1F5EE] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              <div className="bg-[#F8FAF5] rounded-xl p-3 border border-[#E2EAE0]">
                <strong>Saved Address:</strong> {selectedCustomerDetail.customer.address}
              </div>
              <div className="font-semibold text-[#1B4D2E]">
                Order History ({selectedCustomerDetail.orders.length})
              </div>
              {selectedCustomerDetail.orders.map((ord: any) => (
                <div key={ord.id} className="border border-[#E5ECE0] rounded-xl p-3 space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono-num">{ord.order_code}</span>
                    <span>{formatINR(ord.total_amount)}</span>
                  </div>
                  <div className="text-[#647467]">
                    {ord.created_at} · {ord.order_status} · {ord.payment_method}
                  </div>
                  <div className="text-[#3B4C3E]">
                    {(ord.items || []).map((i: any) => `${i.product_name} × ${i.quantity}`).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1B4D2E] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-[#A4E43B]" />
          {toast}
        </div>
      )}
    </div>
  );
};
