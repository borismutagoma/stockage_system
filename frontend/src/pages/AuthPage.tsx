import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Moon, Sparkles, Sun } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { DemoAccountHint } from '../types';
import { assetUrl } from '../utils/env';

export function AuthPage() {
  const { login, register } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  // Default to Login
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountHint[]>([]);

  useEffect(() => {
    api
      .authConfig()
      .then((cfg) => {
        if (cfg.demoMode && cfg.demoAccounts?.length) {
          setDemoAccounts(cfg.demoAccounts);
        }
      })
      .catch(() => {
        // Ignore if backend is starting up
      });
  }, []);

  const handleDemoLogin = async (account: DemoAccountHint) => {
    setMode('login');
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
    setSubmitting(true);
    try {
      await login(account.email, account.password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
        await register(email, fullName, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-between bg-[#f6f6f7] dark:bg-slate-950 px-4 py-8 transition-colors">
      {/* Top spacer to keep card vertically centered */}
      <div className="h-8" />

      {/* Centered Minimalist Card */}
      <div className="w-full max-w-[440px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-xs px-8 py-9 transition-colors">
        {/* Brand Logo Header */}
        <div className="flex items-center gap-2.5 mb-7">
          <img
            src={assetUrl('logo.png')}
            alt="My Space Logo"
            className="w-9 h-9 object-contain select-none"
          />
          <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Space
          </span>
        </div>

        {/* Heading & Switch Prompt */}
        <div className="mb-6">
          <h1 className="text-[19px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            {mode === 'login' ? 'Sign in to My Space' : "Let's get you set up"}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'login' ? (
              <>
                New to My Space?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-blue-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                >
                  Sign up
                </button>
                .
              </>
            ) : (
              <>
                Already have an account on My Space? You can{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-blue-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                >
                  sign in
                </button>
                .
              </>
            )}
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  First name
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  className="w-full px-3 py-2 rounded-md border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#6172d4]/25 focus:border-[#6172d4] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Last name
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                  className="w-full px-3 py-2 rounded-md border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#6172d4]/25 focus:border-[#6172d4] transition"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 rounded-md border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#6172d4]/25 focus:border-[#6172d4] transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 pr-10 py-2 rounded-md border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#6172d4]/25 focus:border-[#6172d4] transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 mt-1 rounded-md bg-[#6172d4] hover:bg-[#5263c7] active:bg-[#4958b8] text-white text-sm font-medium disabled:opacity-50 transition cursor-pointer"
          >
            <span>
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Signing up...'
                : mode === 'login'
                ? 'Sign in'
                : 'Sign up'}
            </span>
            <ArrowRight size={15} />
          </button>
        </form>

        {/* Optional Demo Quick Sign-in (visible only when app.demo.enabled=true) */}
        {mode === 'login' && demoAccounts.length > 0 && (
          <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              <Sparkles size={12} className="text-[#6172d4]" />
              <span>Demo Mode — One-click sign in</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(acc)}
                  className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer truncate disabled:opacity-50"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Subtle Footer */}
        <p className="mt-6 text-center text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
          By using My Space, your files stay isolated in your private cloud storage vault.
        </p>
      </div>

      {/* Bottom Theme Toggle */}
      <div className="pt-6">
        <button
          type="button"
          onClick={toggleTheme}
          title={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 shadow-xs transition cursor-pointer"
        >
          {resolvedTheme === 'dark' ? (
            <>
              <Sun size={14} className="text-amber-400" />
              <span>Light mode</span>
            </>
          ) : (
            <>
              <Moon size={14} className="text-indigo-500" />
              <span>Dark mode</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
