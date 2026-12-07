import {
  Customer,
  Expense,
  PaymentLedgerEntry,
  PaymentMethod,
  Product,
  Purchase,
  PurchasePaymentStatus,
  Sale,
  SaleItem,
  ShopSettings,
  StockMovement,
  Supplier,
  UserProfile,
  UserRole,
} from '../types';
import { round2, round3, todayISO } from './calculations';
import {
  createStarterCustomers,
  createStarterProducts,
  createStarterSuppliers,
} from './starterCatalog';
import { isSupabaseConfigured, supabase } from './supabase';

const LOCAL_DB_KEY = 'kiranapro_local_db_v1';
const LOCAL_SESSION_KEY = 'kiranapro_local_session_v1';

export interface LocalDatabaseState {
  profiles: UserProfile[];
  settings: ShopSettings;
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  stock_movements: StockMovement[];
  expenses: Expense[];
  payment_ledger: PaymentLedgerEntry[];
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function defaultSettings(): ShopSettings {
  return {
    id: 1,
    shop_name: 'Shree Ganesh Kirana & Supermarket',
    shop_logo: '',
    address: 'Shop No. 12, Main Market Road, Pune - 411001',
    phone: '+91 98765 43210',
    gstin: '27AABCS1429B1Z5',
    currency_symbol: '₹',
    gst_enabled: true,
    gst_inclusive: true,
    default_gst_rate: 5,
    invoice_prefix: 'INV',
    invoice_header: 'Quality Groceries at Honest Prices',
    invoice_footer: 'Thank you for shopping with us! Visit again.',
    thermal_width: '80mm',
    auto_print: false,
    updated_at: new Date().toISOString(),
  };
}

function createInitialLocalState(): LocalDatabaseState {
  const now = new Date().toISOString();
  const starterProds: Product[] = createStarterProducts().map((p) => ({
    ...p,
    id: uuid(),
    created_at: now,
    updated_at: now,
  }));

  const openingMovements: StockMovement[] = starterProds
    .filter((p) => p.stock_quantity > 0)
    .map((p) => ({
      id: uuid(),
      product_id: p.id,
      product_name: p.name,
      movement_type: 'OPENING',
      quantity_change: p.stock_quantity,
      previous_stock: 0,
      new_stock: p.stock_quantity,
      reference_id: 'OPENING',
      reason: 'Initial catalog stock',
      created_by: 'System',
      created_at: now,
    }));

  const starterSuppliers: Supplier[] = createStarterSuppliers().map((s) => ({
    ...s,
    id: uuid(),
    created_at: now,
  }));

  const starterCustomers: Customer[] = createStarterCustomers().map((c) => ({
    ...c,
    id: uuid(),
    created_at: now,
  }));

  return {
    profiles: [
      {
        id: 'local-admin-1',
        full_name: 'Vikram Patel (Owner)',
        email: 'admin@kiranapro.in',
        phone: '+91 98765 43210',
        role: 'ADMIN',
        is_active: true,
        password_hash: 'admin123',
        created_at: now,
      },
      {
        id: 'local-cashier-1',
        full_name: 'Sunita Verma (Cashier)',
        email: 'cashier@kiranapro.in',
        phone: '+91 98765 11111',
        role: 'CASHIER',
        is_active: true,
        password_hash: 'cashier123',
        created_at: now,
      },
    ],
    settings: defaultSettings(),
    products: starterProds,
    customers: starterCustomers,
    suppliers: starterSuppliers,
    sales: [],
    purchases: [],
    stock_movements: openingMovements,
    expenses: [],
    payment_ledger: [],
  };
}

function readLocalDB(): LocalDatabaseState {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) {
      const initial = createInitialLocalState();
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as LocalDatabaseState;
    if (!parsed.profiles || parsed.profiles.length === 0) {
      const initial = createInitialLocalState();
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    const initial = createInitialLocalState();
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(initial));
    return initial;
  }
}

function writeLocalDB(state: LocalDatabaseState): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(state));
}

// ============================================================================
// AUTHENTICATION API
// ============================================================================

export async function signInStaff(email: string, password: string): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both email and password.');
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) throw new Error(error.message);
    if (!data.user) throw new Error('Authentication failed.');

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    if (profErr || !profile) {
      throw new Error('Staff profile not found. Contact your administrator.');
    }
    if (!profile.is_active) {
      await supabase.auth.signOut();
      throw new Error('Your staff account is deactivated.');
    }
    return profile as UserProfile;
  }

  // Local mode auth
  const db = readLocalDB();
  const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
  if (!user || user.password_hash !== password) {
    throw new Error('Invalid email or password.');
  }
  if (!user.is_active) {
    throw new Error('Your account has been deactivated by the administrator.');
  }
  localStorage.setItem(LOCAL_SESSION_KEY, user.id);
  return user;
}

export async function signOutStaff(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return;
  }
  localStorage.removeItem(LOCAL_SESSION_KEY);
}

