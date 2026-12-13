'use client';
import { useState } from 'react';
import { sb } from '@/lib/supabase';

export default function Login() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: pw });
    if (error) setErr(error.message);
    setBusy(false);
  }
  return (
    <>
      <header><div className="logo">S</div><div><b>SEYPEC QC</b><small>Sign in</small></div></header>
      <main>
        <form className="card" onSubmit={submit}>
          <h2>Sign in</h2>
          <label htmlFor="em">Email</label>
          <input id="em" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          {err && <div className="big rev" role="alert"><span>{err}</span></div>}
          <button className="go" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </main>
    </>
  );
}
