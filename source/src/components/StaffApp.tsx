'use client';
import { useState } from 'react';
import { StaffGate, StaffTop, api, useNow, useToast } from './client';
import { Av, Icon, Modal, TBadge, Toggle, Veg } from './ui';
import { SoundButton, useAlertOn, useSound } from './alerts';
import { CATEGORY_ORDER, clock, rs, stationName, type Order, type Role } from '@/lib/shared';

type Sess = {
  id: string; party: number; code: string; failed: number; locked: boolean; openedAt: string; label: string; confirmAll: boolean; billRequested: boolean; openedBy: string;
  total: number; paid: number; tips: number; guests: { id: string; name: string; color: string; paid: number }[];
  orders: { id: string; status: string; created_at: string; guest: string; items: { name: string; qty: number; status: string; portion: string }[] }[];
  payments: { amount: number; tip: number; method: string; status: string; created_at: string; name: string }[];
};
type TableView = { id: string; number: number; seats: number; state: string; session: Sess | null };
type Data = {
  me: { name: string; role: Role }; restaurant: { name: string }; topics: string[]; tables: TableView[];
  alerts: { id: string; kind: string; message: string; created_at: string; table: number; locked: boolean; table_id: string | null }[];
  calls: { id: string; table: number; reason: string; note: string; created_at: string; ack_by: string | null; name: string }[];
  pending: Order[]; ready: Order[]; cash: { id: string; table: number; name: string; amount: number; tip: number; method: string; session_id: string; phone: string | null }[];
  stock: { id: string; name: string; category: string; station: string; sold_out: boolean; price: number; veg: boolean }[];
};
// colour strip, label
const STATE: Record<string, [string, string]> = { free: ['', 'Free'], seated: ['#0E7A5A', 'Seated'], ordering: ['#0E7A5A', 'New order'], waiting: ['#0E7A5A', 'Food coming'], eating: ['#2F6FDB', 'Eating'], help: ['#D93F3F', 'Needs you'], bill: ['#F5A524', 'Bill'], paid: ['#0E7A5A', 'Paid'] };

