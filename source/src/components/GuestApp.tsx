'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, useLive, useNow, useToast } from './client';
import { Av, Badge, DishPic, Icon, Plate, Sheet, Spinner, Veg } from './ui';
import GuestGames, { ChallengeInvite, type GamesData } from './GuestGames';
import { GstLines, ReceiptScreen, RewardsCard, payOnline, type Gst, type Rewards } from './GuestExtras';
import { CALL_REASONS, REVIEW_TAGS, STATIONS, clock, rs, spiceLabel, type MenuItem, type Order } from '@/lib/shared';

export type Rest = {
  name: string; tagline: string; address: string; wifi: { ssid: string; pass: string } | null; deal: { name: string; price: number; usual: number } | null;
  games: string[]; challenges: boolean; prize: string; prizeTime: string; pauseOnFood: boolean; googleReview: string;
};
type BillItem = Order['items'][number] & { guest_id: string; guest_name: string };
type Bill = { items: BillItem[]; total: number; gst?: Gst; paid: number; remaining: number; mine: number; myPaid: number; guestCount: number; billRequested: boolean; pending?: boolean };
type Data = {
  mode: 'joined' | 'browse' | 'bad_qr' | 'no_table' | 'ended' | 'removed'; restaurant: Rest; menu?: MenuItem[]; table?: { number: number };
  tableOpen?: boolean; locked?: boolean; ended?: 'closed' | 'removed' | null; me?: { id: string; name: string; color: string };
  guests?: { id: string; name: string; color: string }[]; orders?: Order[]; bill?: Bill; call?: { reason: string; note: string; ack_by: string | null } | null;
  staffChecks?: boolean; topics?: string[]; now?: number; games?: GamesData | null;
  rewards?: Rewards; online?: boolean; emailReceipts?: boolean;
};
type CartLine = { k: string; id: string; name: string; portion: 'full' | 'half'; qty: number; price: number; spice: string; note: string; deal: boolean };
type Step = 'menu' | 'cart' | 'status' | 'pay' | 'paid' | 'review' | 'thanks' | 'games' | 'receipt';
type DishDraft = { id: string; portion: 'full' | 'half'; qty: number; spice: string; note: string; deal: boolean };