export async function getCurrentSessionUser(): Promise<UserProfile | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();
    if (!profile || !profile.is_active) return null;
    return profile as UserProfile;
  }

  const id = localStorage.getItem(LOCAL_SESSION_KEY);
  if (!id) return null;
  const db = readLocalDB();
  const user = db.profiles.find((p) => p.id === id && p.is_active);
  return user || null;
}

// ============================================================================
// USERS / EMPLOYEES
// ============================================================================

export async function listProfiles(): Promise<UserProfile[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as UserProfile[];
  }
  return readLocalDB().profiles;
}

export async function createStaffProfile(input: {
  full_name: string;
  email: string;
  phone?: string;
  role: UserRole;
  password: string;
}): Promise<UserProfile> {
  const email = input.email.trim().toLowerCase();
  if (!input.full_name.trim() || !email || input.password.length < 6) {
    throw new Error('Name, valid email, and password (min 6 chars) are required.');
  }

  if (isSupabaseConfigured && supabase) {
    // Sign up via Supabase Auth and create profile row (Note: in production, Edge Function with service_role is ideal)
    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: { full_name: input.full_name.trim(), role: input.role },
      },
    });
    if (error) throw new Error(error.message);
    if (!data.user) throw new Error('Failed to create auth user.');

    const newProfile: Omit<UserProfile, 'password_hash'> = {
      id: data.user.id,
      full_name: input.full_name.trim(),
      email,
      phone: input.phone?.trim() || '',
      role: input.role,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    const { error: insertErr } = await supabase.from('profiles').insert(newProfile);
    if (insertErr) throw new Error(insertErr.message);
    return newProfile;
  }

  const db = readLocalDB();
  if (db.profiles.some((p) => p.email.toLowerCase() === email)) {
    throw new Error('An employee with this email already exists.');
  }
  const created: UserProfile = {
    id: uuid(),
    full_name: input.full_name.trim(),
    email,
    phone: input.phone?.trim() || '',
    role: input.role,
    is_active: true,
    password_hash: input.password,
    created_at: new Date().toISOString(),
  };
  db.profiles.unshift(created);
  writeLocalDB(db);
  return created;
}

export async function updateStaffProfile(
  id: string,
  updates: Partial<Pick<UserProfile, 'full_name' | 'phone' | 'role' | 'is_active'>> & {
    password?: string;
  }
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const payload: Record<string, unknown> = {};
    if (updates.full_name !== undefined) payload.full_name = updates.full_name;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.is_active !== undefined) payload.is_active = updates.is_active;
    const { error } = await supabase.from('profiles').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = readLocalDB();
  const idx = db.profiles.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error('User not found.');
  db.profiles[idx] = {
    ...db.profiles[idx],
    full_name: updates.full_name ?? db.profiles[idx].full_name,
    phone: updates.phone ?? db.profiles[idx].phone,
    role: updates.role ?? db.profiles[idx].role,
    is_active: updates.is_active ?? db.profiles[idx].is_active,
    password_hash: updates.password ? updates.password : db.profiles[idx].password_hash,
  };
  writeLocalDB(db);
}

// ============================================================================
// SHOP SETTINGS
// ============================================================================

export async function getShopSettings(): Promise<ShopSettings> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('shop_settings')
      .select('*')
      .eq('id', 1)
      .single();
    if (error || !data) return defaultSettings();
    return data as ShopSettings;
  }
  return readLocalDB().settings;
}

export async function saveShopSettings(settings: ShopSettings): Promise<ShopSettings> {
  const updated = { ...settings, id: 1, updated_at: new Date().toISOString() };
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('shop_settings')
      .upsert(updated)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ShopSettings;
  }
  const db = readLocalDB();
  db.settings = updated;
  writeLocalDB(db);
  return updated;
}

// ============================================================================
// PRODUCTS
// ============================================================================

