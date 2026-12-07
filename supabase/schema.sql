-- ============================================================================
-- SMART GROCERY POS & MANAGEMENT SYSTEM — SUPABASE POSTGRESQL SCHEMA
-- Run this script in your Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PROFILES (Role-based access: ADMIN / CASHIER)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text unique not null,
  phone text,
  role text not null default 'CASHIER' check (role in ('ADMIN', 'CASHIER')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. SHOP SETTINGS (Singleton row id = 1)
create table if not exists public.shop_settings (
  id integer primary key default 1 check (id = 1),
  shop_name text not null default 'Shree Ganesh Kirana & Supermarket',
  shop_logo text,
  address text not null default 'Shop No. 12, Main Market Road, Pune - 411001',
  phone text not null default '+91 98765 43210',
  gstin text default '',
  currency_symbol text not null default '₹',
  gst_enabled boolean not null default true,
  gst_inclusive boolean not null default true,
  default_gst_rate numeric(5,2) not null default 5,
  invoice_prefix text not null default 'INV',
  invoice_header text default '',
  invoice_footer text not null default 'Thank you for shopping with us! Visit again.',
  thermal_width text not null default '80mm' check (thermal_width in ('58mm', '80mm')),
  auto_print boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.shop_settings (id) values (1) on conflict (id) do nothing;

-- 3. PRODUCTS
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  image_url text,
  barcode text unique,
  sku text unique not null,
  category text not null default 'Other',
  purchase_price numeric(12,2) not null check (purchase_price >= 0),
  selling_price numeric(12,2) not null check (selling_price >= 0),
  stock_quantity numeric(12,3) not null default 0 check (stock_quantity >= 0),
  min_stock_level numeric(12,3) not null default 10 check (min_stock_level >= 0),
  unit text not null default 'piece' check (unit in ('kg', 'gram', 'litre', 'ml', 'piece', 'packet')),
  gst_rate numeric(5,2) not null default 0 check (gst_rate >= 0 and gst_rate <= 28),
  expiry_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_barcode on public.products(barcode);
create index if not exists idx_products_name on public.products(name);
create index if not exists idx_products_category on public.products(category);

-- 4. CUSTOMERS
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text unique not null,
  address text,
  total_purchases numeric(14,2) not null default 0,
  outstanding_balance numeric(14,2) not null default 0 check (outstanding_balance >= 0),
  loyalty_points integer not null default 0 check (loyalty_points >= 0),
  created_at timestamptz not null default now()
);

-- 5. SUPPLIERS
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text,
  phone text not null,
  gstin text,
  address text,
  products_supplied text,
  outstanding_payment numeric(14,2) not null default 0 check (outstanding_payment >= 0),
  created_at timestamptz not null default now()
);

-- 6. SALES & SALE ITEMS
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  invoice_number text unique not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default 'Walk-in Customer',
  cashier_id uuid references public.profiles(id) on delete set null,
  cashier_name text not null,
  subtotal numeric(14,2) not null,
  discount_amount numeric(14,2) not null default 0,
  gst_amount numeric(14,2) not null default 0,
  round_off numeric(10,2) not null default 0,
  total_amount numeric(14,2) not null,
  total_cost numeric(14,2) not null default 0,
  profit numeric(14,2) not null default 0,
  payment_method text not null check (payment_method in ('CASH', 'UPI', 'CARD', 'CREDIT')),
  amount_paid numeric(14,2) not null,
  change_returned numeric(14,2) not null default 0,
  payment_reference text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_created_at on public.sales(created_at desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  sku text not null,
  unit text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  purchase_price numeric(12,2) not null,
  selling_price numeric(12,2) not null,
  gst_rate numeric(5,2) not null default 0,
  gst_amount numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  line_total numeric(14,2) not null
);

-- 7. PURCHASES & PURCHASE ITEMS
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_number text unique not null,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_name text not null,
  invoice_ref text,
  total_amount numeric(14,2) not null,
  paid_amount numeric(14,2) not null default 0,
  payment_status text not null check (payment_status in ('PAID', 'PARTIAL', 'PENDING')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  purchase_price numeric(12,2) not null check (purchase_price >= 0),
  line_total numeric(14,2) not null,
  expiry_date date
);

-- 8. STOCK MOVEMENTS
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  product_name text not null,
  movement_type text not null check (movement_type in ('SALE', 'PURCHASE', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'OPENING')),
  quantity_change numeric(12,3) not null,
  previous_stock numeric(12,3) not null,
  new_stock numeric(12,3) not null check (new_stock >= 0),
  reference_id text,
  reason text,
  created_by text,
  created_at timestamptz not null default now()
);

-- 9. EXPENSES
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null check (category in ('SHOP_RENT', 'ELECTRICITY', 'SALARIES', 'TRANSPORT', 'OTHER')),
  title text not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 10. PAYMENT LEDGER (Customer Udhar & Supplier Due Settlements)
