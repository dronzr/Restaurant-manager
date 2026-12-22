'use client';
import { useEffect, useState } from 'react';
import { api } from './client';
import { Icon } from './ui';

// First screen of the Android and iPhone app: pick the screen this phone or tablet is for.
const TILES: [string, string, string, string][] = [
  ['staff', 'Floor', 'Orders to check, waiter calls, tables', 'table'],
  ['orders', 'All orders', 'Every order today, by stage', 'list'],
  ['kitchen', 'Kitchen', 'Tickets by station, mark ready', 'cutlery'],
  ['owner', 'Owner', 'Sales, menu, tables, staff, settings', 'chart'],
  ['display', 'Waiting display', 'For a TV or tablet in the dining room', 'tv'],
  ['stock', 'Menu stock', 'Switch dishes on or off', 'menu'],
];
type Native = { Capacitor?: { Plugins?: Record<string, { addListener?: (e: string, cb: () => void) => unknown }>; registerPlugin?: (n: string) => { addListener?: (e: string, cb: () => void) => unknown } } };

export default function AppHome({ slug }: { slug: string }) {
  const [name, setName] = useState(''), [bad, setBad] = useState(false), [edit, setEdit] = useState(false), [s, setS] = useState(slug);
  useEffect(() => { api<{ restaurant: { name: string } }>(`/api/r/${slug}/auth`, undefined, 'GET').then(r => { setName(r.restaurant.name); setBad(false); }).catch(() => setBad(true)); }, [slug]);
  useEffect(() => { // Android back button goes back a screen, like in a browser
    const c = (window as unknown as Native).Capacitor; const app = c?.Plugins?.App || c?.registerPlugin?.('App');
    app?.addListener?.('backButton', () => { if (history.length > 1) history.back(); });
  }, []);
  const saveSlug = () => { const v = s.trim().toLowerCase(); if (!/^[a-z0-9-]{3,40}$/.test(v)) return; try { localStorage.setItem('rm-slug', v); } catch { /* ignore */ } location.href = `?r=${v}`; };
  return <div style={{ minHeight: '100dvh', background: 'var(--surf)', paddingTop: 'env(safe-area-inset-top)' }}>
    <div style={{ background: 'var(--g)', color: '#fff' }}><div className="col" style={{ maxWidth: 720, margin: '0 auto', padding: '28px 20px 24px', gap: 6 }}>
      <span className="row" style={{ gap: 8, color: '#CDEBDF' }}><Icon n="qr" s={18} c="#CDEBDF" />Restaurant Manager</span>
      <h1 className="hf" style={{ fontSize: 28, fontWeight: 800 }}>{bad ? 'Restaurant not found' : name || ' '}</h1>
      <span style={{ color: '#CDEBDF' }}>Pick what this device is for. Staff screens ask for your PIN.</span>
    </div></div>
    <div className="col" style={{ maxWidth: 720, margin: '0 auto', padding: 20, gap: 12 }}>
      {TILES.map(([v, l, sub, i]) => <a key={v} className="card row" href={`?r=${slug}&v=${v}`} style={{ gap: 14, textDecoration: 'none', color: 'var(--ink)', padding: 18 }}>
        <span style={{ width: 48, height: 48, borderRadius: 14, background: 'var(--gl)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon n={i} c="#0E7A5A" /></span>
        <span className="col grow" style={{ gap: 2 }}><b className="h3">{l}</b><span className="sm mut">{sub}</span></span><Icon n="chevR" s={20} c="#5F6672" /></a>)}
      <div className="card col" style={{ gap: 10 }}>
        <div className="row between"><span className="col" style={{ gap: 2 }}><b className="sm">Restaurant</b><span className="xs mut">Web address name: {slug}</span></span><button className="btn ghost sm" onClick={() => setEdit(!edit)}>{edit ? 'Cancel' : 'Change'}</button></div>
        {edit && <div className="row" style={{ gap: 8 }}><input className="in grow" autoCapitalize="none" value={s} onChange={e => setS(e.target.value)} placeholder="e.g. sudamakuti" /><button className="btn pri md" onClick={saveSlug}>Save</button></div>}
      </div>
    </div>
  </div>;
}