export async function listProducts(includeInactive = false): Promise<Product[]> {
  if (isSupabaseConfigured && supabase) {
    let q = supabase.from('products').select('*').order('name', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data || []) as Product[];
  }
  const products = readLocalDB().products;
  return (includeInactive ? products : products.filter((p) => p.is_active)).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

export async function saveProduct(
  input: Omit<Product, 'id' | 'created_at' | 'updated_at'> & { id?: string },
  actorName: string
): Promise<Product> {
  const name = input.name.trim();
  const sku = input.sku.trim();
  const barcode = input.barcode.trim();

  if (!name) throw new Error('Product name is required.');
  if (!sku) throw new Error('SKU is required.');
  if (input.purchase_price < 0 || input.selling_price < 0) {
    throw new Error('Prices cannot be negative.');
  }
  if (input.stock_quantity < 0) {
    throw new Error('Stock quantity cannot be negative.');
  }

  if (isSupabaseConfigured && supabase) {
    const payload = {
      name,
      image_url: input.image_url || null,
      barcode: barcode || null,
      sku,
      category: input.category,
      purchase_price: round2(input.purchase_price),
      selling_price: round2(input.selling_price),
      stock_quantity: round3(input.stock_quantity),
      min_stock_level: round3(input.min_stock_level),
      unit: input.unit,
      gst_rate: input.gst_rate,
      expiry_date: input.expiry_date || null,
      is_active: input.is_active ?? true,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { data, error } = await supabase
        .from('products')
        .update(payload)
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Product;
    } else {
      const { data, error } = await supabase
        .from('products')
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error(error.message);
      const created = data as Product;
      if (created.stock_quantity > 0) {
        await supabase.from('stock_movements').insert({
          product_id: created.id,
          product_name: created.name,
          movement_type: 'OPENING',
          quantity_change: created.stock_quantity,
          previous_stock: 0,
          new_stock: created.stock_quantity,
          reference_id: 'OPENING',
          reason: 'Initial product stock',
          created_by: actorName,
        });
      }
      return created;
    }
  }

  const db = readLocalDB();
  const now = new Date().toISOString();

  // Enforce unique SKU & Barcode
  const dupSku = db.products.find(
    (p) => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== input.id && p.is_active
  );
  if (dupSku) throw new Error(`SKU "${sku}" is already used by ${dupSku.name}.`);

  if (barcode) {
    const dupBar = db.products.find(
      (p) => p.barcode === barcode && p.id !== input.id && p.is_active
    );
    if (dupBar) throw new Error(`Barcode "${barcode}" is already assigned to ${dupBar.name}.`);
  }

  if (input.id) {
    const idx = db.products.findIndex((p) => p.id === input.id);
    if (idx === -1) throw new Error('Product not found.');
    const prev = db.products[idx];
    const nextStock = round3(input.stock_quantity);
    const updated: Product = {
      ...prev,
      ...input,
      name,
      sku,
      barcode,
      purchase_price: round2(input.purchase_price),
      selling_price: round2(input.selling_price),
      stock_quantity: nextStock,
      min_stock_level: round3(input.min_stock_level),
      updated_at: now,
    };
    db.products[idx] = updated;
    if (prev.stock_quantity !== nextStock) {
      const delta = round3(nextStock - prev.stock_quantity);
      db.stock_movements.unshift({
        id: uuid(),
        product_id: updated.id,
        product_name: updated.name,
        movement_type: delta >= 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        quantity_change: delta,
        previous_stock: prev.stock_quantity,
        new_stock: nextStock,
        reference_id: 'EDIT',
        reason: 'Updated via Product Edit',
        created_by: actorName,
        created_at: now,
      });
    }
    writeLocalDB(db);
    return updated;
  }

  const created: Product = {
    id: uuid(),
    name,
    image_url: input.image_url || '',
    barcode,
    sku,
    category: input.category,
    purchase_price: round2(input.purchase_price),
    selling_price: round2(input.selling_price),
    stock_quantity: round3(input.stock_quantity),
    min_stock_level: round3(input.min_stock_level),
    unit: input.unit,
    gst_rate: input.gst_rate,
    expiry_date: input.expiry_date || null,
    is_active: true,
    created_at: now,
    updated_at: now,
  };
  db.products.unshift(created);
  if (created.stock_quantity > 0) {
    db.stock_movements.unshift({
      id: uuid(),
      product_id: created.id,
      product_name: created.name,
      movement_type: 'OPENING',
      quantity_change: created.stock_quantity,
      previous_stock: 0,
      new_stock: created.stock_quantity,
      reference_id: 'OPENING',
      reason: 'Opening stock',
      created_by: actorName,
      created_at: now,
    });
  }
  writeLocalDB(db);
  return created;
}

export async function deleteProduct(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    // Soft archive so historical sale_items / purchase_items remain intact
    const { error } = await supabase
      .from('products')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = readLocalDB();
  const idx = db.products.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error('Product not found.');
  db.products[idx] = { ...db.products[idx], is_active: false, updated_at: new Date().toISOString() };
  writeLocalDB(db);
}

export async function bulkImportProducts(
  rows: Omit<Product, 'id' | 'created_at' | 'updated_at'>[],
  actorName: string
): Promise<{ imported: number; updated: number }> {
  let imported = 0;
  let updated = 0;

  const existing = await listProducts(true);
  for (const row of rows) {
    const match = existing.find(
      (p) =>
        p.sku.toLowerCase() === row.sku.toLowerCase() ||
        (row.barcode && p.barcode === row.barcode)
    );
    if (match) {
      await saveProduct({ ...row, id: match.id, is_active: true }, actorName);
      updated += 1;
    } else {
      await saveProduct(row, actorName);
      imported += 1;
    }
  }
  return { imported, updated };
}

// ============================================================================
// INVENTORY & PURCHASES
// ============================================================================

export async function adjustProductStock(
  productId: string,
  delta: number,
  reason: string,
  actorName: string
): Promise<number> {
  if (!reason.trim()) throw new Error('Please provide a reason for stock adjustment.');
  if (delta === 0) throw new Error('Adjustment quantity cannot be zero.');

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('adjust_product_stock', {
      p_product_id: productId,
      p_delta: round3(delta),
      p_reason: reason.trim(),
      p_actor_name: actorName,
    });
    if (error) throw new Error(error.message);
    return Number(data);
  }

  const db = readLocalDB();
  const idx = db.products.findIndex((p) => p.id === productId);
  if (idx === -1) throw new Error('Product not found.');
  const prev = db.products[idx];
  const next = round3(prev.stock_quantity + delta);
  if (next < 0) {
    throw new Error(
      `Cannot reduce stock below 0 (Current: ${prev.stock_quantity}, Change: ${delta}).`
    );
  }
  const now = new Date().toISOString();
  db.products[idx] = { ...prev, stock_quantity: next, updated_at: now };
  db.stock_movements.unshift({
    id: uuid(),
    product_id: prev.id,
    product_name: prev.name,
    movement_type: delta >= 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
    quantity_change: round3(delta),
    previous_stock: prev.stock_quantity,
    new_stock: next,
    reference_id: `ADJ-${Date.now().toString().slice(-6)}`,
    reason: reason.trim(),
    created_by: actorName,
    created_at: now,
  });
  writeLocalDB(db);
  return next;
}

