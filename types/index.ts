export type ProductCategory =
  | "burgers"
  | "pizza"
  | "chicken"
  | "rolls"
  | "sandwiches"
  | "fries"
  | "drinks";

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
  bundleDiscount?: number;
  promoDiscount?: number;
  discount?: number;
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