export default function StaffApp({ slug, view }: { slug: string; view: 'staff' | 'stock' }) {
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/staff`}>{(d, reload) => <>
    <StaffTop slug={slug} me={d.me} name={d.restaurant.name} current={view} />
    {view === 'stock' ? <Stock slug={slug} d={d} reload={reload} /> : <Floor slug={slug} d={d} reload={reload} />}
  </>}</StaffGate>;
}

function useAct(slug: string, reload: () => Promise<void>) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const act = async (body: Record<string, unknown>, msg?: string) => {
    const key = JSON.stringify(body); if (busy === key) return null; setBusy(key);
    try { const r = await api<Record<string, unknown>>(`/api/r/${slug}/staff`, body); if (msg) toast.show(msg); await reload(); return r; }
    catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); return null; } finally { setBusy(''); }
  };
  return { act, toast };
}
const since = (now: number, iso: string) => { const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

function Floor({ slug, d, reload }: { slug: string; d: Data; reload: () => Promise<void> }) {
  const now = useNow(15000);
  const { act, toast } = useAct(slug, reload);
  const [open, setOpen] = useState<string | null>(null);
  const [seat, setSeat] = useState<TableView | null>(null);
  const [seated, setSeated] = useState<{ table: number; code: string } | null>(null);
  const openT = d.tables.find(t => t.id === open) || null;
  const count = d.alerts.length + d.calls.length + d.pending.length + d.ready.length + d.cash.length;
  const qi = (n: number | string, c: string) => <TBadge n={n} c={c} s={44} />;
  const sound = useSound();
  useAlertOn(d.pending.map(o => o.id), sound.on, 'New order', n => `${n} new order${n > 1 ? 's' : ''} to check`);
  useAlertOn(d.calls.map(c => c.id), sound.on, 'Waiter call', n => `${n} table${n > 1 ? 's' : ''} asking for a waiter`, 'call');
  useAlertOn(d.ready.map(o => o.id), sound.on, 'Food ready', n => `${n} order${n > 1 ? 's' : ''} ready to serve`);
  useAlertOn(d.cash.map(c => c.id), sound.on, 'Payment to check', n => `${n} payment${n > 1 ? 's' : ''} to confirm`);
  return <div className="floor">
    <aside className="todo" aria-label="To do">
      <div className="row between"><h2 className="h2 row" style={{ gap: 8 }}>To do{count > 0 && <span className="pill" style={{ background: 'var(--r)', color: '#fff', minWidth: 26, justifyContent: 'center' }}>{count}</span>}</h2><SoundButton s={sound} /></div>
      {!count && <div className="box col center" style={{ padding: 24 }}><Icon n="check" s={28} c="#0E7A5A" w={3} /><b>All caught up</b><span className="sm mut">New orders, calls and payments show up here.</span></div>}
      {d.calls.map(c => <div key={c.id} className="qitem r"><div className="row">{qi(c.table, '#D93F3F')}<div className="col grow" style={{ gap: 1 }}><b>{c.reason === 'Bring the bill' ? 'Wants the bill' : `Needs ${c.reason.toLowerCase()}`}</b><span className="sm" style={{ color: 'var(--rt)' }}>{c.name} · {since(now, c.created_at)}{c.note ? ` · “${c.note}”` : ''}</span></div>
        {c.ack_by ? <button className="btn ghost sm" onClick={() => act({ action: 'callDone', callId: c.id })}>Done</button> : <button className="btn red sm" onClick={() => act({ action: 'callAck', callId: c.id }, 'The table can see you are coming')}>On my way</button>}</div>
        {c.ack_by && <span className="xs" style={{ color: 'var(--rt)' }}>{c.ack_by} is going</span>}</div>)}
      {d.pending.map(o => { const total = o.items.reduce((s, i) => s + i.qty * i.unit_price, 0); return <div key={o.id} className="qitem g"><div className="row">{qi(o.table_number || '', '#0E7A5A')}<div className="col grow" style={{ gap: 1 }}><b>New order{o.number ? ` #${o.number}` : ''} · {rs(total)}</b><span className="sm mut">{o.guest_name} · {since(now, o.created_at)}</span></div></div>
        <div className="col" style={{ gap: 4, paddingLeft: 4 }}>{o.items.map(i => <span key={i.id} className="sm">{i.qty}× {i.name}{i.portion === 'half' ? ' (Half)' : ''}{i.spice_pref ? <> · <b>{i.spice_pref}</b></> : null}{i.note && <span style={{ color: 'var(--sd)', display: 'block' }}>“{i.note}”</span>}</span>)}</div>
        <div className="row" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => act({ action: 'reject', orderId: o.id }, 'Order sent back. Please go to the table.')}>Reject</button><button className="btn pri sm grow" onClick={() => act({ action: 'confirm', orderId: o.id }, 'Sent to the kitchen')}>Send to kitchen</button></div></div>; })}
      {d.ready.map(o => <div key={o.id} className="qitem"><div className="row">{qi(o.table_number || '', '#15181D')}<div className="col grow" style={{ gap: 1 }}><b>{o.number ? `#${o.number} · ` : ''}Pick up from {[...new Set(o.items.filter(i => i.status === 'ready').map(i => stationName(i.station)))].join(' & ')}</b><span className="sm mut">{o.items.filter(i => i.status === 'ready').map(i => `${i.qty}× ${i.name}`).join(', ')}</span></div><button className="btn ghost sm" onClick={() => act({ action: 'served', orderId: o.id })}>Served</button></div></div>)}
      {d.cash.map(c => <div key={c.id} className="qitem s"><div className="row">{qi(c.table, '#F5A524')}<div className="col grow" style={{ gap: 1 }}><b>{c.method === 'Cash' ? 'Collect cash' : c.method === 'Reward' ? 'Reward discount' : `Check ${c.method} received`} · {rs(c.amount + c.tip)}</b><span className="sm" style={{ color: 'var(--st)' }}>{c.name}{c.tip ? ` · incl. ${rs(c.tip)} tip` : ''}{c.phone ? ` · ask for the number ending ${c.phone.slice(-4)}` : ''}</span></div></div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}><button className="btn ghost sm grow" onClick={() => act({ action: 'payNo', paymentId: c.id }, 'Payment removed')}>Not received</button><button className="btn dark sm grow" onClick={() => act({ action: 'cashOk', paymentId: c.id }, 'Payment confirmed')}>{c.method === 'Cash' ? 'Collected' : c.method === 'Reward' ? 'Apply' : 'Received'}</button></div></div>)}
      {d.alerts.map(a => <div key={a.id} className={`qitem ${a.kind === 'security' ? 's' : 'r'}`}><div className="row" style={{ alignItems: 'flex-start' }}><Icon n={a.kind === 'security' ? 'shield' : 'star'} s={20} c={a.kind === 'security' ? '#B7791F' : '#D93F3F'} /><span className="sm grow" style={{ lineHeight: '19px' }}>{a.message}</span></div>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>{a.locked && <button className="btn dark sm" onClick={() => { const t = d.tables.find(x => x.id === a.table_id); if (t?.session) act({ action: 'unlock', sessionId: t.session.id }, 'Table unlocked'); }}>Unlock table</button>}<button className="btn ghost sm" onClick={() => act({ action: 'dismiss', alertId: a.id })}>Dismiss</button></div></div>)}
    </aside>
    <main className="tables">
      <div className="row between wrap"><h2 className="h2">Tables</h2><div className="row wrap sm mut" style={{ gap: 14 }}>{[['#D5D8DE', 'Free'], ['#0E7A5A', 'Ordering'], ['#2F6FDB', 'Eating'], ['#F5A524', 'Bill'], ['#D93F3F', 'Needs you']].map(([c, l]) => <span key={l} className="row" style={{ gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{l}</span>)}</div></div>
      <div className="tgrid">{d.tables.map(t => { const s = t.session; const [c, label] = STATE[t.state] || ['', t.state]; if (!s) return <button key={t.id} className="tcard free" onClick={() => setSeat(t)}><span className="num" style={{ color: 'var(--mut)' }}>{t.number}</span><span className="col" style={{ gap: 2 }}><b style={{ color: 'var(--g)' }}>+ Seat guests</b><span className="sm mut">Free · {t.seats} seats</span></span></button>;
        const left = s.total - s.paid;
        return <button key={t.id} className="tcard" style={{ ['--tc' as string]: c }} onClick={() => setOpen(t.id)}>
          <span className="row between" style={{ alignItems: 'flex-start' }}><span className="num">{t.number}</span><span className="sm mut">{since(now, s.openedAt)}</span></span>
          <span className="col" style={{ gap: 2 }}><b style={{ color: t.state === 'help' ? 'var(--rd)' : 'var(--ink)' }}>{label}{t.state === 'bill' && left > 0 ? ` · ${rs(left)} left` : ''}{s.locked ? ' · locked' : ''}</b><span className="sm mut ell">{s.label ? `${s.label} · ` : ''}{s.guests.length ? `${s.guests.length} on app` : `code ${s.code}`} · {s.party} guests{s.total ? ` · ${rs(s.total)}` : ''}</span></span></button>; })}</div>
      {seated && <div className="card row wrap" style={{ gap: 20 }}><div className="col" style={{ gap: 2 }}><span className="sm mut b">Table {seated.table} · code for guests</span><span className="hf" style={{ fontSize: 40, fontWeight: 800, letterSpacing: 10 }}>{seated.code}</span></div><span className="sm mut grow">Tell the guests this code. They type it after scanning the QR on the table.</span><button className="btn ghost sm" onClick={() => setSeated(null)}>Done</button></div>}
    </main>
    {openT?.session && <TableDrawer t={openT} s={openT.session} now={now} act={act} onClose={() => setOpen(null)} />}
    {seat && <SeatModal t={seat} onClose={() => setSeat(null)} onSeat={async (party, label, confirmAll) => { const r = await act({ action: 'seat', tableId: seat.id, party, label, confirmAll }); if (r) { setSeated({ table: seat.number, code: String(r.code || '') }); setSeat(null); } }} />}
    {toast.node}
  </div>;
}

function TableDrawer({ t, s, now, act, onClose }: { t: TableView; s: Sess; now: number; act: (b: Record<string, unknown>, m?: string) => Promise<unknown>; onClose: () => void }) {
  const [closeArm, setCloseArm] = useState(false);
  const left = s.total - s.paid;
  const events = [
    ...s.orders.map(o => ({ at: o.created_at, title: `Order · ${o.status === 'pending' ? 'waiting for you' : o.status === 'rejected' ? 'rejected' : o.items.every(i => i.status === 'served') ? 'served' : o.items.some(i => i.status === 'ready') ? 'ready' : 'in the kitchen'}`, sub: `${o.guest}: ${o.items.map(i => `${i.name}${i.qty > 1 ? ' ×' + i.qty : ''}`).join(', ')}`, c: o.status === 'pending' ? '#F5A524' : o.status === 'rejected' ? '#D93F3F' : '#0E7A5A' })),
    ...s.payments.map(p => ({ at: p.created_at, title: `Payment · ${p.name}`, sub: `${rs(p.amount)} by ${p.method}${p.tip ? `, ${rs(p.tip)} tip` : ''}${p.status === 'pending' ? ' · cash to collect' : ''}`, c: '#F5A524' })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return <>
    <div className="drawerbg" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-label={`Table ${t.number}`}>
      <div className="row" style={{ padding: '18px 22px', borderBottom: '1px solid var(--line2)', gap: 14 }}><TBadge n={t.number} c="#0E7A5A" s={52} /><span className="col grow" style={{ gap: 2 }}><h2 className="h2">Table {t.number}{s.label ? ` · ${s.label}` : ''}</h2><span className="sm mut">{t.seats} seats · {s.party} guests · seated {clock(s.openedAt)}{s.openedBy ? ` by ${s.openedBy}` : ''} · {since(now, s.openedAt)}</span></span><button className="ibtn" onClick={onClose} aria-label="Close"><Icon n="close" s={18} /></button></div>
      <div className="col grow" style={{ overflow: 'auto', padding: '16px 22px', gap: 16 }}>
        <div className="row" style={{ gap: 12, alignItems: 'stretch' }}>
          <div className="col grow" style={{ borderRadius: 16, background: 'var(--k)', color: '#fff', padding: '14px 16px', gap: 4 }}><span className="xs" style={{ color: '#B9BEC7' }}>Table code</span><span className="hf" style={{ fontSize: 32, fontWeight: 800, letterSpacing: 8 }}>{s.code}</span></div>
          <div className="col" style={{ width: 150, borderRadius: 16, background: s.locked ? 'var(--rl)' : 'var(--sl)', padding: '14px 16px', gap: 4 }}><span className="xs" style={{ color: s.locked ? 'var(--rt)' : 'var(--st)' }}>{s.locked ? 'Joining locked' : 'Wrong code tries'}</span><span className="hf" style={{ fontSize: 28, fontWeight: 800, color: s.locked ? 'var(--rd)' : 'var(--st)' }}>{s.failed} <span style={{ fontSize: 14, fontWeight: 600 }}>of 5</span></span></div>
        </div>
        {s.locked && <button className="btn dark full" onClick={() => act({ action: 'unlock', sessionId: s.id }, 'Table unlocked')}>Unlock joining</button>}
        <div className="col" style={{ gap: 0 }}><div className="row between"><b>Guests at this table</b><span className="sm mut">{s.guests.length} phone{s.guests.length === 1 ? '' : 's'} joined</span></div>
          {!s.guests.length && <span className="sm mut" style={{ padding: '8px 0' }}>No phones yet. Give them the code above.</span>}
          {s.guests.map(g => <div key={g.id} className="row" style={{ padding: '8px 0' }}><Av name={g.name} color={g.color} /><span className="col grow" style={{ gap: 0 }}><b className="sm">{g.name}</b><span className="xs mut">{g.paid ? `paid ${rs(g.paid)}` : 'not paid yet'}</span></span><button className="btn danger sm" style={{ height: 34 }} onClick={() => act({ action: 'kick', guestId: g.id }, `${g.name} removed`)}>Remove</button></div>)}</div>
        <div className="col" style={{ gap: 0 }}><b style={{ marginBottom: 10 }}>Timeline</b>
          {!events.length && <span className="sm mut">Nothing ordered yet.</span>}
          {events.map((e, i) => <div key={i} className="tl"><span className="dotc"><i style={{ background: e.c }} />{i < events.length - 1 && <b />}</span><span className="col grow" style={{ gap: 2, paddingBottom: 12 }}><span className="row between"><b className="sm">{e.title}</b><span className="xs mut">{clock(e.at)}</span></span><span className="sm mut">{e.sub}</span></span></div>)}</div>
        <div className="box col" style={{ gap: 6 }}><div className="kv"><span>Bill total</span><b>{rs(s.total)}</b></div><div className="kv"><span>Paid so far</span><span>{rs(s.paid)}{s.tips ? ` + ${rs(s.tips)} tip` : ''}</span></div><div className="kv"><span>Left to pay</span><b style={{ color: left > 0 ? 'var(--sd)' : 'var(--g)' }}>{left > 0 ? rs(left) : 'Nothing'}</b></div></div>
        {closeArm && <div className="note r col" style={{ alignItems: 'stretch' }}><b>Close Table {t.number}?</b><span className="sm">{left > 0 ? `${rs(left)} is still unpaid. It stays in Reports as due.` : 'Guests’ phones will stop working for this table.'}</span><div className="row" style={{ gap: 8 }}><button className="btn ghost sm grow" onClick={() => setCloseArm(false)}>Keep open</button><button className="btn red sm grow" onClick={async () => { await act({ action: 'close', sessionId: s.id }, `Table ${t.number} closed`); onClose(); }}>Close table</button></div></div>}
      </div>
      <div className="row" style={{ padding: '14px 22px 18px', borderTop: '1px solid var(--line2)', gap: 10 }}>
        <button className="btn ghost md grow" onClick={() => act({ action: 'newCode', sessionId: s.id }, 'New code made. The old one stops working.')}><Icon n="refresh" s={18} />New code</button>
        <button className="btn soft md grow" disabled={left <= 0} onClick={() => act({ action: 'cashFull', sessionId: s.id }, 'Marked as paid in cash')}>Paid in cash</button>
        <button className="btn dark md grow" onClick={() => setCloseArm(true)}>Close table</button>
      </div>
    </aside>
  </>;
}

function SeatModal({ t, onClose, onSeat }: { t: TableView; onClose: () => void; onSeat: (party: number, label: string, confirmAll: boolean) => void }) {
  const [party, setParty] = useState(Math.min(2, t.seats)), [label, setLabel] = useState(''), [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  return <Modal label={`Seat guests at Table ${t.number}`} onClose={onClose}>
    <div className="col" style={{ gap: 4 }}><h2 className="h2">Seat guests at Table {t.number}</h2><span className="sm mut">Opens the table and makes a new 4-digit code for their phones</span></div>
    <div className="col" style={{ gap: 8 }}><b className="sm">How many people?</b><div className="row" style={{ gap: 14 }}><button className="btn ghost" style={{ width: 56, height: 56, fontSize: 26, padding: 0 }} onClick={() => setParty(Math.max(1, party - 1))} aria-label="Fewer">−</button><span className="hf" style={{ width: 54, textAlign: 'center', fontSize: 34, fontWeight: 800 }}>{party}</span><button className="btn pri" style={{ width: 56, height: 56, fontSize: 26, padding: 0 }} onClick={() => setParty(Math.min(30, party + 1))} aria-label="More">+</button><span className="sm mut">Table has {t.seats} seats</span></div></div>
    <label className="field"><b className="sm">Name for the table <span className="mut" style={{ fontWeight: 500 }}>(optional)</span></b><input className="in" maxLength={30} placeholder="e.g. Mehta family" value={label} onChange={e => setLabel(e.target.value)} /></label>
    <div className="row" style={{ padding: '12px 14px', borderRadius: 14, border: '1.5px solid var(--line)' }}><span className="col grow" style={{ gap: 2 }}><b className="sm">Check every order before the kitchen</b><span className="xs mut">Good for large groups or first-time guests</span></span><Toggle on={all} onChange={setAll} label="Check every order" /></div>
    <div className="row" style={{ gap: 10 }}><button className="btn ghost" style={{ width: 120 }} onClick={onClose}>Cancel</button><button className="btn pri grow" disabled={busy} onClick={async () => { setBusy(true); await onSeat(party, label.trim(), all); setBusy(false); }}>{busy ? 'Opening…' : 'Seat and show code'}</button></div>
  </Modal>;
}

function Stock({ slug, d, reload }: { slug: string; d: Data; reload: () => Promise<void> }) {
  const { act, toast } = useAct(slug, reload);
  const [cat, setCat] = useState('All'), [q, setQ] = useState('');
  const cats = [...new Set(d.stock.map(s => s.category))].sort((a, b) => (CATEGORY_ORDER.indexOf(a) + 99) % 99 - (CATEGORY_ORDER.indexOf(b) + 99) % 99);
  const out = d.stock.filter(s => s.sold_out);
  const list = d.stock.filter(s => (cat === 'All' || (cat === 'Sold out' ? s.sold_out : s.category === cat)) && (!q || s.name.toLowerCase().includes(q.toLowerCase())));
  return <div className="col" style={{ padding: '22px 24px', gap: 16, maxWidth: 1100 }}>
    <div className="row wrap" style={{ gap: 14 }}><span className="col grow" style={{ gap: 2 }}><h1 className="h1">Menu stock</h1><span className="sm mut">Turn a dish off and guests see “Sold out” straight away</span></span>
      <label className="row" style={{ width: 300, height: 48, borderRadius: 12, border: '1.5px solid var(--line)', background: '#fff', padding: '0 14px', gap: 10 }}><Icon n="search" s={18} c="#5F6672" /><input type="search" placeholder="Find a dish" value={q} onChange={e => setQ(e.target.value)} style={{ border: 0, outline: 0, flex: 1, background: 'transparent', fontSize: 15 }} aria-label="Find a dish" /></label></div>
    <div className="row wrap" style={{ gap: 8 }}>{['All', ...(out.length ? ['Sold out'] : []), ...cats].map(c => <button key={c} className={`chip dark ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}{c === 'All' ? ` ${d.stock.length}` : c === 'Sold out' ? ` ${out.length}` : ''}</button>)}</div>
    {out.length > 0 && <div className="note r" style={{ alignItems: 'center' }}><Icon n="alert" s={18} c="#D93F3F" /><span><b>{out.length} dish{out.length > 1 ? 'es are' : ' is'} sold out:</b> {out.map(o => o.name).join(', ')}. Turn {out.length > 1 ? 'them' : 'it'} back on when ready.</span></div>}
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}><table className="table"><thead><tr><th style={{ width: 28 }} /><th>Dish</th><th className="hide-s">Category</th><th className="hide-s">Station</th><th>Price</th><th>Status</th><th style={{ width: 70 }}>On</th></tr></thead>
      <tbody>{list.map(s => <tr key={s.id} style={{ background: s.sold_out ? '#FCFCFD' : '#fff' }}><td><Veg veg={s.veg} /></td><td><b style={{ color: s.sold_out ? 'var(--mut)' : 'var(--ink)' }}>{s.name}</b></td><td className="mut hide-s">{s.category}</td><td className="mut hide-s">{stationName(s.station)}</td><td>{rs(s.price)}</td><td><b style={{ color: s.sold_out ? 'var(--rd)' : 'var(--gd)', fontSize: 13 }}>{s.sold_out ? 'Sold out' : 'Available'}</b></td>
        <td><Toggle on={!s.sold_out} label={`${s.name} available`} onChange={on => act({ action: 'stock', itemId: s.id, soldOut: !on }, on ? `${s.name} is back on` : `${s.name} marked sold out`)} /></td></tr>)}
        {!list.length && <tr><td colSpan={7} className="mut">No dishes match.</td></tr>}</tbody></table></div>
    {toast.node}
  </div>;
}
