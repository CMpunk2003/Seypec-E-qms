'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useApp } from './Providers';

const TABS = [
  { href: '/sample', label: 'Sample' },
  { href: '/tanks', label: 'Tanks' },
  { href: '/dips', label: 'Dips' },
  { href: '/records', label: 'Records' },
];

export function Shell({ children }: { children: ReactNode }) {
  const { session, profile, pending, signOut } = useApp();
  const path = usePathname();
  if (!session) return <div className="boot">Loading…</div>;
  return (
    <>
      <header>
        <div className="logo">S</div>
        <div><b>SEYPEC QC</b><small>Depot field sampling</small></div>
        <div className="who">
          {pending > 0 && <span className="chip c-amb" title="Saved on this device, will send when online">{pending} waiting</span>}
          <small>{profile?.full_name ?? session.user.email}</small>
          <button className="mini sec" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main>{children}</main>
      <nav role="tablist">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} role="tab" aria-selected={path === t.href}>{t.label}</Link>
        ))}
      </nav>
    </>
  );
}
