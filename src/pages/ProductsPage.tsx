import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR, formatQty, generateEAN13 } from '../lib/calculations';
import {
  bulkImportProducts,
  deleteProduct,
  listProducts,
  resetAndLoadStarterCatalog,
  saveProduct,
} from '../lib/database';
import {
  downloadProductImportTemplate,
  exportRowsToExcel,
} from '../lib/exportUtils';
import { GST_RATES, PRODUCT_CATEGORIES, PRODUCT_UNITS } from '../lib/starterCatalog';
import { Product, ProductUnit } from '../types';

const emptyForm = {
  id: '',
  name: '',
  image_url: '',
  barcode: '',
  sku: '',
  category: PRODUCT_CATEGORIES[0],
  purchase_price: '',
  selling_price: '',
  stock_quantity: '',
  min_stock_level: '10',
  unit: 'packet' as ProductUnit,
  gst_rate: '5',
  expiry_date: '',
};

export function ProductsPage() {
  const { user, settings, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN' | 'LOW' | 'OUT'>('ALL');

  // Product Form Modal
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  // Bulk Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [parsedRows, setParsedRows] = useState<
    Omit<Product, 'id' | 'created_at' | 'updated_at'>[]
  >([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    try {
      const data = await listProducts();
      setProducts(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load products', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (stockFilter === 'OUT' && p.stock_quantity > 0) return false;
      if (stockFilter === 'LOW' && (p.stock_quantity <= 0 || p.stock_quantity > p.min_stock_level))
        return false;
      if (stockFilter === 'IN' && p.stock_quantity <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  const openAdd = () => {
    setForm({
      ...emptyForm,
      sku: `SKU-${Date.now().toString().slice(-6)}`,
      barcode: generateEAN13(),
    });
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      image_url: p.image_url || '',
      barcode: p.barcode || '',
      sku: p.sku,
      category: p.category,
      purchase_price: String(p.purchase_price),
      selling_price: String(p.selling_price),
      stock_quantity: String(p.stock_quantity),
      min_stock_level: String(p.min_stock_level),
      unit: p.unit,
      gst_rate: String(p.gst_rate),
      expiry_date: p.expiry_date || '',
    });
    setShowModal(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      showToast('Please select an image smaller than 1 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, image_url: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProduct(
        {
          id: form.id || undefined,
          name: form.name,
          image_url: form.image_url,
          barcode: form.barcode,
          sku: form.sku,
          category: form.category,
          purchase_price: parseFloat(form.purchase_price) || 0,
          selling_price: parseFloat(form.selling_price) || 0,
          stock_quantity: parseFloat(form.stock_quantity) || 0,
          min_stock_level: parseFloat(form.min_stock_level) || 0,
          unit: form.unit,
          gst_rate: parseFloat(form.gst_rate) || 0,
          expiry_date: form.expiry_date || null,
          is_active: true,
        },
        user?.full_name || 'Admin'
      );
      showToast(form.id ? 'Product updated successfully!' : 'Product added!');
      setShowModal(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!window.confirm(`Delete "${p.name}" from active catalog?`)) return;
    try {
      await deleteProduct(p.id);
      showToast('Product removed.');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErrors([]);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      const errors: string[] = [];
      const valid: Omit<Product, 'id' | 'created_at' | 'updated_at'>[] = [];

      rawRows.forEach((r, index) => {
        const rowNum = index + 2;
        const name = String(r.name || r.Name || '').trim();
        const sku = String(r.sku || r.SKU || '').trim();
        const unitRaw = String(r.unit || r.Unit || 'packet').trim().toLowerCase() as ProductUnit;
        const purchasePrice = Number(r.purchase_price ?? r['Purchase Price'] ?? 0);
        const sellingPrice = Number(r.selling_price ?? r['Selling Price'] ?? 0);
        const stockQty = Number(r.stock_quantity ?? r['Stock'] ?? 0);

        if (!name || !sku) {
          errors.push(`Row ${rowNum}: Missing product name or SKU.`);
          return;
        }
        if (!PRODUCT_UNITS.includes(unitRaw)) {
          errors.push(`Row ${rowNum}: Invalid unit "${unitRaw}".`);
          return;
        }
        if (purchasePrice < 0 || sellingPrice < 0 || stockQty < 0) {
          errors.push(`Row ${rowNum}: Negative price or stock not allowed.`);
          return;
        }

        valid.push({
          name,
          image_url: String(r.image_url || ''),
          barcode: String(r.barcode || r.Barcode || generateEAN13()).trim(),
          sku,
          category: String(r.category || r.Category || 'Other').trim(),
          purchase_price: purchasePrice,
          selling_price: sellingPrice,
          stock_quantity: stockQty,
          min_stock_level: Number(r.min_stock_level ?? 10),
          unit: unitRaw,
          gst_rate: Number(r.gst_rate ?? r.GST ?? 0),
          expiry_date: r.expiry_date ? String(r.expiry_date).trim() : null,
          is_active: true,
        });
      });

      setParsedRows(valid);
      setImportErrors(errors);
    } catch {
      showToast('Failed to read Excel/CSV file.', 'error');
    }
  };

  const handleConfirmImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    try {
      const res = await bulkImportProducts(parsedRows, user?.full_name || 'Admin');
      showToast(`Imported ${res.imported} new, updated ${res.updated} existing products.`);
      setShowImportModal(false);
      setParsedRows([]);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleExportProducts = () => {
    exportRowsToExcel(
      'Products',
      products.map((p) => ({
        Name: p.name,
        SKU: p.sku,
        Barcode: p.barcode,
        Category: p.category,
        'Purchase Price': p.purchase_price,
        'Selling Price': p.selling_price,
        Stock: p.stock_quantity,
        Unit: p.unit,
        'GST %': p.gst_rate,
        'Expiry Date': p.expiry_date || '',
      })),
      'grocery_products_export'
    );
  };

  const handleLoadStarter = async () => {
    try {
      const count = await resetAndLoadStarterCatalog(user?.full_name || 'Admin');
      showToast(`Added ${count} Indian grocery starter products.`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load starter catalog', 'error');
    }
  };

  const currency = settings?.currency_symbol || '₹';

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, barcode, or SKU..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none"
          >
            <option value="ALL">All Categories</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none"
          >
            <option value="ALL">All Stock Status</option>
            <option value="IN">In Stock</option>
            <option value="LOW">Low Stock</option>
            <option value="OUT">Out of Stock</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportProducts}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
              >
                <Upload className="w-4 h-4" />
                Bulk Import
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            </>
          )}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading products...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-semibold text-slate-700">No products match your filter</p>
            {products.length === 0 && isAdmin && (
              <button
                type="button"
                onClick={handleLoadStarter}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <Sparkles className="w-4 h-4" />
                Load Sample Indian Grocery Catalog
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU / Barcode</th>
                  <th className="px-4 py-3">Category</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Purchase</th>}
                  <th className="px-4 py-3 text-right">Selling</th>
                  <th className="px-4 py-3 text-right">GST</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3">Expiry</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isOut = p.stock_quantity <= 0;
                  const isLow = !isOut && p.stock_quantity <= p.min_stock_level;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                              {p.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 text-xs">{p.name}</div>
                            <div className="text-[11px] text-slate-400">Unit: {p.unit}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        <div>{p.sku}</div>
                        <div className="text-[11px] text-slate-400">{p.barcode || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.category}</td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">
                          {formatINR(p.purchase_price, currency)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 text-xs">
                        {formatINR(p.selling_price, currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-600">
                        {p.gst_rate}%
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            isOut
                              ? 'bg-rose-100 text-rose-700'
                              : isLow
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {formatQty(p.stock_quantity, p.unit)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {p.expiry_date || '—'}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p)}
                              className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                {form.id ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Aashirvaad Shudh Chakki Atta (5 kg)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={form.barcode}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, barcode: generateEAN13() })}
                      title="Generate EAN-13 Barcode"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Gen
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-emerald-500"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit *
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-emerald-500"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purchase Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.purchase_price}
                    onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock Quantity *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={form.stock_quantity}
                    onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Min Stock Alert Level
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.min_stock_level}
                    onChange={(e) => setForm({ ...form, min_stock_level: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GST Rate (%)
                  </label>
                  <select
                    value={form.gst_rate}
                    onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-emerald-500"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}% GST
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiry Date (optional)
                  </label>
                  <input
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Product Image (Upload or URL)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={form.image_url}
                      onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                      placeholder="https://... or upload an image file"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-emerald-500"
                    />
                    <label className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer text-center">
                      Upload Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  {saving ? 'Saving...' : form.id ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel/CSV Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900">Bulk Import Products (Excel / CSV)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Upload an <strong>.xlsx</strong> or <strong>.csv</strong> sheet matching our
                template columns (name, sku, barcode, category, purchase_price, selling_price,
                stock_quantity, unit, gst_rate, expiry_date).
              </div>
              <button
                type="button"
                onClick={downloadProductImportTemplate}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
              >
                Download Template
              </button>
            </div>

            <div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelFile}
                className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
              />
            </div>

            {importErrors.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 max-h-28 overflow-y-auto space-y-1">
                {importErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            {parsedRows.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2 text-right">Sell ₹</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((r, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium">{r.name}</td>
                        <td className="px-3 py-2 font-mono">{r.sku}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.selling_price}</td>
                        <td className="px-3 py-2 text-right">
                          {r.stock_quantity} {r.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={parsedRows.length === 0 || importing}
                onClick={handleConfirmImport}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold"
              >
                {importing ? 'Importing...' : `Import ${parsedRows.length} Products`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
