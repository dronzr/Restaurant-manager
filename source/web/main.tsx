import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import GuestApp from '@/components/GuestApp';
import StaffApp from '@/components/StaffApp';
import KitchenApp from '@/components/KitchenApp';
import OwnerApp from '@/components/OwnerApp';
import OrdersApp from '@/components/OrdersApp';
import DisplayApp from '@/components/DisplayApp';
import Product from '@/components/Product';
import AppHome from '@/components/AppHome';
import { isApp } from '@/components/alerts';
import Setup from '@/app/setup/page';
import { api } from '@/components/client';
import { Icon } from '@/components/ui';

declare const __DEFAULT_SLUG__: string;
const p = new URLSearchParams(location.search);
const saved = (() => { try { return isApp() ? localStorage.getItem('rm-slug') : null; } catch { return null; } })();
const slug = (p.get('r') || saved || __DEFAULT_SLUG__).toLowerCase();
const v = p.get('v') || '';
const t = Number(p.get('t'));

// Public front page of the restaurant.
function Home() {
  const [r, setR] = useState<{ name: string; tagline: string; address: string } | null>(null), [missing, setMissing] = useState(false);
  useEffect(() => { api<{ restaurant: { name: string; tagline: string; address: string } }>(`/api/r/${slug}/auth`, undefined, 'GET').then(x => { setR(x.restaurant); document.title = x.restaurant.name; }).catch(() => setMissing(true)); }, []);
  const step = (n: number, h: string, s: string) => <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}><span style={{ width: 34, height: 34, borderRadius: '50%', background: '#E7F4EF', color: '#0A5E45', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{n}</span><span className="col" style={{ gap: 2 }}><b>{h}</b><span className="sm mut">{s}</span></span></div>;
  return <div style={{ minHeight: '100dvh', background: '#fff' }}>
    <div style={{ background: '#0E7A5A', color: '#fff' }}><div className="col" style={{ maxWidth: 760, margin: '0 auto', padding: '48px 24px 40px', gap: 14 }}>
      <span className="pill" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', alignSelf: 'flex-start' }}><span className="veg" style={{ borderColor: '#fff' }} />Pure vegetarian</span>
      <h1 className="hf" style={{ fontSize: 'clamp(32px, 7vw, 52px)', fontWeight: 800, lineHeight: 1.05 }}>{r?.name || (missing ? 'Restaurant not set up yet' : ' ')}</h1>
      {r?.tagline && <p style={{ fontSize: 18, color: '#CDEBDF' }}>{r.tagline}</p>}
      {r?.address && <span className="row" style={{ gap: 8, color: '#CDEBDF' }}><Icon n="pin" s={18} c="#CDEBDF" />{r.address}</span>}
      {missing && <p style={{ color: '#CDEBDF' }}>The owner needs to finish setup before guests can order here.</p>}
    </div></div>
    <div className="col" style={{ maxWidth: 760, margin: '0 auto', padding: '32px 24px 48px', gap: 28 }}>
      <section className="col" style={{ gap: 16 }}><h2 className="h2">Order from your table</h2>
        {step(1, 'Scan the QR code on your table', 'Your phone camera opens the menu. No app to install.')}
        {step(2, 'Type the 4-digit table code', 'Your waiter gives it to you when you sit down. It keeps ordering to people at the table.')}
        {step(3, 'Order, play, and pay your share', 'Track your food, call a waiter, play games with your table while you wait, and split the bill.')}</section>
      <section className="card col" style={{ gap: 12 }}><b>Staff</b><span className="sm mut">Sign in with your PIN.</span>
        <div className="row wrap" style={{ gap: 10 }}><a className="btn pri md" href={`?r=${slug}&v=staff`}>Floor</a><a className="btn ghost md" href={`?r=${slug}&v=orders`}>All orders</a><a className="btn ghost md" href={`?r=${slug}&v=kitchen`}>Kitchen display</a><a className="btn ghost md" href={`?r=${slug}&v=owner`}>Owner</a><a className="btn ghost md" href={`?r=${slug}&v=display`}>Waiting display</a></div></section>
      <a href="?v=product" className="row sm mut" style={{ gap: 8, textDecoration: 'none', justifyContent: 'center' }}><span className="hf b" style={{ color: 'var(--ink)' }}>Restaurant Manager</span>· QR ordering, kitchen display and games for restaurants</a>
      <p className="xs mut center">Designed and developed by <a href="https://deepakdohaiya.vercel.app" target="_blank" rel="noopener" style={{ color: 'var(--ink)', fontWeight: 700 }}>Deepak Dohaiya</a></p>
    </div>
  </div>;
}

const el = t > 0 ? <GuestApp slug={slug} table={t} k={p.get('k') || ''} />
  : v === 'staff' || v === 'stock' ? <StaffApp slug={slug} view={v} />
  : v === 'kitchen' ? <KitchenApp slug={slug} />
  : v === 'orders' ? <OrdersApp slug={slug} />
  : v === 'display' ? <DisplayApp slug={slug} />
  : v === 'product' ? <Product slug={slug} />
  : v === 'owner' ? <OwnerApp slug={slug} />
  : v === 'setup' ? <Setup />
  : isApp() ? <AppHome slug={slug} />
  : <Home />;
document.title = t > 0 ? 'Menu' : v === 'orders' ? 'All orders' : v === 'display' ? 'Waiting display' : v === 'product' ? 'Restaurant Manager' : v === 'kitchen' ? 'Kitchen' : v === 'owner' ? 'Owner' : v === 'staff' ? 'Floor' : v === 'stock' ? 'Menu stock' : v === 'setup' ? 'Set up' : document.title;
createRoot(document.getElementById('root')!).render(el);

// Installable app: works offline for the screen shell, always fetches live data from the server.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !isApp()) navigator.serviceWorker.register('sw.js').catch(() => null);
