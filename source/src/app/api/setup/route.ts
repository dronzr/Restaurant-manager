import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { ApiError, db, env, handle, must, ok, qrToken } from '@/lib/server';
import { SAMPLE_DEAL, SAMPLE_MENU } from '@/lib/queries';

// Creates a restaurant, its manager and its tables. Protected by SETUP_TOKEN.
const Body = z.object({
  token: z.string().min(1), name: z.string().trim().min(1).max(40), slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  managerName: z.string().trim().min(1).max(24), pin: z.string().regex(/^\d{4,6}$/), tables: z.number().int().min(1).max(100), sampleMenu: z.boolean(), tagline: z.string().trim().max(60).optional(), address: z.string().trim().max(120).optional(),
});

export function POST(req: NextRequest) {
  return handle(async () => {
    const b = Body.parse(await req.json().catch(() => ({})));
    const want = Buffer.from(env.setupToken), got = Buffer.from(b.token);
    if (!env.setupToken || want.length !== got.length || !timingSafeEqual(want, got)) throw new ApiError(403, 'bad_token', 'The setup token is not right.');
    const exists = must(await db().from('restaurants').select('id').eq('slug', b.slug).maybeSingle());
    if (exists) throw new ApiError(409, 'slug_taken', 'That web address is already used.');
    // The token works once: take it out of the database before creating anything, so a copied link can't make a second restaurant.
    const took = must(await db().rpc('rm_take_setup_token', { p_token: b.token })) as boolean;
    if (!took) throw new ApiError(403, 'bad_token', 'This setup link has already been used.');
    try { return await create(b); } catch (e) {
      await db().from('app_config').upsert({ key: 'setup_token', value: b.token }); // put it back so setup can be retried
      throw e;
    }
  });
}

async function create(b: z.infer<typeof Body>) {
  {
    const r = must(await db().from('restaurants').insert({ name: b.name, slug: b.slug, tagline: b.tagline || 'Dine-in', address: b.address || '', prize: 'Free Gulab Jamun' }).select('id').single()) as { id: string };
    must(await db().from('staff').insert({ restaurant_id: r.id, name: b.managerName, role: 'manager', pin_hash: await bcrypt.hash(b.pin, 10) }));
    must(await db().from('dining_tables').insert(Array.from({ length: b.tables }, (_, i) => ({ restaurant_id: r.id, number: i + 1, seats: 4, qr_token: qrToken() }))));
    if (b.sampleMenu) {
      const rows = must(await db().from('menu_items').insert(SAMPLE_MENU.map(m => ({ ...m, restaurant_id: r.id }))).select('id, name')) as { id: string; name: string }[];
      const deal = rows.find(x => x.name === SAMPLE_DEAL.item);
      if (deal) must(await db().from('restaurants').update({ deal_on: true, deal_item_id: deal.id, deal_price: SAMPLE_DEAL.price }).eq('id', r.id));
    }
    return ok({ ok: true, slug: b.slug });
  }
}
