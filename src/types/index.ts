export type UserRole = 'ADMIN' | 'CASHIER';

export type ProductUnit = 'kg' | 'gram' | 'litre' | 'ml' | 'piece' | 'packet';

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'CREDIT';

export type ExpenseCategory =
  | 'SHOP_RENT'
  | 'ELECTRICITY'
  | 'SALARIES'
  | 'TRANSPORT'
  | 'OTHER';

export type StockMovementType =
  | 'SALE'
  | 'PURCHASE'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'OPENING';

export type PurchasePaymentStatus = 'PAID' | 'PARTIAL' | 'PENDING';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  role: UserRole;
  is_active: boolean;
  password_hash?: string; // used only in local mode
  created_at: string;
}

export interface ShopSettings {
  id: number;
  shop_name: string;
  shop_logo: string;
  address: string;
  phone: string;
  gstin: string;
  currency_symbol: string;
  gst_enabled: boolean;
  gst_inclusive: boolean;
  default_gst_rate: number;
  invoice_prefix: string;
  invoice_header: string;
  invoice_footer: string;
  thermal_width: '58mm' | '80mm';
  auto_print: boolean;
  updated_at: string;
}

export interface Product {
  id: string;
  name: string;
  image_url: string;
  barcode: string;
  sku: string;
  category: string;
  purchase_price: number;
  selling_price: number;
  stock_quantity: number;
  min_stock_level: number;
  unit: ProductUnit;
  gst_rate: number;
  expiry_date?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  total_purchases: number;
  outstanding_balance: number;
  loyalty_points: number;
  created_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person?: string;
  phone: string;
  gstin?: string;
  address?: string;
  products_supplied?: string;
  outstanding_payment: number;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string | null;
  product_name: string;
  sku: string;
  unit: ProductUnit;
  quantity: number;
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  gst_amount: number;
  discount_amount: number;
  line_total: number;
}

export interface Sale {
  id: string;
  invoice_number: string;
  customer_id: string | null;
  customer_name: string;
  cashier_id: string | null;
  cashier_name: string;
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  round_off: number;
  total_amount: number;
  total_cost: number;
  profit: number;
  payment_method: PaymentMethod;
  amount_paid: number;
  change_returned: number;
  payment_reference?: string;
  notes?: string;
  created_at: string;
  items?: SaleItem[];
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  purchase_price: number;
  line_total: number;
  expiry_date?: string | null;
}

export interface Purchase {
  id: string;
  purchase_number: string;
  supplier_id: string;
  supplier_name: string;
  invoice_ref?: string;
  total_amount: number;
  paid_amount: number;
  payment_status: PurchasePaymentStatus;
  notes?: string;
  created_by: string | null;
  created_at: string;
  items?: PurchaseItem[];
}

export interface StockMovement {
  id: string;
  product_id: string;
  product_name: string;
  movement_type: StockMovementType;
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  reference_id?: string;
  reason?: string;
  created_by?: string;
  created_at: string;
}

export interface Expense {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  payment_method: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';
  notes?: string;
  created_by: string | null;
  created_at: string;
}

export interface PaymentLedgerEntry {
  id: string;
  party_type: 'CUSTOMER' | 'SUPPLIER';
  party_id: string;
  party_name: string;
  amount: number;
  payment_method: string;
  notes?: string;
  created_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  discount_amount: number;
}

export interface HeldBill {
  id: string;
  label: string;
  customer_id: string | null;
  items: CartItem[];
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  created_at: string;
}
