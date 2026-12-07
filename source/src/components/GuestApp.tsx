'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, useLive, useNow, useToast } from './client';
import { CALL_REASONS, PAY_METHODS, QUIZ, REVIEW_TAGS, STATIONS, SWATCH, mmss, rs, spiceLabel, type MenuItem, type Order } from '@/lib/shared';

type Rest = { name: string; tagline: string; wifi: { ssid: string; pass: string } | null; deal: { name: string; price: number; usual: number } | null };
type Bill = { items: (Order['items'][number] & { guest_id: string; guest_name: string })[]; total: number; paid: number; remaining: number; mine: number; myPaid: number; guestCount: number; billRequested: boolean };
type Data = {
  mode: 'joined' | 'browse' | 'bad_qr' | 'no_table' | 'ended' | 'removed'; restaurant: Rest; menu?: MenuItem[]; table?: { number: number };
  tableOpen?: boolean; locked?: boolean; ended?: 'closed' | 'removed' | null; me?: { id: string; name: string; color: string };
  guests?: { id: string; name: string; color: string }[]; orders?: Order[]; bill?: Bill; call?: { reason: string; ack_by: string | null } | null;
  board?: { table: number; points: number; you: boolean }[]; staffChecks?: boolean; topics?: string[];
};
type CartLine = { k: string; id: string; name: string; portion: 'full' | 'half'; qty: number; price: number; spice: string; note: string; deal: boolean };
type Step = 'join' | 'menu' | 'dish' | 'cart' | 'track' | 'bill' | 'review' | 'done';

