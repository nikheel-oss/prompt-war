export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  sort_order: number;
  product_count?: number;
}

export interface Product {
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

export interface StoreConfig {
  storeName: string;
  currency: string;
  currencySymbol: string;
  freeDeliveryThreshold: number;
  deliveryFee: number;
  onlinePaymentEnabled: boolean;
  coupons: Array<{
    code: string;
    description: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    min_order_amount: number;
    max_discount: number;
  }>;
  deliverySlots: string[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface PublicOrderTracking {
  orderCode: string;
  orderStatus: string;
  deliverySlot: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    product_name: string;
    unit: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
}

export interface OwnerProfile {
  id: number;
  email: string;
  name: string;
  store_name: string;
}

export interface PendingOwnerAction {
  actionId: string;
  type: 'update_price' | 'update_stock' | 'update_order_status' | 'create_campaign' | 'create_coupon';
  title: string;
  summary: string;
  payload: Record<string, unknown>;
}
