// Opens every screen of the built site in a real browser (Chromium) against the test server,
// fails on any script error or blocked resource, and saves a screenshot of each screen to tests/shots/.
// Usage (from source/, after `npm run build` with RM_API_BASE pointing at this server): npm run test:browser
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshDb, psql } from './dbutil.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '../out/site');
const SHOTS = path.join(HERE, 'shots');
fs.mkdirSync(path.join(SHOTS, 'small'), { recursive: true });
const DBN = 'rm_browser';
process.env.TEST_DATABASE_URL = freshDb(DBN);
process.env.SUPABASE_URL = 'http://127.0.0.1:9'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc';
const sql = q => psql(DBN, '-At', '-c', q).trim();
const { start } = await import('./server.mjs');
const { Device } = await import('./client.mjs');
const { chromium } = await import('playwright');

const API_PORT = Number(process.env.RM_API_PORT || 8790), SITE_PORT = 8080;
const api = await start(API_PORT);
const BASE = `http://127.0.0.1:${API_PORT}/functions/v1/api`;
const R = '/r/sudamakuti';

// ---------- seed a busy evening through the real API ----------
let ip = 1; const dev = () => new Device(BASE, `10.9.0.${ip++}`);
const owner = dev(), waiter = dev(), cook = dev();
await owner.post('/setup', { token: 'test-setup-token-123', name: 'Sudama Kuti Restaurant', slug: 'sudamakuti', managerName: 'Deepak', pin: '482915', tables: 8, sampleMenu: true, address: 'Near Chauhan Hospital, Kandeli, Narsinghpur', tagline: 'Pure veg · Kandeli' });
await owner.post(`${R}/auth`, { pin: '482915' });
await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Ravi', role: 'waiter', pin: '3141' });
await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Sunita', role: 'kitchen', pin: '2718' });
await owner.post(`${R}/owner`, { action: 'billing', gstin: '23ABCDE1234F1Z5', gst_rate: 5, gst_included: true, receipt_note: 'Thank you for dining with us!', phone: '07792 000000' });
await owner.post(`${R}/owner`, { action: 'settings', name: 'Sudama Kuti Restaurant', tagline: 'Pure veg · Kandeli', address: 'Near Chauhan Hospital, Kandeli, Narsinghpur', wifi_ssid: 'SudamaKuti_Guest', wifi_pass: 'paneer2024', confirm_every: false, deal_on: true, deal_item_id: null, deal_price: 20, games_on: true, games: ['quiz', 'memory', 'ttt'], challenges_on: true, prize: 'Free Gulab Jamun', prize_time: '22:00', pause_on_food: true, google_review_url: '' });
await waiter.post(`${R}/auth`, { pin: '3141' });
await cook.post(`${R}/auth`, { pin: '2718' });
const tables = (await owner.get(`${R}/owner?section=tables`)).body.tables.map(t => ({ ...t, k: new URL(t.url).searchParams.get('k') }));
const T = n => tables.find(t => t.number === n);
const menu = (await dev().get(`${R}/guest?table=1&k=${encodeURIComponent(T(1).k)}`)).body.menu;
const item = n => menu.find(m => m.name === n) || menu[0];
const line = (n, qty = 1, portion = 'full') => ({ id: item(n).id, portion, qty, spice: '', note: '', deal: false });

