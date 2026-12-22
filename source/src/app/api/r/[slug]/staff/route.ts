import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ApiError, db, getRestaurant, handle, joinCode, must, notify, ok, requireStaff, topics } from '@/lib/server';
import { billOf, counts, menuFor, ordersFor, paymentsFor } from '@/lib/queries';
import { maskPhone } from '@/lib/shared';

type Ctx = { params: Promise<{ slug: string }> };
type Session = { id: string; table_id: string; party: number; join_code: string; failed_attempts: number; locked: boolean; bill_requested: boolean; opened_at: string; label: string; confirm_all: boolean; opened_by: string | null };

/* Floor state: tables, the "needs you" queue and stock. */
export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['waiter', 'manager']);
    const tables = must(await db().from('dining_tables').select('id, number, seats').eq('restaurant_id', r.id).eq('active', true).order('number')) as { id: string; number: number; seats: number }[];
    const sessions = must(await db().from('table_sessions').select('id, table_id, party, join_code, failed_attempts, locked, bill_requested, opened_at, label, confirm_all, opened_by').eq('restaurant_id', r.id).is('closed_at', null)) as Session[];
    const staffNames = must(await db().from('staff').select('id, name').eq('restaurant_id', r.id)) as { id: string; name: string }[];
    const sids = sessions.map(s => s.id);
    const [orders, allPays] = await Promise.all([ordersFor(sids), paymentsFor(sids)]);
    const pays = allPays.filter(counts); // an online payment the guest never finished doesn't count
    const guests = sids.length ? must(await db().from('guests').select('id, name, color, session_id').in('session_id', sids).eq('removed', false).order('joined_at')) as { id: string; name: string; color: string; session_id: string }[] : [];
    const calls = must(await db().from('service_calls').select('id, session_id, reason, note, created_at, ack_by, guests(name)').eq('restaurant_id', r.id).is('done_at', null).order('created_at')) as unknown as { id: string; session_id: string; reason: string; note: string; created_at: string; ack_by: string | null; guests: { name: string } | null }[];
    const alerts = must(await db().from('alerts').select('id, kind, message, created_at, table_id').eq('restaurant_id', r.id).is('dismissed_at', null).order('created_at', { ascending: false }).limit(30)) as { id: string; kind: string; message: string; created_at: string; table_id: string | null }[];
    const memberIds = [...new Set(pays.map(p => p.member_id).filter(Boolean))] as string[];
    const members = memberIds.length ? must(await db().from('members').select('id, phone').in('id', memberIds)) as { id: string; phone: string }[] : [];
    const numOf = (tableId: string | null) => tables.find(t => t.id === tableId)?.number ?? 0;
    const sessTable = (sid: string) => numOf(sessions.find(s => s.id === sid)?.table_id || null);

    const tableViews = tables.map(t => {
      const s = sessions.find(x => x.table_id === t.id);
      if (!s) return { ...t, state: 'free', session: null };
      const os = orders.filter(o => o.session_id === s.id), bill = billOf(os, r), paid = pays.filter(p => p.session_id === s.id).reduce((a, p) => a + p.amount, 0);
      const help = calls.some(c => c.session_id === s.id);
      const state = help ? 'help' : bill.total > 0 && paid >= bill.total ? 'paid' : s.bill_requested || paid > 0 ? 'bill' : os.some(o => o.status === 'pending') ? 'ordering' : bill.items.some(i => i.status !== 'served') ? 'waiting' : bill.items.length ? 'eating' : 'seated';
      const ps = pays.filter(p => p.session_id === s.id);
      return { ...t, state, session: {
        id: s.id, party: s.party, code: s.join_code, failed: s.failed_attempts, locked: s.locked, openedAt: s.opened_at, label: s.label, confirmAll: s.confirm_all, billRequested: s.bill_requested,
        openedBy: staffNames.find(x => x.id === s.opened_by)?.name || '', total: bill.total, paid, tips: ps.reduce((a, p) => a + p.tip, 0),
        guests: guests.filter(g => g.session_id === s.id).map(g => ({ ...g, paid: ps.filter(p => p.guest_id === g.id).reduce((a, p) => a + p.amount, 0) })),
        orders: os.map(o => ({ id: o.id, status: o.status, created_at: o.created_at, guest: o.guest_name, items: o.items.map(i => ({ name: i.name, qty: i.qty, status: i.status, portion: i.portion })) })),
        payments: ps.map(p => ({ amount: p.amount, tip: p.tip, method: p.method, status: p.status, created_at: p.created_at, name: guests.find(g => g.id === p.guest_id)?.name || 'Staff' })),
      } };
    });
    return ok({
      me, restaurant: { name: r.name }, topics: [topics.staff(r.id)], tables: tableViews,
      alerts: alerts.map(a => ({ ...a, table: numOf(a.table_id), locked: !!sessions.find(s => s.table_id === a.table_id)?.locked })),
      calls: calls.map(c => ({ id: c.id, table: sessTable(c.session_id), reason: c.reason, note: c.note, created_at: c.created_at, ack_by: c.ack_by, name: c.guests?.name || 'Guest' })),
      pending: orders.filter(o => o.status === 'pending').map(o => ({ ...o, table_number: sessTable(o.session_id) })),
      ready: orders.filter(o => o.status === 'confirmed' && o.items.some(i => i.status === 'ready')).map(o => ({ ...o, table_number: sessTable(o.session_id) })),
      cash: pays.filter(p => p.status === 'pending').map(p => ({ ...p, table: sessTable(p.session_id), name: guests.find(g => g.id === p.guest_id)?.name || 'Guest', phone: p.member_id ? maskPhone(members.find(m => m.id === p.member_id)?.phone || '') : null })),
      stock: (await menuFor(r.id)).map(m => ({ id: m.id, name: m.name, category: m.category, station: m.station, sold_out: m.sold_out, price: m.price_full, veg: m.veg })),
    });
  });
}

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('seat'), tableId: z.string().uuid(), party: z.number().int().min(1).max(30), label: z.string().trim().max(30).optional(), confirmAll: z.boolean().optional() }),
  z.object({ action: z.literal('cashFull'), sessionId: z.string().uuid() }),
  z.object({ action: z.literal('newCode'), sessionId: z.string().uuid() }),
  z.object({ action: z.literal('unlock'), sessionId: z.string().uuid() }),
  z.object({ action: z.literal('kick'), guestId: z.string().uuid() }),
  z.object({ action: z.literal('close'), sessionId: z.string().uuid() }),
  z.object({ action: z.literal('confirm'), orderId: z.string().uuid() }),
  z.object({ action: z.literal('reject'), orderId: z.string().uuid() }),
  z.object({ action: z.literal('served'), orderId: z.string().uuid() }),
  z.object({ action: z.literal('callAck'), callId: z.string().uuid() }),
  z.object({ action: z.literal('callDone'), callId: z.string().uuid() }),
  z.object({ action: z.literal('dismiss'), alertId: z.string().uuid() }),
  z.object({ action: z.literal('cashOk'), paymentId: z.string().uuid() }),
  z.object({ action: z.literal('payNo'), paymentId: z.string().uuid() }),
  z.object({ action: z.literal('stock'), itemId: z.string().uuid(), soldOut: z.boolean() }),
]);

