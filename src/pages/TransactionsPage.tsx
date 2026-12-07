import { useEffect, useMemo, useState } from 'react';
import { Download, Eye, Search, Receipt } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR, isSameLocalDay } from '../lib/calculations';
import { listSales } from '../lib/database';
import { downloadInvoicePDF } from '../lib/exportUtils';
import { Sale } from '../types';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

export function TransactionsPage() {
  const { settings, isAdmin, user } = useAuth();
  const { showToast } = useToast();

  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await listSales();
        setSales(data);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load bills', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Cashiers only see permitted bills (today's bills or bills created by them)
  const permittedSales = useMemo(() => {
    if (isAdmin) return sales;
    return sales.filter(
      (s) => isSameLocalDay(s.created_at) || s.cashier_id === user?.id
    );
  }, [sales, isAdmin, user?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permittedSales.filter((s) => {
      const matchMethod = paymentFilter === 'ALL' || s.payment_method === paymentFilter;
      if (!matchMethod) return false;
      if (!q) return true;
      return (
        s.invoice_number.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.cashier_name.toLowerCase().includes(q)
      );
    });
  }, [permittedSales, search, paymentFilter]);

  const currency = settings?.currency_symbol || '₹';

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice #, customer, or cashier..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Payments</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="CREDIT">Credit (Udhar)</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading transactions...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-700">No invoices found</p>
            <p className="text-xs text-slate-500 mt-1">
              Completed POS bills will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Profit</th>}
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 text-xs">
                      {sale.invoice_number}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {new Date(sale.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 text-xs">
                        {sale.customer_name}
                      </div>
                      <div className="text-[11px] text-slate-400">By {sale.cashier_name}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {sale.items?.length || 0} items
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          sale.payment_method === 'CASH'
                            ? 'bg-emerald-50 text-emerald-700'
                            : sale.payment_method === 'UPI'
                            ? 'bg-violet-50 text-violet-700'
                            : sale.payment_method === 'CARD'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {sale.payment_method}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {formatINR(sale.total_amount, currency)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                        {formatINR(sale.profit, currency)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(sale)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title="View / Thermal Print"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {settings && (
                          <button
                            type="button"
                            onClick={() => downloadInvoicePDF(sale, settings)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title="Download PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedSale && settings && (
        <ThermalReceiptModal
          sale={selectedSale}
          settings={settings}
          onClose={() => setSelectedSale(null)}
        />
      )}
    </div>
  );
}
