import React, { useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  Users,
  Truck,
  ReceiptIndianRupee,
  BarChart3,
  UserCog,
  Settings,
  LogOut,
  Menu,
  X,
  ShoppingBasket,
  History,
  Database,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';

export type PageKey =
  | 'dashboard'
  | 'pos'
  | 'transactions'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'expenses'
  | 'reports'
  | 'users'
  | 'settings';

interface NavItem {
  key: PageKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, adminOnly: true },
  { key: 'pos', label: 'POS Billing', icon: ShoppingCart },
  { key: 'transactions', label: 'Bill History', icon: History },
  { key: 'products', label: 'Products', icon: Package },
  { key: 'inventory', label: 'Inventory & Stock', icon: Boxes, adminOnly: true },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'suppliers', label: 'Suppliers', icon: Truck, adminOnly: true },
  { key: 'expenses', label: 'Expenses', icon: ReceiptIndianRupee, adminOnly: true },
  { key: 'reports', label: 'Reports & Export', icon: BarChart3, adminOnly: true },
  { key: 'users', label: 'Staff & Roles', icon: UserCog, adminOnly: true },
  { key: 'settings', label: 'Settings', icon: Settings, adminOnly: true },
];

interface LayoutProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  children: React.ReactNode;
}

export function Layout({ activePage, onNavigate, children }: LayoutProps) {
  const { user, settings, logout, isAdmin } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const handleNav = (key: PageKey) => {
    onNavigate(key);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-navy-900 text-slate-200 select-none">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {settings?.shop_logo ? (
            <img
              src={settings.shop_logo}
              alt="Logo"
              className="w-10 h-10 rounded-xl object-cover bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/30">
              <ShoppingBasket className="w-5 h-5 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-bold text-white text-sm truncate">
              {settings?.shop_name || 'KiranaPro POS'}
            </div>
            <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
              {isSupabaseConfigured ? 'Supabase Live' : 'Local Store DB'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNav(item.key)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-slate-300 hover:bg-navy-800 hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="flex items-center gap-3 px-2">
          <div className="w-9 h-9 rounded-full bg-navy-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-emerald-400 shrink-0">
            {user?.full_name?.slice(0, 2).toUpperCase() || 'ST'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">{user?.full_name}</div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                  isAdmin
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {user?.role}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-navy-800 hover:bg-rose-600/20 hover:text-rose-300 text-slate-300 text-xs font-medium transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  const currentNav = NAV_ITEMS.find((n) => n.key === activePage);

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base lg:text-lg font-bold text-slate-900">
              {currentNav?.label || 'KiranaPro'}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {!isSupabaseConfigured && isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('settings')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium hover:bg-amber-100 transition"
              >
                <Database className="w-3.5 h-3.5" />
                Local Mode • Connect Supabase
              </button>
            )}
            {activePage !== 'pos' && (
              <button
                type="button"
                onClick={() => handleNav('pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Open POS
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