export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['waiter', 'manager']);
    const b = Body.parse(await req.json().catch(() => ({})));
    const now = new Date().toISOString();
    // Every row is also filtered by restaurant_id, so one restaurant's staff can never touch another's data.
    const sessionOf = async (id: string) => {
      const s = must(await db().from('table_sessions').select('id, closed_at').eq('id', id).eq('restaurant_id', r.id).maybeSingle()) as { id: string; closed_at: string | null } | null;
      if (!s) throw new ApiError(404, 'not_found');
      return s;
    };
    const sessionTopics: string[] = [];

    switch (b.action) {
      case 'seat': {
        const t = must(await db().from('dining_tables').select('id').eq('id', b.tableId).eq('restaurant_id', r.id).maybeSingle());
        if (!t) throw new ApiError(404, 'not_found');
        const { data: ns, error } = await db().from('table_sessions').insert({ restaurant_id: r.id, table_id: b.tableId, party: b.party, label: b.label || '', confirm_all: !!b.confirmAll, join_code: joinCode(), opened_by: me.stid }).select('id, join_code').single();
        if (error) throw new ApiError(409, 'already_open', 'This table is already open.');
        await notify(topics.staff(r.id));
        return ok({ ok: true, sessionId: (ns as { id: string }).id, code: (ns as { join_code: string }).join_code });
        break;
      }
      case 'newCode': await sessionOf(b.sessionId); must(await db().from('table_sessions').update({ join_code: joinCode(), failed_attempts: 0, locked: false }).eq('id', b.sessionId)); break;
      case 'unlock': {
        await sessionOf(b.sessionId);
        const s = must(await db().from('table_sessions').update({ failed_attempts: 0, locked: false }).eq('id', b.sessionId).select('table_id').single()) as { table_id: string };
        must(await db().from('alerts').update({ dismissed_at: now }).eq('restaurant_id', r.id).eq('table_id', s.table_id).eq('kind', 'security').is('dismissed_at', null));
        break;
      }
      case 'kick': {
        const g = must(await db().from('guests').update({ removed: true }).eq('id', b.guestId).eq('restaurant_id', r.id).select('session_id').maybeSingle()) as { session_id: string } | null;
        if (g) sessionTopics.push(g.session_id);
        break;
      }
      case 'close': {
        await sessionOf(b.sessionId);
        must(await db().from('table_sessions').update({ closed_at: now }).eq('id', b.sessionId));
        must(await db().from('service_calls').update({ done_at: now }).eq('session_id', b.sessionId).is('done_at', null));
        sessionTopics.push(b.sessionId);
        break;
      }
      case 'confirm': case 'reject': {
        const o = must(await db().from('orders').update(b.action === 'confirm' ? { status: 'confirmed', confirmed_at: now, confirmed_by: me.name } : { status: 'rejected', reject_reason: 'A waiter will come to your table to help with this order.' }).eq('id', b.orderId).eq('restaurant_id', r.id).eq('status', 'pending').select('session_id').maybeSingle()) as { session_id: string } | null;
        if (o) sessionTopics.push(o.session_id);
        break;
      }
      case 'served': {
        const o = must(await db().from('orders').select('session_id').eq('id', b.orderId).eq('restaurant_id', r.id).maybeSingle()) as { session_id: string } | null;
        if (!o) throw new ApiError(404, 'not_found');
        must(await db().from('order_items').update({ status: 'served', served_at: now }).eq('order_id', b.orderId).eq('status', 'ready'));
        sessionTopics.push(o.session_id);
        break;
      }
      case 'callAck': case 'callDone': {
        const c = must(await db().from('service_calls').update(b.action === 'callAck' ? { ack_by: me.name, ack_at: now } : { done_at: now }).eq('id', b.callId).eq('restaurant_id', r.id).select('session_id').maybeSingle()) as { session_id: string } | null;
        if (c) sessionTopics.push(c.session_id);
        break;
      }
      case 'dismiss': must(await db().from('alerts').update({ dismissed_at: now }).eq('id', b.alertId).eq('restaurant_id', r.id)); break;
      case 'cashOk': {
        const p = must(await db().from('payments').update({ status: 'paid', collected_by: me.name }).eq('id', b.paymentId).eq('restaurant_id', r.id).eq('status', 'pending').is('gateway_order', null).select('id, session_id, method').maybeSingle()) as { id: string; session_id: string; method: string } | null;
        if (p) {
          sessionTopics.push(p.session_id);
          // credit reward points for money paid, or spend them for a reward used on the bill
          const pts = must(await db().rpc('rm_points_for_payment', { p_payment: p.id })) as { result: string };
          if (p.method === 'Reward' && pts.result !== 'redeemed') {
            await db().from('payments').delete().eq('id', p.id);
            throw new ApiError(409, 'not_enough', 'This guest no longer has enough reward points, so the reward was removed.');
          }
        }
        break;
      }
      case 'payNo': {
        // the money never arrived: drop the claim so it leaves the bill and the guest can pay again
        const p = must(await db().from('payments').delete().eq('id', b.paymentId).eq('restaurant_id', r.id).eq('status', 'pending').select('session_id').maybeSingle()) as { session_id: string } | null;
        if (p) sessionTopics.push(p.session_id);
        break;
      }
      case 'cashFull': {
        await sessionOf(b.sessionId);
        // First settle what staff can see (counter payments and rewards) exactly as confirming them one by one would,
        // so reward points are spent. Unfinished online payments are left alone: no money arrived for them.
        const waiting = must(await db().from('payments').select('id').eq('session_id', b.sessionId).eq('restaurant_id', r.id).eq('status', 'pending').is('gateway_order', null)) as { id: string }[];
        for (const w of waiting) {
          const p = must(await db().from('payments').update({ status: 'paid', collected_by: me.name }).eq('id', w.id).eq('status', 'pending').select('id, method').maybeSingle()) as { id: string; method: string } | null;
          if (!p) continue;
          const pts = must(await db().rpc('rm_points_for_payment', { p_payment: p.id })) as { result: string };
          if (p.method === 'Reward' && pts.result !== 'redeemed') await db().from('payments').delete().eq('id', p.id); // not enough points left: no discount
        }
        // then take whatever is still left in cash
        const [os, ps] = await Promise.all([ordersFor([b.sessionId]), paymentsFor([b.sessionId])]);
        const left = billOf(os, r).total - ps.filter(counts).reduce((a, p) => a + p.amount, 0);
        if (left > 0) must(await db().from('payments').insert({ restaurant_id: r.id, session_id: b.sessionId, guest_id: null, amount: left, tip: 0, method: 'Cash', status: 'paid', collected_by: me.name }));
        sessionTopics.push(b.sessionId);
        break;
      }
      case 'stock': must(await db().from('menu_items').update({ sold_out: b.soldOut }).eq('id', b.itemId).eq('restaurant_id', r.id)); break;
    }
    await notify(topics.staff(r.id), ...sessionTopics.map(topics.session));
    return ok();
  });
}
