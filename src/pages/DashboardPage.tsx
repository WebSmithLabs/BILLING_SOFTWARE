import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarRange,
  IndianRupee,
  Package,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  formatINR,
  formatQty,
  isSameLocalDay,
  isSameLocalMonth,
  round2,
} from '../lib/calculations';
import { listProducts, listSales } from '../lib/database';
import { Product, Sale } from '../types';
import { PageKey } from '../components/Layout';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

interface DashboardPageProps {
  onNavigate: (page: PageKey) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { settings } = useAuth();
  const { showToast } = useToast();

  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [salesData, prodData] = await Promise.all([listSales(), listProducts()]);
        setSales(salesData);
        setProducts(prodData);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const currency = settings?.currency_symbol || '₹';

  const stats = useMemo(() => {
    const todaySales = sales.filter((s) => isSameLocalDay(s.created_at));
    const monthSales = sales.filter((s) => isSameLocalMonth(s.created_at));

    const todayTotalSales = round2(
      todaySales.reduce((sum, s) => sum + s.total_amount, 0)
    );
    const todayProfit = round2(todaySales.reduce((sum, s) => sum + s.profit, 0));
    const monthlyRevenue = round2(
      monthSales.reduce((sum, s) => sum + s.total_amount, 0)
    );

    const lowStockProducts = products.filter(
      (p) => p.stock_quantity <= p.min_stock_level
    );

    return {
      todayTotalSales,
      todayProfit,
      todayBillsCount: todaySales.length,
      totalBillsCount: sales.length,
      totalProducts: products.length,
      lowStockProducts,
      monthlyRevenue,
    };
  }, [sales, products]);

  // Daily Sales Graph (Last 14 days computed from real sales)
  const dailyChartData = useMemo(() => {
    const days: { dateKey: string; label: string; sales: number; profit: number }[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateKey = `${y}-${m}-${day}`;
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

      const daySales = sales.filter((s) => isSameLocalDay(s.created_at, d));
      days.push({
        dateKey,
        label,
        sales: round2(daySales.reduce((acc, s) => acc + s.total_amount, 0)),
        profit: round2(daySales.reduce((acc, s) => acc + s.profit, 0)),
      });
    }
    return days;
  }, [sales]);

  // Best-Selling Products computed from real sale_items
  const bestSelling = useMemo(() => {
    const map = new Map<
      string,
      { name: string; unit: string; qty: number; revenue: number }
    >();
    for (const sale of sales) {
      for (const item of sale.items || []) {
        const key = item.product_id || item.product_name;
        const curr = map.get(key) || {
          name: item.product_name,
          unit: item.unit,
          qty: 0,
          revenue: 0,
        };
        curr.qty += item.quantity;
        curr.revenue = round2(curr.revenue + item.line_total);
        map.set(key, curr);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [sales]);

  const recentTransactions = useMemo(() => sales.slice(0, 8), [sales]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Today&apos;s Sales</span>
            <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
              <IndianRupee className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900 font-mono">
            {formatINR(stats.todayTotalSales, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {stats.todayBillsCount} bill(s) today
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Today&apos;s Profit</span>
            <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-emerald-700 font-mono">
            {formatINR(stats.todayProfit, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Net margin after COGS</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Revenue</span>
            <span className="p-1.5 rounded-lg bg-sky-50 text-sky-600">
              <CalendarRange className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900 font-mono">
            {formatINR(stats.monthlyRevenue, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Bills</span>
            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <ReceiptText className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900 font-mono">
            {stats.totalBillsCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {stats.todayBillsCount} generated today
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Products</span>
            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900 font-mono">
            {stats.totalProducts}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Active catalog SKUs</div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-4 shadow-sm transition"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Low Stock Alerts</span>
            <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-xl font-extrabold text-amber-600 font-mono">
            {stats.lowStockProducts.length}
          </div>
          <div className="text-[11px] text-amber-700 mt-1 flex items-center gap-0.5 font-medium">
            Review stock <ArrowUpRight className="w-3 h-3" />
          </div>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Daily Sales Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-slate-900">Daily Sales Trend (Last 14 Days)</h2>
              <p className="text-xs text-slate-500">
                Computed directly from completed POS invoices
              </p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyChartData}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16A34A" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#16A34A" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    formatINR(value, currency),
                    name === 'sales' ? 'Revenue' : 'Profit',
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  fill="url(#salesGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#0F172A"
                  strokeWidth={1.75}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Best Selling Products */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
          <h2 className="font-bold text-slate-900">Best-Selling Products</h2>
          <p className="text-xs text-slate-500 mb-4">Ranked by total sales revenue</p>

          {bestSelling.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 p-6">
              Complete sales in POS Billing to see your top-performing items here.
            </div>
          ) : (
            <div className="space-y-3">
              {bestSelling.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-navy-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Sold: {formatQty(item.qty, item.unit)}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-emerald-700 font-mono shrink-0">
                    {formatINR(item.revenue, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Low Stock List & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Low Stock Alert List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900">Low & Out-of-Stock</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Manage Stock
            </button>
          </div>
          {stats.lowStockProducts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              All products are sufficiently stocked!
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {stats.lowStockProducts.slice(0, 8).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/70"
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-semibold text-slate-800 truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-400">
                      Min alert: {formatQty(p.min_stock_level, p.unit)}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                      p.stock_quantity <= 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {p.stock_quantity <= 0
                      ? 'Out of Stock'
                      : formatQty(p.stock_quantity, p.unit)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              View All Bills
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No sales recorded yet. Head over to POS Billing to generate your first bill.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 pr-3">Invoice</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTransactions.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedSale(s)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                        {s.invoice_number}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{s.customer_name}</td>
                      <td className="py-2.5 pr-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[10px]">
                          {s.payment_method}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold text-slate-900">
                        {formatINR(s.total_amount, currency)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-emerald-700">
                        {formatINR(s.profit, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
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
