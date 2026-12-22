'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ROLES, type Role } from '@/lib/shared';
import { Icon, Spinner } from './ui';

/* ---------- API calls (static site → Supabase Edge Function) ---------- */
declare const __API_BASE__: string, __SUPABASE_URL__: string, __SUPABASE_ANON__: string;
const TOKENS = 'zaika-tokens';
function readTokens(): Record<string, string> { try { return JSON.parse(localStorage.getItem(TOKENS) || '{}'); } catch { return {}; } }
export async function zfetch(url: string, init: RequestInit = {}): Promise<Response> {
  const full = url.startsWith('/api/') ? __API_BASE__ + url.slice(4) : url;
  const headers = new Headers(init.headers || {});
  headers.set('x-zaika-tokens', JSON.stringify(readTokens()));
  const res = await fetch(full, { ...init, headers, credentials: 'omit' });
  const set = res.headers.get('x-zaika-set-tokens');
  if (set) { try { const t = readTokens(); for (const [k, v] of Object.entries(JSON.parse(set) as Record<string, string>)) { if (v) t[k] = v; else delete t[k]; } localStorage.setItem(TOKENS, JSON.stringify(t)); } catch { /* storage unavailable */ } }
  return res;
}
export class ApiFail extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export async function api<T = Record<string, unknown>>(url: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await zfetch(url, { method, headers: body instanceof FormData ? undefined : { 'Content-Type': 'application/json' }, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiFail(res.status, j.error || 'error', j.message || 'Something went wrong. Please try again.');
  return j as T;
}

/* ---------- live data: fetch + realtime "changed" pings + polling fallback ---------- */
// Live-update pings come over Supabase Realtime. The client is bundled into the site (no code loaded from other websites).
type Chan = { on(type: 'broadcast', filter: { event: string }, cb: () => void): Chan; subscribe(): Chan };
type RT = { channel(t: string): Chan; removeChannel(c: Chan): unknown };
let _sb: Promise<RT | null> | null = null;
function browserClient(): Promise<RT | null> {
  if (!_sb) _sb = import('@supabase/realtime-js')
    .then(m => new m.RealtimeClient(__SUPABASE_URL__.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: __SUPABASE_ANON__ } }) as unknown as RT)
    .catch(() => null);
  return _sb;
}
export type LoadError = { status: number; code: string; message: string };
export function useLive<T extends { topics?: string[] }>(url: string | null, pollMs = 15000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const urlRef = useRef(url); urlRef.current = url;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const load = useCallback(async () => {
    const u = urlRef.current; if (!u) return;
    try {
      const res = await zfetch(u, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (urlRef.current !== u) return;
      if (!res.ok) { setError({ status: res.status, code: j.error || 'error', message: j.message || 'Something went wrong.' }); return; }
      setError(null); setData(j as T);
    } catch { setError({ status: 0, code: 'offline', message: 'No connection. Retrying…' }); }
  }, []);
  const soon = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(load, 120); }, [load]);
  useEffect(() => {
    load();
    const t = setInterval(load, pollMs);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [url, pollMs, load]);
  const topicKey = (data?.topics || []).join(',');
  useEffect(() => {
    if (!topicKey) return;
    let gone = false; let cleanup = () => {};
    browserClient().then(sb => {
      if (!sb || gone) return;
      const chans = topicKey.split(',').map(tp => sb.channel(tp).on('broadcast', { event: 'changed' }, () => soon()).subscribe());
      cleanup = () => chans.forEach(c => sb.removeChannel(c));
    });
    return () => { gone = true; cleanup(); };
  }, [topicKey, soon]);
  return { data, error, reload: load };
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export function useToast() {
  const [msg, setMsg] = useState('');
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => { setMsg(m); if (t.current) clearTimeout(t.current); t.current = setTimeout(() => setMsg(''), 2800); }, []);
  const node = msg ? <div className="toast" role="status" aria-live="polite">{msg}</div> : null;
  return { show, node };
}

