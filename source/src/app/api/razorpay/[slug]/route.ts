import { NextRequest } from 'next/server';
import { getRestaurant, handle, notify, ok, secretsOf, topics } from '@/lib/server';
import { settleOnline, webhookSignatureOk } from '@/lib/money';

type Ctx = { params: Promise<{ slug: string }> };

// Razorpay calls this when an online payment completes, even if the guest's phone lost signal.
// Only a request signed with the restaurant's webhook secret is believed.
export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const raw = await req.text();
    const keys = await secretsOf(r.id);
    const sig = req.headers.get('x-razorpay-signature') || '';
    if (!keys.razorpay_webhook_secret || !webhookSignatureOk(keys.razorpay_webhook_secret, raw, sig)) return ok({ ok: false });
    const ev = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; status: string } } } };
    const pay = ev.payload?.payment?.entity;
    if ((ev.event === 'payment.captured' || ev.event === 'order.paid') && pay?.order_id) {
      const p = await settleOnline(pay.order_id, pay.id);
      if (p) await notify(topics.staff(r.id), topics.session(p.session_id), topics.display(r.id));
    }
    return ok({ ok: true });
  });
}
