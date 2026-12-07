import { NextRequest } from 'next/server';
import { z } from 'zod';
import { db, getRestaurant, handle, must, notify, ok, requireStaff, topics } from '@/lib/server';
import { ordersFor } from '@/lib/queries';

type Ctx = { params: Promise<{ slug: string }> };

export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['kitchen', 'manager']);
    const sessions = must(await db().from('table_sessions').select('id, dining_tables(number)').eq('restaurant_id', r.id).is('closed_at', null)) as unknown as { id: string; dining_tables: { number: number } }[];
    const orders = (await ordersFor(sessions.map(s => s.id)))
      .filter(o => o.status === 'confirmed' && o.items.some(i => i.status !== 'served'))
      .map(o => ({ ...o, table_number: sessions.find(s => s.id === o.session_id)?.dining_tables.number ?? 0 }))
      .sort((a, b) => (a.confirmed_at || '').localeCompare(b.confirmed_at || ''));
    return ok({ me, restaurant: { name: r.name }, topics: [topics.staff(r.id)], orders });
  });
}

const Body = z.object({ action: z.enum(['start', 'ready']), orderId: z.string().uuid(), station: z.string().max(20) });

export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    await requireStaff(req, r, ['kitchen', 'manager']);
    const b = Body.parse(await req.json().catch(() => ({})));
    const now = new Date().toISOString();
    const o = must(await db().from('orders').select('session_id').eq('id', b.orderId).eq('restaurant_id', r.id).eq('status', 'confirmed').maybeSingle()) as { session_id: string } | null;
    if (!o) return ok();
    if (b.action === 'start') must(await db().from('order_items').update({ status: 'cooking', started_at: now }).eq('order_id', b.orderId).eq('station', b.station).eq('status', 'new'));
    else must(await db().from('order_items').update({ status: 'ready', ready_at: now }).eq('order_id', b.orderId).eq('station', b.station).in('status', ['new', 'cooking']));
    await notify(topics.staff(r.id), topics.session(o.session_id));
    return ok();
  });
}
