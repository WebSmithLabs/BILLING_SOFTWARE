import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { Layout, PageKey } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { DashboardPage } from './pages/DashboardPage';
import { POSPage } from './pages/POSPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { ProductsPage } from './pages/ProductsPage';
import { InventoryPage } from './pages/InventoryPage';
import { CustomersPage } from './pages/CustomersPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';

const ADMIN_ONLY_PAGES: PageKey[] = [
  'dashboard',
  'inventory',
  'suppliers',
  'expenses',
  'reports',
  'users',
  'settings',
];

function AppShell() {
  const { user, loading, isAdmin } = useAuth();
  const [activePage, setActivePage] = useState<PageKey>('dashboard');

  // Default Cashiers directly to POS Billing and block admin routes
  useEffect(() => {
    if (!user) return;
    if (!isAdmin && ADMIN_ONLY_PAGES.includes(activePage)) {
      setActivePage('pos');
    }
  }, [user, isAdmin, activePage]);

  useEffect(() => {
    if (user) {
      setActivePage(user.role === 'ADMIN' ? 'dashboard' : 'pos');
    }
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
        <div className="text-center space-y-2">
          <div className="w-9 h-9 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-300">Loading KiranaPro POS...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const navigate = (page: PageKey) => {
    if (!isAdmin && ADMIN_ONLY_PAGES.includes(page)) return;
    setActivePage(page);
  };

  return (
    <Layout activePage={activePage} onNavigate={navigate}>
      {activePage === 'dashboard' && isAdmin && <DashboardPage onNavigate={navigate} />}
      {activePage === 'pos' && <POSPage />}
      {activePage === 'transactions' && <TransactionsPage />}
      {activePage === 'products' && <ProductsPage />}
      {activePage === 'inventory' && isAdmin && <InventoryPage />}
      {activePage === 'customers' && <CustomersPage />}
      {activePage === 'suppliers' && isAdmin && <SuppliersPage />}
      {activePage === 'expenses' && isAdmin && <ExpensesPage />}
      {activePage === 'reports' && isAdmin && <ReportsPage />}
      {activePage === 'users' && isAdmin && <UsersPage />}
      {activePage === 'settings' && isAdmin && <SettingsPage />}
    </Layout>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