export async function listStockMovements(): Promise<StockMovement[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(400);
    if (error) throw new Error(error.message);
    return (data || []) as StockMovement[];
  }
  return readLocalDB().stock_movements;
}

export async function listPurchases(): Promise<Purchase[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('purchases')
      .select('*, items:purchase_items(*)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Purchase[];
  }
  return readLocalDB().purchases;
}

export async function createPurchaseEntry(input: {
  supplier_id: string;
  invoice_ref?: string;
  paid_amount: number;
  notes?: string;
  created_by: string | null;
  actor_name: string;
  items: {
    product_id: string;
    quantity: number;
    purchase_price: number;
    expiry_date?: string | null;
  }[];
}): Promise<Purchase> {
  if (input.items.length === 0) throw new Error('Add at least one product to purchase entry.');

  const totalAmount = round2(
    input.items.reduce((acc, i) => acc + i.quantity * i.purchase_price, 0)
  );
  const paidAmount = Math.min(totalAmount, Math.max(0, round2(input.paid_amount)));
  const paymentStatus: PurchasePaymentStatus =
    paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'PENDING';
  const purchaseNumber = `PUR-${todayISO().replace(/-/g, '')}-${Math.floor(
    100 + Math.random() * 900
  )}`;

  if (isSupabaseConfigured && supabase) {
    const { data: sup } = await supabase
      .from('suppliers')
      .select('name')
      .eq('id', input.supplier_id)
      .single();

    const rpcItems = input.items.map((i) => ({
      product_id: i.product_id,
      quantity: round3(i.quantity),
      purchase_price: round2(i.purchase_price),
      line_total: round2(i.quantity * i.purchase_price),
      expiry_date: i.expiry_date || '',
    }));

    const { data: purchaseId, error } = await supabase.rpc('process_purchase', {
      p_purchase_number: purchaseNumber,
      p_supplier_id: input.supplier_id,
      p_supplier_name: sup?.name || 'Supplier',
      p_invoice_ref: input.invoice_ref || '',
      p_total_amount: totalAmount,
      p_paid_amount: paidAmount,
      p_payment_status: paymentStatus,
      p_notes: input.notes || '',
      p_created_by: input.created_by,
      p_actor_name: input.actor_name,
      p_items: rpcItems,
    });
    if (error) throw new Error(error.message);

    const { data: created } = await supabase
      .from('purchases')
      .select('*, items:purchase_items(*)')
      .eq('id', purchaseId)
      .single();
    return created as Purchase;
  }

  const db = readLocalDB();
  const supIdx = db.suppliers.findIndex((s) => s.id === input.supplier_id);
  if (supIdx === -1) throw new Error('Selected supplier not found.');
  const supplier = db.suppliers[supIdx];
  const now = new Date().toISOString();
  const purchaseId = uuid();

  const purchaseItems = input.items.map((item) => {
    const prodIdx = db.products.findIndex((p) => p.id === item.product_id);
    if (prodIdx === -1) throw new Error('Product in purchase order not found.');
    const prod = db.products[prodIdx];
    const prevStock = prod.stock_quantity;
    const newStock = round3(prevStock + item.quantity);

    db.products[prodIdx] = {
      ...prod,
      stock_quantity: newStock,
      purchase_price: round2(item.purchase_price),
      expiry_date: item.expiry_date || prod.expiry_date,
      updated_at: now,
    };

    db.stock_movements.unshift({
      id: uuid(),
      product_id: prod.id,
      product_name: prod.name,
      movement_type: 'PURCHASE',
      quantity_change: round3(item.quantity),
      previous_stock: prevStock,
      new_stock: newStock,
      reference_id: purchaseNumber,
      reason: `Purchase from ${supplier.name}`,
      created_by: input.actor_name,
      created_at: now,
    });

    return {
      id: uuid(),
      purchase_id: purchaseId,
      product_id: prod.id,
      product_name: prod.name,
      quantity: round3(item.quantity),
      purchase_price: round2(item.purchase_price),
      line_total: round2(item.quantity * item.purchase_price),
      expiry_date: item.expiry_date || null,
    };
  });

  const due = round2(Math.max(0, totalAmount - paidAmount));
  if (due > 0) {
    db.suppliers[supIdx] = {
      ...supplier,
      outstanding_payment: round2(supplier.outstanding_payment + due),
    };
  }

  const purchase: Purchase = {
    id: purchaseId,
    purchase_number: purchaseNumber,
    supplier_id: supplier.id,
    supplier_name: supplier.name,
    invoice_ref: input.invoice_ref || '',
    total_amount: totalAmount,
    paid_amount: paidAmount,
    payment_status: paymentStatus,
    notes: input.notes || '',
    created_by: input.created_by,
    created_at: now,
    items: purchaseItems,
  };
  db.purchases.unshift(purchase);
  writeLocalDB(db);
  return purchase;
}

