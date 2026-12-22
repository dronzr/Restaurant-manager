'use client';
import { useEffect, useState } from 'react';
import { api } from './client';
import { Badge, Icon } from './ui';
import { PHONE_RE, clock, rs } from '@/lib/shared';

export type Gst = { subtotal: number; tax: number; cgst: number; sgst: number; total: number; rate: number; included: boolean };
export type Rewards = { perTen: number; need: number; value: number; member: { phone: string; points: number } | null } | null;
export type Receipt = {
  restaurant: { name: string; address: string; phone: string; gstin: string; note: string }; table: number; at: string;
  items: { name: string; qty: number; price: number; portion: string; guest: string }[]; gst: Gst; total: number; paid: number; remaining: number;
  payments: { amount: number; tip: number; method: string; status: string }[]; member: { phone: string; points: number } | null;
};
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

/* GST lines under a bill. Only shown when the restaurant charges GST. */
export function GstLines({ g }: { g?: Gst }) {
  if (!g || !g.rate) return null;
  return <>
    <div className="kv"><span>{g.included ? 'Taxable amount' : 'Subtotal'}</span><span>{money(g.subtotal)}</span></div>
    <div className="kv"><span>CGST {g.rate / 2}% + SGST {g.rate / 2}%</span><span>{money(g.tax)}</span></div>
    {g.included && <span className="xs mut">Prices include GST.</span>}
  </>;
}

/* Reward points: progress to the next reward, and saving points to a phone number. */
export function RewardsCard({ slug, rewards, earned, onSaved }: { slug: string; rewards: Rewards; earned: number; onSaved: () => void }) {
  const [phone, setPhone] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  if (!rewards) return null;
  const pts = rewards.member?.points ?? 0;
  const pct = Math.min(100, Math.round(pts / rewards.need * 100));
  const save = async () => {
    if (!PHONE_RE.test(phone) || busy) { setErr('Please enter a 10-digit mobile number.'); return; }
    setBusy(true); setErr('');
    try { await api(`/api/r/${slug}/guest`, { action: 'member', phone }); onSaved(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  };
  return <div className="card col" style={{ gap: 12 }}>
    <div className="row" style={{ gap: 12 }}><Badge n="gift" bg="#FFF4DE" c="#B7791F" s={44} r={14} />
      <div className="col grow" style={{ gap: 1 }}><b className="h3">{rewards.member ? `${pts} reward points` : earned > 0 ? `+${earned} reward points` : 'Reward points'}</b>
        <span className="xs mut">{rewards.perTen} point{rewards.perTen === 1 ? '' : 's'} for every ₹10 you spend · {rewards.need} points = ₹{rewards.value} off</span></div></div>
    {rewards.member ? <>
      <div className="bar" aria-label={`${pts} of ${rewards.need} points`}><span style={{ width: pct + '%', background: 'var(--s)' }} /></div>
      <span className="sm mut">{pts >= rewards.need ? `You can take ₹${rewards.value} off a bill. Ask for it when you pay.` : `${rewards.need - pts} more points for ₹${rewards.value} off your next visit.`} Saved to {rewards.member.phone}.</span>
      <span className="xs mut">Points are added once staff confirm your payment.</span>
    </> : <>
      <span className="sm mut">Save your points with your phone number. No app or password needed.</span>
      <div className="row" style={{ gap: 8 }}><span className="in row" style={{ width: 64, justifyContent: 'center', flexShrink: 0 }}>+91</span>
        <input className="in grow" inputMode="numeric" autoComplete="tel-national" placeholder="Mobile number" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
        <button className="btn pri md" disabled={busy || phone.length !== 10} onClick={save}>Save</button></div>
      {err && <span className="sm" style={{ color: 'var(--rd)' }} role="alert">{err}</span>}
    </>}
  </div>;
}

/* Razorpay's checkout, loaded only when a guest chooses to pay online. */
type RzpOpts = { key: string; order_id: string; amount: number; currency: 'INR'; name: string; description: string; prefill: { name: string }; theme: { color: string }; handler: (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void; modal: { ondismiss: () => void } };
declare global { interface Window { Razorpay?: new (o: RzpOpts) => { open(): void } } }
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => ok(); s.onerror = () => bad(new Error('Online payment could not load. Please check your connection, or pay at the counter.')); document.head.appendChild(s); });
}
export async function payOnline(slug: string, body: Record<string, unknown>, table: number): Promise<{ amount: number } | null> {
  const o = await api<{ orderId: string; keyId: string; amount: number; name: string; guest: string }>(`/api/r/${slug}/guest`, { action: 'payOnline', ...body });
  await loadCheckout();
  return new Promise((done, fail) => {
    const rzp = new window.Razorpay!({
      key: o.keyId, order_id: o.orderId, amount: o.amount * 100, currency: 'INR', name: o.name, description: `Table ${table}`, prefill: { name: o.guest }, theme: { color: '#0E7A5A' },
      handler: r => { api(`/api/r/${slug}/guest`, { action: 'payVerify', orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }).then(() => done({ amount: o.amount }), fail); },
      modal: { ondismiss: () => done(null) },
    });
    rzp.open();
  });
}