const rid = () => Math.random().toString(36).slice(2, 10);
function load<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } }
function save(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
const CALL_ICONS: Record<string, string> = { Water: 'water', Napkins: 'napkin', Cutlery: 'cutlery', 'Help with order': 'help', 'Bring the bill': 'receipt', 'Something else': 'dots' };
const STATUS_TEXT: Record<string, [string, string]> = { new: ['Queued', ''], cooking: ['Cooking', 's'], ready: ['Ready', 'g'], served: ['Served', ''] };

export default function GuestApp({ slug, table, k }: { slug: string; table: number; k: string }) {
  const [step, setStepRaw] = useState<Step>('menu');
  const [poll, setPoll] = useState(15000);
  const url = `/api/r/${slug}/guest?table=${table}&k=${encodeURIComponent(k)}${step === 'games' ? '&games=1' : ''}`;
  const { data, error, reload } = useLive<Data>(url, poll);
  const toast = useToast();
  const now = useNow(1000);
  const cartKey = `cart-${slug}-${table}`;
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cat, setCat] = useState('');
  const [query, setQuery] = useState(''), [searching, setSearching] = useState(false);
  const [vegOnly, setVegOnly] = useState(false), [noNuts, setNoNuts] = useState(false), [mild, setMild] = useState(false);
  const [dish, setDish] = useState<DishDraft | null>(null);
  const [calling, setCalling] = useState(false);
  const [code, setCode] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [lastPay, setLastPay] = useState<{ amount: number; tip: number; method: string; at: number } | null>(null);
  const [lastSeen, setLastSeen] = useState<{ items: BillItem[]; total: number; name: string } | null>(null);
  const [wasJoined, setWasJoined] = useState(false);
  const autoJoin = useRef(false);
  const [foodHere, setFoodHere] = useState<string[] | null>(null);
  const readySeen = useRef<Set<string> | null>(null);
  const skew = useRef(0);
  const setStep = (s: Step) => { setStepRaw(s); window.scrollTo(0, 0); };

  useEffect(() => { setCart(load(cartKey, [])); setName(load('guest-name', '')); }, [cartKey]);
  useEffect(() => { save(cartKey, cart); }, [cartKey, cart]);
  useEffect(() => { if (data?.now) skew.current = data.now - Date.now(); }, [data?.now]);
  const ch = data?.games?.challenge;
  useEffect(() => {
    if (!data) return;
    const live = ch && (ch.status === 'active' || ch.status === 'pending');
    setPoll(live ? 2500 : data.mode === 'browse' ? 6000 : step === 'games' ? 8000 : 15000);
    if (data.mode === 'browse' && data.tableOpen && !data.locked && !autoJoin.current && !data.ended) { autoJoin.current = true; setJoinOpen(true); }
    if (data.mode === 'browse' && data.locked && !autoJoin.current) { autoJoin.current = true; setJoinOpen(true); }
    if (data.mode === 'joined') {
      setWasJoined(true);
      if (data.bill && data.me) setLastSeen({ items: data.bill.items, total: data.bill.total, name: data.me.name });
    }
  }, [data, ch?.status, step]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Your food is here": spot dishes that just turned ready.
  useEffect(() => {
    if (data?.mode !== 'joined') return;
    const ready = (data.orders || []).flatMap(o => o.items.filter(i => i.status === 'ready' || i.status === 'served').map(i => i));
    const ids = new Set(ready.map(i => i.id));
    if (readySeen.current) {
      const fresh = ready.filter(i => !readySeen.current!.has(i.id) && i.status === 'ready');
      if (fresh.length) {
        const names = fresh.map(i => `${i.qty > 1 ? i.qty + '× ' : ''}${i.name}`);
        if (step === 'games' && data.restaurant.pauseOnFood) setFoodHere(names);
        else toast.show(`Ready: ${names.join(', ')}`);
      }
    }
    readySeen.current = ids;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = data?.menu || [];
  const cats = useMemo(() => { const out: string[] = []; menu.forEach(m => { if (!out.includes(m.category)) out.push(m.category); }); return out; }, [menu]);
  const allVeg = menu.length > 0 && menu.every(m => m.veg);
  const R = data?.restaurant;
  const joined = data?.mode === 'joined';

  if (error && !data) return <Simple icon="alert" tone="r" title={error.code === 'no_table' ? "This table doesn't exist" : 'Could not load the menu'} text={error.message} action={<button className="btn ghost full" onClick={() => reload()}>Try again</button>} />;
  if (!data || !R) return <Spinner text="Loading the menu…" />;
  if (data.mode === 'bad_qr') return <BadQr name={R.name} table={data.table?.number || table} />;
  if (data.mode === 'no_table' || data.mode === 'ended' || data.mode === 'removed') return <Simple icon="qr" tone="g" brand={R.name} title={data.mode === 'removed' ? 'You were removed from this table' : 'Scan the QR code on your table'} text="To order, scan the QR code on your table, then type the 4-digit code your waiter gives you." />;
  if (data.mode === 'browse' && wasJoined && data.ended) return <Closed name={R.name} removed={data.ended === 'removed'} seen={lastSeen} onNew={() => { setWasJoined(false); setLastSeen(null); setStep('menu'); setJoinOpen(true); }} />;
  if (data.mode === 'browse' && data.locked && joinOpen) return <Locked name={R.name} table={data.table?.number || table} onBrowse={() => setJoinOpen(false)} onRetry={() => reload()} />;

  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); } };
  const post = <T = Record<string, unknown>,>(body: Record<string, unknown>) => api<T>(`/api/r/${slug}/guest`, body);

  /* ---------- join ---------- */
  if (data.mode === 'browse' && data.tableOpen && joinOpen) {
    const digits = code.split('');
    const press = (d: string) => { setErr(''); setCode(c => d === 'del' ? c.slice(0, -1) : c.length < 4 ? c + d : c); };
    return <div className="ph">
      <div className="ptop"><span className="hf b" style={{ fontSize: 18 }}>{R.name}</span><button className="b sm" style={{ marginLeft: 'auto', color: 'var(--g)' }} onClick={() => setJoinOpen(false)}>Just browse</button></div>
      <div className="pbody" style={{ gap: 18 }}>
        <div className="col center" style={{ gap: 8 }}><Badge n="table" bg="#E7F4EF" c="#0E7A5A" s={64} r={20} /><h1 className="h1">Welcome to Table {data.table?.number}</h1><span className="mut">Enter the 4-digit code your waiter gave you</span></div>
        <div className="codebox" aria-label={`Table code, ${code.length} of 4 digits`}>{[0, 1, 2, 3].map(i => <span key={i} className={digits[i] ? 'f' : i === code.length ? 'cur' : ''}>{digits[i] || ''}</span>)}</div>
        <label className="field"><span className="lbl">Your name (so staff know who ordered)</span><input className="in" maxLength={20} placeholder="e.g. Aman" value={name} onChange={e => setName(e.target.value)} autoComplete="given-name" /></label>
        <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d, i) => d ? <button key={i} onClick={() => press(d)} aria-label={d === 'del' ? 'Delete' : d}>{d === 'del' ? <Icon n="del" s={24} c="#5F6672" /> : d}</button> : <span key={i} />)}</div>
        {err && <div className="note r" role="alert"><Icon n="alert" s={16} c="#D93F3F" />{err}</div>}
        <button className="btn pri lg full" disabled={busy || code.length !== 4 || !name.trim()} onClick={() => run(async () => { await post({ action: 'join', table, k, code, name: name.trim() }); save('guest-name', name.trim()); setCode(''); setJoinOpen(false); setStep('menu'); await reload(); })}>{busy ? 'Joining…' : 'Join table'}</button>
        <div className="row sm mut" style={{ alignItems: 'flex-start', gap: 8 }}><Icon n="shield" s={16} c="#0E7A5A" /><span>The code changes every time a table is seated, so only people at this table can order.</span></div>
      </div>
    </div>;
  }

  /* ---------- shared bits ---------- */
  const addLine = (m: MenuItem, portion: 'full' | 'half', qty: number, spice: string, note: string, deal: boolean) => {
    const price = portion === 'half' && m.price_half ? m.price_half : m.price_full;
    setCart(c => { const same = c.find(l => l.id === m.id && l.portion === portion && l.spice === spice && l.note === note && l.deal === deal); return same ? c.map(l => l === same ? { ...l, qty: Math.min(20, l.qty + qty) } : l) : [...c, { k: rid(), id: m.id, name: m.name, portion, qty, price, spice, note, deal }]; });
  };
  const qtyOf = (id: string) => cart.filter(l => l.id === id).reduce((s, l) => s + l.qty, 0);
  const bump = (m: MenuItem, d: number) => {
    if (d > 0) return addLine(m, 'full', 1, '', '', false);
    setCart(c => { const idx = [...c].reverse().findIndex(l => l.id === m.id); if (idx < 0) return c; const i = c.length - 1 - idx; return c.flatMap((l, j) => j !== i ? [l] : l.qty > 1 ? [{ ...l, qty: l.qty - 1 }] : []); });
  };
  const dealPrice = R.deal?.price || 0;
  const cartTotal = cart.reduce((s, l) => s + l.price * l.qty + (l.deal && R.deal ? dealPrice : 0), 0);
  const cartQty = cart.reduce((s, l) => s + l.qty + (l.deal && R.deal ? 1 : 0), 0);
  const savings = cart.reduce((s, l) => s + (l.deal && R.deal ? R.deal.usual - R.deal.price : 0), 0);
  const orders = data.orders || [];
  const activeOrders = orders.filter(o => o.status !== 'rejected' && o.items.some(i => i.status !== 'served'));
  const openDish = (m: MenuItem) => setDish({ id: m.id, portion: 'full', qty: 1, spice: 'Regular', note: '', deal: false });
  const guests = data.guests || [];

  const inviteNode = joined && ch && ch.status === 'pending' && ch.side === 'to' && step !== 'games'
    ? <ChallengeInvite ch={ch} skew={skew.current} now={now} onAnswer={async (accept, off) => { try { if (off) await post({ action: 'noChallenges', off: true }); await post({ action: 'respond', id: ch.id, accept }); if (accept) setStep('games'); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Could not reply.'); } }} /> : null;
  const liveStrip = joined && ch && ch.status === 'active' && step !== 'games'
    ? <button className="note k" style={{ margin: '0 20px', width: 'calc(100% - 40px)', alignItems: 'center' }} onClick={() => setStep('games')}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#D93F3F', boxShadow: '0 0 0 4px rgba(217,63,63,.3)' }} /><span className="grow" style={{ textAlign: 'left' }}><b>Live game</b> vs {ch.them.team}</span><b style={{ color: '#F5A524' }}>Open</b></button> : null;

  /* ---------- screens ---------- */
  let body: ReactNode;

  if (joined && step === 'games' && data.games !== undefined) {
    body = <GuestGames slug={slug} R={R} g={data.games} me={data.me!} guests={guests} table={data.table?.number || table} now={now} skew={skew.current} reload={reload} toast={toast.show}
      etaText={etaText(orders, now)} onBack={() => setStep('status')} onOrder={() => setStep('status')} />;
  } else if (joined && step === 'cart') {
    const inCart = new Set(cart.map(l => l.id));
    const pool = (c: string) => menu.filter(m => !m.sold_out && !inCart.has(m.id) && m.category === c);
    const extras = [...['Breads', 'Drinks', 'Desserts'].map(c => pool(c)[0]).filter(Boolean), ...pool('Breads').slice(1, 3)].slice(0, 3) as MenuItem[];
    body = <>
      <div className="ptop bord"><button className="ibtn" aria-label="Back to menu" onClick={() => setStep('menu')}><Icon n="back" /></button><div className="col" style={{ gap: 1 }}><h1 className="h2">Your order</h1><span className="sm mut">Table {data.table?.number} · {R.name}</span></div></div>
      <div className="pbody" style={{ background: 'var(--surf)' }}>
        {!cart.length ? <div className="card col center"><span className="mut">Your order is empty.</span><button className="btn dark full" onClick={() => setStep('menu')}>Back to menu</button></div> : <>
          <div className="card col" style={{ gap: 0, padding: '4px 16px' }}>{cart.map(l => <div key={l.k} className="row" style={{ padding: '12px 0', borderBottom: '1px solid var(--line2)', alignItems: 'flex-start' }}>
            <div className="col grow" style={{ gap: 3 }}><b>{l.name}{l.portion === 'half' ? ' · Half' : ''}</b>
              {(l.spice && l.spice !== 'Regular') || l.note ? <span className="sm mut">{[l.spice !== 'Regular' ? l.spice : '', l.note].filter(Boolean).join(' · ')}</span> : null}
              {l.deal && R.deal && <span className="row sm" style={{ gap: 6 }}>+ {R.deal.name} <span className="pill s">Deal {rs(R.deal.price)}</span></span>}</div>
            <div className="col" style={{ alignItems: 'flex-end', gap: 6 }}>
              <div className="row" style={{ gap: 0, border: '1.5px solid var(--g)', borderRadius: 10, height: 34 }}><button style={{ width: 32, height: 32, color: 'var(--g)' }} onClick={() => setCart(c => c.flatMap(x => x.k !== l.k ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))} aria-label={`One less ${l.name}`}><Icon n="minus" s={16} /></button><b style={{ width: 20, textAlign: 'center' }}>{l.qty}</b><button style={{ width: 32, height: 32, color: 'var(--g)' }} onClick={() => setCart(c => c.map(x => x.k === l.k ? { ...x, qty: Math.min(20, x.qty + 1) } : x))} aria-label={`One more ${l.name}`}><Icon n="plus" s={16} /></button></div>
              <b>{rs(l.price * l.qty + (l.deal && R.deal ? dealPrice : 0))}</b></div></div>)}
            <button className="row" style={{ padding: '14px 0', color: 'var(--g)', fontWeight: 700 }} onClick={() => setStep('menu')}><span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--gl)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={16} /></span>Add more items</button></div>
          {extras.length > 0 && <div className="col" style={{ gap: 8 }}><span className="b">Goes well with</span><div className="row" style={{ gap: 10, alignItems: 'stretch' }}>{extras.map(m => <div key={m.id} className="card col" style={{ padding: 10, gap: 6, flex: 1 }}><DishPic m={m} size={96} h={60} r={10} /><b className="sm ell">{m.name}</b><div className="row between"><span className="sm">{rs(m.price_full)}</span><button className="ibtn line" style={{ width: 30, height: 30 }} aria-label={`Add ${m.name}`} onClick={() => { addLine(m, 'full', 1, '', '', false); toast.show(`${m.name} added`); }}><Icon n="plus" s={16} c="#0E7A5A" /></button></div></div>)}</div></div>}
          <div className="card col" style={{ gap: 8 }}>
            <div className="kv"><span>Item total</span><span>{rs(cartTotal + savings)}</span></div>
            {savings > 0 && <div className="kv" style={{ color: 'var(--g)' }}><span style={{ color: 'var(--g)' }}>Deal savings</span><span>−{rs(savings)}</span></div>}
            <div className="kv dash"><b style={{ color: 'var(--ink)', fontSize: 16 }}>To pay</b><b style={{ fontSize: 16 }}>{rs(cartTotal)}</b></div>
            <span className="xs mut">Prices include GST</span></div>
          {err && <div className="note r" role="alert">{err}</div>}</>}
      </div>
      {cart.length > 0 && <div className="pfoot"><span className="row xs mut" style={{ gap: 6 }}><Icon n="clock" s={14} c="#5F6672" />{data.staffChecks ? 'Your waiter confirms the order, then it goes straight to the kitchen' : 'Your order goes straight to the kitchen'}</span>
        <button className="btn pri lg full" style={{ justifyContent: 'space-between' }} disabled={busy} onClick={() => run(async () => { await post({ action: 'order', items: cart.map(l => ({ id: l.id, portion: l.portion, qty: l.qty, spice: l.spice, note: l.note, deal: l.deal })) }); setCart([]); setStep('status'); toast.show('Order placed'); await reload(); })}><span>{busy ? 'Placing…' : 'Place order'}</span><span>{rs(cartTotal)}</span></button></div>}
    </>;
  } else if (joined && step === 'status') {
    const items = orders.filter(o => o.status === 'confirmed').flatMap(o => o.items.map(i => ({ ...i, guest: o.guest_name })));
    const pendingO = orders.filter(o => o.status === 'pending');
    const rejected = orders.filter(o => o.status === 'rejected');
    const stage = pendingO.length && !items.length ? 0 : items.some(i => i.status === 'new' || i.status === 'cooking') ? (items.some(i => i.status === 'cooking') ? 2 : 1) : items.some(i => i.status === 'ready') ? 3 : items.length ? 4 : 0;
    const eta = etaText(orders, now);
    const [kicker, title] = !orders.length ? ['Welcome', 'Ready when you are'] : stage === 0 ? ['Order sent', 'Waiter is checking'] : stage <= 2 ? ['Your food is cooking', eta || 'Almost ready'] : stage === 3 ? ['Food is ready', 'On its way to you'] : ['Everything is served', 'Enjoy your meal!'];
    const gamesOn = R.games.length > 0;
    body = <>
      <div className="hero">
        <div className="row between"><span className="sm" style={{ color: '#CDEBDF' }}>Table {data.table?.number} · {R.name}</span><button className="btn sm" style={{ background: '#fff', color: 'var(--gd)', height: 36 }} onClick={() => setStep('menu')}>Order more</button></div>
        <div className="col" style={{ gap: 2 }}><span style={{ color: '#CDEBDF' }}>{kicker}</span><span className="hf" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.15 }}>{title}</span></div>
        {orders.length > 0 && <div className="col" style={{ gap: 6 }}><div className="steps">{[1, 2, 3, 4].map(n => <span key={n} className={stage >= n ? 'on' : ''} />)}</div><div className="row between xs" style={{ color: '#CDEBDF' }}><span className={stage >= 1 ? 'b' : ''} style={stage >= 1 ? { color: '#fff' } : {}}>Confirmed</span><span style={stage >= 2 ? { color: '#fff', fontWeight: 700 } : {}}>Cooking</span><span style={stage >= 3 ? { color: '#fff', fontWeight: 700 } : {}}>Ready</span><span style={stage >= 4 ? { color: '#fff', fontWeight: 700 } : {}}>Served</span></div></div>}
      </div>
      <div className="pbody" style={{ background: 'var(--surf)', gap: 12 }}>
        {liveStrip}
        {rejected.length > 0 && <div className="note r"><Icon n="alert" s={16} c="#D93F3F" />{rejected[rejected.length - 1].reject_reason || 'A waiter will come to help with your order.'}</div>}
        {(items.length > 0 || pendingO.length > 0) && <div className="card col" style={{ gap: 10, padding: 16 }}><span className="cap">At this table</span>
          {pendingO.flatMap(o => o.items.map(i => <div key={i.id} className="row between sm"><span className="ell"><b>{i.name}</b>{i.qty > 1 ? ` ×${i.qty}` : ''} <span className="mut">· {o.guest_name}</span></span><span className="pill">Waiter checking</span></div>))}
          {items.map(i => <div key={i.id} className="row between sm"><span className="ell"><b>{i.name}</b>{i.portion === 'half' ? ' · Half' : ''}{i.qty > 1 ? ` ×${i.qty}` : ''} <span className="mut">· {i.guest}</span></span><span className={`pill ${STATUS_TEXT[i.status][1]}`}>{STATUS_TEXT[i.status][0]}</span></div>)}</div>}
        {!orders.length && <div className="card col center" style={{ gap: 6 }}><span className="mut">Nothing ordered yet.</span><button className="btn pri full" onClick={() => setStep('menu')}>See the menu</button></div>}
        {data.call && <div className="note g"><Icon n="check" s={16} c="#0E7A5A" /><span>{data.call.ack_by ? <><b>{data.call.ack_by} is on the way</b> · {data.call.reason}</> : <><b>Waiter called</b> · {data.call.reason}. Someone will come shortly.</>}</span></div>}
        <div className="row" style={{ gap: 12, alignItems: 'stretch' }}>
          <button className="tile grow" onClick={() => setCalling(true)}><Icon n="bell" c="#0E7A5A" />Call waiter</button>
          <button className="tile grow" onClick={() => setStep('pay')}><Icon n="receipt" c="#0E7A5A" />Bill &amp; pay{data.bill && data.bill.total > 0 ? <span className="sm mut" style={{ fontWeight: 500 }}>{data.bill.remaining > 0 ? `${rs(data.bill.remaining)} to pay` : 'All paid'}</span> : null}</button>
        </div>
        {gamesOn && <button className="note k" style={{ padding: 16, flexDirection: 'column', alignItems: 'stretch', gap: 10, textAlign: 'left' }} onClick={() => setStep('games')}>
          <span className="row between"><span className="hf" style={{ fontSize: 17, fontWeight: 800 }}>Play while you wait</span><span className="xs nowrap" style={{ color: '#F5A524', fontWeight: 700 }}>{R.challenges ? 'VS OTHER TABLES' : 'FREE'}</span></span>
          <span className="sm" style={{ color: '#B9BEC7' }}>{R.games.includes('quiz') ? 'Food Quiz' : ''}{R.games.includes('memory') ? ' · Spice Match' : ''}{R.games.includes('ttt') ? ' · Tic-tac-toe' : ''}{R.prize ? ` · top table wins ${R.prize}` : ''}</span>
          <span className="btn pri md" style={{ width: '100%' }}><Icon n="game" s={18} c="#fff" />Play</span></button>}
        {R.wifi && <div className="card row" style={{ padding: 14 }}><Icon n="wifi" c="#0E7A5A" /><div className="col grow" style={{ gap: 1 }}><span className="xs mut">Wi-Fi · {R.wifi.ssid}</span><b style={{ fontFamily: 'ui-monospace,monospace' }}>{R.wifi.pass}</b></div><button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(R.wifi!.pass).then(() => toast.show('Wi-Fi password copied'), () => toast.show(R.wifi!.pass))}>Copy</button></div>}
        {guests.length > 0 && <div className="row sm mut" style={{ gap: 8 }}><span className="row" style={{ gap: 0 }}>{guests.map((g, i) => <span key={g.id} style={{ marginLeft: i ? -8 : 0, border: '2px solid #F5F6F8', borderRadius: '50%' }}><Av name={g.name} color={g.color} s={28} /></span>)}</span>{guests.map(g => g.name).join(', ')} at this table</div>}
      </div>
    </>;
  } else if (joined && step === 'pay') {
    body = <PayScreen b={data.bill!} me={data.me!} table={data.table?.number || table} R={R} pendingOrders={orders.some(o => o.status === 'pending')} busy={busy} err={err}
      online={!!data.online} rewards={data.rewards || null}
      onBack={() => setStep('status')} onRate={() => setStep('review')} onReceipt={() => setStep('receipt')}
      onRedeem={() => run(async () => { const r = await post<{ amount: number }>({ action: 'redeem' }); toast.show(`₹${r.amount} reward sent to staff to confirm`); await reload(); })}
      onPay={(body) => run(async () => {
        if (body.method === 'Online') {
          const { method: _m, ...rest } = body; void _m;
          const r = await payOnline(slug, rest, data.table?.number || table);
          if (!r) return;
          setLastPay({ amount: r.amount, tip: 0, method: 'Online', at: Date.now() }); setStep('paid'); await reload(); return;
        }
        const r = await post<{ amount: number; tip: number; method: string }>({ action: 'pay', ...body }); setLastPay({ ...r, at: Date.now() }); setStep('paid'); await reload();
      })} />;
  } else if (joined && step === 'receipt') {
    body = <ReceiptScreen slug={slug} canEmail={!!data.emailReceipts} onBack={() => setStep(lastPay ? 'paid' : 'pay')} />;
  } else if (joined && step === 'paid' && lastPay) {
    const b = data.bill!;
    body = <div className="pbody" style={{ paddingTop: 36 }}>
      <div className="col center" style={{ gap: 8 }}><span style={{ width: 76, height: 76, borderRadius: '50%', background: 'var(--g)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 10px #E7F4EF', animation: 'pop .4s' }}><Icon n="check" s={38} c="#fff" w={3} /></span>
        <span className="mut" style={{ marginTop: 12 }}>{lastPay.method === 'Online' ? 'Payment successful' : lastPay.method === 'Cash' ? 'A waiter is coming to collect' : 'Waiting for staff to confirm'}</span><span className="hf" style={{ fontSize: 36, fontWeight: 800 }}>{rs(lastPay.amount + lastPay.tip)}</span></div>
      <div className="box col" style={{ gap: 10 }}>
        <div className="kv"><span>Your items</span><span>{rs(lastPay.amount)}</span></div>
        {lastPay.tip > 0 && <div className="kv"><span>Tip for the staff</span><span>{rs(lastPay.tip)}</span></div>}
        <div className="kv"><span>Paid with</span><span>{lastPay.method}</span></div>
        <div className="kv"><span>Table · time</span><span>Table {data.table?.number} · {clock(lastPay.at)}</span></div>
        <div className="kv dash"><span>Still to pay at this table</span><b>{b.remaining > 0 ? rs(b.remaining) : 'Nothing, all paid'}</b></div>
      </div>
      {lastPay.method !== 'Cash' && lastPay.method !== 'Online' && <span className="xs mut center">Please pay at the counter. Staff will confirm once they see the money.</span>}
      <div className="col" style={{ marginTop: 'auto', gap: 10 }}><button className="btn pri lg full" onClick={() => setStep('review')}>Rate your meal</button><div className="row" style={{ gap: 10 }}><button className="btn ghost grow" onClick={() => setStep('receipt')}><Icon n="receipt" s={18} />Receipt</button><button className="btn ghost grow" onClick={() => setStep('status')}>Back to the table</button></div></div>
    </div>;
  } else if (joined && step === 'review') {
    body = <Review items={data.bill?.items || []} meId={data.me!.id} table={data.table?.number || table} name={R.name} busy={busy} err={err} onBack={() => setStep(lastPay ? 'paid' : 'status')}
      onSend={(r) => run(async () => { await post({ action: 'review', ...r }); save(`stars-${slug}`, r.stars); setStep('thanks'); })} />;
  } else if (joined && step === 'thanks') {
    const stars = load(`stars-${slug}`, 0);
    body = <div className="pbody" style={{ paddingTop: 40, gap: 18 }}>
      <div className="col center" style={{ gap: 6 }}><h1 className="hf" style={{ fontSize: 30, fontWeight: 800 }}>Thank you, {data.me?.name}!</h1><span className="mut">We hope to see you again at {R.name}</span></div>
      <RewardsCard slug={slug} rewards={data.rewards || null} earned={data.rewards ? Math.floor((data.bill?.myPaid || 0) / 10) * data.rewards.perTen : 0} onSaved={() => { toast.show('Your points are saved'); reload(); }} />
      {R.googleReview && stars >= 4 && <div className="card row"><span className="col grow" style={{ gap: 2 }}><b>Enjoyed it? Tell others</b><span className="sm mut">Post your review on Google too</span></span><a className="btn ghost sm" href={R.googleReview} target="_blank" rel="noopener noreferrer">Post</a></div>}
      {R.address && <div className="box row sm" style={{ gap: 8 }}><Icon n="pin" s={18} c="#0E7A5A" /><span>{R.address}</span></div>}
      <div style={{ marginTop: 'auto', gap: 10 }} className="col"><button className="btn ghost full" onClick={() => setStep('receipt')}><Icon n="receipt" s={18} />View receipt</button><button className="btn dark lg full" onClick={() => setStep('status')}>Done</button></div>
    </div>;
  } else {
    /* ---------- menu ---------- */
    const q = query.trim().toLowerCase();
    const match = (m: MenuItem) => (!vegOnly || m.veg) && (!noNuts || !m.allergens.includes('Nuts')) && (!mild || m.spice <= 1) && (!q || (m.name + ' ' + m.description).toLowerCase().includes(q));
    const shown = cats.map(c => ({ c, items: menu.filter(m => m.category === c && match(m)) })).filter(x => x.items.length);
    const curCat = shown.some(x => x.c === cat) ? cat : shown[0]?.c || '';
    const goCat = (c: string) => { setCat(c); document.getElementById('cat-' + c)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    body = <>
      <div className="ptop" style={{ paddingBottom: 10 }}>
        <div className="col grow" style={{ gap: 2 }}>
          <span className="row xs b" style={{ gap: 6, color: joined ? 'var(--g)' : 'var(--mut)' }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: joined ? 'var(--g)' : '#C9CDD4' }} />Table {data.table?.number}{joined ? ` · ${guests.length} guest${guests.length === 1 ? '' : 's'}` : ' · not joined'}</span>
          <h1 className="h1" style={{ fontSize: R.name.length > 18 ? 21 : 24 }}>{R.name}</h1>
        </div>
        <button className="ibtn line" aria-label="Search the menu" onClick={() => { setSearching(s => !s); setQuery(''); }}><Icon n={searching ? 'close' : 'search'} /></button>
        {joined && <button className="ibtn line" aria-label="Order status" onClick={() => setStep('status')} style={{ position: 'relative' }}><Icon n="receipt" />{activeOrders.length > 0 && <span style={{ position: 'absolute', top: 6, right: 6, width: 9, height: 9, borderRadius: '50%', background: 'var(--r)', border: '2px solid #fff' }} />}</button>}
      </div>
      {searching && <div style={{ padding: '0 20px 10px' }}><input className="in" autoFocus placeholder="Search dishes" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search dishes" /></div>}
      {!joined && <div style={{ padding: '0 20px 12px' }}><div style={{ borderRadius: 18, background: 'var(--k)', color: '#fff', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}><span style={{ width: 40, height: 40, borderRadius: 12, background: '#2A2F37', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={data.tableOpen ? 'lock' : 'clock'} c="#F5A524" /></span>
          <span className="col" style={{ gap: 3 }}><b>{data.tableOpen ? 'Enter your table code to order' : "Your table isn't open yet"}</b><span className="sm" style={{ color: '#B9BEC7', lineHeight: '19px' }}>{data.tableOpen ? 'Your waiter has the 4-digit code for this table.' : 'A waiter will seat you and give you a 4-digit code. Have a look at the menu meanwhile.'}</span></span></div>
        <div className="row" style={{ gap: 8 }}><button className="btn pri md grow" onClick={() => { if (data.tableOpen) setJoinOpen(true); else reload().then(() => toast.show('Not open yet. Ask your waiter.')); }}>{data.tableOpen ? 'Enter code' : 'I have a code'}</button><button className="btn md grow" style={{ border: '1.5px solid #3A3F47', color: '#fff' }} onClick={() => reload()}>Check again</button></div>
      </div></div>}
      {liveStrip}
      {R.deal && <div style={{ padding: '0 20px 12px' }}><div className="note s" style={{ alignItems: 'center' }}><span style={{ width: 36, height: 36, borderRadius: 10, background: '#F5A524', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="gift" s={18} c="#fff" /></span><span><b>{R.deal.name} for {rs(R.deal.price)}</b> with any thali or main<br /><span className="xs">Usually {rs(R.deal.usual)} · add it on the dish</span></span></div></div>}
      <div className="tabs" role="tablist" aria-label="Categories">{shown.map(x => <button key={x.c} role="tab" aria-selected={curCat === x.c} className={curCat === x.c ? 'on' : ''} onClick={() => goCat(x.c)}>{x.c}</button>)}</div>
      <div className="row" style={{ gap: 8, padding: '12px 20px 0', overflowX: 'auto' }}>
        {!allVeg && <button className={`chip ${vegOnly ? 'on' : ''}`} onClick={() => setVegOnly(!vegOnly)}><Veg />Veg only</button>}
        {allVeg && <span className="chip on" style={{ cursor: 'default' }}><Veg />Pure veg</span>}
        <button className={`chip ${noNuts ? 'on' : ''}`} onClick={() => setNoNuts(!noNuts)}>No nuts</button>
        <button className={`chip ${mild ? 'on' : ''}`} onClick={() => setMild(!mild)}>Mild</button>
      </div>
      <div style={{ padding: '4px 20px 24px' }}>
        {shown.length ? shown.map(x => <section key={x.c} id={'cat-' + x.c} style={{ scrollMarginTop: 130 }}><h2 className="h3" style={{ margin: '18px 0 2px' }}>{x.c}</h2>
          {x.items.map(m => { const n = qtyOf(m.id); return <div key={m.id} className={`dish ${m.sold_out ? 'out' : ''}`}>
            <button className="info" onClick={() => openDish(m)} aria-label={`${m.name}, details`}>
              <span className="row" style={{ gap: 6 }}><Veg veg={m.veg} />{m.label && <span className="pill s">{m.label}</span>}{m.sold_out && <span className="pill r">Sold out</span>}</span>
              <span className="nm">{m.name}</span><span className="pr">{m.price_half ? `${rs(m.price_half)} / ` : ''}{rs(m.price_full)}</span>
              <span className="ds">{m.description}{m.spice ? ` · ${spiceLabel(m.spice)}` : ''}{m.allergens.length ? ` · ${m.allergens.join(', ')}` : ''}</span></button>
            <div className="pic"><button onClick={() => openDish(m)} aria-hidden="true" tabIndex={-1} style={{ display: 'block' }}><DishPic m={m} /></button>
              {!m.sold_out && (n > 0 && joined ? <div className="add qty"><button onClick={() => bump(m, -1)} aria-label={`One less ${m.name}`}><Icon n="minus" s={16} /></button><b>{n}</b><button onClick={() => bump(m, 1)} aria-label={`One more ${m.name}`}><Icon n="plus" s={16} /></button></div>
                : <button className="add" onClick={() => joined ? (m.price_half || m.spice || (m.deal_eligible && R.deal) ? openDish(m) : bump(m, 1)) : (data.tableOpen ? setJoinOpen(true) : toast.show('Ordering opens when your waiter seats you'))} aria-label={`Add ${m.name}`}>ADD{(m.price_half || m.spice) && joined ? <sup style={{ fontSize: 11 }}>+</sup> : null}</button>)}</div>
          </div>; })}</section>) : <p className="mut" style={{ padding: '20px 0' }}>No dishes match. Try fewer filters.</p>}
      </div>
      <p className="xs mut center" style={{ padding: '0 20px 24px' }}>Designed and developed by <a href="https://deepakdohaiya.vercel.app" target="_blank" rel="noopener" style={{ color: 'var(--ink)', fontWeight: 700 }}>Deepak Dohaiya</a></p>
      {joined && cartQty > 0 && <button className="cartbar" onClick={() => setStep('cart')}><span className="col" style={{ gap: 1, textAlign: 'left' }}><b>{cartQty} item{cartQty > 1 ? 's' : ''} · {rs(cartTotal)}</b>{savings > 0 && <span className="xs" style={{ color: '#CDEBDF' }}>Includes {R.deal?.name} deal</span>}</span><span className="row b" style={{ gap: 4 }}>View order<Icon n="chev" s={18} c="#fff" /></span></button>}
    </>;
  }

  const m = dish ? menu.find(x => x.id === dish.id) : null;
  return <div className="ph">
    {body}
    {m && dish && <DishSheet m={m} d={dish} R={R} joined={joined} onChange={setDish} onClose={() => setDish(null)}
      onAdd={() => { addLine(m, dish.portion, dish.qty, m.spice ? dish.spice : '', dish.note.trim(), !!(m.deal_eligible && R.deal && dish.deal)); toast.show(`${m.name} added`); setDish(null); }}
      onJoin={() => { setDish(null); if (data.tableOpen) setJoinOpen(true); else toast.show('Ordering opens when your waiter seats you'); }} />}
    {calling && <CallSheet current={data.call || null} busy={busy} onClose={() => setCalling(false)} onCall={(reason, note) => run(async () => { await post({ action: 'call', reason, note }); await reload(); })} />}
    {foodHere && <FoodHere names={foodHere} table={data.table?.number || table} onKeep={() => setFoodHere(null)} onEat={() => { setFoodHere(null); setStep('status'); }} />}
    {inviteNode}
    {toast.node}
  </div>;
}

function etaText(orders: Order[], now: number) {
  let eta = 0;
  orders.filter(o => o.status === 'confirmed' && o.confirmed_at).forEach(o => o.items.forEach(i => { if (i.status === 'new' || i.status === 'cooking') eta = Math.max(eta, Date.parse(o.confirmed_at!) + (STATIONS[i.station]?.target || 10) * 60000); }));
  if (!eta) return '';
  const mins = Math.ceil((eta - now) / 60000);
  return mins > 0 ? `Ready in ~${mins} min` : 'Any minute now';
}

/* ---------------- dish sheet ---------------- */
function DishSheet({ m, d, R, joined, onChange, onClose, onAdd, onJoin }: { m: MenuItem; d: DishDraft; R: Rest; joined: boolean; onChange: (d: DishDraft) => void; onClose: () => void; onAdd: () => void; onJoin: () => void }) {
  const price = d.portion === 'half' && m.price_half ? m.price_half : m.price_full;
  const withDeal = !!(m.deal_eligible && R.deal && d.deal);
  return <Sheet onClose={onClose} label={m.name}>
    <div style={{ position: 'relative', margin: '-4px -20px 0', height: 170, display: 'flex', justifyContent: 'center', background: 'var(--surf)' }}>
      {m.photo_url ? <img src={m.photo_url} alt="" style={{ width: '100%', height: 170, objectFit: 'cover' }} /> : <Plate seed={m.name} size={420} h={170} r={0} />}
      <button className="ibtn" style={{ position: 'absolute', top: 12, right: 16, background: '#fff' }} onClick={onClose} aria-label="Close"><Icon n="close" s={18} /></button></div>
    <div className="col" style={{ gap: 6 }}>
      <span className="row xs mut" style={{ gap: 6 }}><Veg veg={m.veg} />{[m.spice ? `${spiceLabel(m.spice)} spice` : 'Not spicy', m.allergens.length ? `Contains ${m.allergens.join(', ').toLowerCase()}` : ''].filter(Boolean).join(' · ')}</span>
      <h2 className="h1">{m.name}</h2><p className="mut" style={{ lineHeight: '21px' }}>{m.description}</p></div>
    {m.price_half ? <div className="col" style={{ gap: 8 }}><b className="sm">Portion</b><div className="row" style={{ gap: 8 }}>{(['half', 'full'] as const).map(p => <button key={p} className={`opt ${d.portion === p ? 'right' : ''}`} style={{ justifyContent: 'space-between', minHeight: 48 }} onClick={() => onChange({ ...d, portion: p })}><b>{p === 'half' ? 'Half' : 'Full'}</b><span>{rs(p === 'half' ? m.price_half! : m.price_full)}</span></button>)}</div></div> : null}
    {m.spice ? <div className="col" style={{ gap: 8 }}><b className="sm">Spice</b><div className="row wrap" style={{ gap: 8 }}>{['Mild', 'Regular', 'Extra hot'].map(s => <button key={s} className={`chip ${d.spice === s ? 'on' : ''}`} onClick={() => onChange({ ...d, spice: s })}>{s}</button>)}</div></div> : null}
    {m.deal_eligible && R.deal && <button className="note s" style={{ alignItems: 'center', textAlign: 'left' }} onClick={() => onChange({ ...d, deal: !d.deal })}><span style={{ width: 22, height: 22, borderRadius: 6, border: d.deal ? 0 : '2px solid #B7791F', background: d.deal ? 'var(--g)' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{d.deal && <Icon n="check" s={14} c="#fff" w={3} />}</span><span className="grow"><b>Add {R.deal.name}</b><br /><span className="xs">Deal price, usually {rs(R.deal.usual)}</span></span><b>+{rs(R.deal.price)}</b></button>}
    <label className="field"><b className="sm">Note for the kitchen</b><input className="in" maxLength={60} placeholder="e.g. less oil, no onion" value={d.note} onChange={e => onChange({ ...d, note: e.target.value })} /></label>
    <div className="row" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 0, border: '1.5px solid var(--line)', borderRadius: 14, height: 52 }}><button style={{ width: 44, height: 50 }} onClick={() => onChange({ ...d, qty: Math.max(1, d.qty - 1) })} aria-label="One less"><Icon n="minus" s={18} /></button><b style={{ width: 24, textAlign: 'center' }}>{d.qty}</b><button style={{ width: 44, height: 50 }} onClick={() => onChange({ ...d, qty: Math.min(20, d.qty + 1) })} aria-label="One more"><Icon n="plus" s={18} /></button></div>
      {m.sold_out ? <button className="btn ghost grow" disabled>Sold out</button> : joined ? <button className="btn pri grow" style={{ justifyContent: 'space-between' }} onClick={onAdd}><span>Add item</span><span>{rs(price * d.qty + (withDeal ? R.deal!.price : 0))}</span></button> : <button className="btn dark grow" onClick={onJoin}>Join the table to order</button>}
    </div>
  </Sheet>;
}

/* ---------------- call waiter ---------------- */
function CallSheet({ current, busy, onClose, onCall }: { current: { reason: string; ack_by: string | null } | null; busy: boolean; onClose: () => void; onCall: (r: string, note: string) => void }) {
  const [reason, setReason] = useState('Water'), [note, setNote] = useState('');
  return <Sheet onClose={onClose} label="Call waiter">
    <div className="row between" style={{ alignItems: 'flex-start' }}><div className="col" style={{ gap: 4 }}><h2 className="h1">What do you need?</h2><span className="mut sm">Your waiter sees this straight away</span></div><button className="ibtn" onClick={onClose} aria-label="Close"><Icon n="close" s={18} /></button></div>
    {current ? <div className="note g" style={{ alignItems: 'center' }}><span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--g)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="check" s={16} c="#fff" w={3} /></span><span>{current.ack_by ? <><b>{current.ack_by} is on the way</b> · {current.reason}</> : <><b>Waiter called</b> · {current.reason}. Someone is coming.</>}</span></div> : <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 10 }}>{CALL_REASONS.map(r => <button key={r} onClick={() => setReason(r)} aria-pressed={reason === r} style={{ height: 92, borderRadius: 16, border: reason === r ? '2px solid var(--g)' : '1.5px solid var(--line)', background: reason === r ? 'var(--gl)' : '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13, fontWeight: reason === r ? 700 : 600, padding: 4 }}><Icon n={CALL_ICONS[r]} s={24} c={reason === r ? '#0E7A5A' : '#15181D'} />{r}</button>)}</div>
      <label className="field"><span className="lbl">Add a note (optional)</span><input className="in" maxLength={80} placeholder="e.g. two glasses, no ice" value={note} onChange={e => setNote(e.target.value)} /></label>
      <button className="btn pri lg full" disabled={busy} onClick={() => onCall(reason, note)}><Icon n="bell" c="#fff" />{busy ? 'Calling…' : 'Call waiter'}</button></>}
    {current && <button className="btn ghost full" onClick={onClose}>Close</button>}
  </Sheet>;
}

/* ---------------- pay ---------------- */
function PayScreen({ b, me, table, R, pendingOrders, busy, err, online, rewards, onBack, onPay, onRate, onReceipt, onRedeem }: { b: Bill; me: { id: string; name: string }; table: number; R: Rest; pendingOrders: boolean; busy: boolean; err: string; online: boolean; rewards: Rewards; onBack: () => void; onPay: (body: Record<string, unknown>) => void; onRate: () => void; onReceipt: () => void; onRedeem: () => void }) {
  const [split, setSplit] = useState<'mine' | 'equal' | 'custom'>('mine'), [custom, setCustom] = useState(''), [tip, setTip] = useState<0 | 5 | 10 | 15>(10), [method, setMethod] = useState(online ? 'Online' : 'UPI');
  void R;
  const methods: [string, string][] = [...(online ? [['Online', 'UPI apps or card, paid now'] as [string, string]] : []), ['UPI', online ? 'Scan the counter QR' : 'GPay, PhonePe, Paytm'], ['Card', 'At the counter'], ['Cash', 'A waiter will come']];
  const canRedeem = !!rewards?.member && rewards.member.points >= rewards.need;
  const base = split === 'mine' ? b.mine - b.myPaid : split === 'equal' ? b.total / Math.max(1, b.guestCount) - b.myPaid : Number(custom) || 0;
  const amount = Math.max(0, Math.min(b.remaining, Math.round(base))), tipAmt = Math.round(amount * tip / 100);
  const others = [...new Set(b.items.filter(i => i.guest_id !== me.id).map(i => i.guest_name))];
  return <>
    <div className="ptop bord"><button className="ibtn" aria-label="Back" onClick={onBack}><Icon n="back" /></button><div className="col" style={{ gap: 1 }}><h1 className="h2">Bill · {rs(b.total)}</h1><span className="sm mut">Table {table} · {b.guestCount} guest{b.guestCount === 1 ? '' : 's'} · {b.paid > 0 ? `${rs(b.paid)} paid` : 'nothing paid yet'}</span></div></div>
    <div className="pbody" style={{ background: 'var(--surf)' }}>
      {!b.items.length ? <div className="card mut">Nothing on the bill yet.{pendingOrders ? ' Your order is still being checked.' : ''}</div>
        : b.remaining <= 0 ? <div className="card col center"><Badge n="check" bg="#E7F4EF" c="#0E7A5A" s={60} r={30} /><b className="h3">The bill is fully paid</b><button className="btn pri full" onClick={onRate}>Rate your meal</button></div> : <>
          <div className="seg">{([['mine', 'My items'], ['equal', 'Split equally'], ['custom', 'Custom']] as const).map(([k, l]) => <button key={k} className={split === k ? 'on' : ''} onClick={() => setSplit(k)}>{l}</button>)}</div>
          <div className="card col" style={{ gap: 10, padding: 16 }}>{b.items.map(i => { const mine = i.guest_id === me.id; const on = split === 'equal' || (split === 'mine' && mine); return <div key={i.id} className="row sm" style={{ gap: 10 }}>
            <span style={{ width: 20, height: 20, borderRadius: 6, background: on ? 'var(--g)' : '#fff', border: on ? 0 : '1.5px solid #C9CDD4', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{on && <Icon n="check" s={13} c="#fff" w={3} />}</span>
            <span className="grow ell" style={{ color: on ? 'var(--ink)' : 'var(--mut)' }}>{i.name}{i.qty > 1 ? ` ×${i.qty}` : ''} <span className="mut">· {mine ? 'you' : i.guest_name}</span></span><span style={{ color: on ? 'var(--ink)' : 'var(--mut)' }}>{rs(i.unit_price * i.qty)}</span></div>; })}
            <GstLines g={b.gst} />
            {b.paid > 0 && <div className="kv dash"><span>Already paid</span><span style={{ color: 'var(--g)' }}>{rs(b.paid)}</span></div>}
            <span className="xs mut">{split === 'equal' ? `The total is split between ${b.guestCount} people.` : split === 'mine' ? 'You pay for what you ordered.' : 'Pay any amount up to what is left.'}</span>
            {split === 'custom' && <input className="in" inputMode="numeric" placeholder={`Amount in ₹ (up to ${rs(b.remaining)})`} value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, '').slice(0, 7))} />}</div>
          <div className="col" style={{ gap: 8 }}><b className="sm">Add a tip for the staff</b><div className="row" style={{ gap: 8 }}>{([0, 5, 10, 15] as const).map(t => <button key={t} className={`opt ${tip === t ? 'right' : ''}`} style={{ justifyContent: 'center', minHeight: 48, fontWeight: tip === t ? 700 : 500 }} onClick={() => setTip(t)}>{t ? `${t}%` : 'None'}</button>)}</div></div>
          {canRedeem && <div className="card row" style={{ gap: 12, background: 'var(--sl)', borderColor: '#F5D9A6' }}><Icon n="gift" c="#B7791F" /><span className="col grow" style={{ gap: 1 }}><b className="sm">Use ₹{rewards!.value} off from your points</b><span className="xs mut">{rewards!.member!.points} points · staff confirm it</span></span><button className="btn dark sm" disabled={busy || b.pending} onClick={onRedeem}>Use</button></div>}
          <div className="col" style={{ gap: 8 }}><b className="sm">Pay with</b><div className="card" style={{ padding: '4px 16px' }}>{methods.map(([pm, hint], i) => <button key={pm} className="row" style={{ width: '100%', padding: '14px 0', borderTop: i ? '1px solid var(--line2)' : 0 }} onClick={() => setMethod(pm)} aria-pressed={method === pm}>
            <span style={{ width: 20, height: 20, borderRadius: '50%', border: method === pm ? '6px solid var(--g)' : '2px solid #C9CDD4', boxSizing: 'border-box' }} /><b className="grow" style={{ textAlign: 'left' }}>{pm === 'Online' ? 'Pay online' : pm}</b><span className="xs mut">{hint}</span></button>)}</div></div>
          {method !== 'Cash' && method !== 'Online' && <span className="xs mut">{online ? 'Pay at the counter, and staff will confirm your share.' : 'Online payment isn\u2019t switched on here yet. Pay at the counter, and staff will confirm your share.'}</span>}
          {b.pending && <div className="note s" role="status"><Icon n="clock" s={16} c="#B7791F" />Your last payment is waiting for staff to confirm it.</div>}
          <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={onReceipt}><Icon n="receipt" s={16} />See the receipt</button>
          {err && <div className="note r" role="alert">{err}</div>}</>}
    </div>
    {b.items.length > 0 && b.remaining > 0 && <div className="pfoot"><div className="row between xs mut"><span>Your share {rs(amount)}{tipAmt ? ` + tip ${rs(tipAmt)}` : ''}</span><span>{others.length && amount < b.remaining ? `${others.slice(0, 2).join(', ')} pay${others.length === 1 ? 's' : ''} the rest` : ''}</span></div>
      <button className="btn pri lg full" disabled={busy || amount <= 0 || !!b.pending} onClick={() => onPay({ split, custom: split === 'custom' ? Number(custom) || 0 : undefined, tipPct: tip, method })}>{amount > 0 ? `Pay ${rs(amount + tipAmt)}${method === 'Cash' ? ' in cash' : method === 'Online' ? ' online' : ` with ${method}`}` : 'Nothing to pay for this split'}</button></div>}
  </>;
}

/* ---------------- review ---------------- */
function Review({ items, meId, table, name, busy, err, onBack, onSend }: { items: BillItem[]; meId: string; table: number; name: string; busy: boolean; err: string; onBack: () => void; onSend: (r: { stars: number; tags: string[]; comment: string; dishes: Record<string, 1 | -1> }) => void }) {
  const [stars, setStars] = useState(0), [tags, setTags] = useState<string[]>([]), [comment, setComment] = useState(''), [votes, setVotes] = useState<Record<string, 1 | -1>>({});
  const mine = [...new Set(items.filter(i => i.guest_id === meId).map(i => i.name.replace(' (deal)', '')))];
  const dishes = (mine.length ? mine : [...new Set(items.map(i => i.name.replace(' (deal)', '')))]).slice(0, 4);
  const words = ['', 'Not good', 'Could be better', 'Okay', 'Really good', 'Loved it!'];
  return <>
    <div className="ptop bord"><button className="ibtn" aria-label="Back" onClick={onBack}><Icon n="back" /></button><div className="col" style={{ gap: 1 }}><h1 className="h2">Rate your meal</h1><span className="sm mut">Table {table} · {name}</span></div></div>
    <div className="pbody">
      <div className="col center" style={{ gap: 6 }}><div className="stars">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => setStars(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}><Icon n="star" s={44} w={1.5} c={stars >= n ? '#F5A524' : '#D5D8DE'} fill={stars >= n ? '#F5A524' : '#fff'} /></button>)}</div><b>{words[stars] || 'Tap a star'}</b></div>
      <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>{REVIEW_TAGS.map(t => <button key={t} className={`chip ${tags.includes(t) ? 'on' : ''}`} onClick={() => setTags(x => x.includes(t) ? x.filter(y => y !== t) : [...x, t])}>{t}</button>)}</div>
      {dishes.length > 0 && <div className="col" style={{ gap: 0 }}><b className="sm" style={{ marginBottom: 2 }}>How were the dishes?</b>{dishes.map(d => <div key={d} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line2)' }}><span className="sm b ell">{d}</span><span className="row" style={{ gap: 8 }}>
        {([1, -1] as const).map(v => <button key={v} aria-label={`${v > 0 ? 'Liked' : "Didn't like"} ${d}`} aria-pressed={votes[d] === v} onClick={() => setVotes(o => { const n = { ...o }; if (n[d] === v) delete n[d]; else n[d] = v; return n; })} style={{ width: 40, height: 40, borderRadius: 12, border: votes[d] === v ? `2px solid ${v > 0 ? '#0E7A5A' : '#D93F3F'}` : '1.5px solid var(--line)', background: votes[d] === v ? (v > 0 ? 'var(--gl)' : 'var(--rl)') : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={v > 0 ? 'thumb' : 'thumbdown'} s={18} c={votes[d] === v ? (v > 0 ? '#0E7A5A' : '#D93F3F') : '#5F6672'} /></button>)}</span></div>)}</div>}
      <label className="field"><span className="lbl">Anything else? (optional)</span><textarea className="in" rows={3} maxLength={300} placeholder="Tell the restaurant what you loved or what to fix" value={comment} onChange={e => setComment(e.target.value)} /></label>
      {err && <div className="note r" role="alert">{err}</div>}
    </div>
    <div className="pfoot"><button className="btn pri lg full" disabled={!stars || busy} onClick={() => onSend({ stars, tags, comment, dishes: votes })}>{busy ? 'Sending…' : 'Send review'}</button><span className="xs mut center">Ratings of 3 stars or less go straight to the manager, so they can fix it while you&apos;re here</span></div>
  </>;
}

/* ---------------- food arrived ---------------- */
function FoodHere({ names, table, onKeep, onEat }: { names: string[]; table: number; onKeep: () => void; onEat: () => void }) {
  return <Sheet onClose={onKeep} label="Your food is here">
    <div className="col center" style={{ gap: 8 }}><Badge n="cutlery" bg="#FFF4DE" c="#B7791F" s={68} r={34} /><h2 className="h1" style={{ fontSize: 26 }}>Your food is here!</h2><span className="mut">It&apos;s on its way to Table {table} now</span></div>
    <div className="box col" style={{ gap: 8 }}>{names.map((n, i) => <div key={i} className="kv"><span style={{ color: 'var(--ink)' }}>{n}</span><b style={{ color: 'var(--g)' }}>Ready</b></div>)}</div>
    <span className="sm mut center">Your game is paused. Your progress is saved.</span>
    <div className="row" style={{ gap: 10 }}><button className="btn ghost grow" onClick={onKeep}>Keep playing</button><button className="btn pri grow" onClick={onEat}>Enjoy your meal</button></div>
  </Sheet>;
}

/* ---------------- simple full-screen states ---------------- */
function Simple({ icon, tone, title, text, action, brand }: { icon: string; tone: 'g' | 'r' | 's'; title: string; text?: string; action?: ReactNode; brand?: string }) {
  const c = { g: ['#E7F4EF', '#0E7A5A'], r: ['#FDECEC', '#D93F3F'], s: ['#FFF4DE', '#B7791F'] }[tone];
  return <div className="ph"><div className="pbody" style={{ paddingTop: 28 }}>{brand && <span className="hf b" style={{ fontSize: 18 }}>{brand}</span>}
    <div className="col center" style={{ gap: 12, paddingTop: 50 }}><Badge n={icon} bg={c[0]} c={c[1]} /><h1 className="h1" style={{ fontSize: 26 }}>{title}</h1>{text && <p className="mut" style={{ lineHeight: '22px' }}>{text}</p>}</div>
    {action && <div style={{ marginTop: 'auto' }} className="col">{action}</div>}</div></div>;
}
function BadQr({ name, table }: { name: string; table: number }) {
  return <div className="ph"><div className="pbody" style={{ paddingTop: 28, gap: 20 }}><span className="hf b" style={{ fontSize: 18 }}>{name}</span>
    <div className="col center" style={{ gap: 12, paddingTop: 30 }}><Badge n="qr" bg="#FFF4DE" c="#B7791F" /><h1 className="h1" style={{ fontSize: 26 }}>This QR code no longer works</h1><p className="mut" style={{ lineHeight: '22px' }}>The restaurant has replaced the code for Table {table}. It may be from an old photo or a sticker that&apos;s been swapped.</p></div>
    <div className="box col" style={{ gap: 14 }}>{[['Scan the code on your table', "It's on the stand or sticker in front of you"], ['Still not working?', "Ask any waiter, they'll get you set up"]].map(([a, b], i) => <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 12 }}><span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--k)', color: '#fff', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span><span className="sm" style={{ lineHeight: '20px' }}><b>{a}</b><br /><span className="mut">{b}</span></span></div>)}</div>
    <div className="row xs mut" style={{ marginTop: 'auto', alignItems: 'flex-start', gap: 10 }}><Icon n="shield" s={16} c="#0E7A5A" /><span>Staff have been told an old code was scanned. This keeps orders coming only from people at the table.</span></div></div></div>;
}
function Locked({ name, table, onBrowse, onRetry }: { name: string; table: number; onBrowse: () => void; onRetry: () => void }) {
  return <div className="ph"><div className="pbody" style={{ paddingTop: 28, gap: 20 }}><span className="hf b" style={{ fontSize: 18 }}>{name}</span>
    <div className="col center" style={{ gap: 12, paddingTop: 40 }}><Badge n="lock" bg="#FDECEC" c="#D93F3F" /><h1 className="h1" style={{ fontSize: 26 }}>Joining Table {table} is paused</h1><p className="mut" style={{ lineHeight: '22px' }}>Too many wrong table codes were tried. Your waiter can unlock the table in a tap.</p></div>
    <div className="col" style={{ marginTop: 'auto', gap: 10 }}><button className="btn ghost full" onClick={onBrowse}>Browse the menu</button><button className="btn pri lg full" onClick={onRetry}>Try again after unlocking</button></div></div></div>;
}
function Closed({ name, removed, seen, onNew }: { name: string; removed: boolean; seen: { items: BillItem[]; total: number; name: string } | null; onNew: () => void }) {
  const lines: Record<string, { qty: number; amt: number }> = {};
  (seen?.items || []).forEach(i => { const k = i.name + (i.portion === 'half' ? ' · Half' : ''); const l = (lines[k] ||= { qty: 0, amt: 0 }); l.qty += i.qty; l.amt += i.qty * i.unit_price; });
  return <div className="ph"><div className="pbody" style={{ paddingTop: 28, gap: 18 }}><span className="hf b" style={{ fontSize: 18 }}>{name}</span>
    <div className="col center" style={{ gap: 12, paddingTop: 24 }}><Badge n={removed ? 'user' : 'table'} bg="#E7F4EF" c="#0E7A5A" /><h1 className="h1" style={{ fontSize: 26 }}>{removed ? 'You were removed from this table' : 'This table is closed'}</h1><p className="mut" style={{ lineHeight: '22px' }}>{removed ? 'A staff member removed this phone. If that is a mistake, please ask your waiter.' : 'Thanks for dining with us. Here’s what your table had.'}</p></div>
    {!removed && Object.keys(lines).length > 0 && <div className="box col" style={{ gap: 9 }}>{Object.entries(lines).map(([k, l]) => <div key={k} className="kv"><span style={{ color: 'var(--ink)' }}>{k}{l.qty > 1 ? ` ×${l.qty}` : ''}</span><span>{rs(l.amt)}</span></div>)}<div className="kv dash b"><span style={{ color: 'var(--ink)' }}>Total</span><span>{rs(seen!.total)}</span></div></div>}
    <div className="col" style={{ marginTop: 'auto', gap: 10 }}><button className="btn pri lg full" onClick={onNew}>Start a new visit</button><span className="xs mut center">To order again, ask your waiter for a new table code</span></div></div></div>;
}