create table if not exists public.payment_ledger (
  id uuid primary key default gen_random_uuid(),
  party_type text not null check (party_type in ('CUSTOMER', 'SUPPLIER')),
  party_id uuid not null,
  party_name text not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null,
  notes text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.shop_settings enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.expenses enable row level security;
alter table public.payment_ledger enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ADMIN' and is_active = true
  );
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  );
$$;

-- Profiles policies
create policy "Staff can view profiles" on public.profiles for select using (public.is_active_staff());
create policy "Admins can manage profiles" on public.profiles for all using (public.is_admin());

-- Shop settings policies
create policy "Staff can read settings" on public.shop_settings for select using (public.is_active_staff());
create policy "Admins can update settings" on public.shop_settings for all using (public.is_admin());

-- Products policies
create policy "Staff can view products" on public.products for select using (public.is_active_staff());
create policy "Admins can manage products" on public.products for all using (public.is_admin());

-- Customers policies (Cashiers can look up & add customers during billing)
create policy "Staff can read customers" on public.customers for select using (public.is_active_staff());
create policy "Staff can create customers" on public.customers for insert with check (public.is_active_staff());
create policy "Admins can update/delete customers" on public.customers for update using (public.is_admin());
create policy "Admins can delete customers" on public.customers for delete using (public.is_admin());

-- Suppliers, Purchases, Expenses (Admin only)
create policy "Admins manage suppliers" on public.suppliers for all using (public.is_admin());
create policy "Admins manage purchases" on public.purchases for all using (public.is_admin());
create policy "Admins manage purchase items" on public.purchase_items for all using (public.is_admin());
create policy "Admins manage expenses" on public.expenses for all using (public.is_admin());
create policy "Admins manage payment ledger" on public.payment_ledger for all using (public.is_admin());

-- Sales & Sale Items (Cashiers can read & create sales; Admins have full access)
create policy "Staff can read sales" on public.sales for select using (public.is_active_staff());
create policy "Staff can read sale items" on public.sale_items for select using (public.is_active_staff());
create policy "Staff can read stock movements" on public.stock_movements for select using (public.is_active_staff());
create policy "Admins manage stock movements" on public.stock_movements for all using (public.is_admin());

-- ============================================================================
-- ATOMIC RPC FUNCTIONS (Prevent negative stock & enforce data integrity)
-- ============================================================================

