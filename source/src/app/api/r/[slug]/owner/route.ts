import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ApiError, db, env, getRestaurant, guestUrl, handle, must, notify, ok, qrToken, requireStaff, topics, type Restaurant } from '@/lib/server';
import { billOf, menuFor, ordersFor, paymentsFor } from '@/lib/queries';
import { ALLERGENS, STATIONS, type Role } from '@/lib/shared';

type Ctx = { params: Promise<{ slug: string }> };
const DAY = 86400000;

export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['manager']);
    const sp = req.nextUrl.searchParams, section = sp.get('section') || 'today';
    const tz = Math.max(-840, Math.min(840, Number(sp.get('tz')) || 0)); // browser getTimezoneOffset(), minutes
    const base = { me, restaurant: { name: r.name }, topics: [topics.staff(r.id)] };

    if (section === 'menu') return ok({ ...base, menu: await menuFor(r.id, true) });
    if (section === 'settings') return ok({ ...base, settings: { name: r.name, tagline: r.tagline, wifi_ssid: r.wifi_ssid, wifi_pass: r.wifi_pass, confirm_every: r.confirm_every, deal_on: r.deal_on, deal_item_id: r.deal_item_id, deal_price: r.deal_price }, menu: (await menuFor(r.id, true)).map(m => ({ id: m.id, name: m.name })) });
    if (section === 'staff') return ok({ ...base, staff: must(await db().from('staff').select('id, name, role').eq('restaurant_id', r.id).eq('active', true).order('name')) });
    if (section === 'tables') {
      const tables = must(await db().from('dining_tables').select('id, number, seats, qr_token').eq('restaurant_id', r.id).eq('active', true).order('number')) as { id: string; number: number; seats: number; qr_token: string }[];
      const open = must(await db().from('table_sessions').select('table_id').eq('restaurant_id', r.id).is('closed_at', null)) as { table_id: string }[];
      return ok({ ...base, tables: await Promise.all(tables.map(async t => { const url = guestUrl(r.slug, t.number, t.qr_token); return { id: t.id, number: t.number, seats: t.seats, url, seated: open.some(o => o.table_id === t.id) }; })) });
    }
    // today / reports
    const localMidnight = (t: number) => { const local = t - tz * 60000; return local - (local % DAY) + tz * 60000; };
    const today = localMidnight(Date.now());
    const ranges: Record<string, [number, number]> = { today: [today, Date.now() + 1], yesterday: [today - DAY, today], week: [today - 6 * DAY, Date.now() + 1], month: [today - 29 * DAY, Date.now() + 1], all: [0, Date.now() + 1] };
    const [from, to] = ranges[section === 'today' ? 'today' : sp.get('range') || 'today'] || ranges.today;
    return ok({ ...base, report: await report(r, from, to, localMidnight) });
  });
}

