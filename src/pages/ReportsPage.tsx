import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR, formatQty, round2, todayISO } from '../lib/calculations';
import { listExpenses, listProducts, listPurchases, listSales } from '../lib/database';
import { exportReportToPDF, exportRowsToExcel } from '../lib/exportUtils';
import { Expense, Product, Purchase, Sale } from '../types';

type ReportTab =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'PNL'
  | 'PRODUCT_WISE'
  | 'PAYMENT_METHOD'
  | 'STOCK_VALUATION'
  | 'PURCHASES'
  | 'EXPENSES';

const PIE_COLORS = ['#16A34A', '#7C3AED', '#0284C7', '#D97706'];

export function ReportsPage() {
  const { settings } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<ReportTab>('DAILY');
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);

  useEffect(() => {
    (async () => {
      try {
        const [s, p, pur, exp] = await Promise.all([
          listSales(),
          listProducts(),
          listPurchases(),
          listExpenses(),
        ]);
        setSales(s);
        setProducts(p);
        setPurchases(pur);
        setExpenses(exp);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load reports', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const currency = settings?.currency_symbol || '₹';
  const shopName = settings?.shop_name || 'KiranaPro Store';

  const inRange = (isoDate: string) => {
    const d = isoDate.slice(0, 10);
    return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
  };

  const rangeSales = useMemo(
    () => sales.filter((s) => inRange(s.created_at)),
    [sales, fromDate, toDate]
  );
  const rangePurchases = useMemo(
    () => purchases.filter((p) => inRange(p.created_at)),
    [purchases, fromDate, toDate]
  );
  const rangeExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.expense_date)),
    [expenses, fromDate, toDate]
  );

  // 1. Daily / Weekly / Monthly aggregation
  const groupedSales = useMemo(() => {
    const map = new Map<string, { period: string; bills: number; revenue: number; gst: number; profit: number }>();
    for (const s of rangeSales) {
      const d = new Date(s.created_at);
      let key = s.created_at.slice(0, 10);
      if (tab === 'MONTHLY') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      } else if (tab === 'WEEKLY') {
        const firstDayOfWeek = new Date(d);
        firstDayOfWeek.setDate(d.getDate() - d.getDay());
        key = `Week of ${firstDayOfWeek.toISOString().slice(0, 10)}`;
      }
      const cur = map.get(key) || { period: key, bills: 0, revenue: 0, gst: 0, profit: 0 };
      cur.bills += 1;
      cur.revenue = round2(cur.revenue + s.total_amount);
      cur.gst = round2(cur.gst + s.gst_amount);
      cur.profit = round2(cur.profit + s.profit);
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
  }, [rangeSales, tab]);

  // 2. Profit & Loss
  const pnl = useMemo(() => {
    const grossSales = round2(rangeSales.reduce((s, x) => s + x.total_amount, 0));
    const gstCollected = round2(rangeSales.reduce((s, x) => s + x.gst_amount, 0));
    const netRevenue = round2(grossSales - gstCollected);
    const totalCOGS = round2(rangeSales.reduce((s, x) => s + x.total_cost, 0));
    const grossProfit = round2(netRevenue - totalCOGS);
    const operatingExpenses = round2(rangeExpenses.reduce((s, x) => s + x.amount, 0));
    const netProfit = round2(grossProfit - operatingExpenses);
    return { grossSales, gstCollected, netRevenue, totalCOGS, grossProfit, operatingExpenses, netProfit };
  }, [rangeSales, rangeExpenses]);

  // 3. Product-wise Sales
  const productWise = useMemo(() => {
    const map = new Map<
      string,
      { name: string; sku: string; unit: string; qty: number; revenue: number; cost: number; profit: number }
    >();
    for (const s of rangeSales) {
      for (const item of s.items || []) {
        const key = item.product_id || item.sku;
        const cur = map.get(key) || {
          name: item.product_name,
          sku: item.sku,
          unit: item.unit,
          qty: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        const itemCost = round2(item.purchase_price * item.quantity);
        const itemNetRev = round2(item.line_total - item.gst_amount);
        cur.qty += item.quantity;
        cur.revenue = round2(cur.revenue + item.line_total);
        cur.cost = round2(cur.cost + itemCost);
        cur.profit = round2(cur.profit + (itemNetRev - itemCost));
        map.set(key, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [rangeSales]);

  // 4. Payment Method Breakdown
  const paymentReport = useMemo(() => {
    const methods = ['CASH', 'UPI', 'CARD', 'CREDIT'] as const;
    return methods.map((m) => {
      const list = rangeSales.filter((s) => s.payment_method === m);
      return {
        method: m,
        bills: list.length,
        amount: round2(list.reduce((s, x) => s + x.total_amount, 0)),
      };
    });
  }, [rangeSales]);

  // 5. Stock Valuation
  const stockValuation = useMemo(() => {
    let totalPurchaseVal = 0;
    let totalSellingVal = 0;
    const rows = products.map((p) => {
      const costVal = round2(p.purchase_price * p.stock_quantity);
      const sellVal = round2(p.selling_price * p.stock_quantity);
      totalPurchaseVal = round2(totalPurchaseVal + costVal);
      totalSellingVal = round2(totalSellingVal + sellVal);
      return {
        name: p.name,
        sku: p.sku,
        stock: formatQty(p.stock_quantity, p.unit),
        costVal,
        sellVal,
        margin: round2(sellVal - costVal),
      };
    });
    return { rows, totalPurchaseVal, totalSellingVal, potentialMargin: round2(totalSellingVal - totalPurchaseVal) };
  }, [products]);

  const handleExport = (format: 'PDF' | 'EXCEL') => {
    const rangeLabel = `${fromDate} to ${toDate}`;

    if (tab === 'DAILY' || tab === 'WEEKLY' || tab === 'MONTHLY') {
      if (format === 'EXCEL') {
        exportRowsToExcel(
          `${tab}_Sales`,
          groupedSales.map((r) => ({
            Period: r.period,
            Bills: r.bills,
            Revenue: r.revenue,
            GST: r.gst,
            Profit: r.profit,
          })),
          `sales_${tab.toLowerCase()}_${today}`
        );
      } else {
        exportReportToPDF(
          `${tab} Sales Report`,
          rangeLabel,
          ['Period', 'Bills', 'Revenue', 'GST', 'Profit'],
          groupedSales.map((r) => [
            r.period,
            r.bills,
            formatINR(r.revenue, currency),
            formatINR(r.gst, currency),
            formatINR(r.profit, currency),
          ]),
          [`Total Bills: ${rangeSales.length} | Total Revenue: ${formatINR(pnl.grossSales, currency)}`],
          shopName,
          `sales_${tab.toLowerCase()}_${today}`
        );
      }
      return;
    }

    if (tab === 'PNL') {
      const pnlRows = [
        { Metric: 'Gross Sales (incl. GST)', Amount: pnl.grossSales },
        { Metric: 'GST Collected', Amount: pnl.gstCollected },
        { Metric: 'Net Sales Revenue', Amount: pnl.netRevenue },
        { Metric: 'Cost of Goods Sold (COGS)', Amount: pnl.totalCOGS },
        { Metric: 'Gross Profit', Amount: pnl.grossProfit },
        { Metric: 'Operating Expenses', Amount: pnl.operatingExpenses },
        { Metric: 'Net Profit / (Loss)', Amount: pnl.netProfit },
      ];
      if (format === 'EXCEL') {
        exportRowsToExcel('Profit_And_Loss', pnlRows, `pnl_report_${today}`);
      } else {
        exportReportToPDF(
          'Profit & Loss Statement',
          rangeLabel,
          ['Particulars', 'Amount'],
          pnlRows.map((r) => [r.Metric, formatINR(r.Amount, currency)]),
          [`Net Profit: ${formatINR(pnl.netProfit, currency)}`],
          shopName,
          `pnl_report_${today}`
        );
      }
      return;
    }

    if (tab === 'PRODUCT_WISE') {
      if (format === 'EXCEL') {
        exportRowsToExcel(
          'Product_Sales',
          productWise.map((p) => ({
            Product: p.name,
            SKU: p.sku,
            Qty: p.qty,
            Unit: p.unit,
            Revenue: p.revenue,
            Cost: p.cost,
            Profit: p.profit,
          })),
          `product_wise_sales_${today}`
        );
      } else {
        exportReportToPDF(
          'Product-wise Sales Report',
          rangeLabel,
          ['Product', 'SKU', 'Qty Sold', 'Revenue', 'Cost', 'Profit'],
          productWise.map((p) => [
            p.name,
            p.sku,
            formatQty(p.qty, p.unit),
            formatINR(p.revenue, currency),
            formatINR(p.cost, currency),
            formatINR(p.profit, currency),
          ]),
          [],
          shopName,
          `product_wise_sales_${today}`
        );
      }
      return;
    }

    if (tab === 'PAYMENT_METHOD') {
      if (format === 'EXCEL') {
        exportRowsToExcel('Payment_Methods', paymentReport, `payment_report_${today}`);
      } else {
        exportReportToPDF(
          'Payment Method Report',
          rangeLabel,
          ['Method', 'Bills', 'Amount'],
          paymentReport.map((p) => [p.method, p.bills, formatINR(p.amount, currency)]),
          [],
          shopName,
          `payment_report_${today}`
        );
      }
      return;
    }

    if (tab === 'STOCK_VALUATION') {
      if (format === 'EXCEL') {
        exportRowsToExcel(
          'Stock_Valuation',
          stockValuation.rows,
          `stock_valuation_${today}`
        );
      } else {
        exportReportToPDF(
          'Stock Valuation Report',
          `As of ${today}`,
          ['Product', 'SKU', 'Stock', 'Purchase Value', 'Selling Value', 'Potential Margin'],
          stockValuation.rows.map((r) => [
            r.name,
            r.sku,
            r.stock,
            formatINR(r.costVal, currency),
            formatINR(r.sellVal, currency),
            formatINR(r.margin, currency),
          ]),
          [
            `Total Purchase Value: ${formatINR(stockValuation.totalPurchaseVal, currency)} | Selling Value: ${formatINR(stockValuation.totalSellingVal, currency)}`,
          ],
          shopName,
          `stock_valuation_${today}`
        );
      }
      return;
    }

    if (tab === 'PURCHASES') {
      if (format === 'EXCEL') {
        exportRowsToExcel(
          'Purchases',
          rangePurchases.map((p) => ({
            PurchaseNo: p.purchase_number,
            Date: p.created_at.slice(0, 10),
            Supplier: p.supplier_name,
            Status: p.payment_status,
            Total: p.total_amount,
            Paid: p.paid_amount,
          })),
          `purchase_report_${today}`
        );
      } else {
        exportReportToPDF(
          'Purchase Report',
          rangeLabel,
          ['Purchase #', 'Date', 'Supplier', 'Status', 'Total', 'Paid'],
          rangePurchases.map((p) => [
            p.purchase_number,
            p.created_at.slice(0, 10),
            p.supplier_name,
            p.payment_status,
            formatINR(p.total_amount, currency),
            formatINR(p.paid_amount, currency),
          ]),
          [],
          shopName,
          `purchase_report_${today}`
        );
      }
      return;
    }

    if (tab === 'EXPENSES') {
      if (format === 'EXCEL') {
        exportRowsToExcel(
          'Expenses',
          rangeExpenses.map((e) => ({
            Date: e.expense_date,
            Category: e.category,
            Title: e.title,
            Method: e.payment_method,
            Amount: e.amount,
          })),
          `expense_report_${today}`
        );
      } else {
        exportReportToPDF(
          'Expense Report',
          rangeLabel,
          ['Date', 'Category', 'Description', 'Mode', 'Amount'],
          rangeExpenses.map((e) => [
            e.expense_date,
            e.category,
            e.title,
            e.payment_method,
            formatINR(e.amount, currency),
          ]),
          [`Total Expenses: ${formatINR(pnl.operatingExpenses, currency)}`],
          shopName,
          `expense_report_${today}`
        );
      }
    }
  };

  const TABS: { key: ReportTab; label: string }[] = [
    { key: 'DAILY', label: 'Daily Sales' },
    { key: 'WEEKLY', label: 'Weekly Sales' },
    { key: 'MONTHLY', label: 'Monthly Sales' },
    { key: 'PNL', label: 'Profit & Loss' },
    { key: 'PRODUCT_WISE', label: 'Product Sales' },
    { key: 'PAYMENT_METHOD', label: 'Payment Methods' },
    { key: 'STOCK_VALUATION', label: 'Stock Valuation' },
    { key: 'PURCHASES', label: 'Purchases' },
    { key: 'EXPENSES', label: 'Expenses' },
  ];

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-slate-500">From:</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
          />
          <label className="text-xs font-semibold text-slate-500 ml-1">To:</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('EXCEL')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('PDF')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
              tab === t.key
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Loading report data...
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          {(tab === 'DAILY' || tab === 'WEEKLY' || tab === 'MONTHLY') && (
            <div className="space-y-5">
              {groupedSales.length > 0 && (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={groupedSales}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => formatINR(val, currency)} />
                      <Bar dataKey="revenue" name="Revenue" fill="#16A34A" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="profit" name="Profit" fill="#0F172A" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5 text-right">Bills</th>
                      <th className="px-4 py-2.5 text-right">Revenue</th>
                      <th className="px-4 py-2.5 text-right">GST</th>
                      <th className="px-4 py-2.5 text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupedSales.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          No sales in selected date range.
                        </td>
                      </tr>
                    ) : (
                      groupedSales.map((r) => (
                        <tr key={r.period}>
                          <td className="px-4 py-2.5 font-semibold text-slate-800">{r.period}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{r.bills}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold">
                            {formatINR(r.revenue, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-500">
                            {formatINR(r.gst, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">
                            {formatINR(r.profit, currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'PNL' && (
            <div className="max-w-xl space-y-3">
              <h3 className="font-bold text-slate-900">
                Profit &amp; Loss Statement ({fromDate} to {toDate})
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-sm">
                <div className="flex justify-between px-4 py-3">
                  <span>Gross Sales (incl. GST)</span>
                  <span className="font-mono font-semibold">{formatINR(pnl.grossSales, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-3 text-slate-600">
                  <span>Less: GST Collected</span>
                  <span className="font-mono">-{formatINR(pnl.gstCollected, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-3 bg-slate-50 font-semibold">
                  <span>Net Sales Revenue</span>
                  <span className="font-mono">{formatINR(pnl.netRevenue, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-3 text-slate-600">
                  <span>Less: Cost of Goods Sold (COGS)</span>
                  <span className="font-mono">-{formatINR(pnl.totalCOGS, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-3 bg-emerald-50/50 font-bold text-emerald-800">
                  <span>Gross Profit</span>
                  <span className="font-mono">{formatINR(pnl.grossProfit, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-3 text-rose-700">
                  <span>Less: Operating Expenses</span>
                  <span className="font-mono">-{formatINR(pnl.operatingExpenses, currency)}</span>
                </div>
                <div className="flex justify-between px-4 py-4 bg-navy-900 text-white font-bold text-base">
                  <span>Net Profit / (Loss)</span>
                  <span className="font-mono">{formatINR(pnl.netProfit, currency)}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'PRODUCT_WISE' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">SKU</th>
                    <th className="px-4 py-2.5 text-right">Qty Sold</th>
                    <th className="px-4 py-2.5 text-right">Revenue</th>
                    <th className="px-4 py-2.5 text-right">COGS</th>
                    <th className="px-4 py-2.5 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productWise.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No product sales in this period.
                      </td>
                    </tr>
                  ) : (
                    productWise.map((p) => (
                      <tr key={p.sku}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{p.name}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-500">{p.sku}</td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {formatQty(p.qty, p.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold">
                          {formatINR(p.revenue, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-500">
                          {formatINR(p.cost, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">
                          {formatINR(p.profit, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'PAYMENT_METHOD' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentReport.filter((p) => p.amount > 0)}
                      dataKey="amount"
                      nameKey="method"
                      outerRadius={90}
                      label
                    >
                      {paymentReport.map((entry, index) => (
                        <Cell
                          key={entry.method}
                          fill={PIE_COLORS[index % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatINR(val, currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5">
                {paymentReport.map((p) => (
                  <div
                    key={p.method}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">{p.method}</div>
                      <div className="text-xs text-slate-500">{p.bills} bills</div>
                    </div>
                    <div className="font-mono font-bold text-slate-900">
                      {formatINR(p.amount, currency)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'STOCK_VALUATION' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">Total Cost Valuation</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">
                    {formatINR(stockValuation.totalPurchaseVal, currency)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-xs text-emerald-700">Potential Retail Value</div>
                  <div className="text-lg font-extrabold font-mono text-emerald-800">
                    {formatINR(stockValuation.totalSellingVal, currency)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-xs text-sky-700">Expected Profit in Stock</div>
                  <div className="text-lg font-extrabold font-mono text-sky-800">
                    {formatINR(stockValuation.potentialMargin, currency)}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">Stock</th>
                      <th className="px-4 py-2.5 text-right">Purchase Value</th>
                      <th className="px-4 py-2.5 text-right">Selling Value</th>
                      <th className="px-4 py-2.5 text-right">Potential Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stockValuation.rows.map((r) => (
                      <tr key={r.sku}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{r.name}</td>
                        <td className="px-4 py-2.5 font-mono">{r.stock}</td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {formatINR(r.costVal, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold">
                          {formatINR(r.sellVal, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-emerald-700">
                          {formatINR(r.margin, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'PURCHASES' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Purchase #</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rangePurchases.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No purchases in this date range.
                      </td>
                    </tr>
                  ) : (
                    rangePurchases.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold">{p.purchase_number}</td>
                        <td className="px-4 py-2.5">{p.created_at.slice(0, 10)}</td>
                        <td className="px-4 py-2.5">{p.supplier_name}</td>
                        <td className="px-4 py-2.5 font-semibold">{p.payment_status}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold">
                          {formatINR(p.total_amount, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {formatINR(p.paid_amount, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'EXPENSES' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Title</th>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rangeExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No expenses in this date range.
                      </td>
                    </tr>
                  ) : (
                    rangeExpenses.map((e) => (
                      <tr key={e.id}>
                        <td className="px-4 py-2.5 font-mono">{e.expense_date}</td>
                        <td className="px-4 py-2.5">{e.category}</td>
                        <td className="px-4 py-2.5 font-semibold">{e.title}</td>
                        <td className="px-4 py-2.5">{e.payment_method}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700">
                          {formatINR(e.amount, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
