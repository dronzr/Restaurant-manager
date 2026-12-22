'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StaffGate, api, signOut, useToast } from './client';
import { qrDataUrl } from './qr';
import { DishPic, Icon, Plate, Toggle, Veg } from './ui';
import { MoreSettingsCards, type KeyFlags, type MoreSettings } from './OwnerMore';
import { ALLERGENS, CATEGORY_ORDER, ROLES, STATIONS, clock, mins, rs, spiceLabel, stationName, type MenuItem, type Role } from '@/lib/shared';

type Report = {
  from: number; to: number; sales: number; rewards?: number; gst?: number; tips: number; visits: number; guests: number; orders: number; avgBill: number; avgKitchenMs: number; avgRating: number | null;
  byDay: Record<string, number>; byHour: Record<string, number>; dishes: Record<string, { qty: number; revenue: number }>; methods: Record<string, number>; splitTables: number;
  likes: Record<string, { up: number; down: number }>;
  history: { id: string; table: number; party: number; opened_at: string; closed_at: string | null; total: number; paid: number; items: { name: string; qty: number; price: number; guest: string }[]; payments: { amount: number; tip: number; method: string; status: string }[]; reviews: { stars: number; tags: string[]; comment: string; name: string }[] }[];
};
type BoardRow = { table: number; team: string; points: number; wins: number; left: boolean };
type Settings = { name: string; tagline: string; address: string; wifi_ssid: string; wifi_pass: string; confirm_every: boolean; deal_on: boolean; deal_item_id: string | null; deal_price: number; games_on: boolean; games: string[]; challenges_on: boolean; prize: string; prize_time: string; pause_on_food: boolean; google_review_url: string };
type Data = {
  me: { name: string; role: Role }; restaurant: { name: string }; topics: string[];
  report?: Report; live?: { openTables: number; calls: number }; board?: BoardRow[]; prize?: { prize: string; time: string } | null; alerts?: { id: string; kind: string; message: string; created_at: string }[];
  menu?: MenuItem[]; tables?: { id: string; number: number; seats: number; url: string; seated: boolean }[]; staff?: { id: string; name: string; role: Role; lastSeat: string | null }[];
  settings?: Settings & MoreSettings; openTables?: number; keys?: KeyFlags; webhookUrl?: string; members?: number;
};
type Section = 'overview' | 'reports' | 'menu' | 'tables' | 'staff' | 'settings';
const NAV: [Section, string, string][] = [['overview', 'Overview', 'home'], ['reports', 'Reports', 'chart'], ['menu', 'Menu', 'menu'], ['tables', 'Tables & QR codes', 'qr'], ['staff', 'Staff', 'users'], ['settings', 'Settings', 'gear']];
const TZ = new Date().getTimezoneOffset();

export default function OwnerApp({ slug }: { slug: string }) {
  const params = new URLSearchParams(location.search);
  const [sec, setSec] = useState<Section>((params.get('s') as Section) || 'overview');
  const [range, setRange] = useState(params.get('range') || 'week');
  const go = (s: Section, extra = '') => { setSec(s); history.replaceState(null, '', `?r=${slug}&v=owner&s=${s}${extra}`); window.scrollTo(0, 0); };
  const q = sec === 'overview' ? 'today' : sec === 'reports' ? `reports&range=${range}` : sec;
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/owner?section=${q}&tz=${TZ}`} poll={30000}>{(d, reload) =>
    <div className="owner">
      <nav className="onav" aria-label="Owner sections">
        <span className="hf brandn" style={{ fontSize: 20, fontWeight: 800, padding: '0 10px 18px' }}>{d.restaurant.name}</span>
        {NAV.map(([k, l, i]) => <a key={k} href={`?r=${slug}&v=owner&s=${k}`} className={sec === k ? 'on' : ''} onClick={e => { e.preventDefault(); go(k); }}><Icon n={i} s={18} />{l}</a>)}
        <a href={`?r=${slug}&v=orders`}><Icon n="list" s={18} />All orders</a>
        <a href={`?r=${slug}&v=staff`}><Icon n="table" s={18} />Floor</a>
        <a href={`?r=${slug}&v=kitchen`}><Icon n="cutlery" s={18} />Kitchen</a>
        <a href={`?r=${slug}&v=display`} target="_blank" rel="noopener"><Icon n="tv" s={18} />Waiting display</a>
        <span className="me col" style={{ marginTop: 'auto', padding: '12px 10px 0', borderTop: '1px solid var(--line2)', gap: 2 }}><b className="sm">{d.me.name}</b><span className="xs mut">{ROLES[d.me.role]} · <button className="xs" style={{ color: 'var(--g)', textDecoration: 'underline' }} onClick={() => signOut(slug)}>Sign out</button></span></span>
      </nav>
      <main className="omain">
        {sec === 'overview' && d.report && <Overview slug={slug} d={d} reload={reload} go={(r) => { setRange(r); go('reports', `&range=${r}`); }} />}
        {sec === 'reports' && d.report && <Reports r={d.report} range={range} setRange={r => { setRange(r); history.replaceState(null, '', `?r=${slug}&v=owner&s=reports&range=${r}`); }} />}
        {sec === 'menu' && d.menu && <Menu slug={slug} menu={d.menu} reload={reload} />}
        {sec === 'tables' && d.tables && <Tables slug={slug} tables={d.tables} reload={reload} />}
        {sec === 'staff' && d.staff && <Staff slug={slug} staff={d.staff} reload={reload} />}
        {sec === 'settings' && d.settings && <SettingsPage slug={slug} s={d.settings} menu={d.menu || []} open={d.openTables || 0} reload={reload} more={{ keys: d.keys!, webhookUrl: d.webhookUrl || '', members: d.members || 0 }} />}
        {!(d.report || d.menu || d.tables || d.staff || d.settings) && <div className="spin" />}
      </main>
    </div>}</StaffGate>;
}

function Header({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return <div className="row wrap" style={{ alignItems: 'flex-end', gap: 16 }}><span className="col grow" style={{ gap: 4 }}><h1 className="hf" style={{ fontSize: 28, fontWeight: 800 }}>{title}</h1>{sub && <span className="sm mut">{sub}</span>}</span>{children}</div>;
}
const Kpi = ({ l, v, sub }: { l: string; v: ReactNode; sub?: string }) => <div className="kpi"><span className="sm mut">{l}</span><div className="v">{v}</div>{sub && <span className="xs mut">{sub}</span>}</div>;
function Bars({ data }: { data: [string, number][] }) {
  const mx = Math.max(1, ...data.map(d => d[1]));
  const hi = data.reduce((a, d, i) => d[1] > data[a][1] ? i : a, 0);
  const k = (n: number) => n >= 1000 ? `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : rs(n);
  return <div className="bars">{data.map(([l, v], i) => <div key={l + i}><span className="xs mut">{v ? k(v) : ''}</span><i className={i === hi && v ? 'hi' : ''} style={{ height: `${Math.max(2, (v / mx) * 150)}px` }} /><span className="xs mut nowrap">{l}</span></div>)}</div>;
}
function useOwnerAct(slug: string, reload: () => Promise<void>) {
  const toast = useToast();
  const act = async (b: Record<string, unknown>, msg?: string, path = 'owner') => { try { await api(`/api/r/${slug}/${path}`, b); if (msg) toast.show(msg); await reload(); return true; } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); return false; } };
  return { act, toast };
}

