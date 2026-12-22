import { NextRequest } from 'next/server';
import { ApiError, db, getRestaurant, handle, must, ok, topics } from '@/lib/server';
import { ordersFor } from '@/lib/queries';
import { scoreboard } from '@/lib/games';

type Ctx = { params: Promise<{ slug: string }> };

// The waiting display for a TV in the restaurant. Public, so it shows table and order numbers only: no names, codes or prices.
export function GET(_req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    if (!r.display_on) throw new ApiError(403, 'display_off', 'The waiting display is switched off.');
    const sessions = must(await db().from('table_sessions').select('id, dining_tables(number)').eq('restaurant_id', r.id).is('closed_at', null)) as unknown as { id: string; dining_tables: { number: number } }[];
    const orders = (await ordersFor(sessions.map(s => s.id))).filter(o => o.status === 'confirmed' && o.items.some(i => i.status !== 'served'));
    const tableOf = (sid: string) => sessions.find(s => s.id === sid)?.dining_tables.number || 0;
    const view = orders.map(o => {
      const left = o.items.filter(i => i.status !== 'served');
      const stage = left.every(i => i.status === 'ready') ? 'ready' : left.some(i => i.status === 'cooking' || i.status === 'ready') ? 'cooking' : 'queued';
      return { number: o.number, table: tableOf(o.session_id), stage, items: left.reduce((a, i) => a + i.qty, 0), since: o.confirmed_at || o.created_at };
    }).sort((a, b) => a.since.localeCompare(b.since));
    const board = r.games_on ? (await scoreboard(r, null)).slice(0, 6).map(b => ({ table: b.table, team: b.team, points: b.points, wins: b.wins })) : [];
    return ok({
      restaurant: { name: r.name, tagline: r.tagline }, topics: [topics.display(r.id)],
      orders: view, board, prize: r.games_on && r.prize ? { prize: r.prize, time: r.prize_time } : null, seated: sessions.length, now: Date.now(),
    });
  });
}