create or replace function public.process_sale(
  p_invoice_number text,
  p_customer_id uuid,
  p_customer_name text,
  p_cashier_id uuid,
  p_cashier_name text,
  p_subtotal numeric,
  p_discount_amount numeric,
  p_gst_amount numeric,
  p_round_off numeric,
  p_total_amount numeric,
  p_payment_method text,
  p_amount_paid numeric,
  p_change_returned numeric,
  p_payment_reference text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product record;
  v_qty numeric;
  v_total_cost numeric := 0;
  v_profit numeric := 0;
  v_new_stock numeric;
  v_credit_due numeric := 0;
  v_loyalty_earned integer := 0;
begin
  if not public.is_active_staff() then
    raise exception 'Unauthorized staff account';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception 'Cannot create an empty bill';
  end if;

  -- First pass: Lock products & validate stock
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
    for update;

    if not found then
      raise exception 'Product not found: %', v_item->>'product_name';
    end if;

    if v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for % (Available: %, Requested: %)',
        v_product.name, v_product.stock_quantity, v_qty;
    end if;

    v_total_cost := v_total_cost + (v_product.purchase_price * v_qty);
  end loop;

  v_profit := p_total_amount - p_gst_amount - v_total_cost;

  insert into public.sales (
    invoice_number, customer_id, customer_name, cashier_id, cashier_name,
    subtotal, discount_amount, gst_amount, round_off, total_amount,
    total_cost, profit, payment_method, amount_paid, change_returned,
    payment_reference, notes
  ) values (
    p_invoice_number, p_customer_id, coalesce(p_customer_name, 'Walk-in Customer'),
    p_cashier_id, p_cashier_name, p_subtotal, p_discount_amount, p_gst_amount,
    p_round_off, p_total_amount, v_total_cost, v_profit, p_payment_method,
    p_amount_paid, p_change_returned, p_payment_reference, p_notes
  ) returning id into v_sale_id;

  -- Second pass: Insert items, deduct stock, write stock_movements
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid;

    v_new_stock := v_product.stock_quantity - v_qty;

    insert into public.sale_items (
      sale_id, product_id, product_name, sku, unit, quantity,
      purchase_price, selling_price, gst_rate, gst_amount, discount_amount, line_total
    ) values (
      v_sale_id, v_product.id, v_product.name, v_product.sku, v_product.unit,
      v_qty, v_product.purchase_price, (v_item->>'selling_price')::numeric,
      (v_item->>'gst_rate')::numeric, (v_item->>'gst_amount')::numeric,
      coalesce((v_item->>'discount_amount')::numeric, 0),
      (v_item->>'line_total')::numeric
    );

    update public.products
    set stock_quantity = v_new_stock, updated_at = now()
    where id = v_product.id;

    insert into public.stock_movements (
      product_id, product_name, movement_type, quantity_change,
      previous_stock, new_stock, reference_id, reason, created_by
    ) values (
      v_product.id, v_product.name, 'SALE', -v_qty,
      v_product.stock_quantity, v_new_stock, p_invoice_number,
      'POS Sale', p_cashier_name
    );
  end loop;

  -- Update customer stats if registered
  if p_customer_id is not null then
    v_loyalty_earned := floor(p_total_amount / 100)::integer;
    if p_payment_method = 'CREDIT' then
      v_credit_due := greatest(0, p_total_amount - p_amount_paid);
    end if;

    update public.customers
    set
      total_purchases = total_purchases + p_total_amount,
      outstanding_balance = outstanding_balance + v_credit_due,
      loyalty_points = loyalty_points + v_loyalty_earned
    where id = p_customer_id;
  end if;

  return jsonb_build_object('sale_id', v_sale_id, 'invoice_number', p_invoice_number);
end;
$$;

create or replace function public.process_purchase(
  p_purchase_number text,
  p_supplier_id uuid,
  p_supplier_name text,
  p_invoice_ref text,
  p_total_amount numeric,
  p_paid_amount numeric,
  p_payment_status text,
  p_notes text,
  p_created_by uuid,
  p_actor_name text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_purchase_id uuid;
  v_item jsonb;
  v_product record;
  v_qty numeric;
  v_new_stock numeric;
  v_due numeric;
begin
  if not public.is_admin() then
    raise exception 'Only admins can record purchases';
  end if;

  insert into public.purchases (
    purchase_number, supplier_id, supplier_name, invoice_ref,
    total_amount, paid_amount, payment_status, notes, created_by
  ) values (
    p_purchase_number, p_supplier_id, p_supplier_name, p_invoice_ref,
    p_total_amount, p_paid_amount, p_payment_status, p_notes, p_created_by
  ) returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid for update;
    v_new_stock := v_product.stock_quantity + v_qty;

    insert into public.purchase_items (
      purchase_id, product_id, product_name, quantity, purchase_price, line_total, expiry_date
    ) values (
      v_purchase_id, v_product.id, v_product.name, v_qty,
      (v_item->>'purchase_price')::numeric, (v_item->>'line_total')::numeric,
      nullif(v_item->>'expiry_date', '')::date
    );

    update public.products
    set
      stock_quantity = v_new_stock,
      purchase_price = (v_item->>'purchase_price')::numeric,
      expiry_date = coalesce(nullif(v_item->>'expiry_date', '')::date, expiry_date),
      updated_at = now()
    where id = v_product.id;

    insert into public.stock_movements (
      product_id, product_name, movement_type, quantity_change,
      previous_stock, new_stock, reference_id, reason, created_by
    ) values (
      v_product.id, v_product.name, 'PURCHASE', v_qty,
      v_product.stock_quantity, v_new_stock, p_purchase_number,
      'Purchase from ' || p_supplier_name, p_actor_name
    );
  end loop;

  v_due := greatest(0, p_total_amount - p_paid_amount);
  if v_due > 0 then
    update public.suppliers
    set outstanding_payment = outstanding_payment + v_due
    where id = p_supplier_id;
  end if;

  return v_purchase_id;
end;
$$;

create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_delta numeric,
  p_reason text,
  p_actor_name text
)
returns numeric
language plpgsql
security definer
as $$
declare
  v_product record;
  v_new_stock numeric;
  v_type text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can adjust stock';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found';
  end if;

  v_new_stock := v_product.stock_quantity + p_delta;
  if v_new_stock < 0 then
    raise exception 'Stock cannot become negative (Current: %, Change: %)',
      v_product.stock_quantity, p_delta;
  end if;

  v_type := case when p_delta >= 0 then 'ADJUSTMENT_IN' else 'ADJUSTMENT_OUT' end;

  update public.products set stock_quantity = v_new_stock, updated_at = now() where id = p_product_id;

  insert into public.stock_movements (
    product_id, product_name, movement_type, quantity_change,
    previous_stock, new_stock, reference_id, reason, created_by
  ) values (
    v_product.id, v_product.name, v_type, p_delta,
    v_product.stock_quantity, v_new_stock, 'ADJ-' || to_char(now(), 'YYYYMMDDHH24MISS'),
    p_reason, p_actor_name
  );

  return v_new_stock;
end;
$$;
