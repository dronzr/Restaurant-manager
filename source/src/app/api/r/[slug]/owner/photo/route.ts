import { NextRequest } from 'next/server';
import { randomBytes } from 'crypto';
import { ApiError, db, getRestaurant, handle, ok, requireStaff } from '@/lib/server';

type Ctx = { params: Promise<{ slug: string }> };
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// The browser resizes the photo first; this stores it in the public "menu-photos" bucket.
export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    await requireStaff(req, r, ['manager']);
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof Blob)) throw new ApiError(400, 'no_file');
    const ext = TYPES[file.type];
    if (!ext) throw new ApiError(400, 'bad_type', 'Use a JPEG, PNG or WebP image.');
    if (file.size > 1_500_000) throw new ApiError(413, 'too_large', 'That photo is too large.');
    const path = `${r.id}/${randomBytes(12).toString('hex')}.${ext}`;
    const { error } = await db().storage.from('menu-photos').upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
    if (error) throw new ApiError(500, 'upload_failed', error.message);
    return ok({ url: db().storage.from('menu-photos').getPublicUrl(path).data.publicUrl });
  });
}
