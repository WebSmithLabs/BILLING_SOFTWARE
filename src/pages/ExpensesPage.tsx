import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Edit3, Plus, ReceiptIndianRupee, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR, round2, todayISO } from '../lib/calculations';
import { deleteExpense, listExpenses, saveExpense } from '../lib/database';
import { Expense, ExpenseCategory } from '../types';

const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  SHOP_RENT: 'Shop Rent',
  ELECTRICITY: 'Electricity Bills',
  SALARIES: 'Employee Salaries',
  TRANSPORT: 'Transport Expenses',
  OTHER: 'Other Expenses',
};

export function ExpensesPage() {
  const { user, settings } = useAuth();
  const { showToast } = useToast();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    id: '',
    expense_date: todayISO(),
    category: 'SHOP_RENT' as ExpenseCategory,
    title: '',
    amount: '',
    payment_method: 'CASH' as Expense['payment_method'],
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const data = await listExpenses();
      setExpenses(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load expenses', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const stats = useMemo(() => {
    const dailyTotal = round2(
      expenses.filter((e) => e.expense_date === today).reduce((s, e) => s + e.amount, 0)
    );
    const monthlyTotal = round2(
      expenses
        .filter((e) => e.expense_date.startsWith(currentMonth))
        .reduce((s, e) => s + e.amount, 0)
    );

    const byCategory = (Object.keys(EXPENSE_LABELS) as ExpenseCategory[]).map((cat) => ({
      category: cat,
      label: EXPENSE_LABELS[cat],
      monthTotal: round2(
        expenses
          .filter((e) => e.expense_date.startsWith(currentMonth) && e.category === cat)
          .reduce((s, e) => s + e.amount, 0)
      ),
    }));

    return { dailyTotal, monthlyTotal, byCategory };
  }, [expenses, today, currentMonth]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'ALL') return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveExpense({
        id: form.id || undefined,
        expense_date: form.expense_date,
        category: form.category,
        title: form.title,
        amount: parseFloat(form.amount) || 0,
        payment_method: form.payment_method,
        notes: form.notes,
        created_by: user?.id || null,
      });
      showToast(form.id ? 'Expense updated!' : 'Expense recorded!');
      setShowModal(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!window.confirm(`Delete expense "${exp.title}"?`)) return;
    try {
      await deleteExpense(exp.id);
      showToast('Expense deleted.');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const currency = settings?.currency_symbol || '₹';

  return (
    <div className="space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Today&apos;s Expenses</span>
            <CalendarDays className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 font-mono">
            {formatINR(stats.dailyTotal, currency)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>This Month&apos;s Expenses</span>
            <ReceiptIndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 font-mono">
            {formatINR(stats.monthlyTotal, currency)}
          </div>
        </div>
        <div className="sm:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 mb-2">
            Monthly Category Breakdown
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {stats.byCategory.map((c) => (
              <div key={c.category} className="bg-slate-50 rounded-xl px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500 truncate">{c.label}</div>
                <div className="font-mono font-bold text-slate-800">
                  {formatINR(c.monthTotal, currency)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filter & Add */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none"
        >
          <option value="ALL">All Expense Categories</option>
          {(Object.keys(EXPENSE_LABELS) as ExpenseCategory[]).map((k) => (
            <option key={k} value={k}>
              {EXPENSE_LABELS[k]}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setForm({
              id: '',
              expense_date: todayISO(),
              category: 'SHOP_RENT',
              title: '',
              amount: '',
              payment_method: 'CASH',
              notes: '',
            });
            setShowModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading expenses...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No expenses recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {exp.expense_date}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {EXPENSE_LABELS[exp.category]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-900">{exp.title}</div>
                      {exp.notes && <div className="text-[11px] text-slate-400">{exp.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{exp.payment_method}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-rose-700 text-xs">
                      {formatINR(exp.amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              id: exp.id,
                              expense_date: exp.expense_date,
                              category: exp.category,
                              title: exp.title,
                              amount: String(exp.amount),
                              payment_method: exp.payment_method,
                              notes: exp.notes || '',
                            });
                            setShowModal(true);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Expense Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900">
                {form.id ? 'Edit Expense' : 'Record Shop Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.expense_date}
                    onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as ExpenseCategory })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {(Object.keys(EXPENSE_LABELS) as ExpenseCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {EXPENSE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Title / Description *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Monthly shop rent for December"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={form.payment_method}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        payment_method: e.target.value as Expense['payment_method'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                >
                  {saving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