/* The receipt: GST breakdown, payments, and ways to keep it. */
export function ReceiptScreen({ slug, canEmail, onBack }: { slug: string; canEmail: boolean; onBack: () => void }) {
  const [r, setR] = useState<Receipt | null>(null), [err, setErr] = useState(''), [email, setEmail] = useState(''), [sent, setSent] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api<{ receipt: Receipt }>(`/api/r/${slug}/guest`, { action: 'receipt' }).then(x => setR(x.receipt)).catch(e => setErr(e.message)); }, [slug]);
  const text = r ? [`${r.restaurant.name} · Table ${r.table}`, ...r.items.map(i => `${i.name}${i.qty > 1 ? ' x' + i.qty : ''}  ${money(i.price * i.qty)}`), r.gst.rate ? `GST ${r.gst.rate}%  ${money(r.gst.tax)}` : '', `Total  ${money(r.total)}`].filter(Boolean).join('\n') : '';
  const share = async () => { try { if (navigator.share) await navigator.share({ title: 'Receipt', text }); else { await navigator.clipboard.writeText(text); setSent('Receipt copied. You can paste it into any chat.'); } } catch { /* closed */ } };
  const mail = async () => { if (busy) return; setBusy(true); setErr(''); try { await api(`/api/r/${slug}/guest`, { action: 'emailReceipt', email }); setSent(`Sent to ${email}.`); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); } };
  return <>
    <div className="ptop bord noprint"><button className="ibtn" aria-label="Back" onClick={onBack}><Icon n="back" /></button><h1 className="h2">Receipt</h1></div>
    <div className="pbody" style={{ background: 'var(--surf)' }}>
      {!r ? <div className="card mut">{err || 'Loading the receipt…'}</div> : <div className="card col receipt" style={{ gap: 10, padding: 20 }}>
        <div className="col center" style={{ gap: 2 }}><b className="h3">{r.restaurant.name}</b>{r.restaurant.address && <span className="xs mut">{r.restaurant.address}</span>}{r.restaurant.phone && <span className="xs mut">{r.restaurant.phone}</span>}{r.restaurant.gstin && <span className="xs mut">GSTIN {r.restaurant.gstin}</span>}</div>
        <div className="kv dash xs"><span>Table {r.table}</span><span>{new Date(r.at).toLocaleDateString('en-IN')} · {clock(Date.parse(r.at))}</span></div>
        {r.items.map((i, n) => <div key={n} className="kv"><span style={{ color: 'var(--ink)' }}>{i.name}{i.portion === 'half' ? ' · Half' : ''}{i.qty > 1 ? ` ×${i.qty}` : ''}</span><span>{rs(i.price * i.qty)}</span></div>)}
        <div className="kv dash" />
        <GstLines g={r.gst} />
        <div className="kv b" style={{ fontSize: 17 }}><span style={{ color: 'var(--ink)' }}>Total</span><span style={{ color: 'var(--ink)' }}>{money(r.total)}</span></div>
        {r.payments.map((p, n) => <div key={n} className="kv sm"><span>{p.method === 'Reward' ? 'Reward discount' : `Paid · ${p.method}`}{p.status === 'pending' ? ' · being checked' : ''}</span><span>{money(p.amount + p.tip)}</span></div>)}
        {r.remaining > 0 && <div className="kv b"><span>Still to pay</span><span>{money(r.remaining)}</span></div>}
        {r.member && <span className="xs mut center">{r.member.points} reward points · {r.member.phone}</span>}
        {r.restaurant.note && <span className="sm mut center" style={{ marginTop: 6 }}>{r.restaurant.note}</span>}
      </div>}
      {r && <div className="col noprint" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 10 }}><button className="btn ghost grow" onClick={() => window.print()}><Icon n="download" s={18} />Save as PDF</button><button className="btn ghost grow" onClick={share}><Icon n="share" s={18} />Share</button></div>
        {canEmail && <div className="card col" style={{ gap: 8 }}><b className="sm">Email me this receipt</b><div className="row" style={{ gap: 8 }}><input className="in grow" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} /><button className="btn pri md" disabled={busy || !/^\S+@\S+\.\S+$/.test(email)} onClick={mail}>{busy ? 'Sending…' : 'Send'}</button></div></div>}
        {sent && <div className="note g" role="status"><Icon n="check" s={16} c="#0E7A5A" />{sent}</div>}
        {err && r && <div className="note r" role="alert">{err}</div>}
      </div>}
    </div>
  </>;
}
