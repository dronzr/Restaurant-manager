// Lets the tests run the real server code on Node: maps Next.js and Supabase imports to small local stand-ins.
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const STUB = path.join(HERE, 'stubs');
const MAP = {
  'next/server': path.join(SRC, 'edge/next-shim.ts'),
  'server-only': path.join(STUB, 'empty.mjs'),
  '@supabase/supabase-js': path.join(STUB, 'supabase.mjs'), // the database client, backed by a real local Postgres
};
function tryFile(p) {
  for (const c of [p, p + '.ts', p + '.tsx', p + '.mjs', p + '.js', path.join(p, 'index.ts')]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}
export async function resolve(spec, ctx, next) {
  if (MAP[spec]) return { url: pathToFileURL(MAP[spec]).href, shortCircuit: true };
  if (spec === 'crypto') return next('node:crypto', ctx);
  if (spec.startsWith('@/')) { const f = tryFile(path.join(SRC, 'src', spec.slice(2))); if (f) return { url: pathToFileURL(f).href, shortCircuit: true }; }
  if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL?.startsWith('file:') && !ctx.parentURL.includes('node_modules')) {
    const f = tryFile(path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  return next(spec, ctx);
}