async function seat(n, party, names) {
  const s = (await waiter.post(`${R}/staff`, { action: 'seat', tableId: T(n).id, party })).body;
  const gs = [];
  for (const name of names) { const g = dev(); await g.post(`${R}/guest`, { action: 'join', table: n, k: T(n).k, code: s.code, name }); gs.push(g); }
  return { s, gs };
}
const t1 = await seat(1, 2, ['Aman', 'Riya']);
const o1 = (await t1.gs[0].post(`${R}/guest`, { action: 'order', items: [line('Kadai Paneer'), line('Dal Tadka'), line('Butter Naan', 4)] })).body;
await waiter.post(`${R}/staff`, { action: 'confirm', orderId: o1.orderId });
const k1 = (await cook.get(`${R}/kitchen`)).body.orders;
for (const o of k1) for (const st of [...new Set(o.items.map(i => i.station))]) { await cook.post(`${R}/kitchen`, { action: 'start', orderId: o.id, station: st }); }
await cook.post(`${R}/kitchen`, { action: 'ready', orderId: o1.orderId, station: 'tandoor' });
const t3 = await seat(3, 4, ['Neha', 'Kabir', 'Isha']);
const o3 = (await t3.gs[0].post(`${R}/guest`, { action: 'order', items: [line('Veg Biryani', 2), line('Sev Tamatar'), line('Masala Chaas', 3)] })).body;
await waiter.post(`${R}/staff`, { action: 'confirm', orderId: o3.orderId });
const t5 = await seat(5, 2, ['Arjun']);
await t5.gs[0].post(`${R}/guest`, { action: 'order', items: [line('Paneer Tikka'), line('Gulab Jamun', 2)] }); // waits for staff
await t3.gs[1].post(`${R}/guest`, { action: 'call', reason: 'Water' });
const t6 = await seat(6, 3, ['Meera', 'Vikram']);
const o6 = (await t6.gs[0].post(`${R}/guest`, { action: 'order', items: [line('Veg Thali', 2)] })).body;
await waiter.post(`${R}/staff`, { action: 'confirm', orderId: o6.orderId });
sql(`update order_items set status='served' where order_id='${o6.orderId}'`);
await t6.gs[0].post(`${R}/guest`, { action: 'member', phone: '9876543210' });
await t6.gs[0].post(`${R}/guest`, { action: 'pay', split: 'equal', tipPct: 10, method: 'UPI' });
await t6.gs[0].post(`${R}/guest`, { action: 'review', stars: 5, tags: ['Tasty food', 'Quick service'], comment: 'Lovely thali', dishes: {} });
for (const g of t1.gs) { const run = (await g.post(`${R}/guest`, { action: 'quizStart' })).body.quiz; void run; }
sql(`insert into quiz_runs (restaurant_id, session_id, guest_id, questions, idx, points, correct, finished_at) select restaurant_id, session_id, id, '{1,2,3}', 3, 1180, 9, now() from guests where name in ('Aman', 'Neha')`);
sql(`update table_sessions set team = 'The Paneer Gang' where id = '${t1.s.sessionId}'; update table_sessions set team = 'Spice Squad' where id = '${t3.s.sessionId}'`);

