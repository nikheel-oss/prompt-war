import React, { useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { OwnerProfile } from '../../types.ts';

interface OwnerLoginProps {
  needsFirstRunSetup: boolean;
  connectionError?: string;
  onRetryConnection?: () => void;
  onSuccess: (owner: OwnerProfile) => void;
  onBackToStore: () => void;
}

export const OwnerLogin: React.FC<OwnerLoginProps> = ({
  needsFirstRunSetup,
  connectionError,
  onRetryConnection,
  onSuccess,
  onBackToStore,
}) => {
  const [name, setName] = useState('NAS Store Owner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (needsFirstRunSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = needsFirstRunSetup ? '/api/owner/auth/setup' : '/api/owner/auth/login';
      const body = needsFirstRunSetup ? { name, email, password } : { email, password };
      const res = await apiFetch<{ owner: OwnerProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onSuccess(res.owner);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7F2] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#DCE4D7] rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-[#1B4D2E] text-white px-6 py-6">
          <button
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs text-[#CBE4CA] hover:text-white mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to NAS Storefront
          </button>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#68A800] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold leading-tight">
                {needsFirstRunSetup ? 'Set Up Store Owner Account' : 'NAS Owner Sign In'}
              </h1>
              <p className="text-xs text-[#C6DEC5] mt-0.5">
                MarketMate AI · Private Management Portal
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-start gap-2.5 bg-[#F4F8F0] border border-[#DDE9D5] rounded-xl p-3 text-xs text-[#425545]">
            <ShieldCheck className="w-4 h-4 text-[#286B2B] shrink-0 mt-0.5" />
            <span>
              {needsFirstRunSetup
                ? 'No environment-configured owner credentials were detected. Claim your one-time owner email and password below to secure the dashboard.'
                : 'Sign in with your configured store owner email and password. Customers never have login access.'}
            </span>
          </div>

          {connectionError && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2">
              <span>Backend API unreachable: {connectionError}</span>
              {onRetryConnection && (
                <button
                  type="button"
                  onClick={onRetryConnection}
                  className="font-bold underline shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-3.5 py-2.5 rounded-lg">
              {error}
            </div>
          )}

          {needsFirstRunSetup && (
            <div>
              <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                Owner Display Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DDD0] rounded-xl focus:outline-none focus:border-[#68A800]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
              Owner Email Address
            </label>
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@nasgrocery.in"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DDD0] rounded-xl focus:outline-none focus:border-[#68A800]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={needsFirstRunSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DDD0] rounded-xl focus:outline-none focus:border-[#68A800]"
            />
          </div>

          {needsFirstRunSetup && (
            <div>
              <label className="block text-xs font-semibold text-[#3B4C3E] mb-1.5">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DDD0] rounded-xl focus:outline-none focus:border-[#68A800]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl bg-[#1B4D2E] hover:bg-[#143A23] text-white text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? 'Verifying...'
              : needsFirstRunSetup
                ? 'Initialize Owner Account'
                : 'Sign In to Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
};
