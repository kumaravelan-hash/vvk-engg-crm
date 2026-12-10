import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  Users,
  UserPlus,
  CreditCard,
  PieChart,
  LogOut,
  Menu,
  X,
  ChevronRight,
  SunMedium,
  CheckCircle2,
  Moon,
  Building2,
  Clock,
  AlertTriangle,
} from 'lucide-react';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [location] = useLocation();
  const { user, logout, hasPermission } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('vvk_engg_theme') === 'dark' || localStorage.getItem('vvk_engg_theme') === 'dark-blue' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('vvk_engg_theme', theme);
  }, [theme]);

  const navigation = [
    { name: 'Payment Entry', href: '/payments', icon: CreditCard, permission: 'payments.view' },
    { name: 'Pending Payments', href: '/pending-payments', icon: Clock, permission: 'payments.view' },
    { name: 'Overdue Payments', href: '/overdue-payments', icon: AlertTriangle, permission: 'payments.view' },
    { name: 'Vendor Management', href: '/vendors', icon: Building2, permission: 'payments.view' },
    { name: 'Budget Planning', href: '/budget', icon: PieChart, permission: 'budget.view' },
    { name: 'Users', href: '/users', icon: Users, permission: 'users.view' },
    { name: 'Add Users', href: '/add-user', icon: UserPlus, permission: 'users.create' },
    { name: 'Role Management', href: '/roles', icon: ShieldCheck, permission: 'roles.view' },
  ].filter((item) => hasPermission(item.permission));

  return (
    <div className="min-h-screen app-shell font-sans text-slate-800">
      <aside className={`app-sidebar fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r p-4 shadow-sm ${desktopSidebarOpen ? 'lg:flex' : 'lg:hidden'}`}>
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-vvk-950 shadow-md shadow-vvk-700/20">
            <img
              src="/Polished%20VVK%20Industries%20Logo.png"
              alt="VVK Engineering logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold tracking-tight text-vvk-900">VVK Engineering</div>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Main Menus
          </div>
          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = location === item.href;
              return (
                <Link key={item.name} href={item.href}>
                  <span
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                      active
                        ? 'bg-vvk-700 text-white shadow-md shadow-vvk-800/20'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`h-4 w-4 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                      {item.name}
                    </span>
                    {active && <ChevronRight className="h-4 w-4 opacity-75" />}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="app-status mt-auto space-y-1 rounded-xl border p-3 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            VVK Engineering CRM
          </div>
          <div className="text-[11px] text-slate-500">Independent Docker MySQL database connected.</div>
        </div>
      </aside>

      <div className={`flex min-h-screen min-w-0 flex-col transition-[margin] duration-300 ${desktopSidebarOpen ? 'lg:ml-64' : 'lg:ml-0'}`}>
        <header className="app-header sticky top-0 z-30 border-b shadow-sm">
          <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((open) => !open)}
              aria-label={desktopSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
              title={desktopSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
              className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:inline-flex"
            >
              <Menu className="h-5 w-5" />
            </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
              >
                {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
              <div className="flex min-w-0 items-center gap-2 lg:hidden">
                <img
                  src="/Polished%20VVK%20Industries%20Logo.png"
                  alt="VVK Engineering logo"
                  className="h-9 w-9 shrink-0 rounded-lg object-contain"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-extrabold text-vvk-900">VVK Engineering</div>
                </div>
              </div>
              <div className="hidden text-sm font-semibold text-slate-600 lg:block">VVK Engineering Workspace</div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-4">
              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                className="theme-toggle"
                title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <SunMedium className="h-4 w-4" />}
              </button>
              {user && (
                <div className="flex items-center gap-1 sm:gap-3">
                  <div className="hidden text-right sm:block">
                    <div className="text-xs font-bold text-slate-800">{user.name}</div>
                    <div className="inline-block rounded-full border border-vvk-200 bg-vvk-50 px-2 py-0.5 text-[11px] font-medium text-vvk-700">
                      {user.roleName} • {user.department}
                    </div>
                  </div>
                  <button
                    onClick={logout}
                    title="Sign out"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 p-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 sm:px-3 sm:py-1.5"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex bg-black/50 lg:hidden" onClick={() => setMobileMenuOpen(false)}>
            <div className="app-sidebar h-full w-72 space-y-4 p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="font-extrabold text-vvk-900">VVK Engineering Menus</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded p-1 text-slate-500"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navigation.map((item) => {
                  const Icon = item.icon;
                  const active = location === item.href;
                  return (
                    <Link key={item.name} href={item.href}>
                      <span
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition-all ${
                          active ? 'bg-vvk-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                        {item.name}
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        <div className="flex-1 px-3 py-5 sm:px-5 lg:px-6">
          <main className="min-w-0">{children}</main>
        </div>

        <footer className="app-footer mt-auto border-t py-4 text-center text-xs text-slate-500">
          <div className="mx-auto max-w-7xl px-4">
            © 2026 VVK Engineering • Payments &amp; Finance Management Portal
          </div>
        </footer>
      </div>
    </div>
  );
};
