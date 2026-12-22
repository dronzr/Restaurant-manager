import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Builds from this folder, wherever it is checked out.
const root = path.dirname(fileURLToPath(import.meta.url));
// The live Supabase project. RM_SUPABASE_URL and RM_API_BASE point a test build at a local server instead.
const SUPA = process.env.RM_SUPABASE_URL || 'https://oravurotrlohbjqwbmkn.supabase.co';
const ANON = process.env.RM_SUPABASE_ANON || 'sb_publishable_ubI3_9UO_IsA2zwrGRXZtg_Nt_ypqcU';
const API = process.env.RM_API_BASE || SUPA + '/functions/v1/api';
const alias = (map) => ({ name: 'alias', setup(b) {
  b.onResolve({ filter: /^@\// }, a => ({ path: path.join(root, 'src', a.path.slice(2)) + (/\.\w+$/.test(a.path) ? '' : '') , namespace: 'file', pluginData: 1 }));
  for (const [k, v] of Object.entries(map)) b.onResolve({ filter: new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '$') }, () => v.external ? { path: v.path, external: true } : { path: v.path });
} });
// resolve "@/x" without extension
const atResolver = { name: 'at', setup(b) { b.onResolve({ filter: /^@\// }, async a => { const r = await b.resolve('./' + a.path.slice(2), { resolveDir: path.join(root, 'src'), kind: a.kind }); return r; }); } };
const common = { bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', legalComments: 'inline' };
await esbuild.build({ ...common, entryPoints: [path.join(root, 'edge/index.ts')], outfile: path.join(root, 'out/edge/index.js'), platform: 'neutral', minifySyntax: true, minifyIdentifiers: true, mainFields: ['module', 'main'],
  plugins: [atResolver, alias({
    'next/server': { path: path.join(root, 'edge/next-shim.ts') }, 'server-only': { path: path.join(root, 'edge/polyfills.ts') },
    '@supabase/supabase-js': { path: 'npm:@supabase/supabase-js@2.49.4', external: true }, 'jose': { path: 'npm:jose@5.9.6', external: true }, 'bcryptjs': { path: 'npm:bcryptjs@2.4.3', external: true },
    'crypto': { path: 'node:crypto', external: true }, 'zod': { path: 'npm:zod@3.25.76', external: true },
  })], external: ['node:*', 'npm:*'] });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'web/main.tsx')], outfile: path.join(root, 'out/site/app.js'), platform: 'browser', minify: true, jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', __API_BASE__: JSON.stringify(API), __SUPABASE_URL__: JSON.stringify(SUPA), __SUPABASE_ANON__: JSON.stringify(ANON), __DEFAULT_SLUG__: '"sudamakuti"' },
  plugins: [atResolver], external: ['https://*'] });
import fs from 'node:fs';
fs.copyFileSync(path.join(root, 'src/app/globals.css'), path.join(root, 'out/site/app.css'));
// The page itself, with a content security policy that only allows this site, the Supabase project, Razorpay and Google Fonts.
const host = new URL(SUPA).host, apiOrigin = new URL(API).origin;
const csp = [
  "default-src 'self'",
  "script-src 'self' https://checkout.razorpay.com",
  `connect-src 'self' ${apiOrigin} https://${host} wss://${host} https://api.razorpay.com https://lumberjack.razorpay.com`,
  `img-src 'self' data: blob: https://${host} https://*.razorpay.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  'frame-src https://api.razorpay.com https://checkout.razorpay.com',
  "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');
fs.writeFileSync(path.join(root, 'out/site/index.html'), fs.readFileSync(path.join(root, 'web/index.html'), 'utf8').replace('__CSP__', csp));
for (const f of ['manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(root, 'web', f), path.join(root, 'out/site', f));
fs.writeFileSync(path.join(root, 'out/site/.nojekyll'), '');
// The same screens for the Android and iPhone apps (mobile/), without the website's offline worker.
fs.rmSync(path.join(root, 'out/app'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'out/site'), path.join(root, 'out/app'), { recursive: true, filter: f => !/sw\.js$|\.nojekyll$/.test(f) });
console.log('built');
