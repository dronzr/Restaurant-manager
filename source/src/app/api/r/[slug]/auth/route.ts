import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ApiError, clientIp, countAttempts, db, getRestaurant, handle, must, ok, readToken, setCookie, signToken, staffCookie, type StaffClaims } from '@/lib/server';
import { LIMITS, type Role } from '@/lib/shared';

type Ctx = { params: Promise<{ slug: string }> };

// Who is logged in on this device?
export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const c = await readToken<StaffClaims>(req.cookies.get(staffCookie(slug))?.value);
    const pub = { name: r.name, tagline: r.tagline, address: r.address };
    if (!c || c.rid !== r.id) return ok({ staff: null, restaurant: pub });
    const s = must(await db().from('staff').select('id, name, role, active').eq('id', c.stid).maybeSingle()) as { id: string; name: string; role: Role; active: boolean } | null;
    return ok({ staff: s && s.active ? { id: s.id, name: s.name, role: s.role } : null, restaurant: pub });
  });
}

// Log in with a PIN. PINs are unique per restaurant, so the PIN alone identifies the person.
export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const { pin } = z.object({ pin: z.string().regex(/^\d{4,6}$/) }).parse(await req.json().catch(() => ({})));
    const ip = clientIp(req);
    if (await countAttempts(r.id, 'login', new Date(Date.now() - 15 * 60000), { ip }) >= LIMITS.pinTriesPerIp15m) throw new ApiError(429, 'slow_down', 'Too many wrong PINs. Wait 15 minutes and try again.');
    const staff = must(await db().from('staff').select('id, name, role, pin_hash').eq('restaurant_id', r.id).eq('active', true)) as { id: string; name: string; role: Role; pin_hash: string }[];
    let match: (typeof staff)[number] | undefined;
    for (const s of staff) { if (await bcrypt.compare(pin, s.pin_hash)) { match = s; break; } }
    await db().from('attempts').insert({ restaurant_id: r.id, kind: 'login', ip, success: !!match });
    if (!match) throw new ApiError(401, 'wrong_pin', 'That PIN is not right.');
    const token = await signToken({ typ: 'staff', stid: match.id, rid: r.id, role: match.role, name: match.name }, 12 * 3600);
    const res = ok({ staff: { id: match.id, name: match.name, role: match.role } });
    setCookie(res, staffCookie(slug), token, 12 * 3600);
    return res;
  });
}

export function DELETE(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const res = ok();
    setCookie(res, staffCookie(slug), '', 0);
    return res;
  });
}