async function report(r: Restaurant, from: number, to: number, localMidnight: (t: number) => number) {
  const f = new Date(from).toISOString(), t = new Date(to).toISOString();
  const sessions = must(await db().from('table_sessions').select('id, party, opened_at, closed_at, dining_tables(number)').eq('restaurant_id', r.id).gte('opened_at', f).lt('opened_at', t).order('opened_at', { ascending: false }).limit(500)) as unknown as { id: string; party: number; opened_at: string; closed_at: string | null; dining_tables: { number: number } }[];
  const sids = sessions.map(s => s.id);
  const [orders, pays] = await Promise.all([ordersFor(sids), paymentsFor(sids)]);
  const reviews = sids.length ? must(await db().from('reviews').select('session_id, stars, comment, created_at, guests(name)').in('session_id', sids)) as unknown as { session_id: string; stars: number; comment: string; created_at: string; guests: { name: string } | null }[] : [];
  const paid = pays.filter(p => p.status === 'paid');
  const confirmed = orders.filter(o => o.status === 'confirmed');
  const kitchenTimes = confirmed.flatMap(o => o.items.filter(i => i.ready_at && o.confirmed_at).map(i => Date.parse(i.ready_at!) - Date.parse(o.confirmed_at!)));
  const dishes: Record<string, { qty: number; revenue: number }> = {};
  confirmed.forEach(o => o.items.forEach(i => { const d = (dishes[i.name] ||= { qty: 0, revenue: 0 }); d.qty += i.qty; d.revenue += i.qty * i.unit_price; }));
  const methods: Record<string, number> = {};
  paid.forEach(p => { methods[p.method] = (methods[p.method] || 0) + p.amount + p.tip; });
  const byDay: Record<string, number> = {};
  paid.forEach(p => { const k = String(localMidnight(Date.parse(p.created_at))); byDay[k] = (byDay[k] || 0) + p.amount; });
  const sales = paid.reduce((s, p) => s + p.amount, 0);
  return {
    from, to, sales, tips: paid.reduce((s, p) => s + p.tip, 0), visits: sessions.length, guests: sessions.reduce((s, x) => s + x.party, 0), orders: confirmed.length,
    avgBill: sessions.length ? sales / sessions.length : 0,
    avgKitchenMs: kitchenTimes.length ? kitchenTimes.reduce((a, b) => a + b, 0) / kitchenTimes.length : 0,
    avgRating: reviews.length ? reviews.reduce((s, x) => s + x.stars, 0) / reviews.length : null,
    byDay, dishes, methods,
    history: sessions.slice(0, 60).map(s => {
      const os = orders.filter(o => o.session_id === s.id), bill = billOf(os), ps = pays.filter(p => p.session_id === s.id);
      return { id: s.id, table: s.dining_tables.number, party: s.party, opened_at: s.opened_at, closed_at: s.closed_at, total: bill.total, paid: ps.reduce((a, p) => a + p.amount, 0),
        items: bill.items.map(i => ({ name: i.name, qty: i.qty, price: i.unit_price, guest: i.guest_name })), payments: ps.map(p => ({ amount: p.amount, tip: p.tip, method: p.method, status: p.status })),
        reviews: reviews.filter(x => x.session_id === s.id).map(x => ({ stars: x.stars, comment: x.comment, name: x.guests?.name || 'Guest' })) };
    }),
  };
}

const ItemBody = z.object({
  action: z.literal('saveItem'), id: z.string().uuid().nullable(), name: z.string().trim().min(1).max(40), description: z.string().trim().max(120), category: z.string().trim().min(1).max(24),
  price_full: z.number().int().positive().max(1_000_000), price_half: z.number().int().positive().nullable(), veg: z.boolean(), spice: z.number().int().min(0).max(3),
  allergens: z.array(z.string()).max(ALLERGENS.length), station: z.string(), deal_eligible: z.boolean(), hidden: z.boolean(), photo_url: z.string().url().nullable(),
});
const Body = z.discriminatedUnion('action', [
  ItemBody,
  z.object({ action: z.literal('deleteItem'), id: z.string().uuid() }),
  z.object({ action: z.literal('addTable') }),
  z.object({ action: z.literal('seats'), id: z.string().uuid(), seats: z.number().int().min(1).max(30) }),
  z.object({ action: z.literal('replaceQr'), id: z.string().uuid() }),
  z.object({ action: z.literal('deleteTable'), id: z.string().uuid() }),
  z.object({ action: z.literal('addStaff'), name: z.string().trim().min(1).max(24), role: z.enum(['manager', 'waiter', 'kitchen']), pin: z.string().regex(/^\d{4,6}$/) }),
  z.object({ action: z.literal('setPin'), id: z.string().uuid(), pin: z.string().regex(/^\d{4,6}$/) }),
  z.object({ action: z.literal('removeStaff'), id: z.string().uuid() }),
  z.object({ action: z.literal('settings'), name: z.string().trim().min(1).max(40), tagline: z.string().trim().max(60), wifi_ssid: z.string().trim().max(32), wifi_pass: z.string().max(63), confirm_every: z.boolean(), deal_on: z.boolean(), deal_item_id: z.string().uuid().nullable(), deal_price: z.number().int().min(0).max(100000) }),
]);

async function pinInUse(rid: string, pin: string, exceptId?: string) {
  const staff = must(await db().from('staff').select('id, pin_hash').eq('restaurant_id', rid).eq('active', true)) as { id: string; pin_hash: string }[];
  for (const s of staff) if (s.id !== exceptId && await bcrypt.compare(pin, s.pin_hash)) return true;
  return false;
}

