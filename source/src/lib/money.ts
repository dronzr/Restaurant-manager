// Bills, shares, online payments (Razorpay) and emailed receipts (Resend). Server only.
import { createHmac, timingSafeEqual } from 'crypto';
import { ApiError, db, must, type Restaurant } from './server';
import { billOf, counts, ordersFor, paymentsFor } from './queries';
import { maskPhone } from './shared';

export type Split = { split: 'mine' | 'equal' | 'custom'; custom?: number; tipPct: number };

// Everything about one table's bill, as one guest sees it.
export async function billFor(r: Restaurant, sid: string, gid: string) {
  const orders = await ordersFor([sid]);
  const bill = billOf(orders, r);
  const pays = await paymentsFor([sid]);
  const live = pays.filter(counts);
  const paid = live.reduce((s, p) => s + p.amount, 0);
  const scale = bill.itemsTotal ? bill.total / bill.itemsTotal : 1;
  const mine = Math.round(bill.items.filter(i => i.guest_id === gid).reduce((s, i) => s + i.unit_price * i.qty, 0) * scale);
  const myPaid = live.filter(p => p.guest_id === gid).reduce((s, p) => s + p.amount, 0);
  const guests = Math.max(1, (must(await db().from('guests').select('id').eq('session_id', sid).eq('removed', false)) as unknown[]).length);
  return { orders, bill, pays, live, paid, remaining: Math.max(0, bill.total - paid), mine, myPaid, guests };
}

// How much this guest pays for the split they picked, never more than what is left.
export function shareOf(b: Awaited<ReturnType<typeof billFor>>, s: Split) {
  const base = s.split === 'mine' ? b.mine - b.myPaid : s.split === 'equal' ? b.bill.total / b.guests - b.myPaid : (s.custom || 0);
  const amount = Math.max(0, Math.min(b.remaining, Math.round(base)));
  if (amount <= 0) throw new ApiError(400, 'nothing_to_pay', 'There is nothing to pay for this split.');
  return { amount, tip: Math.round(amount * s.tipPct / 100) };
}

/* ---------- Razorpay ---------- */
export type RzpKeys = { razorpay_key_id?: string; razorpay_key_secret?: string; razorpay_webhook_secret?: string };
export const onlineReady = (k: RzpKeys) => !!(k.razorpay_key_id && k.razorpay_key_secret);
export async function razorpayOrder(k: RzpKeys, paise: number, receipt: string, notes: Record<string, string>) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(`${k.razorpay_key_id}:${k.razorpay_key_secret}`) },
    body: JSON.stringify({ amount: paise, currency: 'INR', receipt, notes }),
  });
  const j = await res.json().catch(() => ({})) as { id?: string; error?: { description?: string } };
  if (!res.ok || !j.id) { console.error('razorpay order failed', res.status, j.error?.description); throw new ApiError(502, 'gateway_error', 'Online payment is not available right now. Please pay at the counter.'); }
  return j.id;
}
// What Razorpay has for one order: a captured payment's id, or a payment still being processed.
export async function razorpayOrderState(k: RzpKeys, orderId: string): Promise<{ paid?: string; processing: boolean }> {
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { Authorization: 'Basic ' + btoa(`${k.razorpay_key_id}:${k.razorpay_key_secret}`) },
  });
  const j = await res.json().catch(() => ({})) as { items?: { id: string; status: string }[] };
  if (!res.ok || !Array.isArray(j.items)) { console.error('razorpay order check failed', res.status); throw new ApiError(502, 'gateway_error', 'We could not check your earlier online payment. Please wait a minute and try again, or pay at the counter.'); }
  return { paid: j.items.find(p => p.status === 'captured')?.id, processing: j.items.some(p => p.status === 'authorized') };
}
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
export const hmacHex = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');
// Checkout's success message: signed with the key secret over "order_id|payment_id".
export const checkoutSignatureOk = (secret: string, orderId: string, paymentId: string, sig: string) => same(hmacHex(secret, `${orderId}|${paymentId}`), sig);
// Webhooks: signed with the webhook secret over the raw body.
export const webhookSignatureOk = (secret: string, body: string, sig: string) => same(hmacHex(secret, body), sig);

