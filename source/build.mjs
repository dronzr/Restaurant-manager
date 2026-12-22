import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Builds from this folder, wherever it is checked out.
const root = path.dirname(fileURLToPath(import.meta.url));
const SUPA = 'https://oravurotrlohbjqwbmkn.supabase.co';
const ANON = 'sb_publishable_ubI3_9UO_IsA2zwrGRXZtg_Nt_ypqcU';
const alias = (map) => ({ name: 'alias', setup(b) {
  b.onResolve({ filter: /^@\// }, a => ({ path: path.join(root, 'src', a.path.slice(2)) + (/\.\w+$/.test(a.path) ? '' : '') , namespace: 'file', pluginData: 1 }));
  for (const [k, v] of Object.entries(map)) b.onResolve({ filter: new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '$') }, () => v.external ? { path: v.path, external: true } : { path: v.path });
} });
// resolve "@/x" without extension
const atResolver = { name: 'at', setup(b) { b.onResolve({ filter: /^@\// }, async a => { const r = await b.resolve('./' + a.path.slice(2), { resolveDir: path.join(root, 'src'), kind: a.kind }); return r; }); } };
const common = { bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', legalComments: 'inline' };
await esbuild.build({ ...common, entryPoints: [path.join(root, 'edge/index.ts')], outfile: path.join(root, 'out/edge/index.js'), platform: 'neutral', mainFields: ['module', 'main'],
  plugins: [atResolver, alias({
    'next/server': { path: path.join(root, 'edge/next-shim.ts') }, 'server-only': { path: path.join(root, 'edge/polyfills.ts') },
    '@supabase/supabase-js': { path: 'npm:@supabase/supabase-js@2.49.4', external: true }, 'jose': { path: 'npm:jose@5.9.6', external: true }, 'bcryptjs': { path: 'npm:bcryptjs@2.4.3', external: true },
    'crypto': { path: 'node:crypto', external: true }, 'zod': { path: 'npm:zod@3.25.76', external: true },
  })], external: ['node:*', 'npm:*'] });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'web/main.tsx')], outfile: path.join(root, 'out/site/app.js'), platform: 'browser', minify: true, jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', __API_BASE__: JSON.stringify(SUPA + '/functions/v1/api'), __SUPABASE_URL__: JSON.stringify(SUPA), __SUPABASE_ANON__: JSON.stringify(ANON), __DEFAULT_SLUG__: '"sudamakuti"' },
  plugins: [atResolver], external: ['https://*'] });
import fs from 'node:fs';
fs.copyFileSync(path.join(root, 'src/app/globals.css'), path.join(root, 'out/site/app.css'));
console.log('built');