const rid = () => Math.random().toString(36).slice(2, 10);
function load<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } }
function save(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
const Photo = ({ m, cls }: { m: MenuItem; cls: string }) => m.photo_url ? <img className={cls} src={m.photo_url} alt="" /> : <span className={cls} style={{ background: SWATCH[m.name.length % SWATCH.length] }} aria-hidden="true" />;

export default function GuestApp({ slug, table, k }: { slug: string; table: number; k: string }) {
  const url = `/api/r/${slug}/guest?table=${table}&k=${encodeURIComponent(k)}`;
  const [poll, setPoll] = useState(15000);
  const { data, error, reload } = useLive<Data>(url, poll);
  const toast = useToast();
  const now = useNow(1000);
  const cartKey = `cart-${slug}-${table}`;
  const [step, setStep] = useState<Step>('menu');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cat, setCat] = useState('');
  const [veg, setVeg] = useState(false), [noNuts, setNoNuts] = useState(false);
  const [dish, setDish] = useState<{ id: string; portion: 'full' | 'half'; qty: number; spice: string; note: string; deal: boolean } | null>(null);
  const [code, setCode] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [split, setSplit] = useState<'mine' | 'equal' | 'custom'>('mine'), [custom, setCustom] = useState(''), [tip, setTip] = useState<0 | 5 | 10 | 15>(10), [method, setMethod] = useState('UPI');
  const [reason, setReason] = useState(CALL_REASONS[0]);
  const [quizI, setQuizI] = useState(0), [quizMsg, setQuizMsg] = useState('');
  const [stars, setStars] = useState(0), [tags, setTags] = useState<string[]>([]), [comment, setComment] = useState('');
  const [lastPay, setLastPay] = useState<{ amount: number; tip: number; method: string } | null>(null);
  const [wasJoined, setWasJoined] = useState(false);

  useEffect(() => { setCart(load(cartKey, [])); setName(load('guest-name', '')); setQuizI(load(`quiz-${slug}`, 0)); }, [cartKey, slug]);
  useEffect(() => { save(cartKey, cart); }, [cartKey, cart]);
  useEffect(() => {
    if (!data) return;
    setPoll(data.mode === 'browse' ? 6000 : 15000);
    if (data.mode === 'joined') setWasJoined(true);
    if (data.mode === 'browse' && data.tableOpen && step === 'menu' && !wasJoined) setStep('join');
  }, [data?.mode, data?.tableOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = data?.menu || [];
  const cats = useMemo(() => { const out: string[] = []; menu.forEach(m => { if (!out.includes(m.category)) out.push(m.category); }); return out; }, [menu]);
  const curCat = cats.includes(cat) ? cat : cats[0] || '';
  const joined = data?.mode === 'joined';
  const R = data?.restaurant;

  if (error && !data) return <Center title={error.code === 'no_table' ? "This table doesn't exist" : 'Could not load the menu'} text={error.message} />;
  if (!data || !R) return <Center title="Loading the menu…" />;
  if (data.mode === 'bad_qr') return <Center title="This QR code no longer works" text={`The restaurant has replaced the QR code for Table ${data.table?.number}. Please scan the code that's on the table now. Staff have been told an old code was scanned.`} />;
  if (data.mode === 'no_table' || data.mode === 'ended' || data.mode === 'removed') return <Center title={data.mode === 'removed' ? 'You were removed from this table' : 'Scan the QR code on your table'} text="To order, scan the QR code on your table and ask your waiter for the table code." />;
  if (data.mode === 'browse' && wasJoined && data.ended) return <Center title={data.ended === 'removed' ? 'You were removed from this table' : 'This table is closed'} text={data.ended === 'removed' ? 'A staff member removed this phone. If that is a mistake, please ask your waiter.' : `Thanks for visiting ${R.name}. To order again, ask your waiter to seat you and give you the new table code.`} action={<button className="btn dark full" onClick={() => { setWasJoined(false); setStep('menu'); }}>OK</button>} />;

  const header = (
    <div className="row between"><div><div className="g-h1">{R.name}</div><div className="small muted">{R.tagline}</div></div>
      <div className="row">{!!data.guests?.length && <div className="avs">{data.guests.map(g => <span key={g.id} className="av" style={{ background: g.color }} title={g.name}>{(g.name[0] || '?').toUpperCase()}</span>)}</div>}<span className="tpill">Table {data.table?.number}</span></div></div>
  );
  const pending = (data.orders || []).filter(o => o.status !== 'rejected' && o.items.some(i => i.status !== 'served')).length;
  const nav = joined && (
    <nav className="nav" aria-label="Guest">
      <button className={['menu', 'dish', 'cart'].includes(step) ? 'on' : ''} onClick={() => setStep('menu')}>Menu</button>
      <button className={step === 'track' ? 'on' : ''} onClick={() => setStep('track')}>Order status{pending ? <span className="cnt">{pending}</span> : null}</button>
      <button className={step === 'bill' ? 'on' : ''} onClick={() => setStep('bill')}>Bill</button>
    </nav>
  );
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); } };
  const addLine = (m: MenuItem, portion: 'full' | 'half', qty: number, spice: string, note: string, deal: boolean) => {
    const price = portion === 'half' && m.price_half ? m.price_half : m.price_full;
    setCart(c => { const same = c.find(l => l.id === m.id && l.portion === portion && l.spice === spice && l.note === note && l.deal === deal); return same ? c.map(l => l === same ? { ...l, qty: l.qty + qty } : l) : [...c, { k: rid(), id: m.id, name: m.name, portion, qty, price, spice, note, deal }]; });
    toast.show(`${m.name} added`);
  };
  const cartTotal = cart.reduce((s, l) => s + l.price * l.qty + (l.deal && R.deal ? R.deal.price : 0), 0);
  const cartQty = cart.reduce((s, l) => s + l.qty, 0);

  /* ----- screens ----- */
  let body: ReactNode = null;
  const effStep: Step = !joined && !['menu', 'dish', 'join'].includes(step) ? 'menu' : step;

  if (effStep === 'join') {
    body = <div className="pad col" style={{ gap: 16 }}>{header}
      {!data.tableOpen ? <><div className="card col"><b>Table {data.table?.number} isn&apos;t open yet</b><span className="muted">Your waiter opens the table when they seat you. You can look at the menu while you wait.</span></div><button className="btn dark full" onClick={() => setStep('menu')}>Browse the menu</button></>
        : data.locked ? <><div className="card col"><b className="err" style={{ fontSize: 15 }}>Joining this table is paused</b><span className="muted">Too many wrong table codes were tried. Please ask your waiter to unlock it.</span></div><button className="btn ghost full" onClick={() => setStep('menu')}>Browse the menu</button></>
        : <>
          <div className="col" style={{ gap: 6 }}><h2 style={{ fontSize: 20 }}>Join Table {data.table?.number}</h2><span className="muted">Enter the 4-digit table code from your waiter.</span></div>
          <label className="col" style={{ gap: 6 }}><span className="lbl">Table code</span><input className="field code" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="••••" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
          <label className="col" style={{ gap: 6 }}><span className="lbl">Your name</span><input className="field" maxLength={20} placeholder="So staff know who ordered" value={name} onChange={e => setName(e.target.value)} /></label>
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn pri big full" disabled={busy || code.length !== 4 || !name.trim()} onClick={() => run(async () => { await api(`/api/r/${slug}/guest`, { action: 'join', table, k, code, name: name.trim() }); save('guest-name', name.trim()); setCode(''); setStep('menu'); await reload(); })}>Join table</button>
          <div className="notice shield"><b>Why a code?</b> It proves you&apos;re at the table. A new code is made every time a table is seated, so a photo of the QR code can&apos;t be used to order from somewhere else.</div>
          <button className="btn ghost full" onClick={() => setStep('menu')}>Just browse the menu</button></>}
    </div>;
  } else if (effStep === 'dish' && dish) {
    const m = menu.find(x => x.id === dish.id);
    if (m) {
      const price = dish.portion === 'half' && m.price_half ? m.price_half : m.price_full, withDeal = !!(m.deal_eligible && R.deal && dish.deal);
      body = <>
        <div className="hero">{m.photo_url ? <img src={m.photo_url} alt={m.name} /> : <div className="fill" style={{ background: SWATCH[m.name.length % SWATCH.length] }} />}<button className="back" onClick={() => setStep('menu')} aria-label="Back to menu">‹</button></div>
        <div className="pad col" style={{ gap: 16 }}>
          <div className="col" style={{ gap: 6 }}><div className="row between"><h1 className="g-h1">{m.name}</h1><b style={{ fontSize: 18 }}>{rs(price)}</b></div><span className="muted">{m.description}</span></div>
          <div className="grid2"><div className="card col" style={{ gap: 8 }}><span className="lbl" style={{ margin: 0 }}>Allergens</span><div className="row wrapr" style={{ gap: 6 }}>{m.allergens.length ? m.allergens.map(a => <span key={a} className="tag">{a}</span>) : <span className="small muted">None listed</span>}</div></div>
            <div className="card col" style={{ gap: 8 }}><span className="lbl" style={{ margin: 0 }}>Spice level</span><b>{spiceLabel(m.spice)}</b></div></div>
          {m.price_half ? <div><div className="lbl">Portion</div><div className="grid2">{(['half', 'full'] as const).map(p => <button key={p} className={`opt ${dish.portion === p ? 'on' : ''}`} onClick={() => setDish({ ...dish, portion: p })}><span>{p === 'half' ? 'Half' : 'Full'}</span><span>{rs(p === 'half' ? m.price_half! : m.price_full)}</span></button>)}</div></div> : null}
          {m.spice ? <div><div className="lbl">How spicy?</div><div className="grid3">{['Mild', 'Regular', 'Extra hot'].map(s => <button key={s} className={`opt ${dish.spice === s ? 'on' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setDish({ ...dish, spice: s })}>{s}</button>)}</div></div> : null}
          {m.deal_eligible && R.deal ? <button className={`opt ${dish.deal ? 'on' : ''}`} style={{ height: 60 }} onClick={() => setDish({ ...dish, deal: !dish.deal })}><span className="col" style={{ gap: 2, textAlign: 'left' }}><span>Add {R.deal.name} for {rs(R.deal.price)}</span><span className="small muted">Deal · usually {rs(R.deal.usual)}</span></span><span>{dish.deal ? '✓ Added' : 'Add'}</span></button> : null}
          <label className="col" style={{ gap: 6 }}><span className="lbl" style={{ margin: 0 }}>Note for the kitchen</span><input className="field" maxLength={60} placeholder="e.g. less butter, no onion" value={dish.note} onChange={e => setDish({ ...dish, note: e.target.value })} /></label>
        </div>
        <div className="sticky row" style={{ gap: 10 }}>
          <div className="qty"><button onClick={() => setDish({ ...dish, qty: Math.max(1, dish.qty - 1) })} aria-label="One less">−</button><b>{dish.qty}</b><button onClick={() => setDish({ ...dish, qty: Math.min(20, dish.qty + 1) })} aria-label="One more">+</button></div>
          <button className="btn pri big" style={{ flex: 1 }} disabled={m.sold_out || !joined} onClick={() => { addLine(m, dish.portion, dish.qty, m.spice ? dish.spice : '', dish.note.trim(), withDeal); setStep('menu'); }}>{m.sold_out ? 'Sold out' : joined ? `Add · ${rs(price * dish.qty + (withDeal ? R.deal!.price : 0))}` : 'Join the table to order'}</button>
        </div></>;
    }
  } else if (effStep === 'cart') {
    body = <><div className="pad col" style={{ gap: 14 }}>{header}<h2 style={{ fontSize: 20 }}>Your order</h2>
      {!cart.length ? <><p className="muted">Your order is empty.</p><button className="btn dark full" onClick={() => setStep('menu')}>Back to menu</button></> : <>
        <div className="card col" style={{ gap: 12 }}>{cart.map(l => <div key={l.k} className="row between"><div className="col" style={{ gap: 2 }}><b>{l.name}{l.portion === 'half' ? ' (Half)' : ''}</b><span className="small muted">{[l.spice && l.spice !== 'Regular' ? l.spice : '', l.note, l.deal && R.deal ? `+ ${R.deal.name} (deal)` : ''].filter(Boolean).join(' · ')}</span><span className="small">{rs(l.price)} each</span></div>
          <div className="qty"><button onClick={() => setCart(c => c.flatMap(x => x.k !== l.k ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))} aria-label={`One less ${l.name}`}>−</button><b>{l.qty}</b><button onClick={() => setCart(c => c.map(x => x.k === l.k ? { ...x, qty: Math.min(20, x.qty + 1) } : x))} aria-label={`One more ${l.name}`}>+</button></div></div>)}
          <div className="row between" style={{ borderTop: '1px dashed var(--line)', paddingTop: 10 }}><b>Total</b><b>{rs(cartTotal)}</b></div></div>
        <div className="notice">{data.staffChecks ? 'A waiter checks new orders with one tap before they go to the kitchen.' : 'This order goes straight to the kitchen.'}</div>
        {err && <div className="err" role="alert">{err}</div>}</>}
    </div>
      {cart.length ? <div className="sticky"><button className="btn pri big full" disabled={busy} onClick={() => run(async () => { await api(`/api/r/${slug}/guest`, { action: 'order', items: cart.map(l => ({ id: l.id, portion: l.portion, qty: l.qty, spice: l.spice, note: l.note, deal: l.deal })) }); setCart([]); setStep('track'); await reload(); })}>Place order · {rs(cartTotal)}</button></div> : null}</>;
  } else if (effStep === 'track') {
    const orders = data.orders || [], items = data.bill?.items || [];
    let eta = 0; orders.filter(o => o.status === 'confirmed' && o.confirmed_at).forEach(o => o.items.forEach(i => { if (i.status === 'new' || i.status === 'cooking') eta = Math.max(eta, Date.parse(o.confirmed_at!) + (STATIONS[i.station]?.target || 10) * 60000); }));
    const pendingO = orders.some(o => o.status === 'pending');
    const [ring, sub, pct] = eta > now ? [<><b>{mmss(eta - now)}</b><span className="small muted">min left</span></>, 'Your food is cooking', 60]
      : items.some(i => i.status === 'new' || i.status === 'cooking') ? [<><b>…</b><span className="small muted">any minute</span></>, 'Almost ready', 85]
      : pendingO ? [<><b>…</b><span className="small muted">checking</span></>, 'A waiter is checking your order', 15]
      : items.some(i => i.status === 'ready') ? [<><b>✓</b><span className="small muted">ready</span></>, 'Food is ready and on its way', 95]
      : items.length ? [<><b>✓</b><span className="small muted">served</span></>, 'Everything is served. Enjoy!', 100] : [<><b>–</b><span className="small muted">no order</span></>, 'Nothing ordered yet', 0];
    const q = QUIZ[quizI % QUIZ.length];
    body = <div className="pad col" style={{ gap: 14 }}>{header}
      <div className="card row" style={{ gap: 16 }}><div className="ring" style={{ background: `conic-gradient(var(--acc) 0 ${pct}%, var(--line) ${pct}% 100%)` }}><div>{ring}</div></div><div className="col" style={{ gap: 4 }}><b style={{ fontSize: 18 }}>{sub}</b><span className="small muted">{orders.length} order{orders.length === 1 ? '' : 's'} at this table</span></div></div>
      {orders.map(o => <div key={o.id} className="card col" style={{ gap: 8 }}><div className="row between"><b>{o.guest_name}&apos;s order</b>{o.status === 'pending' ? <span className="st pending">Waiter checking</span> : o.status === 'rejected' ? <span className="st rejected">Not accepted</span> : null}</div>
        {o.status === 'rejected' && <span className="small err">{o.reject_reason}</span>}
        {o.items.map(i => <div key={i.id} className="row between small"><span>{i.qty} × {i.name}{i.portion === 'half' ? ' (Half)' : ''}</span>{o.status === 'confirmed' && <span className={`st ${i.status}`}>{{ new: 'Queued', cooking: 'Cooking', ready: 'Ready', served: 'Served' }[i.status]}</span>}</div>)}</div>)}
      {R.wifi && <div className="card row between"><div className="col" style={{ gap: 2 }}><span className="lbl" style={{ margin: 0 }}>Free Wi-Fi · {R.wifi.ssid}</span><b style={{ fontFamily: 'ui-monospace,monospace', fontSize: 16 }}>{R.wifi.pass}</b></div><button className="btn ghost" onClick={() => navigator.clipboard?.writeText(R.wifi!.pass).then(() => toast.show('Wi-Fi password copied'), () => toast.show(R.wifi!.pass))}>Copy</button></div>}
      <div className="qz col" style={{ gap: 10 }}><div className="row between"><b style={{ fontSize: 17 }}>Spice Quiz</b><span className="small" style={{ color: '#D9C6A5' }}>Question {quizI % QUIZ.length + 1} of {QUIZ.length}</span></div>
        <span>{q.q}</span><div className="grid3">{q.a.map((a, i) => <button key={a} className="ans" onClick={async () => { const qi = quizI % QUIZ.length; const n = quizI + 1; setQuizI(n); save(`quiz-${slug}`, n); try { const r = await api<{ right: boolean; correct: string }>(`/api/r/${slug}/guest`, { action: 'quiz', q: qi, answer: i }); setQuizMsg(r.right ? 'Correct! +1 point for your table.' : `Not quite. It was ${r.correct}.`); } catch { setQuizMsg(''); } }}>{a}</button>)}</div>
        {quizMsg && <span className="small" style={{ color: 'var(--acc2)' }}>{quizMsg}</span>}
        <div><div className="small" style={{ color: '#D9C6A5', marginBottom: 4 }}>Tables tonight</div>{(data.board || []).map(b => <div key={b.table} className="lbrow"><span>{b.you ? <b style={{ color: '#fff' }}>Table {b.table} (you)</b> : `Table ${b.table}`}</span><span>{b.points} pts</span></div>)}</div></div>
      <div className="card col"><b>Need something?</b>{data.call ? <span className="okm">{data.call.ack_by ? `${data.call.ack_by} is on the way.` : `Waiter called (${data.call.reason}). Someone will come shortly.`}</span>
        : <><div className="chips">{CALL_REASONS.map(r => <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}</div><button className="btn pri full" disabled={busy} onClick={() => run(async () => { await api(`/api/r/${slug}/guest`, { action: 'call', reason }); toast.show('Waiter called'); await reload(); })}>Call waiter</button></>}</div>
      <button className="btn dark full" onClick={() => run(async () => { await api(`/api/r/${slug}/guest`, { action: 'bill' }); setStep('bill'); await reload(); })}>Ask for the bill</button>
    </div>;
  } else if (effStep === 'bill') {
    const b = data.bill!;
    const base = split === 'mine' ? b.mine - b.myPaid : split === 'equal' ? b.total / Math.max(1, b.guestCount) - b.myPaid : Number(custom) || 0;
    const amount = Math.max(0, Math.min(b.remaining, Math.round(base))), tipAmt = Math.round(amount * tip / 100);
    const pendingO = (data.orders || []).some(o => o.status === 'pending');
    body = <><div className="pad col" style={{ gap: 14 }}>{header}<h2 style={{ fontSize: 20 }}>Bill</h2>
      {!b.items.length ? <p className="muted">Nothing on the bill yet.{pendingO ? ' Your order is still being checked.' : ''}</p> : <>
        <div className="card col" style={{ gap: 8 }}>{b.items.map(i => <div key={i.id} className="row between"><span>{i.qty} × {i.name} <span className="muted">· {i.guest_name}</span></span><span>{rs(i.unit_price * i.qty)}</span></div>)}
          <div className="row between" style={{ borderTop: '1px dashed var(--line)', paddingTop: 8, fontWeight: 800, fontSize: 16 }}><span>Total</span><span>{rs(b.total)}</span></div>
          {b.paid > 0 && <><div className="row between okm"><span>Paid so far</span><span>{rs(b.paid)}</span></div><div className="row between"><b>Left to pay</b><b>{rs(b.remaining)}</b></div></>}
          <span className="small muted">Prices include GST.{pendingO ? ' An order still being checked is not on the bill yet.' : ''}</span></div>
        {b.remaining <= 0 ? <><div className="card"><b className="okm" style={{ fontSize: 16 }}>The bill is fully paid</b></div><button className="btn pri big full" onClick={() => setStep('review')}>Rate your meal</button></> : <>
          <div><div className="lbl">How do you want to split?</div><div className="grid3">{([['mine', 'What I ordered'], ['equal', `Equal (${b.guestCount})`], ['custom', 'Custom']] as const).map(([key, l]) => <button key={key} className={`opt ${split === key ? 'on' : ''}`} style={{ justifyContent: 'center', fontSize: 13 }} onClick={() => setSplit(key)}>{l}</button>)}</div>
            {split === 'custom' && <input className="field" style={{ marginTop: 8 }} inputMode="numeric" placeholder="Amount in ₹" value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, '').slice(0, 7))} />}</div>
          <div><div className="lbl">Tip for the staff</div><div className="grid4">{([0, 5, 10, 15] as const).map(t => <button key={t} className={`opt ${tip === t ? 'on' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setTip(t)}>{t ? `${t}%` : 'No tip'}</button>)}</div></div>
          <div><div className="lbl">Pay with</div><div className="grid3">{PAY_METHODS.map(m => <button key={m} className={`opt ${method === m ? 'on' : ''}`} style={{ justifyContent: 'center', fontSize: 13 }} onClick={() => setMethod(m)}>{m}</button>)}</div></div>
          <div className="notice">{method === 'Cash' ? 'A waiter will come to collect the cash.' : 'Payments are simulated until a payment gateway is connected.'}</div>
          {err && <div className="err" role="alert">{err}</div>}</>}</>}
    </div>
      {b.items.length > 0 && b.remaining > 0 && <div className="sticky"><button className="btn pri big full" disabled={busy || amount <= 0} onClick={() => run(async () => { const r = await api<{ amount: number; tip: number; method: string }>(`/api/r/${slug}/guest`, { action: 'pay', split, custom: split === 'custom' ? Number(custom) || 0 : undefined, tipPct: tip, method }); setLastPay(r); setStep('review'); await reload(); })}>{amount > 0 ? `Pay ${rs(amount + tipAmt)}${tipAmt ? ` (incl. ${rs(tipAmt)} tip)` : ''}` : 'Nothing to pay for this split'}</button></div>}</>;
  } else if (effStep === 'review') {
    body = <div className="pad col" style={{ gap: 14 }}>
      {lastPay && <div className="card col" style={{ alignItems: 'center', textAlign: 'center', gap: 8 }}><div style={{ width: 52, height: 52, borderRadius: '50%', background: '#DCE7D8', color: 'var(--ok)', fontSize: 26, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✓</div>
        <b style={{ fontSize: 20 }}>{lastPay.method === 'Cash' ? 'Cash payment requested' : `Paid ${rs(lastPay.amount + lastPay.tip)}`}</b><span className="small muted">{lastPay.method}{lastPay.tip ? ` · includes ${rs(lastPay.tip)} tip` : ''} · Table {data.table?.number}</span></div>}
      <div className="card col" style={{ alignItems: 'center', textAlign: 'center', gap: 12 }}><h2 style={{ fontSize: 22 }}>How was your meal?</h2>
        <div className="row stars" style={{ gap: 2 }}>{[1, 2, 3, 4, 5].map(n => <button key={n} className={stars >= n ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}>★</button>)}</div>
        <div className="row wrapr" style={{ gap: 8, justifyContent: 'center' }}>{REVIEW_TAGS.map(t => <button key={t} className={`chip ${tags.includes(t) ? 'on' : ''}`} onClick={() => setTags(x => x.includes(t) ? x.filter(y => y !== t) : [...x, t])}>{t}</button>)}</div>
        <textarea className="field" maxLength={300} placeholder="Anything to add? (optional)" value={comment} onChange={e => setComment(e.target.value)} />
        {stars > 0 && stars <= 3 && <span className="small muted">Thanks for being honest. The manager sees this right away, so they can fix it before you leave.</span>}</div>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn pri big full" disabled={!stars || busy} onClick={() => run(async () => { await api(`/api/r/${slug}/guest`, { action: 'review', stars, tags, comment }); setStep('done'); })}>Send review</button>
      <button className="btn ghost full" onClick={() => setStep('done')}>Skip</button></div>;
  } else if (effStep === 'done') {
    const pts = lastPay ? Math.floor(lastPay.amount / 10) : 0;
    body = <div className="pad col" style={{ gap: 16, textAlign: 'center', alignItems: 'center', justifyContent: 'center', flex: 1 }}><div className="g-h1">Thank you{data.me ? `, ${data.me.name}` : ''}!</div><span className="muted">We hope to see you again at {R.name}.</span>
      {pts > 0 && <div className="card col" style={{ width: '100%' }}><b>+{pts} reward points</b><span className="small muted">1 point for every ₹10.</span></div>}
      <button className="btn ghost full" onClick={() => setStep('track')}>Back to the table</button></div>;
  } else {
    const list = menu.filter(m => m.category === curCat && (!veg || m.veg) && (!noNuts || !m.allergens.includes('Nuts')));
    body = <><div className="pad col" style={{ gap: 14 }}>{header}
      {!joined && <div className="banner"><div><b>Browsing only</b><div className="s">{data.tableOpen ? 'Enter the table code to order.' : 'Ordering opens once staff seat you.'}</div></div><button className="btn" style={{ background: 'var(--acc2)', color: 'var(--ink)', height: 44 }} onClick={() => { setStep('join'); reload(); }}>{data.tableOpen ? 'Enter code' : 'Check again'}</button></div>}
      <div className="chips">{cats.map(c => <button key={c} className={`chip ${curCat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="chips"><button className={`chip ${veg ? 'on' : ''}`} onClick={() => setVeg(!veg)}>Veg only</button><button className={`chip ${noNuts ? 'on' : ''}`} onClick={() => setNoNuts(!noNuts)}>No nuts</button></div>
      {R.deal && list.some(m => m.deal_eligible) && <div className="banner" style={{ background: 'var(--ok)' }}><div><b style={{ color: 'var(--acc2)', fontSize: 11, letterSpacing: 1 }}>DEAL</b><div>Add {R.deal.name} for {rs(R.deal.price)}</div><div className="s">Usually {rs(R.deal.usual)} · with any marked dish</div></div></div>}
      <div>{list.length ? list.map(m => <div key={m.id} className="dish" style={m.sold_out ? { opacity: .55 } : undefined}>
        <button className="row" style={{ flex: 1, gap: 12, textAlign: 'left' }} onClick={() => { setDish({ id: m.id, portion: 'full', qty: 1, spice: 'Regular', note: '', deal: m.deal_eligible }); setStep('dish'); }} aria-label={`${m.name} details`}><Photo m={m} cls="ph" />
          <span className="col" style={{ gap: 3 }}><span className="row" style={{ gap: 6 }}><span className={`veg ${m.veg ? '' : 'nv'}`} aria-label={m.veg ? 'Veg' : 'Non-veg'} /><span className="nm">{m.name}</span></span>
            <span className="small muted">{m.description}</span><span className="small muted">{[m.spice ? `${spiceLabel(m.spice)} spice` : '', m.allergens.join(', ')].filter(Boolean).join(' · ') || 'No common allergens'}</span>
            <span className="row" style={{ gap: 8 }}><b>{m.price_half ? `${rs(m.price_half)} / ` : ''}{rs(m.price_full)}</b>{m.sold_out && <span className="so">Sold out</span>}{m.deal_eligible && R.deal && <span className="tag">Deal</span>}</span></span></button>
        <button className="addb" disabled={m.sold_out} aria-label={`Add ${m.name}`} onClick={() => joined ? addLine(m, 'full', 1, '', '', false) : setStep('join')}>+</button></div>) : <p className="muted">No dishes match these filters.</p>}</div></div>
      {joined && cartQty > 0 && <div className="sticky"><button className="cartbar" onClick={() => setStep('cart')}><span>{cartQty} item{cartQty > 1 ? 's' : ''} · {rs(cartTotal)}</span><span className="o">Review order →</span></button></div>}</>;
  }
  return <div className="solo"><section className="p-guest"><div className="phone"><div className="screen">{body}{nav}</div></div></section>{toast.node}</div>;
}

function Center({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="solo"><section className="p-guest"><div className="phone"><div className="screen"><div className="pad col" style={{ gap: 14, flex: 1, justifyContent: 'center', textAlign: 'center' }}><div className="g-h1">{title}</div>{text && <span className="muted">{text}</span>}{action}</div></div></div></section></div>;
}
