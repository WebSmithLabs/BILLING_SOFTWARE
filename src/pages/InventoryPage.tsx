import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CalendarClock,
  History,
  PackagePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR, formatQty, round2 } from '../lib/calculations';
import {
  adjustProductStock,
  createPurchaseEntry,
  listProducts,
  listPurchases,
  listStockMovements,
  listSuppliers,
} from '../lib/database';
import { Product, Purchase, StockMovement, Supplier } from '../types';

type Tab = 'ALERTS' | 'PURCHASES' | 'ADJUST' | 'HISTORY';

export function InventoryPage() {
  const { user, settings } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<Tab>('ALERTS');
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);

  // Stock Adjustment State
  const [adjProductId, setAdjProductId] = useState('');
  const [adjMode, setAdjMode] = useState<'ADD' | 'SUBTRACT'>('ADD');
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('New Stock Received');
  const [adjusting, setAdjusting] = useState(false);

  // Purchase Entry Modal
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [supId, setSupId] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseItems, setPurchaseItems] = useState<
    { product_id: string; quantity: string; purchase_price: string; expiry_date: string }[]
  >([]);
  const [savingPurchase, setSavingPurchase] = useState(false);

  const loadAll = async () => {
    try {
      const [prods, sups, purs, movs] = await Promise.all([
        listProducts(),
        listSuppliers(),
        listPurchases(),
        listStockMovements(),
      ]);
      setProducts(prods);
      setSuppliers(sups);
      setPurchases(purs);
      setMovements(movs);
      if (!adjProductId && prods.length > 0) setAdjProductId(prods[0].id);
      if (!supId && sups.length > 0) setSupId(sups[0].id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load inventory', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const outOfStock = useMemo(
    () => products.filter((p) => p.stock_quantity <= 0),
    [products]
  );

  const lowStock = useMemo(
    () => products.filter((p) => p.stock_quantity > 0 && p.stock_quantity <= p.min_stock_level),
    [products]
  );

  const expiringProducts = useMemo(() => {
    const today = new Date();
    const plus30 = new Date();
    plus30.setDate(today.getDate() + 30);
    return products
      .filter((p) => {
        if (!p.expiry_date) return false;
        return new Date(p.expiry_date) <= plus30;
      })
      .sort((a, b) => (a.expiry_date || '').localeCompare(b.expiry_date || ''));
  }, [products]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = parseFloat(adjQty);
    if (!adjProductId || !qtyNum || qtyNum <= 0) {
      showToast('Enter a valid positive quantity.', 'error');
      return;
    }
    setAdjusting(true);
    try {
      const delta = adjMode === 'ADD' ? qtyNum : -qtyNum;
      await adjustProductStock(adjProductId, delta, adjReason, user?.full_name || 'Admin');
      showToast('Stock updated successfully!');
      setAdjQty('');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock adjustment failed', 'error');
    } finally {
      setAdjusting(false);
    }
  };

  const addPurchaseRow = () => {
    const firstProd = products[0];
    if (!firstProd) {
      showToast('Add products first before creating a purchase entry.', 'error');
      return;
    }
    setPurchaseItems((prev) => [
      ...prev,
      {
        product_id: firstProd.id,
        quantity: '10',
        purchase_price: String(firstProd.purchase_price),
        expiry_date: firstProd.expiry_date || '',
      },
    ]);
  };

  const purchaseTotal = useMemo(
    () =>
      round2(
        purchaseItems.reduce(
          (sum, row) =>
            sum + (parseFloat(row.quantity) || 0) * (parseFloat(row.purchase_price) || 0),
          0
        )
      ),
    [purchaseItems]
  );

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supId) {
      showToast('Please select a supplier.', 'error');
      return;
    }
    if (purchaseItems.length === 0) {
      showToast('Add at least one item to purchase order.', 'error');
      return;
    }
    setSavingPurchase(true);
    try {
      await createPurchaseEntry({
        supplier_id: supId,
        invoice_ref: invoiceRef,
        paid_amount: paidAmount === '' ? purchaseTotal : parseFloat(paidAmount) || 0,
        notes: purchaseNotes,
        created_by: user?.id || null,
        actor_name: user?.full_name || 'Admin',
        items: purchaseItems.map((row) => ({
          product_id: row.product_id,
          quantity: parseFloat(row.quantity) || 0,
          purchase_price: parseFloat(row.purchase_price) || 0,
          expiry_date: row.expiry_date || null,
        })),
      });
      showToast('Purchase recorded and inventory updated!');
      setShowPurchaseModal(false);
      setPurchaseItems([]);
      setInvoiceRef('');
      setPaidAmount('');
      setPurchaseNotes('');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save purchase', 'error');
    } finally {
      setSavingPurchase(false);
    }
  };

  const currency = settings?.currency_symbol || '₹';

  return (
    <div className="space-y-4">
      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'ALERTS', label: 'Alerts & Expiry', icon: AlertTriangle },
              { key: 'PURCHASES', label: 'Purchase Entries', icon: PackagePlus },
              { key: 'ADJUST', label: 'Add / Adjust Stock', icon: ArrowDownUp },
              { key: 'HISTORY', label: 'Stock History', icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            if (purchaseItems.length === 0) addPurchaseRow();
            setShowPurchaseModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          New Purchase Entry
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Loading inventory...
        </div>
      ) : (
        <>
          {tab === 'ALERTS' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Out of Stock */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-rose-700 text-sm">
                    Out of Stock ({outOfStock.length})
                  </h3>
                </div>
                {outOfStock.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No out-of-stock products.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {outOfStock.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-rose-700 font-mono">{p.sku}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjProductId(p.id);
                            setAdjMode('ADD');
                            setTab('ADJUST');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold shrink-0"
                        >
                          Restock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Low Stock */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-amber-700 text-sm">
                    Low Stock Alerts ({lowStock.length})
                  </h3>
                </div>
                {lowStock.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No low-stock products.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {lowStock.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Left: {formatQty(p.stock_quantity, p.unit)} (Min:{' '}
                            {formatQty(p.min_stock_level, p.unit)})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjProductId(p.id);
                            setAdjMode('ADD');
                            setTab('ADJUST');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold shrink-0"
                        >
                          Add Stock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Expiry Tracking */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <CalendarClock className="w-4 h-4 text-slate-700" />
                  <h3 className="font-bold text-slate-900 text-sm">
                    Expiring Soon / Expired ({expiringProducts.length})
                  </h3>
                </div>
                {expiringProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">
                    No items expiring in the next 30 days.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {expiringProducts.map((p) => {
                      const isExpired =
                        p.expiry_date && new Date(p.expiry_date) < new Date();
                      return (
                        <div
                          key={p.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                            isExpired
                              ? 'bg-rose-50 border-rose-200'
                              : 'bg-orange-50 border-orange-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              Stock: {formatQty(p.stock_quantity, p.unit)}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isExpired
                                ? 'bg-rose-600 text-white'
                                : 'bg-orange-600 text-white'
                            }`}
                          >
                            {isExpired ? 'EXPIRED ' : 'Exp: '}
                            {p.expiry_date}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'ADJUST' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm max-w-xl">
              <h3 className="font-bold text-slate-900 mb-1">Add or Adjust Stock</h3>
              <p className="text-xs text-slate-500 mb-4">
                Every manual change is logged in Stock History. Negative stock is strictly blocked.
              </p>
              <form onSubmit={handleAdjustSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Product *
                  </label>
                  <select
                    value={adjProductId}
                    onChange={(e) => setAdjProductId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-emerald-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Current: {formatQty(p.stock_quantity, p.unit)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Adjustment Type
                    </label>
                    <select
                      value={adjMode}
                      onChange={(e) => setAdjMode(e.target.value as 'ADD' | 'SUBTRACT')}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="ADD">Add Stock (+)</option>
                      <option value="SUBTRACT">Deduct / Wastage (-)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quantity *
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      required
                      value={adjQty}
                      onChange={(e) => setAdjQty(e.target.value)}
                      placeholder="e.g. 15"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason / Notes *
                  </label>
                  <input
                    type="text"
                    required
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="e.g. Damaged packet, physical recount, supplier bonus"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={adjusting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  {adjusting ? 'Updating...' : 'Apply Stock Update'}
                </button>
              </form>
            </div>
          )}

          {tab === 'PURCHASES' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {purchases.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No purchase entries yet. Click &ldquo;New Purchase Entry&rdquo; to record stock
                  bought from a supplier.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">Purchase #</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">Items</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchases.map((pur) => (
                        <tr key={pur.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                            {pur.purchase_number}
                            {pur.invoice_ref && (
                              <div className="text-[10px] text-slate-400">
                                Ref: {pur.invoice_ref}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {new Date(pur.created_at).toLocaleDateString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-800">
                            {pur.supplier_name}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {pur.items?.length || 0} items
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                pur.payment_status === 'PAID'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : pur.payment_status === 'PARTIAL'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {pur.payment_status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                            {formatINR(pur.total_amount, currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-600">
                            {formatINR(pur.paid_amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'HISTORY' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Change</th>
                      <th className="px-4 py-3 text-right">After</th>
                      <th className="px-4 py-3">Reference / Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.slice(0, 150).map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(m.created_at).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-2.5 text-xs font-semibold text-slate-800">
                          {m.product_name}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.quantity_change >= 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {m.movement_type}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-bold text-xs ${
                            m.quantity_change >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">
                          {m.new_stock}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">
                          {m.reference_id ? `${m.reference_id} • ` : ''}
                          {m.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* New Purchase Entry Modal */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Record Supplier Purchase Entry</h3>
              <button
                type="button"
                onClick={() => setShowPurchaseModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePurchase} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supplier *
                  </label>
                  <select
                    required
                    value={supId}
                    onChange={(e) => setSupId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="">Select Supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supplier Bill Ref #
                  </label>
                  <input
                    type="text"
                    value={invoiceRef}
                    onChange={(e) => setInvoiceRef(e.target.value)}
                    placeholder="e.g. SUP-4421"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder={`Full (${purchaseTotal.toFixed(2)})`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Purchased Items</span>
                  <button
                    type="button"
                    onClick={addPurchaseRow}
                    className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Line
                  </button>
                </div>

                {purchaseItems.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200"
                  >
                    <select
                      value={row.product_id}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        setPurchaseItems((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? {
                                  ...r,
                                  product_id: e.target.value,
                                  purchase_price: prod
                                    ? String(prod.purchase_price)
                                    : r.purchase_price,
                                }
                              : r
                          )
                        );
                      }}
                      className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      placeholder="Qty"
                      value={row.quantity}
                      onChange={(e) =>
                        setPurchaseItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                        )
                      }
                      className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Cost ₹"
                      value={row.purchase_price}
                      onChange={(e) =>
                        setPurchaseItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, purchase_price: e.target.value } : r
                          )
                        )
                      }
                      className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                    <input
                      type="date"
                      value={row.expiry_date}
                      onChange={(e) =>
                        setPurchaseItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, expiry_date: e.target.value } : r
                          )
                        )
                      }
                      className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPurchaseItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <div className="text-sm font-bold text-slate-900">
                  Total Purchase Value:{' '}
                  <span className="font-mono text-emerald-700">
                    {formatINR(purchaseTotal, currency)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPurchaseModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPurchase}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                  >
                    {savingPurchase ? 'Saving...' : 'Save Purchase & Add Stock'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
