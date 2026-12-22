import { NextRequest } from 'next/server';
import { getRestaurant, db, handle, must, ok, requireStaff, topics } from '@/lib/server';
import { ordersFor } from '@/lib/queries';

type Ctx = { params: Promise<{ slug: string }> };
const DAY = 86400000;

// Every order in a time range, newest first, for the "All orders" page.
// Waiters see today; managers can look further back.
export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['waiter', 'manager', 'kitchen']);
    const sp = req.nextUrl.searchParams;
    const tz = Math.max(-840, Math.min(840, Number(sp.get('tz')) || 0));
    const local = Date.now() - tz * 60000, midnight = local - (local % DAY) + tz * 60000;
    const days = me.role === 'manager' ? ({ today: 1, yesterday: 2, week: 7, month: 30 } as Record<string, number>)[sp.get('range') || 'today'] || 1 : 1;
    const from = new Date(midnight - (days - 1) * DAY).toISOString();
    const to = sp.get('range') === 'yesterday' && me.role === 'manager' ? new Date(midnight).toISOString() : new Date(Date.now() + 60000).toISOString();
    const sessions = must(await db().from('table_sessions').select('id, closed_at, dining_tables(number)').eq('restaurant_id', r.id).gte('opened_at', new Date(Date.parse(from) - DAY).toISOString()).limit(1000)) as unknown as { id: string; closed_at: string | null; dining_tables: { number: number } }[];
    const all = await ordersFor(sessions.map(s => s.id));
    const list = all.filter(o => o.created_at >= from && o.created_at < to).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 400);
    return ok({
      me, restaurant: { name: r.name }, topics: [topics.staff(r.id)], from, to,
      orders: list.map(o => {
        const s = sessions.find(x => x.id === o.session_id)!;
        const total = o.items.reduce((a, i) => a + i.unit_price * i.qty, 0);
        const stage = o.status !== 'confirmed' ? o.status : o.items.every(i => i.status === 'served') ? 'served' : o.items.some(i => i.status === 'ready') ? 'ready' : o.items.some(i => i.status === 'cooking') ? 'cooking' : 'queued';
        return { id: o.id, number: o.number, table: s.dining_tables.number, open: !s.closed_at, session_id: o.session_id, guest: o.guest_name, status: o.status, stage, reject_reason: o.reject_reason, created_at: o.created_at, confirmed_at: o.confirmed_at, total,
          items: o.items.map(i => ({ id: i.id, name: i.name, qty: i.qty, portion: i.portion, spice: i.spice_pref, note: i.note, station: i.station, status: i.status, price: i.unit_price })) };
      }),
    });
  });
}
