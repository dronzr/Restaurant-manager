'use client';
import { useState } from 'react';
import { api } from '@/components/client';
import { Icon, Toggle } from '@/components/ui';

export default function Setup() {
  const qs = new URLSearchParams(location.search);
  const [f, setF] = useState({ token: qs.get('token') || '', name: 'Sudama Kuti Restaurant', slug: 'sudamakuti', tagline: 'Pure veg · Indian, Chinese & sweets', address: 'Near Chauhan Hospital, Kandeli, Narsinghpur', managerName: '', pin: '', pin2: '', tables: '10', sampleMenu: true });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v });
  const submit = async () => {
    setErr('');
    if (!f.managerName.trim()) return setErr('Please enter your name.');
    if (!/^\d{4,6}$/.test(f.pin)) return setErr('Choose a PIN of 4 to 6 digits.');
    if (f.pin !== f.pin2) return setErr("The two PINs don't match.");
    setBusy(true);
    try {
      const r = await api<{ slug: string }>('/api/setup', { token: f.token, name: f.name.trim(), slug: f.slug.trim().toLowerCase(), tagline: f.tagline.trim(), address: f.address.trim(), managerName: f.managerName.trim(), pin: f.pin, tables: Number(f.tables) || 1, sampleMenu: f.sampleMenu });
      location.href = `?r=${r.slug}&v=owner`;
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not create the restaurant.'); } finally { setBusy(false); }
  };
  const input = (k: keyof typeof f, label: string, props: Record<string, unknown> = {}, hint?: string) => (
    <label className="field"><span className="lbl">{label}</span><input className="in" value={String(f[k])} onChange={e => set(k, e.target.value)} {...props} />{hint && <span className="hint">{hint}</span>}</label>
  );
  const steps = ['Create your restaurant', 'Add or edit your menu', 'Print table QR codes', 'Add your staff'];
  return (
    <div className="auth">
      <div className="side">
        <span className="hf" style={{ fontSize: 22, fontWeight: 800 }}>Restaurant Manager</span>
        <div className="col" style={{ gap: 10 }}><h1 className="hf" style={{ fontSize: 32, lineHeight: '38px', fontWeight: 800 }}>Let&apos;s set up your restaurant</h1><p style={{ color: '#CDEBDF', lineHeight: '24px' }}>About 10 minutes. You can change everything later in Settings.</p></div>
        <div className="col hide-s" style={{ gap: 16 }}>{steps.map((s, i) => <div key={s} className="row" style={{ gap: 12 }}><span style={{ width: 30, height: 30, borderRadius: '50%', background: i ? '#0A5E45' : '#fff', color: i ? '#CDEBDF' : '#0E7A5A', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span><span style={{ fontWeight: i ? 500 : 700, color: i ? '#CDEBDF' : '#fff' }}>{s}</span></div>)}</div>
      </div>
      <div className="main"><div className="col" style={{ width: 480, maxWidth: '100%', gap: 16 }}>
        <span className="xs b" style={{ color: 'var(--g)', letterSpacing: 1 }}>STEP 1 OF 4</span>
        <h2 className="h1">Create your restaurant</h2>
        {!qs.get('token') && input('token', 'Setup token', { type: 'password' }, 'From the setup link you were given.')}
        {input('name', 'Restaurant name', { maxLength: 40 })}
        {input('slug', 'Web address for your menu', { maxLength: 40 }, `Lowercase letters, numbers and dashes. Goes inside every QR code: …?r=${f.slug || 'name'}`)}
        {input('tagline', 'Tagline', { maxLength: 60 })}
        {input('address', 'Address', { maxLength: 120 })}
        <div className="row wrap" style={{ gap: 12 }}>{input('managerName', 'Your name', { maxLength: 24, autoComplete: 'name' })}{input('tables', 'How many tables?', { inputMode: 'numeric', maxLength: 3 })}</div>
        <div className="row wrap" style={{ gap: 12 }}>{input('pin', 'Your owner PIN', { type: 'password', inputMode: 'numeric', maxLength: 6, autoComplete: 'new-password' })}{input('pin2', 'PIN again', { type: 'password', inputMode: 'numeric', maxLength: 6, autoComplete: 'new-password' })}</div>
        <div className="row" style={{ padding: '12px 14px', borderRadius: 14, border: '1.5px solid var(--line)', background: '#fff' }}><span className="col grow" style={{ gap: 2 }}><b className="sm">Start with the Sudama Kuti menu</b><span className="xs mut">42 veg dishes with starting prices. Edit them in Menu.</span></span><Toggle on={f.sampleMenu} onChange={v => set('sampleMenu', v)} label="Start with a menu" /></div>
        {err && <div className="note r" role="alert">{err}</div>}
        <button className="btn pri lg full" disabled={busy} onClick={submit}>{busy ? 'Creating…' : 'Create restaurant'}</button>
        <span className="sm mut row" style={{ gap: 8 }}><Icon n="lock" s={14} c="#5F6672" />After this, sign in with your PIN.</span>
      </div></div>
    </div>
  );
}
