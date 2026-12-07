import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ShopSettings, UserProfile } from '../types';
import {
  getCurrentSessionUser,
  getShopSettings,
  signInStaff,
  signOutStaff,
} from '../lib/database';

interface AuthContextValue {
  user: UserProfile | null;
  settings: ShopSettings | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    const s = await getShopSettings();
    setSettings(s);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [sessionUser, shopSettings] = await Promise.all([
          getCurrentSessionUser(),
          getShopSettings(),
        ]);
        if (mounted) {
          setUser(sessionUser);
          setSettings(shopSettings);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    const profile = await signInStaff(email, password);
    setUser(profile);
    await refreshSettings();
  };

  const logout = async () => {
    await signOutStaff();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        loading,
        login,
        logout,
        refreshSettings,
        isAdmin: user?.role === 'ADMIN',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
