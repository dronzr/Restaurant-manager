'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ROLES, type Role } from '@/lib/shared';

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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RT = { channel(t: string): any; removeChannel(c: any): void };
let _sb: Promise<RT | null> | null = null;
function browserClient(): Promise<RT | null> {
  if (!_sb) _sb = import(/* @vite-ignore */ 'https://esm.sh/@supabase/supabase-js@2.49.4?bundle')
    .then((m: { createClient: (u: string, k: string, o: unknown) => RT }) => m.createClient(__SUPABASE_URL__, __SUPABASE_ANON__, { auth: { persistSession: false } }))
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
  const node = msg ? <div className="toast" role="status">{msg}</div> : null;
  return { show, node };
}

/* ---------- staff login + header ---------- */
export function PinLogin({ slug, title, note, onDone }: { slug: string; title: string; note?: string; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = useCallback(async (p: string) => {
    if (p.length < 4 || busy) return;
    setBusy(true); setErr('');
    try { await api(`/api/r/${slug}/auth`, { pin: p }); setPin(''); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not log in.'); setPin(''); }
    finally { setBusy(false); }
  }, [slug, onDone, busy]);
  const press = (k: string) => { setErr(''); setPin(p => k === 'C' ? '' : k === '⌫' ? p.slice(0, -1) : p.length < 6 ? p + k : p); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') submit(pin); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [pin, submit]);
  return (
    <div className="login"><div className="lbox">
      <h1 style={{ fontSize: 22 }}>{title}</h1>
      <span className="dm">{note || 'Enter your PIN.'} Guests don&apos;t need to log in: they scan the QR code on their table.</span>
      <div className="pinshow" aria-label={`${pin.length} digits entered`}>{[0, 1, 2, 3, 4, 5].map(i => <span key={i} className={i < pin.length ? 'f' : ''} />)}</div>
      {err && <span className="err" style={{ color: '#F3C9BF', textAlign: 'center' }} role="alert">{err}</span>}
      <div className="keypad">{['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map(k => <button key={k} onClick={() => press(k)} aria-label={k === '⌫' ? 'Delete' : k === 'C' ? 'Clear' : k}>{k}</button>)}</div>
      <button className="dbtn pri" disabled={pin.length < 4 || busy} onClick={() => submit(pin)}>{busy ? 'Checking…' : 'Log in'}</button>
    </div></div>
  );
}

const VIEWS: [string, string, Role[]][] = [['owner', 'Owner', ['manager']], ['staff', 'Staff', ['waiter', 'manager']], ['kitchen', 'Kitchen', ['kitchen', 'manager']]];
export function StaffShell({ slug, me, name, current, children }: { slug: string; me: { name: string; role: Role }; name: string; current: string; children: ReactNode }) {
  const views = VIEWS.filter(v => v[2].includes(me.role));
  const logout = async () => { await api(`/api/r/${slug}/auth`, undefined, 'DELETE').catch(() => null); location.reload(); };
  return (<>
    <header className="top">
      <div className="brand"><b>{name}</b><span className="badge hide-s">Restaurant OS</span></div>
      {views.length > 1 && <nav className="seg" aria-label="Screens">{views.map(([k, l]) => <a key={k} href={`?r=${slug}&v=${k}`} className={current === k ? 'on' : ''} style={{ height: 36, padding: '0 14px', borderRadius: 9, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: current === k ? '#2E1F17' : '#F6EEDF', background: current === k ? '#F6EEDF' : 'none', fontWeight: current === k ? 700 : 500 }}>{l}</a>)}</nav>}
      <div className="who"><span>{me.name} · {ROLES[me.role]}</span><button onClick={logout}>Log out</button></div>
    </header>
    <div className="solo">{children}</div>
  </>);
}

/* Wraps a staff screen: shows the PIN pad until the API accepts this person. */
export function StaffGate<T extends { me: { name: string; role: Role }; restaurant: { name: string }; topics?: string[] }>({ slug, url, title, current, children, poll }: { slug: string; url: string; title: string; current: string; poll?: number; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { data, error, reload } = useLive<T>(url, poll);
  if (error && (error.status === 401 || error.status === 403)) return <><header className="top"><div className="brand"><b>Restaurant OS</b></div></header><PinLogin slug={slug} title={title} note={error.status === 403 ? 'Your role cannot open this screen. Enter a PIN that can.' : undefined} onDone={reload} /></>;
  if (error && error.status === 404) return <div className="login"><div className="lbox"><b>Restaurant not found</b></div></div>;
  if (!data) return <div className="login"><div className="lbox"><b>{error ? error.message : 'Loading…'}</b></div></div>;
  return <StaffShell slug={slug} me={data.me} name={data.restaurant.name} current={current}>{children(data, reload)}</StaffShell>;
}
