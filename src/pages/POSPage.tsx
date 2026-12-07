import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Banknote,
  CheckCircle2,
  CreditCard,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  UserPlus,
  X,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  computeBill,
  formatINR,
  formatQty,
  round2,
  round3,
} from '../lib/calculations';
import {
  createSaleTransaction,
  generateNextInvoiceNumber,
  listCustomers,
  listProducts,
  saveCustomer,
} from '../lib/database';
import { CartItem, Customer, HeldBill, PaymentMethod, Product, Sale } from '../types';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1040, ctx.currentTime);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // Ignore audio context errors on restricted browsers
  }
}

export function POSPage() {
  const { user, settings } = useAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Barcode
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const barcodeRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Cart & Billing State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discountType, setDiscountType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [discountValue, setDiscountValue] = useState<number>(0);

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [paymentRef, setPaymentRef] = useState<string>('');
  const [processing, setProcessing] = useState(false);

  // Hold / Recall Bills
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [showHeldModal, setShowHeldModal] = useState(false);

  // Quick Add Customer Modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Completed Sale Modal
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  const loadData = async () => {
    try {
      const [prodData, custData] = await Promise.all([listProducts(), listCustomers()]);
      setProducts(prodData);
      setCustomers(custData);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load POS data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Keyboard shortcuts: F2 -> Barcode, / -> Product Search, F9 -> Checkout
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeRef.current?.focus();
      } else if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['ALL', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'ALL' || p.category === selectedCategory;
      if (!matchCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const activeSettings = settings || {
    gst_enabled: true,
    gst_inclusive: true,
    currency_symbol: '₹',
    invoice_prefix: 'INV',
  };

  const bill = useMemo(
    () => computeBill(cart, discountType, discountValue, activeSettings),
    [cart, discountType, discountValue, activeSettings]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const addToCart = (product: Product, addQty = 1) => {
    if (product.stock_quantity <= 0) {
      showToast(`${product.name} is out of stock.`, 'error');
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = round3(existing.quantity + addQty);
        if (nextQty > product.stock_quantity) {
          showToast(
            `Only ${formatQty(product.stock_quantity, product.unit)} available in stock.`,
            'error'
          );
          return prev;
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: nextQty } : i
        );
      }
      const initialQty = Math.min(addQty, product.stock_quantity);
      return [...prev, { product, quantity: initialQty, discount_amount: 0 }];
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;

    const match = products.find(
      (p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()
    );
    if (!match) {
      showToast(`No product found for barcode "${code}"`, 'error');
      setBarcodeInput('');
      return;
    }
    addToCart(match, 1);
    playScanBeep();
    setBarcodeInput('');
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    const clean = round3(nextQty);
    if (clean <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        if (clean > item.product.stock_quantity) {
          showToast(
            `Max stock for ${item.product.name} is ${formatQty(
              item.product.stock_quantity,
              item.product.unit
            )}`,
            'error'
          );
          return { ...item, quantity: item.product.stock_quantity };
        }
        return { ...item, quantity: clean };
      })
    );
  };

  const updateItemDiscount = (productId: string, disc: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, discount_amount: Math.max(0, round2(disc)) }
          : item
      )
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountValue(0);
    setCashTendered('');
    setPaymentRef('');
    setSelectedCustomerId('');
    setPaymentMethod('CASH');
  };

  const handleHoldBill = () => {
    if (cart.length === 0) return;
    const held: HeldBill = {
      id: `${Date.now()}`,
      label: selectedCustomer?.name || `Held Bill #${heldBills.length + 1}`,
      customer_id: selectedCustomerId || null,
      items: cart,
      discountType,
      discountValue,
      created_at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setHeldBills((prev) => [held, ...prev]);
    clearCart();
    showToast('Bill put on hold.', 'info');
  };

  const recallBill = (held: HeldBill) => {
    setCart(held.items);
    setSelectedCustomerId(held.customer_id || '');
    setDiscountType(held.discountType);
    setDiscountValue(held.discountValue);
    setHeldBills((prev) => prev.filter((h) => h.id !== held.id));
    setShowHeldModal(false);
    showToast('Held bill restored to cart.', 'info');
  };

  const numericCash = parseFloat(cashTendered) || 0;
  const cashChange =
    paymentMethod === 'CASH' ? Math.max(0, round2(numericCash - bill.totalAmount)) : 0;

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCustomer(true);
    try {
      const created = await saveCustomer({
        name: newCustName,
        phone: newCustPhone,
        address: newCustAddress,
        outstanding_balance: 0,
        loyalty_points: 0,
      });
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setShowAddCustomer(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      showToast(`Customer ${created.name} added!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add customer', 'error');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      showToast('Add products to cart before billing.', 'error');
      return;
    }
    if (paymentMethod === 'CREDIT' && !selectedCustomer) {
      showToast('Select a registered customer for Credit (Udhar) billing.', 'error');
      return;
    }
    if (paymentMethod === 'CASH' && numericCash < bill.totalAmount) {
      showToast(
        `Cash received (${formatINR(numericCash)}) is less than bill total (${formatINR(
          bill.totalAmount
        )}).`,
        'error'
      );
      return;
    }

    setProcessing(true);
    try {
      const invoiceNumber = await generateNextInvoiceNumber(
        settings?.invoice_prefix || 'INV'
      );
      const amountPaid =
        paymentMethod === 'CASH'
          ? numericCash
          : paymentMethod === 'CREDIT'
          ? 0
          : bill.totalAmount;

      const sale = await createSaleTransaction({
        invoice_number: invoiceNumber,
        customer_id: selectedCustomer?.id || null,
        customer_name: selectedCustomer?.name || 'Walk-in Customer',
        cashier_id: user?.id || null,
        cashier_name: user?.full_name || 'Staff',
        subtotal: bill.subtotal,
        discount_amount: bill.billDiscountAmount,
        gst_amount: bill.gstAmount,
        round_off: bill.roundOff,
        total_amount: bill.totalAmount,
        payment_method: paymentMethod,
        amount_paid: amountPaid,
        change_returned: cashChange,
        payment_reference: paymentRef.trim(),
        items: bill.lines.map((l) => ({
          product_id: l.product.id,
          product_name: l.product.name,
          sku: l.product.sku,
          unit: l.product.unit,
          quantity: l.quantity,
          purchase_price: l.product.purchase_price,
          selling_price: l.unitPrice,
          gst_rate: l.gstRate,
          gst_amount: l.gstAmount,
          discount_amount: l.itemDiscount,
          line_total: l.lineTotal,
        })),
      });

      showToast(`Bill ${sale.invoice_number} completed!`);
      clearCart();
      await loadData();
      setCompletedSale(sale);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const currency = settings?.currency_symbol || '₹';

  return (
    <div className="flex flex-col xl:flex-row gap-4 h-full min-h-[calc(100vh-7rem)]">
      {/* LEFT: Barcode Scanner, Search & Product Grid */}
      <div className="flex-1 flex flex-col gap-4 min-w-0">
        {/* Scanner + Search Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-col sm:flex-row gap-3">
          <form onSubmit={handleBarcodeSubmit} className="sm:w-64 relative">
            <Barcode className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={barcodeRef}
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="Scan barcode [F2]"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm font-mono"
            />
          </form>

          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products by name, SKU, or barcode [/]"
              className="w-full pl-10 pr-8 py-2.5 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {heldBills.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHeldModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition shrink-0"
            >
              <PlayCircle className="w-4 h-4" />
              Recall ({heldBills.length})
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                selectedCategory === cat
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              {cat === 'ALL' ? 'All Items' : cat}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-700">No matching products found</p>
            <p className="text-xs text-slate-500 mt-1">
              Try a different search term or add new products in the Products page.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 overflow-y-auto pr-1">
            {filteredProducts.map((product) => {
              const outOfStock = product.stock_quantity <= 0;
              const lowStock =
                !outOfStock && product.stock_quantity <= product.min_stock_level;
              const inCart = cart.find((i) => i.product.id === product.id);

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(product, 1)}
                  className={`group relative text-left bg-white rounded-2xl border p-3.5 transition-all flex flex-col justify-between ${
                    outOfStock
                      ? 'border-slate-200 opacity-55 cursor-not-allowed'
                      : inCart
                      ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm'
                      : 'border-slate-200 hover:border-emerald-400 hover:shadow-md'
                  }`}
                >
                  {inCart && (
                    <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold shadow">
                      {formatQty(inCart.quantity)}
                    </span>
                  )}

                  <div className="flex items-start gap-2.5 mb-2.5">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 font-bold text-sm flex items-center justify-center shrink-0">
                        {product.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                        {product.name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                        {product.sku}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-end justify-between pt-2 border-t border-slate-100">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatINR(product.selling_price, currency)}
                        <span className="text-[10px] font-normal text-slate-500">
                          /{product.unit}
                        </span>
                      </div>
                      {product.gst_rate > 0 && (
                        <div className="text-[10px] text-slate-400">
                          GST {product.gst_rate}%
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        outOfStock
                          ? 'bg-rose-100 text-rose-700'
                          : lowStock
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {outOfStock
                        ? 'Out of Stock'
                        : `${formatQty(product.stock_quantity, product.unit)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT: Active Bill / Cart & Payment Panel */}
      <div className="w-full xl:w-[430px] bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col shrink-0 overflow-hidden">
        {/* Customer Selector Header */}
        <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none focus:border-emerald-500"
          >
            <option value="">Walk-in Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.phone})
                {c.outstanding_balance > 0 ? ` — Due ₹${c.outstanding_balance}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowAddCustomer(true)}
            title="Quick add customer"
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 transition"
          >
            <UserPlus className="w-4 h-4" />
          </button>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={handleHoldBill}
              title="Hold bill"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-amber-700 transition"
            >
              <PauseCircle className="w-4 h-4" />
            </button>
          )}
          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              title="Clear cart"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-rose-600 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Cart Line Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[340px] xl:max-h-none">
          {cart.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              <ShoppingBag className="w-9 h-9 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium text-slate-500">Cart is empty</p>
              <p className="text-xs mt-1">Scan a barcode or click items to start billing</p>
            </div>
          ) : (
            cart.map((item) => {
              const line = bill.lines.find((l) => l.product.id === item.product.id);
              const isWeighted = item.product.unit === 'kg' || item.product.unit === 'litre';

              return (
                <div key={item.product.id} className="p-3 hover:bg-slate-50/60 transition">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.product.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatINR(item.product.selling_price, currency)} / {item.product.unit}
                        {item.product.gst_rate > 0 && ` • GST ${item.product.gst_rate}%`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-slate-900">
                        {formatINR(line?.lineTotal || 0, currency)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQty(item.product.id, item.quantity - (isWeighted ? 0.5 : 1))
                        }
                        className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        step={isWeighted ? '0.05' : '1'}
                        min="0.01"
                        value={item.quantity}
                        onChange={(e) =>
                          updateCartQty(item.product.id, parseFloat(e.target.value) || 0)
                        }
                        className="w-14 text-center py-1 rounded-lg border border-slate-200 text-xs font-semibold font-mono"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQty(item.product.id, item.quantity + (isWeighted ? 0.5 : 1))
                        }
                        className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      {isWeighted && (
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, 0.25)}
                          className="ml-1 px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-medium text-slate-600"
                        >
                          250{item.product.unit === 'kg' ? 'g' : 'ml'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        placeholder="Disc ₹"
                        value={item.discount_amount || ''}
                        onChange={(e) =>
                          updateItemDiscount(item.product.id, parseFloat(e.target.value) || 0)
                        }
                        title="Item discount (₹)"
                        className="w-16 px-2 py-1 rounded-lg border border-slate-200 text-[11px] text-right"
                      />
                      <button
                        type="button"
                        onClick={() => removeCartItem(item.product.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        aria-label="Remove item"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Totals, Discount & Payment */}
        <div className="border-t border-slate-200 bg-slate-50/90 p-4 space-y-3">
          {/* Bill Discount */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Bill Discount</span>
            <div className="flex items-center gap-1.5">
              <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDiscountType('FLAT')}
                  className={`px-2 py-1 ${
                    discountType === 'FLAT' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  ₹
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('PERCENT')}
                  className={`px-2 py-1 ${
                    discountType === 'PERCENT' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  %
                </button>
              </div>
              <input
                type="number"
                min="0"
                value={discountValue || ''}
                onChange={(e) => setDiscountValue(Math.max(0, parseFloat(e.target.value) || 0))}
                placeholder="0"
                className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-right font-mono"
              />
            </div>
          </div>

          {/* Summary Lines */}
          <div className="space-y-1 text-xs border-t border-slate-200 pt-2.5">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal ({cart.length} items)</span>
              <span className="font-mono">{formatINR(bill.subtotal, currency)}</span>
            </div>
            {bill.billDiscountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Bill Discount</span>
                <span className="font-mono">-{formatINR(bill.billDiscountAmount, currency)}</span>
              </div>
            )}
            {activeSettings.gst_enabled && (
              <div className="flex justify-between text-slate-500">
                <span>
                  GST (CGST {formatINR(bill.cgstAmount, currency)} + SGST{' '}
                  {formatINR(bill.sgstAmount, currency)})
                </span>
                <span className="font-mono">{formatINR(bill.gstAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
              <span className="text-sm font-bold text-slate-900">Grand Total</span>
              <span className="text-xl font-extrabold text-emerald-700 font-mono">
                {formatINR(bill.totalAmount, currency)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { key: 'CASH', label: 'Cash', icon: Banknote },
                { key: 'UPI', label: 'UPI', icon: Smartphone },
                { key: 'CARD', label: 'Card', icon: CreditCard },
                { key: 'CREDIT', label: 'Udhar', icon: Wallet },
              ] as const
            ).map((pm) => {
              const Icon = pm.icon;
              const active = paymentMethod === pm.key;
              return (
                <button
                  key={pm.key}
                  type="button"
                  onClick={() => setPaymentMethod(pm.key)}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[11px] font-semibold transition ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  {pm.label}
                </button>
              );
            })}
          </div>

          {/* Cash Tendered + Change */}
          {paymentMethod === 'CASH' && (
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-600">Cash Received</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  placeholder={bill.totalAmount.toFixed(2)}
                  className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 text-right font-mono text-sm font-bold focus:border-emerald-500 outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCashTendered(bill.totalAmount.toFixed(2))}
                  className="px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100"
                >
                  Exact
                </button>
                {[50, 100, 200, 500, 2000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCashTendered(String(amt))}
                    className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200"
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
              <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-100">
                <span className="text-slate-500">Change to Return</span>
                <span className="font-bold font-mono text-sm text-navy-900">
                  {formatINR(cashChange, currency)}
                </span>
              </div>
            </div>
          )}

          {(paymentMethod === 'UPI' || paymentMethod === 'CARD') && (
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={`${paymentMethod} Transaction / UTR Ref (optional)`}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-emerald-500"
            />
          )}

          {paymentMethod === 'CREDIT' && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
              {selectedCustomer
                ? `Will add ${formatINR(bill.totalAmount, currency)} to ${
                    selectedCustomer.name
                  }'s outstanding Udhar.`
                : 'Please select a registered customer above for Credit (Udhar) billing.'}
            </div>
          )}

          <button
            type="button"
            disabled={processing || cart.length === 0}
            onClick={handleCheckout}
            className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition"
          >
            <CheckCircle2 className="w-5 h-5" />
            {processing
              ? 'Generating Invoice...'
              : `Complete Sale • ${formatINR(bill.totalAmount, currency)}`}
          </button>
        </div>
      </div>

      {/* Held Bills Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900">Held Bills</h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {heldBills.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-xl border border-slate-200 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{h.label}</div>
                    <div className="text-xs text-slate-500">
                      {h.items.length} items • Held at {h.created_at}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => recallBill(h)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {showAddCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900">Quick Add Customer</h3>
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleQuickAddCustomer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="98XXXXXXXX"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address (optional)
                </label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomer(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                >
                  {savingCustomer ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice & Thermal Print Modal */}
      {completedSale && settings && (
        <ThermalReceiptModal
          sale={completedSale}
          settings={settings}
          onClose={() => setCompletedSale(null)}
          title="Sale Completed Successfully!"
          autoPrint
        />
      )}
    </div>
  );
}
