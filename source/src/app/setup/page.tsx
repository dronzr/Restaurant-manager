'use client';
import { useState } from 'react';
import { api } from '@/components/client';

export default function Setup() {
  const [f, setF] = useState({ token: new URLSearchParams(location.search).get('token') || '', name: '', slug: '', managerName: '', pin: '', pin2: '', tables: '6', sampleMenu: true });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k: string, v: string | boolean) => setF({ ...f, [k]: v });
  const submit = async () => {
    setErr('');
    if (f.pin !== f.pin2) return setErr("The two PINs don't match.");
    setBusy(true);
    try {
      const r = await api<{ slug: string }>('/api/setup', { token: f.token, name: f.name.trim(), slug: f.slug.trim().toLowerCase(), managerName: f.managerName.trim(), pin: f.pin, tables: Number(f.tables) || 1, sampleMenu: f.sampleMenu });
      location.href = `?r=${r.slug}&v=owner`;
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not create the restaurant.'); } finally { setBusy(false); }
  };
  const input = (k: keyof typeof f, label: string, props: Record<string, unknown> = {}) => (
    <label className="col" style={{ gap: 6 }}><span className="dlbl">{label}</span><input className="dfield" value={String(f[k])} onChange={e => set(k, e.target.value)} {...props} /></label>
  );
  return (
    <div className="login"><div className="lbox" style={{ maxWidth: 440 }}>
      <h1 style={{ fontSize: 22 }}>Set up a restaurant</h1>
      <span className="dm">Creates the restaurant, its manager account and its tables. You need the setup token from the server&apos;s settings.</span>
      {input('token', 'Setup token', { type: 'password' })}
      {input('name', 'Restaurant name', { maxLength: 40 })}
      {input('slug', 'Web address (lowercase letters, numbers, dashes)', { maxLength: 40, placeholder: 'zaika-indiranagar' })}
      {input('managerName', 'Your name', { maxLength: 24 })}
      {input('pin', 'Choose a 4 to 6 digit PIN', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
      {input('pin2', 'PIN again', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
      {input('tables', 'Number of tables', { inputMode: 'numeric', maxLength: 3 })}
      <button className={`dchip ${f.sampleMenu ? 'on' : ''}`} style={{ alignSelf: 'flex-start' }} onClick={() => set('sampleMenu', !f.sampleMenu)}>{f.sampleMenu ? '✓ ' : ''}Start with a sample menu</button>
      {err && <span className="err" style={{ color: '#F3C9BF' }} role="alert">{err}</span>}
      <button className="dbtn pri" disabled={busy} onClick={submit}>{busy ? 'Creating…' : 'Create restaurant'}</button>
    </div></div>
  );
}