/* ---------- staff login + header ---------- */
export function PinLogin({ slug, name, note, onDone }: { slug: string; name: string; note?: string; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = useCallback(async (p: string) => {
    if (p.length < 4 || busy) return;
    setBusy(true); setErr('');
    try { await api(`/api/r/${slug}/auth`, { pin: p }); setPin(''); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not sign in.'); setPin(''); }
    finally { setBusy(false); }
  }, [slug, onDone, busy]);
  const press = (k: string) => { setErr(''); setPin(p => k === 'C' ? '' : k === 'del' ? p.slice(0, -1) : p.length < 6 ? p + k : p); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') submit(pin); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [pin, submit]);
  useEffect(() => { if (pin.length === 4 && !busy) { const t = setTimeout(() => submit(pin), 250); return () => clearTimeout(t); } }, [pin, busy, submit]);
  const role = (n: string, w: string) => <div className="row" style={{ gap: 12 }}><span style={{ width: 36, height: 36, borderRadius: 10, background: '#0A5E45', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="user" s={18} c="#fff" /></span><span className="col" style={{ gap: 1 }}><b>{n}</b><span className="sm" style={{ color: '#CDEBDF' }}>{w}</span></span></div>;
  return (
    <div className="auth">
      <div className="side">
        <a href={`?r=${slug}`} className="hf" style={{ fontSize: 22, fontWeight: 800, color: '#fff', textDecoration: 'none' }}>{name}</a>
        <div className="col" style={{ gap: 10 }}><h1 className="hf" style={{ fontSize: 32, lineHeight: '38px', fontWeight: 800 }}>Staff sign in</h1><p style={{ color: '#CDEBDF', lineHeight: '24px' }}>Each person has their own PIN. Your PIN opens the right screen for your job.</p></div>
        <div className="col hide-s" style={{ gap: 16 }}>{role('Waiter', 'Floor map, calls, seating guests')}{role('Kitchen', 'Kitchen display, order tickets')}{role('Owner / manager', 'Reports, menu, tables, staff')}</div>
        <span className="sm hide-s" style={{ marginTop: 'auto', color: '#CDEBDF' }}>This device stays signed in for 12 hours or until you sign out.</span>
      </div>
      <div className="main"><div className="pad">
        <div className="col center" style={{ gap: 6 }}><h2 className="h1">Enter your PIN</h2><span className="mut">{note || "Ask the owner if you don't have one"}</span></div>
        <div className="pindots" aria-label={`${pin.length} digits entered`}>{[0, 1, 2, 3].map(i => <span key={i} className={i < pin.length ? 'f' : ''} />)}{pin.length > 4 && [4, 5].slice(0, pin.length - 4).map(i => <span key={i} className="f" />)}</div>
        <div className="pkeys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'del'].map(k => <button key={k} className={k === 'C' || k === 'del' ? 't' : ''} onClick={() => press(k)} aria-label={k === 'del' ? 'Delete' : k === 'C' ? 'Clear' : k} disabled={busy}>{k === 'del' ? <Icon n="del" s={26} c="#5F6672" /> : k === 'C' ? 'Clear' : k}</button>)}</div>
        {err && <div className="note r" role="alert" style={{ width: '100%' }}><Icon n="alert" s={16} c="#D93F3F" />{err}</div>}
        {busy && <span className="mut sm">Checking…</span>}
        <span className="hint center">Guests don&apos;t sign in. They scan the QR code on their table.</span>
      </div></div>
    </div>
  );
}

const VIEWS: [string, string, Role[]][] = [['staff', 'Floor', ['waiter', 'manager']], ['orders', 'All orders', ['waiter', 'manager', 'kitchen']], ['stock', 'Menu stock', ['waiter', 'manager']], ['kitchen', 'Kitchen', ['kitchen', 'manager']], ['owner', 'Owner', ['manager']]];
export async function signOut(slug: string) { await api(`/api/r/${slug}/auth`, undefined, 'DELETE').catch(() => null); location.href = `?r=${slug}&v=staff`; }
export function StaffTop({ slug, me, name, current }: { slug: string; me: { name: string; role: Role }; name: string; current: string }) {
  const views = VIEWS.filter(v => v[2].includes(me.role));
  return (
    <header className="stop">
      <span className="brand">{name}</span>
      <nav aria-label="Screens">{views.map(([k, l]) => <a key={k} href={`?r=${slug}&v=${k}`} className={current === k ? 'on' : ''}>{l}</a>)}</nav>
      <span className="live hide-s" style={{ marginLeft: 'auto' }}><i />Live</span>
      <span className="b sm nowrap hide-s">{me.name} · {ROLES[me.role]}</span>
      <button className="btn ghost sm" style={{ marginLeft: 0 }} onClick={() => signOut(slug)}>Sign out</button>
    </header>
  );
}

/* Wraps a staff screen: shows the PIN pad until the API accepts this person. */
export function StaffGate<T extends { me: { name: string; role: Role }; restaurant: { name: string }; topics?: string[] }>({ slug, url, poll, children }: { slug: string; url: string; poll?: number; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { data, error, reload } = useLive<T>(url, poll);
  const [name, setName] = useState('');
  useEffect(() => { if (error && (error.status === 401 || error.status === 403) && !name) api<{ restaurant: { name: string } }>(`/api/r/${slug}/auth`, undefined, 'GET').then(r => setName(r.restaurant.name)).catch(() => setName('Restaurant')); }, [error, slug, name]);
  if (error && (error.status === 401 || error.status === 403)) return <PinLogin slug={slug} name={name || ' '} note={error.status === 403 ? 'Your job can’t open this screen. Enter a PIN that can.' : undefined} onDone={reload} />;
  if (error && error.status === 404) return <div className="loading"><b>Restaurant not found</b><span>Check the link and try again.</span></div>;
  if (!data) return <Spinner text={error ? error.message : undefined} />;
  return <>{children(data, reload)}</>;
}