// ============================================================================
// SALES / POS CHECKOUT
// ============================================================================

export async function listSales(): Promise<Sale[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('sales')
      .select('*, items:sale_items(*)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Sale[];
  }
  return readLocalDB().sales;
}

export async function generateNextInvoiceNumber(prefix = 'INV'): Promise<string> {
  const datePart = todayISO().replace(/-/g, '');
  const existing = await listSales();
  const todayCount = existing.filter((s) =>
    s.invoice_number.startsWith(`${prefix}-${datePart}-`)
  ).length;
  return `${prefix}-${datePart}-${String(todayCount + 1).padStart(4, '0')}`;
}

export async function createSaleTransaction(input: {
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
  payment_method: PaymentMethod;
  amount_paid: number;
  change_returned: number;
  payment_reference?: string;
  notes?: string;
  items: {
    product_id: string;
    product_name: string;
    sku: string;
    unit: Product['unit'];
    quantity: number;
    purchase_price: number;
    selling_price: number;
    gst_rate: number;
    gst_amount: number;
    discount_amount: number;
    line_total: number;
  }[];
}): Promise<Sale> {
  if (input.items.length === 0) throw new Error('Cart is empty.');

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('process_sale', {
      p_invoice_number: input.invoice_number,
      p_customer_id: input.customer_id,
      p_customer_name: input.customer_name || 'Walk-in Customer',
      p_cashier_id: input.cashier_id,
      p_cashier_name: input.cashier_name,
      p_subtotal: round2(input.subtotal),
      p_discount_amount: round2(input.discount_amount),
      p_gst_amount: round2(input.gst_amount),
      p_round_off: round2(input.round_off),
      p_total_amount: round2(input.total_amount),
      p_payment_method: input.payment_method,
      p_amount_paid: round2(input.amount_paid),
      p_change_returned: round2(input.change_returned),
      p_payment_reference: input.payment_reference || '',
      p_notes: input.notes || '',
      p_items: input.items,
    });
    if (error) throw new Error(error.message);

    const saleId = (data as { sale_id: string }).sale_id;
    const { data: created, error: fetchErr } = await supabase
      .from('sales')
      .select('*, items:sale_items(*)')
      .eq('id', saleId)
      .single();
    if (fetchErr || !created) throw new Error('Sale created but failed to load invoice.');
    return created as Sale;
  }

  // Local atomic transaction
  const db = readLocalDB();
  const now = new Date().toISOString();

  // Pass 1: Validate all stock before mutating anything
  let totalCost = 0;
  for (const item of input.items) {
    if (item.quantity <= 0) throw new Error(`Invalid quantity for ${item.product_name}.`);
    const prod = db.products.find((p) => p.id === item.product_id && p.is_active);
    if (!prod) throw new Error(`Product "${item.product_name}" not found.`);
    if (prod.stock_quantity < item.quantity) {
      throw new Error(
        `Insufficient stock for ${prod.name}. Available: ${prod.stock_quantity} ${prod.unit}, Requested: ${item.quantity} ${prod.unit}.`
      );
    }
    totalCost = round2(totalCost + prod.purchase_price * item.quantity);
  }

  const saleId = uuid();
  const profit = round2(input.total_amount - input.gst_amount - totalCost);

  const saleItems: SaleItem[] = input.items.map((item) => {
    const idx = db.products.findIndex((p) => p.id === item.product_id);
    const prod = db.products[idx];
    const newStock = round3(prod.stock_quantity - item.quantity);

    db.products[idx] = {
      ...prod,
      stock_quantity: newStock,
      updated_at: now,
    };

    db.stock_movements.unshift({
      id: uuid(),
      product_id: prod.id,
      product_name: prod.name,
      movement_type: 'SALE',
      quantity_change: -round3(item.quantity),
      previous_stock: prod.stock_quantity,
      new_stock: newStock,
      reference_id: input.invoice_number,
      reason: 'POS Sale',
      created_by: input.cashier_name,
      created_at: now,
    });

    return {
      id: uuid(),
      sale_id: saleId,
      product_id: prod.id,
      product_name: prod.name,
      sku: prod.sku,
      unit: prod.unit,
      quantity: round3(item.quantity),
      purchase_price: prod.purchase_price,
      selling_price: round2(item.selling_price),
      gst_rate: item.gst_rate,
      gst_amount: round2(item.gst_amount),
      discount_amount: round2(item.discount_amount),
      line_total: round2(item.line_total),
    };
  });

  if (input.customer_id) {
    const cIdx = db.customers.findIndex((c) => c.id === input.customer_id);
    if (cIdx !== -1) {
      const cust = db.customers[cIdx];
      const creditDue =
        input.payment_method === 'CREDIT'
          ? round2(Math.max(0, input.total_amount - input.amount_paid))
          : 0;
      const earnedPoints = Math.floor(input.total_amount / 100);
      db.customers[cIdx] = {
        ...cust,
        total_purchases: round2(cust.total_purchases + input.total_amount),
        outstanding_balance: round2(cust.outstanding_balance + creditDue),
        loyalty_points: cust.loyalty_points + earnedPoints,
      };
    }
  }

  const sale: Sale = {
    id: saleId,
    invoice_number: input.invoice_number,
    customer_id: input.customer_id,
    customer_name: input.customer_name || 'Walk-in Customer',
    cashier_id: input.cashier_id,
    cashier_name: input.cashier_name,
    subtotal: round2(input.subtotal),
    discount_amount: round2(input.discount_amount),
    gst_amount: round2(input.gst_amount),
    round_off: round2(input.round_off),
    total_amount: round2(input.total_amount),
    total_cost: totalCost,
    profit,
    payment_method: input.payment_method,
    amount_paid: round2(input.amount_paid),
    change_returned: round2(input.change_returned),
    payment_reference: input.payment_reference || '',
    notes: input.notes || '',
    created_at: now,
    items: saleItems,
  };

  db.sales.unshift(sale);
  writeLocalDB(db);
  return sale;
}

