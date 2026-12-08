import { useEffect, useState } from 'react';
import { OwnerDashboard } from './components/owner/OwnerDashboard.tsx';
import { OwnerLogin } from './components/owner/OwnerLogin.tsx';
import { StorefrontApp } from './components/storefront/StorefrontApp.tsx';
import { apiFetch } from './lib/api.ts';
import { OwnerProfile } from './types.ts';

export default function App() {
  const [view, setView] = useState<'store' | 'owner'>(() =>
    window.location.hash === '#owner' ? 'owner' : 'store',
  );
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(false);

  async function checkOwnerAuth() {
    setCheckingAuth(true);
    try {
      const res = await apiFetch<{
        authenticated: boolean;
        needsFirstRunSetup: boolean;
        owner: OwnerProfile | null;
      }>('/api/owner/auth/status');
      setOwner(res.authenticated ? res.owner : null);
      setNeedsFirstRunSetup(res.needsFirstRunSetup);
    } catch {
      setOwner(null);
    } finally {
      setCheckingAuth(false);
    }
  }

  useEffect(() => {
    if (view === 'owner') {
      checkOwnerAuth();
    }
  }, [view]);

  function openOwnerPortal() {
    window.location.hash = 'owner';
    setView('owner');
  }

  function backToStorefront() {
    window.location.hash = '';
    setView('store');
  }

  async function handleOwnerLogout() {
    try {
      await apiFetch('/api/owner/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setOwner(null);
    backToStorefront();
  }

  if (view === 'owner') {
    if (checkingAuth) {
      return (
        <div className="min-h-screen bg-[#F4F7F2] flex items-center justify-center text-sm font-medium text-[#3B4C3E]">
          Verifying owner session...
        </div>
      );
    }

    if (!owner) {
      return (
        <OwnerLogin
          needsFirstRunSetup={needsFirstRunSetup}
          onSuccess={(authedOwner) => {
            setOwner(authedOwner);
            setNeedsFirstRunSetup(false);
          }}
          onBackToStore={backToStorefront}
        />
      );
    }

    return (
      <OwnerDashboard
        owner={owner}
        onViewStorefront={backToStorefront}
        onLogout={handleOwnerLogout}
      />
    );
  }

  return <StorefrontApp onOpenOwnerPortal={openOwnerPortal} />;
}
