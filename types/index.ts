export type ProductCategory = "burgers" | "pizza" | "chicken" | "fries" | "drinks";

export interface Product {
  id: number;
  name: string;
  category: ProductCategory;
  price: number;
  rating: number;
  badge: string;
  emoji: string;
  description: string;
  available?: boolean;
  stock?: number;
  availableQuantity?: number;
  inStock?: boolean;
}

export interface CartItem {
  id: number;
  name: string;
  price: number;
  quantity: number;
  emoji?: string;
}

export interface DealItem {
  productId: number;
  quantity: number;
}

export interface Deal {
  id: string;
  name: string;
  badge: string;
  emoji: string;
  description: string;
  dealPrice: number;
  items: DealItem[];
}

export interface Fulfillment {
  type: "delivery" | "pickup";
  name?: string;
  phone?: string;
  address?: string;
  city?: string;
  area?: string;
  branch?: string;
}

export type PaymentStatus = "unpaid" | "paid" | "refunded";

export interface Order {
  id: string;
  items: CartItem[];
  subtotal: number;
  discount?: number;
  appliedDeals?: string[];
  bundleDiscount?: number;
  promoDiscount?: number;
  promoCode?: string;
  deliveryFee: number;
  total: number;
  fulfillment: Fulfillment;
  paymentMethod: string;
  paymentStatus?: PaymentStatus;
  paymentIntentId?: string;
  cardLast4?: string;
  notes: string;
  status: string;
  createdAt: string;
}

export interface AuthUser {
  id?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  role?: "customer" | "staff" | "admin";
}
