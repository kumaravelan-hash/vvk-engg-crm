import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  Lock,
  Mail,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  CreditCard,
  UsersRound,
} from 'lucide-react';

export default function Login() {
  const [, setLocation] = useLocation();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const data = await apiRequest<{ success: boolean; token: string; user: any; message?: string }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        }
      );

      if (data.success && data.token) {
        login(data.token, data.user);
        setLocation('/payments');
      } else {
        setError(data.message || 'Login failed');
      }
    } catch (err: any) {
      setError(err.message || 'Network error or invalid credentials');
    } finally {
      setIsLoading(false);
    }
  };

  const fillAdmin = () => {
    setIdentifier('admin@vvkengg.com');
    setPassword('admin123');
  };

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#061526] font-sans text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-vvk-600/20 blur-3xl" />
        <div className="absolute -bottom-56 right-0 h-[38rem] w-[38rem] rounded-full bg-blue-400/10 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:48px_48px] opacity-30" />
      </div>

      <div className="relative mx-auto grid min-h-screen w-full max-w-[1440px] grid-cols-1 lg:grid-cols-[1.08fr_0.92fr]">
        <section className="flex flex-col justify-between gap-6 px-5 py-5 sm:gap-10 sm:px-10 sm:py-9 lg:px-14 xl:px-20">
          <div className="flex items-center gap-3">
            <img
              src="/Polished%20VVK%20Industries%20Logo.png"
              alt="VVK Engineering"
              className="h-12 w-12 rounded-2xl border border-white/15 object-cover shadow-lg shadow-black/20 sm:h-14 sm:w-14"
            />
            <div>
              <p className="font-display text-sm font-bold tracking-wide text-white">VVK Engineering</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
                Finance workspace
              </p>
            </div>
          </div>

          <div className="max-w-2xl py-0 lg:py-12">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-100 sm:mb-6">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.8)]" />
              Payments · Budgets · People
            </div>
            <h1 className="font-display max-w-xl text-3xl font-bold leading-[1.12] tracking-tight text-white sm:text-5xl xl:text-6xl">
              Keep every
              <span className="block bg-gradient-to-r from-blue-200 via-white to-amber-200 bg-clip-text text-transparent">
                decision in view.
              </span>
            </h1>
            <p className="mt-4 max-w-lg text-xs leading-6 text-slate-300 sm:mt-6 sm:text-base sm:leading-7">
              A clearer way to manage invoices, budgets, and your team—all in one secure workspace.
            </p>

            <div className="mt-9 hidden max-w-xl grid-cols-1 gap-3 sm:grid sm:grid-cols-2">
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-400/10 text-blue-200">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Payment visibility</p>
                  <p className="mt-1 text-[11px] text-slate-400">Track invoices and balances</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-300/10 text-amber-200">
                  <UsersRound className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Confident collaboration</p>
                  <p className="mt-1 text-[11px] text-slate-400">The right access for every role</p>
                </div>
              </div>
            </div>
          </div>

          <p className="hidden text-[11px] font-medium text-slate-500 lg:block">
            VVK ENGINEERING <span className="mx-2 text-slate-700">/</span> INTERNAL WORKSPACE
          </p>
        </section>

        <section className="flex items-center justify-center border-white/10 px-4 pb-8 sm:px-10 lg:border-l lg:px-12 lg:py-10">
          <div className="w-full max-w-[440px] rounded-[28px] border border-white/70 bg-white p-5 text-slate-800 shadow-[0_32px_100px_rgba(0,0,0,0.35)] sm:p-9">
            <div className="mb-6 flex items-start justify-between gap-4 sm:mb-8">
              <div>
                <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-vvk-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-vvk-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Secure sign in
                </div>
                <h2 className="font-cta text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  Welcome back
                </h2>
                <p className="mt-2 text-sm text-slate-500">Sign in to your VVK Engineering workspace.</p>
              </div>
              <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-50 text-vvk-700 ring-1 ring-slate-100">
                <Lock className="h-5 w-5" />
              </span>
            </div>

            {error && (
              <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
              <div>
                <label htmlFor="login-identifier" className="mb-2 block text-xs font-bold text-slate-700">
                  Email or username
                </label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter your email or username"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3.5 pl-11 pr-4 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-vvk-500 focus:bg-white focus:ring-4 focus:ring-vvk-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="mb-2 block text-xs font-bold text-slate-700">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3.5 pl-11 pr-4 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-vvk-500 focus:bg-white focus:ring-4 focus:ring-vvk-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-vvk-700 to-vvk-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-vvk-800/25 transition hover:-translate-y-0.5 hover:from-vvk-800 hover:to-vvk-700 hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-vvk-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{isLoading ? 'Authenticating...' : 'Sign in to VVK Engineering'}</span>
                {!isLoading && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
              </button>
            </form>

            <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 text-xs sm:mt-7 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-slate-500">Need a demo account?</span>
              <button
                type="button"
                onClick={fillAdmin}
                className="self-start rounded-lg bg-vvk-50 px-3 py-2 font-bold text-vvk-700 transition hover:bg-vvk-100 sm:self-auto"
              >
                Fill admin details
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