// Marks an online payment as paid (once) and credits reward points.
export async function settleOnline(orderId: string, gatewayPaymentId: string) {
  const p = must(await db().from('payments').update({ status: 'paid', gateway_ref: gatewayPaymentId, collected_by: 'Online' }).eq('gateway_order', orderId).eq('status', 'pending').select('id, session_id, restaurant_id').maybeSingle()) as { id: string; session_id: string; restaurant_id: string } | null;
  if (p) await db().rpc('rm_points_for_payment', { p_payment: p.id });
  return p;
}

/* ---------- receipts ---------- */
export function receiptOf(r: Restaurant, table: number, b: Awaited<ReturnType<typeof billFor>>, member?: { phone: string; points: number } | null) {
  return {
    restaurant: { name: r.name, address: r.address, phone: r.phone, gstin: r.gstin, note: r.receipt_note },
    table, at: new Date().toISOString(),
    items: b.bill.items.map(i => ({ name: i.name, qty: i.qty, price: i.unit_price, portion: i.portion, guest: i.guest_name })),
    gst: b.bill.gst, total: b.bill.total, paid: b.paid, remaining: b.remaining,
    payments: b.live.map(p => ({ amount: p.amount, tip: p.tip, method: p.method, status: p.status })),
    member: member ? { phone: maskPhone(member.phone), points: member.points } : null,
  };
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const rs = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
export function receiptHtml(x: ReturnType<typeof receiptOf>) {
  const row = (a: string, b: string, strong = false) => `<tr><td style="padding:4px 0;${strong ? 'font-weight:700' : ''}">${a}</td><td style="padding:4px 0;text-align:right;${strong ? 'font-weight:700' : ''}">${b}</td></tr>`;
  return `<!DOCTYPE html><html><body style="margin:0;background:#F5F6F8;font-family:Inter,Arial,sans-serif;color:#15181D">
<div style="max-width:480px;margin:0 auto;background:#fff;padding:28px">
<h1 style="font-size:22px;margin:0 0 4px">${esc(x.restaurant.name)}</h1>
<p style="margin:0;color:#5F6672;font-size:13px">${esc(x.restaurant.address)}${x.restaurant.phone ? ' · ' + esc(x.restaurant.phone) : ''}</p>
${x.restaurant.gstin ? `<p style="margin:4px 0 0;color:#5F6672;font-size:13px">GSTIN ${esc(x.restaurant.gstin)}</p>` : ''}
<p style="margin:16px 0;font-size:14px">Table ${x.table} · ${new Date(x.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${x.items.map(i => row(`${esc(i.name)}${i.qty > 1 ? ' × ' + i.qty : ''}`, rs(i.price * i.qty))).join('')}
<tr><td colspan="2" style="border-top:1px dashed #C9CDD4;padding-top:6px"></td></tr>
${row(x.gst.included ? 'Taxable amount' : 'Subtotal', rs(x.gst.subtotal))}
${row(`CGST ${x.gst.rate / 2}%`, rs(x.gst.cgst))}${row(`SGST ${x.gst.rate / 2}%`, rs(x.gst.sgst))}
${row('Total', rs(x.total), true)}
${x.payments.map(p => row(`Paid · ${esc(p.method)}${p.status === 'pending' ? ' (being checked)' : ''}`, rs(p.amount + p.tip))).join('')}
</table>
<p style="margin:20px 0 0;color:#5F6672;font-size:13px">${esc(x.restaurant.note)}</p>
</div></body></html>`;
}
export async function sendReceiptEmail(key: string, from: string, to: string, x: ReturnType<typeof receiptOf>) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [to], subject: `Your receipt from ${x.restaurant.name}`, html: receiptHtml(x) }),
  });
  if (!res.ok) { console.error('receipt email failed', res.status); throw new ApiError(502, 'email_error', 'The receipt could not be emailed right now. You can download it instead.'); }
}
