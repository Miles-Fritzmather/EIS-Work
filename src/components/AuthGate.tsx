import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import LoginPage from './LoginPage';

const LazyApp = lazy(() => import('../App'));

type GateState = 'loading' | 'anon' | 'authed' | 'misconfigured';

/**
 * Before sign-in, only the login screen is mounted. The main app chunk loads after auth * (lazy import). Session uses an HttpOnly cookie — it does not appear in `document.cookie`.
 *
 * Note: shipped JavaScript can still be inspected in DevTools; this gate keeps the UI and
 * lazy-loaded code off pre-auth sessions and avoids exposing secrets in the client bundle.
 */
export default function AuthGate() {
  const [state, setState] = useState<GateState>('loading');
  const [configError, setConfigError] = useState<string | null>(null);

  const runCheck = useCallback(async () => {
    try {
      const r = await fetch('/api/auth/check', { credentials: 'include' });
      if (r.status === 503) {
        let msg = 'Server is not configured for login.';
        try {
          const j = (await r.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          /* ignore */
        }
        setConfigError(msg);
        setState('misconfigured');
        return;
      }
      setState(r.ok ? 'authed' : 'anon');
    } catch {
      setState('anon');
    }
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-9 h-9 border-2 border-slate-700 border-t-slate-200 rounded-full animate-spin" />
      </div>
    );
  }

  if (state === 'misconfigured') {
    return <LoginPage onAuthed={() => {}} configError={configError} />;
  }

  if (state === 'anon') {
    return (
      <LoginPage
        onAuthed={() => setState('authed')}
        configError={null}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center">
          <div className="w-9 h-9 border-2 border-slate-700 border-t-slate-200 rounded-full animate-spin" />
        </div>
      }
    >
      <LazyApp />
    </Suspense>
  );
}