// ---------- serve the built site ----------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const site = http.createServer((req, res) => {
  const p = path.join(SITE, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(SITE) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise(r => site.listen(SITE_PORT, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${SITE_PORT}/`;

// ---------- browse every screen ----------
const browser = await chromium.launch();
const problems = [];
const shots = [];
async function screen(name, url, { tokens, phone = false, after, full = false, allow401 = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  if (tokens) await ctx.addInitScript(t => { localStorage.setItem('zaika-tokens', t); }, JSON.stringify(tokens));
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(`${name}: script error: ${e.message}`));
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/127\.0\.0\.1:9|websocket|ERR_CONNECTION_REFUSED|fonts\.g/i.test(t) && !(allow401 && /status of 401/.test(t))) problems.push(`${name}: console: ${t}`); });
  page.on('requestfailed', r => { const u = r.url(); if (!/127\.0\.0\.1:9|fonts\.g|razorpay/.test(u)) problems.push(`${name}: request failed: ${u} ${r.failure()?.errorText}`); });
  await page.goto(URL0 + url, { waitUntil: 'networkidle' }).catch(e => problems.push(`${name}: ${e.message}`));
  await page.waitForTimeout(600);
  if (after) { try { await after(page); await page.waitForTimeout(500); } catch (e) { problems.push(`${name}: ${e.message.split('\n')[0]}`); } }
  const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(SHOTS, file), fullPage: full });
  await page.screenshot({ path: path.join(SHOTS, 'small', file.replace('.png', '.jpg')), fullPage: full, type: 'jpeg', quality: 55, scale: 'css' });
  const text = (await page.locator('body').innerText().catch(() => '')).slice(0, 4000);
  shots.push({ file, name, text: text.replace(/\s+/g, ' ').slice(0, 300) });
  if (/Something went wrong|Restaurant not found/.test(text)) problems.push(`${name}: page shows an error: ${text.slice(0, 160)}`);
  await ctx.close();
}
const g1 = t1.gs[0].tokens, g6 = t6.gs[0].tokens;
const clickText = t => async p => { await p.getByText(t, { exact: false }).first().click(); };
await screen('home', '?r=sudamakuti');
await screen('product', '?v=product', { full: true });
await screen('guest-menu-browse', `?r=sudamakuti&t=2&k=${encodeURIComponent(T(2).k)}`, { phone: true });
await screen('guest-menu-joined', `?r=sudamakuti&t=1&k=${encodeURIComponent(T(1).k)}`, { phone: true, tokens: g1 });
await screen('guest-status', `?r=sudamakuti&t=1&k=${encodeURIComponent(T(1).k)}`, { phone: true, tokens: g1, after: async p => { await p.locator('button[aria-label="Order status"]').click(); } });
await screen('guest-pay', `?r=sudamakuti&t=1&k=${encodeURIComponent(T(1).k)}`, { phone: true, tokens: g1, after: async p => { await p.locator('button[aria-label="Order status"]').click(); await p.waitForTimeout(300); await clickText('Bill & pay')(p); } });
await screen('guest-receipt', `?r=sudamakuti&t=6&k=${encodeURIComponent(T(6).k)}`, { phone: true, tokens: g6, after: async p => { await p.locator('button[aria-label="Order status"]').click(); await p.waitForTimeout(300); await clickText('Bill & pay')(p); await p.waitForTimeout(300); await clickText('See the receipt')(p); } });
await screen('guest-games', `?r=sudamakuti&t=1&k=${encodeURIComponent(T(1).k)}`, { phone: true, tokens: g1, after: async p => { await p.locator('button[aria-label="Order status"]').click(); await p.waitForTimeout(300); await clickText('Play')(p); } });
await screen('guest-bad-qr', `?r=sudamakuti&t=4&k=old-photo`, { phone: true });
await screen('staff-login', '?r=sudamakuti&v=staff', { allow401: true });
await screen('staff-floor', '?r=sudamakuti&v=staff', { tokens: waiter.tokens });
await screen('staff-table-detail', '?r=sudamakuti&v=staff', { tokens: waiter.tokens, after: async p => { await p.locator('.tables').getByText('3', { exact: true }).first().click(); } });
await screen('all-orders', '?r=sudamakuti&v=orders', { tokens: waiter.tokens });
await screen('all-orders-open', '?r=sudamakuti&v=orders', { tokens: owner.tokens, after: async p => { await p.locator('.ohead').first().click(); } });
await screen('menu-stock', '?r=sudamakuti&v=stock', { tokens: waiter.tokens });
await screen('kitchen', '?r=sudamakuti&v=kitchen', { tokens: cook.tokens });
await screen('waiting-display', '?r=sudamakuti&v=display', { viewport: true });
await screen('owner-overview', '?r=sudamakuti&v=owner', { tokens: owner.tokens, full: true });
await screen('owner-reports', '?r=sudamakuti&v=owner&s=reports', { tokens: owner.tokens, full: true });
await screen('owner-menu', '?r=sudamakuti&v=owner&s=menu', { tokens: owner.tokens });
await screen('owner-tables', '?r=sudamakuti&v=owner&s=tables', { tokens: owner.tokens });
await screen('owner-staff', '?r=sudamakuti&v=owner&s=staff', { tokens: owner.tokens });
await screen('owner-settings', '?r=sudamakuti&v=owner&s=settings', { tokens: owner.tokens, full: true });
await screen('owner-on-phone', '?r=sudamakuti&v=owner', { tokens: owner.tokens, phone: true });
await screen('floor-on-phone', '?r=sudamakuti&v=staff', { tokens: waiter.tokens, phone: true });

await browser.close(); site.close(); api.close();
fs.writeFileSync(path.join(SHOTS, 'index.json'), JSON.stringify(shots, null, 1));
console.log(shots.map(s => `${s.file}  ${s.text.slice(0, 110)}`).join('\n'));
if (problems.length) { console.log('\nProblems:\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1); }
console.log(`\n${shots.length} screens opened with no errors`);
process.exit(0);