/* ---------------- overview ---------------- */
function Overview({ slug, d, reload, go }: { slug: string; d: Data; reload: () => Promise<void>; go: (range: string) => void }) {
  const r = d.report!, { act, toast } = useOwnerAct(slug, reload);
  const hours = Object.keys(r.byHour).map(Number);
  const hFrom = hours.length ? Math.min(...hours) : 11, hTo = hours.length ? Math.max(...hours) : 22;
  const hourBars: [string, number][] = [];
  for (let h = Math.min(hFrom, 12); h <= Math.max(hTo, 21); h++) hourBars.push([`${((h + 11) % 12) + 1}${h >= 12 ? 'pm' : 'am'}`, r.byHour[String(h)] || 0]);
  const best = Object.entries(r.dishes).sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return <>
    <Header title={`${rs(r.sales)} so far today`} sub={today}><div className="seg">{[['today', 'Today'], ['week', '7 days'], ['month', '30 days']].map(([k, l]) => <button key={k} className={k === 'today' ? 'on' : ''} onClick={() => k !== 'today' && go(k)}>{l}</button>)}</div></Header>
    <div className="kpis"><Kpi l="Tables in use" v={d.live?.openTables ?? 0} sub={d.live?.calls ? `${d.live.calls} waiting for a waiter` : 'No calls waiting'} /><Kpi l="Orders" v={r.orders} sub={`${r.visits} visits · ${r.guests} guests`} /><Kpi l="Avg kitchen time" v={r.avgKitchenMs ? mins(r.avgKitchenMs) : '—'} /><Kpi l="Rating" v={r.avgRating ? <>{r.avgRating.toFixed(1)} <span style={{ color: '#F5A524', fontSize: 20 }}>★</span></> : '—'} /></div>
    <div className="grid2">
      <section className="card"><div className="row between"><h2 className="h3">Sales by hour</h2><span className="xs mut">Paid amounts, before tips</span></div><div style={{ marginTop: 16 }}><Bars data={hourBars} /></div></section>
      <section className="card"><h2 className="h3">Best sellers today</h2><div className="col" style={{ gap: 0, marginTop: 8 }}>{best.length ? best.map(([n, v]) => <div key={n} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--line2)' }}><span>{n}</span><b>{v.qty} · {rs(v.revenue)}</b></div>) : <span className="mut sm">No orders yet today.</span>}</div></section>
    </div>
    <section className="card col" style={{ gap: 12 }}><div className="row between"><h2 className="h3">Needs your attention</h2><button className="sm b" style={{ color: 'var(--g)' }} onClick={() => go('week')}>See all reviews</button></div>
      {!d.alerts?.length && <span className="mut sm">Nothing right now. Low ratings and security alerts show up here.</span>}
      {d.alerts?.map(a => <div key={a.id} className="row" style={{ borderRadius: 14, padding: 14, background: a.kind === 'review' ? 'var(--rl)' : 'var(--surf)', alignItems: 'flex-start' }}><span className="b sm" style={{ color: a.kind === 'review' ? 'var(--rd)' : 'var(--mut)', width: 28 }}>{a.kind === 'review' ? '★' : 'QR'}</span><span className="sm grow" style={{ lineHeight: '20px' }}>{a.message} <span className="mut">{clock(a.created_at)}</span></span><button className="btn ghost sm" onClick={() => act({ action: 'dismiss', alertId: a.id }, 'Dismissed', 'staff')}>Dismiss</button></div>)}</section>
    {(d.board?.length || d.prize) ? <section className="card col" style={{ gap: 10 }}><div className="row between"><h2 className="h3">Tonight&apos;s game scoreboard</h2>{d.prize && <span className="pill s">Prize at {d.prize.time}: {d.prize.prize}</span>}</div>
      {d.board?.length ? d.board.slice(0, 5).map((b, i) => <div key={i} className="row between sm" style={{ padding: '8px 0', borderBottom: '1px solid var(--line2)' }}><span><b>#{i + 1} Table {b.table}</b> <span className="mut">· {b.team}{b.left ? ' · left' : ''}</span></span><span><b>{b.points}</b> pts{b.wins ? ` · ${b.wins} win${b.wins > 1 ? 's' : ''}` : ''}</span></div>) : <span className="sm mut">No quiz scores yet tonight.</span>}
      {d.prize && d.board?.length ? <span className="sm mut">If the prize time has passed, Table {d.board[0].table} ({d.board[0].team}) wins. Tell the floor staff.</span> : null}</section> : null}
    {toast.node}
  </>;
}

/* ---------------- reports ---------------- */
function Reports({ r, range, setRange }: { r: Report; range: string; setRange: (r: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const toast = useToast();
  const DAY = 86400000;
  const days: [string, number][] = [];
  const nDays = Math.min(31, Math.max(1, Math.round((r.to - r.from) / DAY)));
  for (let i = 0; i < nDays; i++) { const t = r.from + i * DAY; const k = Object.keys(r.byDay).find(x => Math.abs(Number(x) - t) < DAY / 2); days.push([new Date(t + 1).toLocaleDateString('en-IN', nDays <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }), k ? r.byDay[k] : 0]); }
  const methodTotal = Object.values(r.methods).reduce((a, b) => a + b, 0);
  const MC: Record<string, string> = { UPI: '#0E7A5A', Card: '#2F6FDB', Cash: '#F5A524' };
  const top = Object.entries(r.dishes).sort((a, b) => b[1].revenue - a[1].revenue);
  const v = r.history.find(h => h.id === sel) || r.history[0];
  const csv = () => {
    const rows = [['Opened', 'Table', 'Guests', 'Total', 'Paid', 'Tips', 'Methods', 'Rating'], ...r.history.map(h => [new Date(h.opened_at).toLocaleString('en-IN'), h.table, h.party, h.total, h.paid, h.payments.reduce((a, p) => a + p.tip, 0), [...new Set(h.payments.map(p => p.method))].join(' + '), h.reviews.map(x => x.stars).join(' ')])];
    const text = rows.map(x => x.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    navigator.clipboard?.writeText(text).then(() => toast.show('Copied. Paste it into a spreadsheet.'), () => toast.show('Could not copy.'));
  };
  const span = `${new Date(r.from + 1).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${new Date(Math.min(r.to, Date.now())).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
  return <>
    <Header title="Reports" sub={`${span} · Indian time`}><div className="seg">{[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', '7 days'], ['month', '30 days'], ['all', 'All']].map(([k, l]) => <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>{l}</button>)}</div><button className="btn ghost sm" onClick={csv}><Icon n="copy" s={16} />Copy CSV</button></Header>
    <div className="kpis"><Kpi l="Sales" v={rs(r.sales)} sub="Paid, before tips" /><Kpi l="Orders" v={r.orders} sub={`${r.visits} visits`} /><Kpi l="Average bill" v={rs(r.avgBill)} /><Kpi l="Tips for staff" v={rs(r.tips)} />{r.gst ? <Kpi l="GST on bills" v={rs(r.gst)} sub="CGST + SGST" /> : null}{r.rewards ? <Kpi l="Rewards used" v={rs(r.rewards)} sub="Discounts from points" /> : null}<Kpi l="Average rating" v={r.avgRating ? <>{r.avgRating.toFixed(1)} <span style={{ color: '#F5A524', fontSize: 20 }}>★</span></> : '—'} /></div>
    <div className="grid2">
      <section className="card"><div className="row between"><h2 className="h3">Sales by day</h2></div><div style={{ marginTop: 16 }}><Bars data={days} /></div></section>
      <section className="card"><h2 className="h3">How people paid</h2>
        {methodTotal ? <><div className="row" style={{ height: 14, borderRadius: 7, overflow: 'hidden', margin: '18px 0 16px', gap: 0 }}>{Object.entries(r.methods).map(([m, a]) => <span key={m} style={{ width: `${(a / methodTotal) * 100}%`, height: '100%', background: MC[m] || '#7A4FD6' }} />)}</div>
          <div className="col" style={{ gap: 10 }}>{Object.entries(r.methods).map(([m, a]) => <div key={m} className="row sm"><span style={{ width: 10, height: 10, borderRadius: 3, background: MC[m] || '#7A4FD6' }} /><span className="grow">{m}</span><span className="mut">{rs(a)}</span><b style={{ width: 44, textAlign: 'right' }}>{Math.round((a / methodTotal) * 100)}%</b></div>)}</div>
          <div className="sm mut" style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line2)' }}>Split bills: <b style={{ color: 'var(--ink)' }}>{r.visits ? Math.round((r.splitTables / r.visits) * 100) : 0}%</b> of tables paid in 2 or more parts</div></> : <p className="mut sm" style={{ marginTop: 12 }}>No payments in this period.</p>}</section>
    </div>
    <div className="grid2">
      <section className="card"><h2 className="h3">Top dishes</h2><table className="table" style={{ marginTop: 6 }}><thead><tr><th>Dish</th><th style={{ textAlign: 'right' }}>Sold</th><th style={{ textAlign: 'right' }}>Sales</th><th style={{ textAlign: 'right' }}>Liked</th></tr></thead>
        <tbody>{top.slice(0, 10).map(([n, x]) => { const l = r.likes[n]; return <tr key={n}><td className="b">{n}</td><td style={{ textAlign: 'right' }} className="mut">{x.qty}</td><td style={{ textAlign: 'right' }} className="b">{rs(x.revenue)}</td><td style={{ textAlign: 'right' }} className="sm">{l ? <><span style={{ color: 'var(--g)' }}>▲{l.up}</span> <span style={{ color: 'var(--rd)' }}>▼{l.down}</span></> : <span className="mut">—</span>}</td></tr>; })}
          {!top.length && <tr><td colSpan={4} className="mut">No orders in this period.</td></tr>}</tbody></table></section>
      <section className="card"><div className="row between"><h2 className="h3">Visits</h2><span className="xs mut">Tap a visit to see its receipt</span></div>
        {!r.history.length ? <p className="mut sm" style={{ marginTop: 10 }}>No visits in this period.</p> : <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start', marginTop: 8 }}>
          <div className="col grow" style={{ gap: 2, flex: '1 1 260px', maxHeight: 420, overflow: 'auto' }}>{r.history.map(h => <button key={h.id} className="row sm" style={{ height: 46, padding: '0 10px', borderRadius: 10, background: v?.id === h.id ? 'var(--gl)' : 'transparent', gap: 8 }} onClick={() => setSel(h.id)}>
            <span className="mut" style={{ width: 72, textAlign: 'left' }}>{nDays > 1 ? new Date(h.opened_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : clock(h.opened_at)}</span><b style={{ width: 70, textAlign: 'left' }}>Table {h.table}</b><span className="grow mut" style={{ textAlign: 'left' }}>{h.party} guests</span><b>{rs(h.total)}</b>
            <span className={`pill ${!h.closed_at ? 's' : h.paid < h.total ? 'r' : ''}`}>{!h.closed_at ? 'Open' : h.paid < h.total ? 'Due' : 'Paid'}</span></button>)}</div>
          {v && <div className="col" style={{ flex: '1 1 220px', borderRadius: 14, border: '1.5px dashed #C9CDD4', padding: '14px 16px', gap: 7, fontSize: 13 }}>
            <div className="row between"><b className="sm">Table {v.table} · receipt</b><span className="mut">{new Date(v.opened_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {clock(v.opened_at)}</span></div>
            {v.items.map((i, k) => <div key={k} className="row between"><span>{i.name}{i.qty > 1 ? ` ×${i.qty}` : ''} <span className="mut">· {i.guest}</span></span><span>{rs(i.qty * i.price)}</span></div>)}
            <div className="row between b" style={{ borderTop: '1px solid var(--line2)', paddingTop: 7 }}><span>Total</span><span>{rs(v.total)}</span></div>
            {v.payments.map((p, k) => <div key={k} className="row between mut"><span>{p.method}{p.status !== 'paid' ? ' (to collect)' : ''}</span><span>{rs(p.amount)}{p.tip ? ` + ${rs(p.tip)} tip` : ''}</span></div>)}
            {v.paid < v.total && <div className="row between" style={{ color: 'var(--sd)' }}><span>Due</span><span>{rs(v.total - v.paid)}</span></div>}
            {v.reviews.map((x, k) => <div key={k} className="col" style={{ gap: 2, borderTop: '1px solid var(--line2)', paddingTop: 7 }}><span><b style={{ color: '#B7791F' }}>{'★'.repeat(x.stars)}</b> {x.name}{x.tags.length ? ` · ${x.tags.join(', ')}` : ''}</span>{x.comment && <span className="mut">“{x.comment}”</span>}</div>)}</div>}
        </div>}</section>
    </div>
    {toast.node}
  </>;
}

/* ---------------- menu ---------------- */
type Draft = { id: string | null; name: string; description: string; category: string; newCat: string; price_full: string; price_half: string; veg: boolean; spice: number; allergens: string[]; station: string; deal_eligible: boolean; hidden: boolean; sold_out: boolean; photo_url: string | null; label: string };
function Menu({ slug, menu, reload }: { slug: string; menu: MenuItem[]; reload: () => Promise<void> }) {
  const { act, toast } = useOwnerAct(slug, reload);
  const [e, setE] = useState<Draft | null>(null);
  const [cat, setCat] = useState('All'), [q, setQ] = useState('');
  const cats = useMemo(() => [...new Set(menu.map(m => m.category))], [menu]);
  if (e) return <DishEditor slug={slug} e={e} setE={setE} cats={cats} reload={reload} toast={toast} />;
  const list = menu.filter(m => (cat === 'All' || m.category === cat) && (!q || m.name.toLowerCase().includes(q.toLowerCase())));
  const edit = (m?: MenuItem) => setE(m ? { id: m.id, name: m.name, description: m.description, category: m.category, newCat: '', price_full: String(m.price_full), price_half: m.price_half ? String(m.price_half) : '', veg: m.veg, spice: m.spice, allergens: [...m.allergens], station: m.station, deal_eligible: m.deal_eligible, hidden: m.hidden, sold_out: m.sold_out, photo_url: m.photo_url, label: m.label || '' }
    : { id: null, name: '', description: '', category: cats[0] || 'Main course', newCat: '', price_full: '', price_half: '', veg: true, spice: 0, allergens: [], station: 'curry', deal_eligible: false, hidden: false, sold_out: false, photo_url: null, label: '' });
  return <>
    <Header title="Menu" sub={`${menu.length} dishes in ${cats.length} categories · changes show on guests’ phones at once`}><button className="btn pri sm" onClick={() => edit()}><Icon n="plus" s={18} c="#fff" />Add dish</button></Header>
    <div className="row wrap" style={{ gap: 12 }}><label className="row" style={{ width: 280, height: 44, borderRadius: 12, border: '1.5px solid var(--line)', background: '#fff', padding: '0 14px', gap: 10 }}><Icon n="search" s={18} c="#5F6672" /><input type="search" placeholder="Find a dish" value={q} onChange={ev => setQ(ev.target.value)} style={{ border: 0, outline: 0, flex: 1, background: 'transparent', fontSize: 14 }} aria-label="Find a dish" /></label>
      <div className="row wrap" style={{ gap: 8 }}>{['All', ...cats].map(c => <button key={c} className={`chip dark ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c} {c === 'All' ? menu.length : menu.filter(m => m.category === c).length}</button>)}</div></div>
    <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {list.map(m => <div key={m.id} className="row wrap" style={{ gap: 14, padding: '12px 18px', borderBottom: '1px solid var(--line2)' }}>
        <DishPic m={m} size={56} h={56} r={12} />
        <span className="col grow" style={{ gap: 4, flex: '1 1 220px' }}><span className="row wrap" style={{ gap: 8 }}><Veg veg={m.veg} /><b>{m.name}</b>{m.label && <span className="pill s">{m.label}</span>}{m.hidden && <span className="pill">Hidden</span>}{m.deal_eligible && <span className="pill g">Deal</span>}</span><span className="sm mut">{m.category} · {stationName(m.station)} station{m.sold_out ? <> · <b style={{ color: 'var(--rd)' }}>sold out</b></> : null}</span></span>
        <span className="col" style={{ width: 110, alignItems: 'flex-end' }}><b>{rs(m.price_full)}</b>{m.price_half && <span className="xs mut">Half {rs(m.price_half)}</span>}</span>
        <span className="col center" style={{ width: 70, gap: 2 }}><Toggle on={!m.sold_out} label={`${m.name} available`} onChange={on => act({ action: 'stock', itemId: m.id, soldOut: !on }, on ? `${m.name} is available` : `${m.name} marked sold out`, 'staff')} /><span className="xs mut">{m.sold_out ? 'Sold out' : 'Available'}</span></span>
        <button className="btn ghost sm" style={{ width: 70 }} onClick={() => edit(m)}>Edit</button></div>)}
      {!list.length && <p className="mut" style={{ padding: 18 }}>No dishes match.</p>}
    </section>
    {toast.node}
  </>;
}

function DishEditor({ slug, e, setE, cats, reload, toast }: { slug: string; e: Draft; setE: (d: Draft | null) => void; cats: string[]; reload: () => Promise<void>; toast: { show: (m: string) => void; node: ReactNode } }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [delArm, setDelArm] = useState(false), [up, setUp] = useState(false);
  const set = (patch: Partial<Draft>) => setE({ ...e, ...patch });
  const allCats = [...new Set([...cats, ...CATEGORY_ORDER.filter(c => c !== 'Mains')])];
  const upload = async (file: File) => {
    setUp(true);
    try {
      const img = await createImageBitmap(file);
      const S = 640, c = document.createElement('canvas'); c.width = S; c.height = S; const x = c.getContext('2d')!;
      const r = Math.max(S / img.width, S / img.height); x.drawImage(img, (S - img.width * r) / 2, (S - img.height * r) / 2, img.width * r, img.height * r);
      const blob: Blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Could not read that image.')), 'image/jpeg', 0.82));
      const fd = new FormData(); fd.append('file', blob, 'dish.jpg');
      const out = await api<{ url: string }>(`/api/r/${slug}/owner/photo`, fd);
      setE({ ...e, photo_url: out.url });
    } catch (er) { toast.show(er instanceof Error ? er.message : 'Upload failed.'); } finally { setUp(false); }
  };
  const save = async () => {
    const category = e.category === '__new' ? e.newCat.trim() : e.category, full = Math.round(Number(e.price_full)), half = e.price_half ? Math.round(Number(e.price_half)) : null;
    if (!e.name.trim()) return setErr('Please give the dish a name.');
    if (!category) return setErr('Please name the new category.');
    if (!(full > 0)) return setErr('Please enter a full price above 0.');
    if (half !== null && !(half > 0 && half < full)) return setErr('The half price must be less than the full price.');
    setBusy(true); setErr('');
    try { await api(`/api/r/${slug}/owner`, { action: 'saveItem', id: e.id, name: e.name.trim(), description: e.description.trim(), category, price_full: full, price_half: half, veg: e.veg, spice: e.spice, allergens: e.allergens, station: e.station, deal_eligible: e.deal_eligible, hidden: e.hidden, photo_url: e.photo_url, label: e.label.trim(), sold_out: e.sold_out }); toast.show(`${e.name.trim()} saved`); setE(null); await reload(); }
    catch (er) { setErr(er instanceof Error ? er.message : 'Could not save.'); } finally { setBusy(false); }
  };
  const del = async () => { setBusy(true); try { await api(`/api/r/${slug}/owner`, { action: 'deleteItem', id: e.id }); toast.show(`${e.name} deleted`); setE(null); await reload(); } catch (er) { setErr(er instanceof Error ? er.message : 'Could not delete.'); } finally { setBusy(false); } };
  const seg = (opts: [string, string][], v: string, on: (k: string) => void) => <div className="seg">{opts.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>;
  const row = (t: string, s: string, on: boolean, f: (v: boolean) => void) => <div className="row" style={{ padding: '12px 0', borderTop: '1px solid var(--line2)' }}><span className="col grow" style={{ gap: 2 }}><b className="sm">{t}</b><span className="xs mut">{s}</span></span><Toggle on={on} onChange={f} label={t} /></div>;
  const full = Number(e.price_full) || 0, half = Number(e.price_half) || 0;
  return <>
    <div className="row wrap" style={{ gap: 12 }}><button className="ibtn line" aria-label="Back to menu" onClick={() => setE(null)}><Icon n="back" /></button><span className="col grow" style={{ gap: 2 }}><h1 className="hf" style={{ fontSize: 26, fontWeight: 800 }}>{e.id ? e.name || 'Edit dish' : 'New dish'}</h1><span className="sm mut">{e.id ? 'Changes show on guests’ phones as soon as you save' : 'Add a dish to the menu'}</span></span>
      {e.id && (delArm ? <span className="row" style={{ gap: 8 }}><span className="sm b" style={{ color: 'var(--rd)' }}>Delete for good?</span><button className="btn ghost sm" onClick={() => setDelArm(false)}>No</button><button className="btn red sm" disabled={busy} onClick={del}>Delete</button></span> : <button className="btn danger sm" onClick={() => setDelArm(true)}>Delete</button>)}
      <button className="btn pri sm" disabled={busy || up} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></div>
    {err && <div className="note r" role="alert">{err}</div>}
    <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <div className="col" style={{ flex: '1 1 480px', gap: 16 }}>
        <section className="card row" style={{ gap: 16, alignItems: 'stretch' }}><DishPic m={{ name: e.name || 'new', photo_url: e.photo_url }} size={130} h={130} />
          <label className="col center grow" style={{ borderRadius: 16, border: '1.5px dashed #C9CDD4', justifyContent: 'center', gap: 6, padding: 12, cursor: 'pointer', textAlign: 'center' }}><Icon n="upload" s={24} c="#0E7A5A" /><b className="sm">{up ? 'Uploading…' : e.photo_url ? 'Replace photo' : 'Upload a photo'}</b><span className="xs mut">JPG or PNG. Square works best.</span><input type="file" accept="image/*" style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} onChange={ev => { const f = ev.target.files?.[0]; if (f) upload(f); }} /></label>
          {e.photo_url && <button className="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => set({ photo_url: null })}>Remove</button>}</section>
        <section className="card col" style={{ gap: 14 }}>
          <label className="field"><span className="lbl">Dish name</span><input className="in" maxLength={40} value={e.name} onChange={ev => set({ name: ev.target.value })} /></label>
          <label className="field"><span className="lbl">Description</span><textarea className="in" rows={2} maxLength={120} value={e.description} onChange={ev => set({ description: ev.target.value })} /><span className="hint">Shown under the name on guests’ phones</span></label>
          <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
            <label className="field"><span className="lbl">Category</span><select className="in" value={e.category} onChange={ev => set({ category: ev.target.value })}>{allCats.map(c => <option key={c} value={c}>{c}</option>)}<option value="__new">+ New category…</option></select>{e.category === '__new' && <input className="in" style={{ marginTop: 6 }} placeholder="Category name" maxLength={24} value={e.newCat} onChange={ev => set({ newCat: ev.target.value })} />}</label>
            <label className="field"><span className="lbl">Kitchen station</span><select className="in" value={e.station} onChange={ev => set({ station: ev.target.value })}>{Object.entries(STATIONS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select><span className="hint">Which kitchen screen gets the ticket</span></label></div>
          <div className="row wrap" style={{ gap: 12 }}>
            <label className="field"><span className="lbl">Full price (₹)</span><input className="in" inputMode="numeric" value={e.price_full} onChange={ev => set({ price_full: ev.target.value.replace(/\D/g, '').slice(0, 6) })} /></label>
            <label className="field"><span className="lbl">Half price (₹, optional)</span><input className="in" inputMode="numeric" value={e.price_half} onChange={ev => set({ price_half: ev.target.value.replace(/\D/g, '').slice(0, 6) })} /></label></div>
        </section>
        <section className="card col" style={{ gap: 14 }}>
          <div className="row wrap" style={{ gap: 16 }}><div className="field" style={{ flex: '1 1 160px' }}><span className="lbl">Type</span>{seg([['veg', 'Veg'], ['nv', 'Non-veg']], e.veg ? 'veg' : 'nv', k => set({ veg: k === 'veg' }))}</div><div className="field" style={{ flex: '1 1 280px' }}><span className="lbl">Spice</span>{seg([['0', 'None'], ['1', 'Mild'], ['2', 'Medium'], ['3', 'Hot']], String(e.spice), k => set({ spice: Number(k) }))}</div></div>
          <div className="field"><span className="lbl">Allergens</span><div className="row wrap" style={{ gap: 8 }}>{ALLERGENS.map(a => <button key={a} className={`chip ${e.allergens.includes(a) ? 'on' : ''}`} onClick={() => set({ allergens: e.allergens.includes(a) ? e.allergens.filter(x => x !== a) : [...e.allergens, a] })}>{e.allergens.includes(a) ? '✓ ' : ''}{a}</button>)}</div></div>
          <label className="field"><span className="lbl">Label</span><input className="in" maxLength={20} placeholder="e.g. Popular, New, Chef’s pick" value={e.label} onChange={ev => set({ label: ev.target.value })} /><span className="hint">A short tag shown on the dish</span></label>
        </section>
        <section className="card"><h2 className="h3">On the menu</h2><div style={{ marginTop: 8 }}>{row('Available today', 'Turn off when it runs out', !e.sold_out, v => set({ sold_out: !v }))}{row('Part of the drink deal', 'Guests can add the deal drink with this dish', e.deal_eligible, v => set({ deal_eligible: v }))}{row('Hide from menu', 'Keep it saved but don’t show it to guests', e.hidden, v => set({ hidden: v }))}</div></section>
      </div>
      <div className="col" style={{ flex: '0 1 320px', gap: 10, position: 'sticky', top: 28 }}><span className="cap">Guest preview</span>
        <div style={{ width: 300, borderRadius: 28, border: '8px solid #15181D', background: '#fff', overflow: 'hidden' }}>
          {e.photo_url ? <img src={e.photo_url} alt="" style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }} /> : <Plate seed={e.name || 'new'} size={284} h={150} r={0} />}
          <div className="col" style={{ padding: 16, gap: 8 }}><span className="row" style={{ gap: 8 }}><Veg veg={e.veg} />{e.label && <span className="pill s">{e.label}</span>}</span><b className="hf" style={{ fontSize: 20 }}>{e.name || 'Dish name'}</b><span className="sm mut" style={{ lineHeight: '19px' }}>{e.description || 'Description'}</span><span className="xs mut">{spiceLabel(e.spice)}{e.allergens.length ? ` · Contains ${e.allergens.join(', ').toLowerCase()}` : ''}</span>
            {half > 0 && <div className="row" style={{ gap: 6 }}><span className="grow b sm" style={{ height: 40, borderRadius: 10, border: '1.5px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Half {rs(half)}</span><span className="grow b sm" style={{ height: 40, borderRadius: 10, border: '2px solid var(--g)', background: 'var(--gl)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Full {rs(full)}</span></div>}
            <span className="btn pri md" style={{ width: '100%', marginTop: 4 }}>{e.sold_out ? 'Sold out' : `Add · ${rs(full)}`}</span></div></div></div>
    </div>
    {toast.node}
  </>;
}

/* ---------------- tables & QR ---------------- */
function Tables({ slug, tables, reload }: { slug: string; tables: NonNullable<Data['tables']>; reload: () => Promise<void> }) {
  // QR links point at wherever this site is hosted.
  const here = (u: string) => { try { return location.origin + location.pathname + new URL(u).search; } catch { return u; } };
  const list = tables.map(t => ({ ...t, url: here(t.url) }));
  const { act, toast } = useOwnerAct(slug, reload);
  const [arm, setArm] = useState<string | null>(null), [big, setBig] = useState<string | null>(null);
  const bt = list.find(t => t.id === big);
  return <>
    <Header title="Tables & QR codes" sub={`${list.length} tables · print a code for each and stick it on the table`}><span className="row noprint" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => window.print()}><Icon n="print" s={18} />Print all</button><button className="btn pri sm" onClick={() => act({ action: 'addTable' }, 'Table added')}><Icon n="plus" s={18} c="#fff" />Add table</button></span></Header>
    <div className="note g noprint"><Icon n="shield" s={20} c="#0E7A5A" /><span><b>How the codes stay safe.</b> Scanning a QR code only shows the menu. To order, guests also need the 4-digit code a waiter gives them when the table opens. If a QR code gets photographed and shared, tap <b>Replace QR</b> and print the new one. The old one stops working at once.</span></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 16 }}>{list.map(t => <section key={t.id} className="qrcard">
      <div className="row between"><h2 className="h3">Table {t.number}</h2><span className={`pill ${t.seated ? 'g' : ''} noprint`}>{t.seated ? 'Open' : 'Free'}</span></div>
      <button onClick={() => setBig(t.id)} aria-label={`Show Table ${t.number} QR code large`} style={{ display: 'flex', justifyContent: 'center', padding: 6, borderRadius: 12, border: '1px solid var(--line2)' }}><img src={qrDataUrl(t.url)} alt={`QR code for Table ${t.number}`} style={{ width: 150, height: 150 }} /></button>
      <span className="xs mut center" style={{ display: 'none' }}>Scan to see the menu and order</span>
      <div className="row between sm noprint"><span className="mut">Seats</span><span className="row" style={{ gap: 8 }}><button className="ibtn line" style={{ width: 32, height: 32, borderRadius: 9 }} onClick={() => t.seats > 1 && act({ action: 'seats', id: t.id, seats: t.seats - 1 })} aria-label="Fewer seats">−</button><b style={{ width: 18, textAlign: 'center' }}>{t.seats}</b><button className="ibtn line" style={{ width: 32, height: 32, borderRadius: 9 }} onClick={() => act({ action: 'seats', id: t.id, seats: t.seats + 1 })} aria-label="More seats">+</button></span></div>
      {arm === t.id ? <div className="note s col noprint" style={{ alignItems: 'stretch', gap: 8 }}><span className="sm">The printed code for Table {t.number} will stop working. Print the new one straight away.</span><div className="row" style={{ gap: 6 }}><button className="btn ghost sm grow" onClick={() => setArm(null)}>Cancel</button><button className="btn dark sm grow" onClick={async () => { await act({ action: 'replaceQr', id: t.id }, `New QR code for Table ${t.number}`); setArm(null); }}>Replace</button></div>{!t.seated && <button className="sm b" style={{ color: 'var(--rd)' }} onClick={async () => { await act({ action: 'deleteTable', id: t.id }, `Table ${t.number} removed`); setArm(null); }}>Or remove this table</button>}</div>
        : <div className="row noprint" style={{ gap: 8 }}><a className="btn ghost sm" style={{ width: 44, padding: 0 }} href={qrDataUrl(t.url, 14)} download={`table-${t.number}-qr.png`} aria-label={`Download Table ${t.number} QR code`}><Icon n="download" s={16} /></a><button className="btn ghost sm grow" onClick={() => setArm(t.id)}><Icon n="refresh" s={16} />Replace QR</button></div>}
    </section>)}</div>
    {bt && <div className="modalbg" onClick={() => setBig(null)}><div className="modal center" role="dialog" aria-label={`Table ${bt.number} QR code`} onClick={ev => ev.stopPropagation()}><h2 className="h1">Table {bt.number}</h2><img src={qrDataUrl(bt.url, 10)} alt="" style={{ width: '100%', maxWidth: 340, imageRendering: 'pixelated' }} /><span className="sm mut">Scan with a phone camera to test it</span><button className="btn ghost full" onClick={() => setBig(null)}>Close</button></div></div>}
    {toast.node}
  </>;
}

/* ---------------- staff ---------------- */
function Staff({ slug, staff, reload }: { slug: string; staff: NonNullable<Data['staff']>; reload: () => Promise<void> }) {
  const { act, toast } = useOwnerAct(slug, reload);
  const [n, setN] = useState(''), [role, setRole] = useState<Role>('waiter'), [pin, setPin] = useState(''), [pinFor, setPinFor] = useState<string | null>(null), [newPin, setNewPin] = useState(''), [rm, setRm] = useState<string | null>(null);
  const RC: Record<string, string> = { manager: '#15181D', waiter: '#0E7A5A', kitchen: '#F5A524' };
  return <>
    <Header title="Staff" sub={`${staff.length} people · each signs in with their own PIN`} />
    <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <section className="card" style={{ flex: '2 1 520px', padding: 0, overflow: 'hidden' }}>
        {staff.map(s => <div key={s.id} className="row wrap" style={{ gap: 14, padding: '14px 18px', borderBottom: '1px solid var(--line2)' }}>
          <span className="av" style={{ background: 'var(--surf)', color: 'var(--ink)', width: 40, height: 40 }}>{s.name[0]}</span>
          <span className="col grow" style={{ gap: 2, flex: '1 1 140px' }}><b>{s.name}</b><span className="xs mut">{s.lastSeat ? `Last seated a table ${new Date(s.lastSeat).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'Can use: ' + (s.role === 'manager' ? 'everything' : s.role === 'waiter' ? 'floor and stock' : 'kitchen display')}</span></span>
          <span className="pill" style={{ background: RC[s.role], color: s.role === 'kitchen' ? '#15181D' : '#fff' }}>{ROLES[s.role]}</span>
          {pinFor === s.id ? <span className="row" style={{ gap: 6 }}><input className="in" style={{ width: 110, height: 40, letterSpacing: 4 }} inputMode="numeric" type="password" placeholder="New PIN" maxLength={6} value={newPin} onChange={ev => setNewPin(ev.target.value.replace(/\D/g, ''))} /><button className="btn pri sm" disabled={newPin.length < 4} onClick={async () => { if (await act({ action: 'setPin', id: s.id, pin: newPin }, `PIN changed for ${s.name}`)) { setPinFor(null); setNewPin(''); } }}>Save</button><button className="btn ghost sm" onClick={() => setPinFor(null)}>Cancel</button></span>
            : rm === s.id ? <span className="row" style={{ gap: 6 }}><span className="sm b" style={{ color: 'var(--rd)' }}>Remove {s.name}?</span><button className="btn ghost sm" onClick={() => setRm(null)}>No</button><button className="btn red sm" onClick={async () => { await act({ action: 'removeStaff', id: s.id }, `${s.name} removed`); setRm(null); }}>Remove</button></span>
            : <span className="row" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => { setPinFor(s.id); setNewPin(''); }}>Change PIN</button><button className="btn danger sm" onClick={() => setRm(s.id)}>Remove</button></span>}
        </div>)}
      </section>
      <section className="card col" style={{ flex: '1 1 300px', gap: 14 }}><h2 className="h3">Add a person</h2>
        <label className="field"><span className="lbl">Name</span><input className="in" maxLength={24} placeholder="e.g. Sunita" value={n} onChange={ev => setN(ev.target.value)} /></label>
        <div className="field"><span className="lbl">Job</span><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>{(['waiter', 'kitchen', 'manager'] as Role[]).map(r => <button key={r} onClick={() => setRole(r)} className={`opt ${role === r ? 'right' : ''}`} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, minHeight: 62, padding: '8px 10px' }}><b className="sm">{r === 'manager' ? 'Manager' : ROLES[r]}</b><span className="xs mut">{r === 'waiter' ? 'Floor, calls' : r === 'kitchen' ? 'Tickets' : 'Everything'}</span></button>)}</div></div>
        <label className="field"><span className="lbl">PIN (4 to 6 digits)</span><input className="in" type="password" inputMode="numeric" maxLength={6} style={{ letterSpacing: 6 }} placeholder="••••" value={pin} onChange={ev => setPin(ev.target.value.replace(/\D/g, ''))} /><span className="hint">Share it with them in person. Every person needs a different PIN.</span></label>
        <button className="btn pri md" disabled={!n.trim() || pin.length < 4} onClick={async () => { if (await act({ action: 'addStaff', name: n.trim(), role, pin }, `${n.trim()} added`)) { setN(''); setPin(''); } }}>Add person</button>
      </section>
    </div>
    {toast.node}
  </>;
}

/* ---------------- settings ---------------- */
function SettingsPage({ slug, s: s0, menu, open, reload, more }: { slug: string; s: Settings & MoreSettings; menu: MenuItem[] | { id: string; name: string }[]; open: number; reload: () => Promise<void>; more: { keys: KeyFlags; webhookUrl: string; members: number } }) {
  const { gstin, gst_rate, gst_included, receipt_note, phone, rewards_on, points_per_10, reward_points, reward_value, display_on, ...s1 } = s0;
  const s = s1 as Settings;
  const moreS: MoreSettings = { gstin, gst_rate, gst_included, receipt_note, phone, rewards_on, points_per_10, reward_points, reward_value, display_on };
  const { act, toast } = useOwnerAct(slug, reload);
  const [f, setF] = useState<Settings>(s), [busy, setBusy] = useState(false), [closeArm, setCloseArm] = useState(false);
  useEffect(() => { setF(s); }, [JSON.stringify(s)]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Settings>) => setF({ ...f, ...p });
  const dirty = JSON.stringify(f) !== JSON.stringify(s);
  const row = (l: string, sub: string, right: ReactNode) => <div className="row wrap" style={{ gap: 16, padding: '14px 0', borderTop: '1px solid var(--line2)' }}><span className="col" style={{ gap: 2, flex: '1 1 260px' }}><b className="sm">{l}</b><span className="xs mut">{sub}</span></span>{right}</div>;
  const save = async () => { setBusy(true); await act({ action: 'settings', ...f, deal_item_id: f.deal_item_id || null }, 'Settings saved'); setBusy(false); };
  const gameChip = (k: string, l: string) => <button key={k} className={`chip ${f.games.includes(k) ? 'on' : ''}`} onClick={() => set({ games: f.games.includes(k) ? f.games.filter(x => x !== k) : [...f.games, k] })}>{f.games.includes(k) ? '✓ ' : ''}{l}</button>;
  return <>
    <Header title="Settings" sub={dirty ? 'You have unsaved changes' : 'Everything is saved'}><button className="btn pri sm" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></Header>
    <div className="col" style={{ gap: 16, maxWidth: 880 }}>
      <section className="card"><h2 className="h3">Restaurant</h2><div className="row wrap" style={{ gap: 18, marginTop: 14, alignItems: 'flex-start' }}><span className="hf" style={{ width: 88, height: 88, borderRadius: 20, background: 'var(--g)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34, fontWeight: 800 }}>{(f.name || '?')[0]}</span>
        <div className="col" style={{ flex: '1 1 300px', gap: 12 }}><label className="field"><span className="lbl">Name</span><input className="in" maxLength={40} value={f.name} onChange={e => set({ name: e.target.value })} /></label><label className="field"><span className="lbl">Tagline on the menu</span><input className="in" maxLength={60} value={f.tagline} onChange={e => set({ tagline: e.target.value })} /></label><label className="field"><span className="lbl">Address</span><input className="in" maxLength={120} value={f.address} onChange={e => set({ address: e.target.value })} /></label></div></div></section>
      <section className="card"><h2 className="h3">For guests</h2><div style={{ marginTop: 6 }}>
        {row('Wi-Fi shown to guests', 'Guests see this after joining a table', <span className="row" style={{ gap: 8 }}><input className="in" style={{ width: 160 }} placeholder="Network name" maxLength={32} value={f.wifi_ssid} onChange={e => set({ wifi_ssid: e.target.value })} /><input className="in" style={{ width: 140 }} placeholder="Password" maxLength={63} value={f.wifi_pass} onChange={e => set({ wifi_pass: e.target.value })} /></span>)}
        {row('Google review link', 'After a 4 or 5 star rating, guests are asked to post on Google too', <input className="in" style={{ width: 310 }} placeholder="https://g.page/r/…" value={f.google_review_url} onChange={e => set({ google_review_url: e.target.value.trim() })} />)}
      </div></section>
      <section className="card"><h2 className="h3">Ordering rules</h2><div style={{ marginTop: 6 }}>
        {row('Staff check every order', 'If off, only a table’s first order waits for a waiter. Later orders go straight to the kitchen.', <Toggle on={f.confirm_every} onChange={v => set({ confirm_every: v })} label="Staff check every order" />)}
        {row('Drink deal', 'Guests can add one drink at a deal price with any dish marked for the deal', <span className="row wrap" style={{ gap: 8 }}><Toggle on={f.deal_on} onChange={v => set({ deal_on: v })} label="Drink deal on" /><select className="in" style={{ width: 170 }} value={f.deal_item_id || ''} onChange={e => set({ deal_item_id: e.target.value || null })} disabled={!f.deal_on}><option value="">Pick a drink</option>{menu.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select><input className="in" style={{ width: 90 }} inputMode="numeric" value={String(f.deal_price)} disabled={!f.deal_on} onChange={e => set({ deal_price: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) || 0 })} aria-label="Deal price in rupees" /></span>)}
      </div></section>
      <section className="card"><h2 className="h3">Games for waiting guests</h2><div style={{ marginTop: 6 }}>
        {row('Show games', 'Guests see a Play button while their food is cooking', <Toggle on={f.games_on} onChange={v => set({ games_on: v })} label="Show games" />)}
        {f.games_on && <>
          {row('Games on offer', 'Pick which ones guests can play', <span className="row wrap" style={{ gap: 8 }}>{gameChip('quiz', 'Food Quiz')}{gameChip('memory', 'Spice Match')}{gameChip('ttt', 'Tic-tac-toe')}</span>)}
          {row('Table vs table challenges', 'Seated tables can challenge each other. Only team names and table numbers are shown, no chat.', <Toggle on={f.challenges_on} onChange={v => set({ challenges_on: v })} label="Table challenges" />)}
          {row('Prize for the top quiz table', 'Shown to guests. Leave empty for no prize.', <span className="row" style={{ gap: 8 }}><input className="in" style={{ width: 200 }} maxLength={40} placeholder="e.g. Free Gulab Jamun" value={f.prize} onChange={e => set({ prize: e.target.value })} /><input className="in" type="time" style={{ width: 150 }} value={f.prize_time} onChange={e => set({ prize_time: e.target.value || '22:00' })} aria-label="Prize time" /></span>)}
          {row('Pause games when food arrives', 'Shows a “Your food is here” message over the game', <Toggle on={f.pause_on_food} onChange={v => set({ pause_on_food: v })} label="Pause games when food arrives" />)}
        </>}
      </div></section>
      <MoreSettingsCards slug={slug} s={moreS} keys={more.keys} webhookUrl={more.webhookUrl} members={more.members} toast={toast.show} reload={reload} />
      <section className="card" style={{ borderColor: '#F3C4C4' }}><h2 className="h3">End of day</h2>
        {row('Close all open tables', `${open} table${open === 1 ? ' is' : 's are'} open. Unpaid amounts stay in Reports as due.`, closeArm ? <span className="row" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => setCloseArm(false)}>Cancel</button><button className="btn red sm" onClick={async () => { await act({ action: 'closeAll' }, 'All tables closed'); setCloseArm(false); }}>Close {open} tables</button></span> : <button className="btn danger sm" disabled={!open} onClick={() => setCloseArm(true)}>Close all</button>)}</section>
    </div>
    {dirty && <div className="noprint" style={{ position: 'sticky', bottom: 16, display: 'flex', justifyContent: 'flex-end' }}><button className="btn pri" style={{ boxShadow: '0 10px 28px rgba(14,122,90,.35)' }} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></div>}
    {toast.node}
  </>;
}