// ============================================================================
// CUSTOMERS
// ============================================================================

export async function listCustomers(): Promise<Customer[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as Customer[];
  }
  return [...readLocalDB().customers].sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveCustomer(
  input: Omit<Customer, 'id' | 'created_at' | 'total_purchases'> & { id?: string }
): Promise<Customer> {
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name || !phone) throw new Error('Customer name and phone number are required.');

  if (isSupabaseConfigured && supabase) {
    if (input.id) {
      const { data, error } = await supabase
        .from('customers')
        .update({
          name,
          phone,
          address: input.address || '',
          outstanding_balance: round2(Math.max(0, input.outstanding_balance)),
          loyalty_points: Math.max(0, Math.floor(input.loyalty_points)),
        })
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Customer;
    } else {
      const { data, error } = await supabase
        .from('customers')
        .insert({
          name,
          phone,
          address: input.address || '',
          outstanding_balance: round2(Math.max(0, input.outstanding_balance || 0)),
          loyalty_points: Math.max(0, Math.floor(input.loyalty_points || 0)),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Customer;
    }
  }

  const db = readLocalDB();
  const dup = db.customers.find((c) => c.phone === phone && c.id !== input.id);
  if (dup) throw new Error(`Phone number ${phone} is already registered to ${dup.name}.`);

  if (input.id) {
    const idx = db.customers.findIndex((c) => c.id === input.id);
    if (idx === -1) throw new Error('Customer not found.');
    db.customers[idx] = {
      ...db.customers[idx],
      name,
      phone,
      address: input.address || '',
      outstanding_balance: round2(Math.max(0, input.outstanding_balance)),
      loyalty_points: Math.max(0, Math.floor(input.loyalty_points)),
    };
    writeLocalDB(db);
    return db.customers[idx];
  }

  const created: Customer = {
    id: uuid(),
    name,
    phone,
    address: input.address || '',
    total_purchases: 0,
    outstanding_balance: round2(Math.max(0, input.outstanding_balance || 0)),
    loyalty_points: Math.max(0, Math.floor(input.loyalty_points || 0)),
    created_at: new Date().toISOString(),
  };
  db.customers.unshift(created);
  writeLocalDB(db);
  return created;
}

export async function deleteCustomer(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('customers').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = readLocalDB();
  db.customers = db.customers.filter((c) => c.id !== id);
  writeLocalDB(db);
}

export async function settleCustomerBalance(
  customerId: string,
  amount: number,
  paymentMethod: string,
  notes?: string
): Promise<void> {
  if (amount <= 0) throw new Error('Payment amount must be greater than zero.');

  if (isSupabaseConfigured && supabase) {
    const { data: cust, error } = await supabase
      .from('customers')
      .select('*')
      .eq('id', customerId)
      .single();
    if (error || !cust) throw new Error('Customer not found.');
    const nextBal = round2(Math.max(0, cust.outstanding_balance - amount));
    await supabase
      .from('customers')
      .update({ outstanding_balance: nextBal })
      .eq('id', customerId);
    await supabase.from('payment_ledger').insert({
      party_type: 'CUSTOMER',
      party_id: customerId,
      party_name: cust.name,
      amount: round2(amount),
      payment_method: paymentMethod,
      notes: notes || 'Udhar settlement',
    });
    return;
  }

  const db = readLocalDB();
  const idx = db.customers.findIndex((c) => c.id === customerId);
  if (idx === -1) throw new Error('Customer not found.');
  const cust = db.customers[idx];
  if (amount > cust.outstanding_balance) {
    throw new Error(`Amount exceeds customer outstanding balance of ₹${cust.outstanding_balance}.`);
  }
  db.customers[idx] = {
    ...cust,
    outstanding_balance: round2(cust.outstanding_balance - amount),
  };
  db.payment_ledger.unshift({
    id: uuid(),
    party_type: 'CUSTOMER',
    party_id: cust.id,
    party_name: cust.name,
    amount: round2(amount),
    payment_method: paymentMethod,
    notes: notes || 'Udhar settlement',
    created_at: new Date().toISOString(),
  });
  writeLocalDB(db);
}

// ============================================================================
// SUPPLIERS
// ============================================================================

export async function listSuppliers(): Promise<Supplier[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as Supplier[];
  }
  return [...readLocalDB().suppliers].sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveSupplier(
  input: Omit<Supplier, 'id' | 'created_at'> & { id?: string }
): Promise<Supplier> {
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name || !phone) throw new Error('Supplier name and contact number are required.');

  if (isSupabaseConfigured && supabase) {
    if (input.id) {
      const { data, error } = await supabase
        .from('suppliers')
        .update({
          name,
          contact_person: input.contact_person || '',
          phone,
          gstin: input.gstin || '',
          address: input.address || '',
          products_supplied: input.products_supplied || '',
          outstanding_payment: round2(Math.max(0, input.outstanding_payment)),
        })
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Supplier;
    } else {
      const { data, error } = await supabase
        .from('suppliers')
        .insert({
          name,
          contact_person: input.contact_person || '',
          phone,
          gstin: input.gstin || '',
          address: input.address || '',
          products_supplied: input.products_supplied || '',
          outstanding_payment: round2(Math.max(0, input.outstanding_payment || 0)),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Supplier;
    }
  }

  const db = readLocalDB();
  if (input.id) {
    const idx = db.suppliers.findIndex((s) => s.id === input.id);
    if (idx === -1) throw new Error('Supplier not found.');
    db.suppliers[idx] = {
      ...db.suppliers[idx],
      ...input,
      name,
      phone,
      outstanding_payment: round2(Math.max(0, input.outstanding_payment)),
    };
    writeLocalDB(db);
    return db.suppliers[idx];
  }

  const created: Supplier = {
    id: uuid(),
    name,
    contact_person: input.contact_person || '',
    phone,
    gstin: input.gstin || '',
    address: input.address || '',
    products_supplied: input.products_supplied || '',
    outstanding_payment: round2(Math.max(0, input.outstanding_payment || 0)),
    created_at: new Date().toISOString(),
  };
  db.suppliers.unshift(created);
  writeLocalDB(db);
  return created;
}

export async function deleteSupplier(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('suppliers').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = readLocalDB();
  if (db.purchases.some((p) => p.supplier_id === id)) {
    throw new Error('Cannot delete supplier with existing purchase records.');
  }
  db.suppliers = db.suppliers.filter((s) => s.id !== id);
  writeLocalDB(db);
}

export async function settleSupplierPayment(
  supplierId: string,
  amount: number,
  paymentMethod: string,
  notes?: string
): Promise<void> {
  if (amount <= 0) throw new Error('Payment amount must be greater than zero.');

  if (isSupabaseConfigured && supabase) {
    const { data: sup, error } = await supabase
      .from('suppliers')
      .select('*')
      .eq('id', supplierId)
      .single();
    if (error || !sup) throw new Error('Supplier not found.');
    const nextDue = round2(Math.max(0, sup.outstanding_payment - amount));
    await supabase
      .from('suppliers')
      .update({ outstanding_payment: nextDue })
      .eq('id', supplierId);
    await supabase.from('payment_ledger').insert({
      party_type: 'SUPPLIER',
      party_id: supplierId,
      party_name: sup.name,
      amount: round2(amount),
      payment_method: paymentMethod,
      notes: notes || 'Supplier payment',
    });
    return;
  }

  const db = readLocalDB();
  const idx = db.suppliers.findIndex((s) => s.id === supplierId);
  if (idx === -1) throw new Error('Supplier not found.');
  const sup = db.suppliers[idx];
  if (amount > sup.outstanding_payment) {
    throw new Error(`Amount exceeds outstanding due of ₹${sup.outstanding_payment}.`);
  }
  db.suppliers[idx] = {
    ...sup,
    outstanding_payment: round2(sup.outstanding_payment - amount),
  };
  db.payment_ledger.unshift({
    id: uuid(),
    party_type: 'SUPPLIER',
    party_id: sup.id,
    party_name: sup.name,
    amount: round2(amount),
    payment_method: paymentMethod,
    notes: notes || 'Supplier payment',
    created_at: new Date().toISOString(),
  });
  writeLocalDB(db);
}

// ============================================================================
// EXPENSES
// ============================================================================

export async function listExpenses(): Promise<Expense[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Expense[];
  }
  return [...readLocalDB().expenses].sort((a, b) =>
    b.expense_date.localeCompare(a.expense_date)
  );
}

export async function saveExpense(
  input: Omit<Expense, 'id' | 'created_at'> & { id?: string }
): Promise<Expense> {
  if (!input.title.trim()) throw new Error('Expense description is required.');
  if (input.amount <= 0) throw new Error('Expense amount must be greater than zero.');

  if (isSupabaseConfigured && supabase) {
    if (input.id) {
      const { data, error } = await supabase
        .from('expenses')
        .update({
          expense_date: input.expense_date,
          category: input.category,
          title: input.title.trim(),
          amount: round2(input.amount),
          payment_method: input.payment_method,
          notes: input.notes || '',
        })
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Expense;
    } else {
      const { data, error } = await supabase
        .from('expenses')
        .insert({
          expense_date: input.expense_date,
          category: input.category,
          title: input.title.trim(),
          amount: round2(input.amount),
          payment_method: input.payment_method,
          notes: input.notes || '',
          created_by: input.created_by,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Expense;
    }
  }

  const db = readLocalDB();
  if (input.id) {
    const idx = db.expenses.findIndex((e) => e.id === input.id);
    if (idx === -1) throw new Error('Expense not found.');
    db.expenses[idx] = {
      ...db.expenses[idx],
      ...input,
      title: input.title.trim(),
      amount: round2(input.amount),
    };
    writeLocalDB(db);
    return db.expenses[idx];
  }

  const created: Expense = {
    id: uuid(),
    expense_date: input.expense_date,
    category: input.category,
    title: input.title.trim(),
    amount: round2(input.amount),
    payment_method: input.payment_method,
    notes: input.notes || '',
    created_by: input.created_by,
    created_at: new Date().toISOString(),
  };
  db.expenses.unshift(created);
  writeLocalDB(db);
  return created;
}

export async function deleteExpense(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = readLocalDB();
  db.expenses = db.expenses.filter((e) => e.id !== id);
  writeLocalDB(db);
}

// ============================================================================
// BACKUP & RESTORE
// ============================================================================

export async function exportFullBackup(): Promise<Record<string, unknown>> {
  const [settings, products, customers, suppliers, sales, purchases, stock_movements, expenses] =
    await Promise.all([
      getShopSettings(),
      listProducts(true),
      listCustomers(),
      listSuppliers(),
      listSales(),
      listPurchases(),
      listStockMovements(),
      listExpenses(),
    ]);

  return {
    version: '1.0',
    exported_at: new Date().toISOString(),
    settings,
    products,
    customers,
    suppliers,
    sales,
    purchases,
    stock_movements,
    expenses,
  };
}

export async function restoreFullBackup(payload: Record<string, unknown>): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    throw new Error(
      'Automatic JSON overwrite is only available in Local Mode. For Supabase, restore via PostgreSQL backups or CSV import.'
    );
  }
  if (!payload || !Array.isArray(payload.products) || !payload.settings) {
    throw new Error('Invalid backup file format.');
  }
  const current = readLocalDB();
  const next: LocalDatabaseState = {
    profiles: current.profiles,
    settings: payload.settings as ShopSettings,
    products: payload.products as Product[],
    customers: (payload.customers as Customer[]) || [],
    suppliers: (payload.suppliers as Supplier[]) || [],
    sales: (payload.sales as Sale[]) || [],
    purchases: (payload.purchases as Purchase[]) || [],
    stock_movements: (payload.stock_movements as StockMovement[]) || [],
    expenses: (payload.expenses as Expense[]) || [],
    payment_ledger: (payload.payment_ledger as PaymentLedgerEntry[]) || [],
  };
  writeLocalDB(next);
}

export async function resetAndLoadStarterCatalog(actorName: string): Promise<number> {
  const existing = await listProducts(true);
  const starter = createStarterProducts();
  let added = 0;
  for (const item of starter) {
    if (!existing.some((p) => p.sku === item.sku)) {
      await saveProduct(item, actorName);
      added += 1;
    }
  }
  return added;
}
