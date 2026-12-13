'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { sb } from '@/lib/supabase';
import { flushQueue, pendingCount } from '@/lib/queue';

type Profile = { full_name: string | null; role: 'operator' | 'qa_officer' | 'manager' };
type Ctx = { session: Session | null; profile: Profile | null; pending: number; refreshPending: () => void; toast: (m: string) => void; signOut: () => Promise<void> };
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error('useApp outside provider'); return c; };

export function Providers({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(0);
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const router = useRouter(), path = usePathname();

  const toast = useCallback((m: string) => {
    setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(''), 4000);
  }, []);
  const refreshPending = useCallback(() => setPending(pendingCount()), []);

  useEffect(() => {
    const s = sb();
    s.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = s.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    sb().from('profiles').select('full_name,role').eq('id', session.user.id).single()
      .then(({ data }) => data && setProfile(data as Profile));
  }, [session]);

  useEffect(() => {
    if (ready && !session && path !== '/login') router.replace('/login');
    if (ready && session && path === '/login') router.replace('/sample');
  }, [ready, session, path, router]);

  // send samples saved while offline
  useEffect(() => {
    if (!session) return;
    refreshPending();
    const run = async () => {
      if (!pendingCount()) return;
      const r = await flushQueue(); refreshPending();
      if (r.sent) toast(`${r.sent} offline sample${r.sent > 1 ? 's' : ''} sent`);
      if (r.failed.length) toast(`Could not send: ${r.failed[0]}`);
    };
    run(); window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, [session, refreshPending, toast]);

  useEffect(() => { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); }, []);

  const value = useMemo<Ctx>(() => ({
    session, profile, pending, refreshPending, toast,
    signOut: async () => { await sb().auth.signOut(); },
  }), [session, profile, pending, refreshPending, toast]);

  if (!ready) return <div className="boot">Loading…</div>;
  return (
    <AppCtx.Provider value={value}>
      {children}
      {msg && <div id="toast" role="status">{msg}</div>}
    </AppCtx.Provider>
  );
}