export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['manager']);
    const b = Body.parse(await req.json().catch(() => ({})));
    switch (b.action) {
      case 'saveItem': {
        if (!STATIONS[b.station]) throw new ApiError(400, 'bad_station');
        if (b.price_half && b.price_half >= b.price_full) throw new ApiError(400, 'bad_price', 'The half price must be less than the full price.');
        if (b.photo_url && !b.photo_url.startsWith(env.url + '/storage/')) throw new ApiError(400, 'bad_photo');
        const row = { restaurant_id: r.id, name: b.name, description: b.description, category: b.category, price_full: b.price_full, price_half: b.price_half, veg: b.veg, spice: b.spice, allergens: b.allergens.filter(a => ALLERGENS.includes(a)), station: b.station, deal_eligible: b.deal_eligible, hidden: b.hidden, photo_url: b.photo_url };
        if (b.id) must(await db().from('menu_items').update(row).eq('id', b.id).eq('restaurant_id', r.id));
        else must(await db().from('menu_items').insert({ ...row, sort: Math.floor(Date.now() / 1000) }));
        break;
      }
      case 'deleteItem': must(await db().from('menu_items').update({ deleted_at: new Date().toISOString() }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'addTable': {
        const last = must(await db().from('dining_tables').select('number').eq('restaurant_id', r.id).order('number', { ascending: false }).limit(1)) as { number: number }[];
        must(await db().from('dining_tables').insert({ restaurant_id: r.id, number: (last[0]?.number || 0) + 1, seats: 4, qr_token: qrToken() }));
        break;
      }
      case 'seats': must(await db().from('dining_tables').update({ seats: b.seats }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'replaceQr': must(await db().from('dining_tables').update({ qr_token: qrToken() }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'deleteTable': {
        const open = must(await db().from('table_sessions').select('id').eq('table_id', b.id).is('closed_at', null).limit(1)) as unknown[];
        if (open.length) throw new ApiError(409, 'table_open', 'Close the table before deleting it.');
        // keep the row for order history; give its number back so it can be reused
        must(await db().from('dining_tables').update({ active: false, number: 100000 + Math.floor(Math.random() * 899999) }).eq('id', b.id).eq('restaurant_id', r.id));
        break;
      }
      case 'addStaff': {
        if (await pinInUse(r.id, b.pin)) throw new ApiError(409, 'pin_taken', 'Someone already uses that PIN. Pick another.');
        must(await db().from('staff').insert({ restaurant_id: r.id, name: b.name, role: b.role as Role, pin_hash: await bcrypt.hash(b.pin, 10) }));
        break;
      }
      case 'setPin': {
        if (await pinInUse(r.id, b.pin, b.id)) throw new ApiError(409, 'pin_taken', 'Someone already uses that PIN. Pick another.');
        must(await db().from('staff').update({ pin_hash: await bcrypt.hash(b.pin, 10) }).eq('id', b.id).eq('restaurant_id', r.id));
        break;
      }
      case 'removeStaff': {
        if (b.id === me.stid) throw new ApiError(400, 'self', 'You cannot remove yourself.');
        const target = must(await db().from('staff').select('role').eq('id', b.id).eq('restaurant_id', r.id).maybeSingle()) as { role: Role } | null;
        if (!target) throw new ApiError(404, 'not_found');
        must(await db().from('staff').update({ active: false }).eq('id', b.id));
        break;
      }
      case 'settings': {
        if (b.deal_item_id) { const d = must(await db().from('menu_items').select('id').eq('id', b.deal_item_id).eq('restaurant_id', r.id).maybeSingle()); if (!d) throw new ApiError(400, 'bad_item'); }
        must(await db().from('restaurants').update({ name: b.name, tagline: b.tagline, wifi_ssid: b.wifi_ssid, wifi_pass: b.wifi_pass, confirm_every: b.confirm_every, deal_on: b.deal_on, deal_item_id: b.deal_item_id, deal_price: b.deal_price }).eq('id', r.id));
        break;
      }
    }
    await notify(topics.staff(r.id));
    return ok();
  });
}
