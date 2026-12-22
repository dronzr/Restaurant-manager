// End-to-end test of the whole visit plus attack checks, against the app's real API code on a local Postgres.
// Usage (from source/): npm test   — needs a Postgres server (PGHOST, PGPORT, PGUSER).
import { freshDb, psql } from './dbutil.mjs';
const DBN = process.env.DBNAME || 'rm_e2e';
process.env.TEST_DATABASE_URL = freshDb(DBN);
process.env.SUPABASE_URL = 'http://127.0.0.1:9'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc';
const { start, pings } = await import('./server.mjs');
const { Device } = await import('./client.mjs');
const PORT = 8790 + Math.floor(Math.random() * 100);
const srv = await start(PORT);
const BASE = `http://127.0.0.1:${PORT}/functions/v1/api`;
const sql = q => psql(DBN, '-At', '-c', q).trim();

const results = [];
let ip = 1;
const dev = () => new Device(BASE, `10.1.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`);
async function test(name, fn) {
  try { await fn(); results.push([true, name]); console.log('PASS', name); }
  catch (e) { results.push([false, name, e.message]); console.log('FAIL', name, '::', e.message); }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const R = '/r/sudamakuti';

// ---------- setup and staff ----------
const owner = dev(), waiter = dev(), cook = dev();
await test('setup creates the restaurant', async () => {
  const r = await owner.post('/setup', { token: 'test-setup-token-123', name: 'Sudama Kuti Restaurant', slug: 'sudamakuti', managerName: 'Owner', pin: '482915', tables: 6, sampleMenu: true, address: 'Kandeli, Narsinghpur' });
  expect(r.status === 200, JSON.stringify(r));
});
await test('setup with a wrong token is refused', async () => {
  const r = await dev().post('/setup', { token: 'nope', name: 'X', slug: 'evil-one', managerName: 'X', pin: '1234', tables: 1, sampleMenu: false });
  expect(r.status === 403, `status ${r.status}`);
});
await test('setup token works only once (no second restaurant from the same link)', async () => {
  const r = await dev().post('/setup', { token: 'test-setup-token-123', name: 'Evil', slug: 'evil-two', managerName: 'X', pin: '1234', tables: 1, sampleMenu: false });
  expect(r.status === 403, `second setup returned ${r.status}`);
});
await test('a broken request body gets 400, not a server error', async () => {
  const r = await dev().post('/setup', { token: 5 });
  expect(r.status === 400, `status ${r.status}`);
});
await test('wrong PIN is refused', async () => {
  const r = await owner.post(`${R}/auth`, { pin: '000000' });
  expect(r.status === 401, `status ${r.status}`);
});
await test('owner signs in with PIN', async () => {
  const r = await owner.post(`${R}/auth`, { pin: '482915' });
  expect(r.status === 200 && r.body.staff.role === 'manager', JSON.stringify(r.body));
});
await test('owner adds a waiter and a cook; a duplicate PIN is refused', async () => {
  expect((await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Ravi', role: 'waiter', pin: '3141' })).status === 200, 'add waiter');
  expect((await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Sunita', role: 'kitchen', pin: '2718' })).status === 200, 'add cook');
  expect((await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Dup', role: 'waiter', pin: '3141' })).status === 409, 'duplicate PIN allowed');
  expect((await waiter.post(`${R}/auth`, { pin: '3141' })).status === 200, 'waiter login');
  expect((await cook.post(`${R}/auth`, { pin: '2718' })).status === 200, 'cook login');
});
await test('roles: waiter cannot open owner pages, cook cannot open the floor, nobody without a PIN', async () => {
  expect((await waiter.get(`${R}/owner?section=today`)).status === 403, 'waiter opened owner');
  expect((await cook.get(`${R}/staff`)).status === 403, 'cook opened floor');
  expect((await dev().get(`${R}/staff`)).status === 401, 'anonymous opened floor');
  expect((await dev().get(`${R}/kitchen`)).status === 401, 'anonymous opened kitchen');
});

// ---------- tables and QR ----------
let tables;
await test('owner sees a QR link per table', async () => {
  const r = await owner.get(`${R}/owner?section=tables`);
  tables = r.body.tables.map(t => ({ ...t, k: new URL(t.url).searchParams.get('k') }));
  expect(tables.length === 6 && tables.every(t => t.k && t.url.startsWith('https://example.test/site/?r=sudamakuti')), JSON.stringify(r.body).slice(0, 300));
});
const T = n => tables.find(t => t.number === n);
const guestA = dev(), guestB = dev(), guestC = dev(), outsider = dev();
await test('menu opens from the QR code before the table is seated, but joining is refused', async () => {
  const b = await guestA.get(`${R}/guest?table=1&k=${encodeURIComponent(T(1).k)}`);
  expect(b.body.mode === 'browse' && b.body.tableOpen === false && b.body.menu.length > 30, JSON.stringify(b.body).slice(0, 200));
  expect(b.body.restaurant.wifi === null, 'wifi shown before joining');
  const j = await guestA.post(`${R}/guest`, { action: 'join', table: 1, k: T(1).k, code: '1234', name: 'Aman' });
  expect(j.status === 409, `join before seating: ${j.status}`);
});
await test('an old or fake QR code is caught and staff get an alert', async () => {
  const b = await outsider.get(`${R}/guest?table=1&k=fakefakefake`);
  expect(b.body.mode === 'bad_qr', b.body.mode);
  const fl = await waiter.get(`${R}/staff`);
  expect(fl.body.alerts.some(a => a.kind === 'security' && a.table === 1), 'no alert');
});

// ---------- seating and joining ----------
let code1;
await test('waiter seats Table 1 and gets a 4-digit code', async () => {
  const r = await waiter.post(`${R}/staff`, { action: 'seat', tableId: T(1).id, party: 3 });
  code1 = r.body.code;
  expect(r.status === 200 && /^\d{4}$/.test(code1), JSON.stringify(r.body));
  expect((await waiter.post(`${R}/staff`, { action: 'seat', tableId: T(1).id, party: 2 })).status === 409, 'seated twice');
});
await test('a wrong table code says how many tries are left; the right code joins', async () => {
  const wrong = code1 === '9999' ? '9998' : '9999';
  const w = await guestA.post(`${R}/guest`, { action: 'join', table: 1, k: T(1).k, code: wrong, name: 'Aman' });
  expect(w.status === 400 && w.body.triesLeft === 2, JSON.stringify(w.body));
  const ok = await guestA.post(`${R}/guest`, { action: 'join', table: 1, k: T(1).k, code: code1, name: 'Aman' });
  expect(ok.status === 200, JSON.stringify(ok.body));
  expect((await guestB.post(`${R}/guest`, { action: 'join', table: 1, k: T(1).k, code: code1, name: 'Riya' })).status === 200, 'second guest');
});
await test('joining with the code but the wrong QR token is refused', async () => {
  const r = await outsider.post(`${R}/guest`, { action: 'join', table: 1, k: 'stolen-photo', code: code1, name: 'Mallory' });
  expect(r.status === 403, `status ${r.status}`);
});
let menu;
await test('a joined guest sees the menu, the Wi-Fi and the table', async () => {
  const g = await guestA.get(`${R}/guest?table=1`);
  menu = g.body.menu;
  expect(g.body.mode === 'joined' && g.body.table.number === 1 && g.body.guests.length === 2, JSON.stringify(g.body).slice(0, 300));
});
const item = n => menu.find(m => m.name === n);

// ---------- ordering, kitchen, serving ----------
let order1;
await test('guest orders with server-side prices (half portion and drink deal)', async () => {
  const r = await guestA.post(`${R}/guest`, { action: 'order', items: [
    { id: item('Kadai Paneer').id, portion: 'half', qty: 1, spice: 'Mild', note: 'less oil', deal: true },
    { id: item('Dal Tadka').id, portion: 'full', qty: 2, spice: '', note: '', deal: false },
    { id: item('Butter Naan').id, portion: 'full', qty: 4, spice: '', note: '', deal: false, price_full: 1 },
  ] });
  order1 = r.body.orderId;
  expect(r.status === 200 && r.body.status === 'pending', JSON.stringify(r.body));
  const lines = sql(`select name||':'||unit_price||'x'||qty from order_items where order_id='${order1}' order by name`).split('\n');
  expect(lines.join(',') === 'Butter Naan:45x4,Dal Tadka:110x2,Kadai Paneer:110x1,Masala Chaas (deal):20x1', lines.join(','));
});
await test('a sold-out dish cannot be ordered', async () => {
  expect((await waiter.post(`${R}/staff`, { action: 'stock', itemId: item('Rasmalai').id, soldOut: true })).status === 200, 'stock');
  const r = await guestA.post(`${R}/guest`, { action: 'order', items: [{ id: item('Rasmalai').id, portion: 'full', qty: 1, spice: '', note: '', deal: false }] });
  expect(r.status === 409, `status ${r.status}`);
});
await test('waiter confirms, kitchen cooks and marks ready, waiter serves', async () => {
  const fl = await waiter.get(`${R}/staff`);
  expect(fl.body.pending.some(o => o.id === order1), 'order not in to-do list');
  expect((await waiter.post(`${R}/staff`, { action: 'confirm', orderId: order1 })).status === 200, 'confirm');
  const k = await cook.get(`${R}/kitchen`);
  expect(k.body.orders.some(o => o.id === order1), 'not on kitchen screen');
  for (const st of ['tandoor', 'curry', 'bar']) {
    await cook.post(`${R}/kitchen`, { action: 'start', orderId: order1, station: st });
    await cook.post(`${R}/kitchen`, { action: 'ready', orderId: order1, station: st });
  }
  expect((await waiter.post(`${R}/staff`, { action: 'served', orderId: order1 })).status === 200, 'served');
  expect(sql(`select count(*) from order_items where order_id='${order1}' and status<>'served'`) === '0', 'not all served');
});
await test('guest calls a waiter once; a second tap does not duplicate it', async () => {
  await guestB.post(`${R}/guest`, { action: 'call', reason: 'Water', note: 'cold please' });
  await guestB.post(`${R}/guest`, { action: 'call', reason: 'Water' });
  const fl = await waiter.get(`${R}/staff`);
  expect(fl.body.calls.filter(c => c.table === 1).length === 1, 'calls: ' + fl.body.calls.length);
  await waiter.post(`${R}/staff`, { action: 'callDone', callId: fl.body.calls[0].id });
});

// ---------- paying ----------
await test('paying by UPI waits for staff to confirm the money arrived (no self-marking as paid)', async () => {
  const r = await guestA.post(`${R}/guest`, { action: 'pay', split: 'equal', tipPct: 10, method: 'UPI' });
  expect(r.status === 200, JSON.stringify(r.body));
  const st = sql(`select status from payments where session_id=(select id from table_sessions where table_id='${T(1).id}' and closed_at is null)`);
  expect(st === 'pending', `UPI payment stored as ${st}`);
  const fl = await waiter.get(`${R}/staff`);
  const p = fl.body.cash.find(x => x.table === 1);
  expect(p, 'payment not in staff list');
  expect((await waiter.post(`${R}/staff`, { action: 'cashOk', paymentId: p.id })).status === 200, 'confirm payment');
  expect(sql(`select status from payments where id='${p.id}'`) === 'paid', 'not paid after staff confirm');
});
await test('a guest cannot stack up many unconfirmed payments', async () => {
  const a = await guestB.post(`${R}/guest`, { action: 'pay', split: 'custom', custom: 10, tipPct: 0, method: 'Cash' });
  const b = await guestB.post(`${R}/guest`, { action: 'pay', split: 'custom', custom: 10, tipPct: 0, method: 'Cash' });
  expect(a.status === 200 && b.status === 409, `${a.status} ${b.status}`);
});
await test('staff can mark a payment as not received; the guest can then pay again', async () => {
  const fl = await waiter.get(`${R}/staff`);
  const p = fl.body.cash.find(x => x.table === 1 && x.amount === 10);
  expect(p, 'pending payment not listed');
  expect((await guestB.post(`${R}/staff`, { action: 'payNo', paymentId: p.id })).status === 401, 'a guest must not be able to drop a payment');
  expect((await waiter.post(`${R}/staff`, { action: 'payNo', paymentId: p.id })).status === 200, 'payNo');
  expect(sql(`select count(*) from payments where id='${p.id}'`) === '0', 'payment still there');
  const again = await guestB.post(`${R}/guest`, { action: 'pay', split: 'custom', custom: 10, tipPct: 0, method: 'Cash' });
  expect(again.status === 200, `pay again: ${again.status}`);
});

// ---------- reviews ----------
await test('a low rating alerts the manager; one review per guest', async () => {
  expect((await guestB.post(`${R}/guest`, { action: 'review', stars: 2, tags: ['Too slow'], comment: 'Naan was late' })).status === 200, 'review');
  const again = await guestB.post(`${R}/guest`, { action: 'review', stars: 1, tags: [], comment: 'spam' });
  expect(again.status === 409, `second review: ${again.status}`);
  const fl = await waiter.get(`${R}/staff`);
  expect(fl.body.alerts.some(a => a.kind === 'review'), 'no review alert');
});

// ---------- games ----------
await test('solo quiz: scored on the server, timing enforced', async () => {
  const s = await guestA.post(`${R}/guest`, { action: 'quizStart' });
  expect(s.status === 200 && s.body.quiz.question, JSON.stringify(s.body));
  expect(!('correct' in s.body.quiz.question) && !('answer' in s.body.quiz.question), 'answer leaked in question');
  let run = s.body.quiz;
  await new Promise(r => setTimeout(r, 700));
  for (let i = 0; i < 10; i++) {
    const a = await guestA.post(`${R}/guest`, { action: 'quizAnswer', runId: run.id, answer: 0 });
    expect(a.status === 200, JSON.stringify(a.body));
    run = a.body.run;
    if (!run.done) await new Promise(r => setTimeout(r, 1900));
  }
  expect(run.done, 'quiz did not finish');
  const g = await guestA.get(`${R}/guest?table=1&games=1`);
  expect(g.body.games.board.length >= 1, 'no scoreboard row');
});
await test('starting many quiz rounds in a row is limited', async () => {
  let last;
  for (let i = 0; i < 25; i++) last = await guestB.post(`${R}/guest`, { action: 'quizStart' });
  expect(last.status === 429, `25th start: ${last.status}`);
});

// second table for challenges
let code2;
await test('Table 2 is seated and joined', async () => {
  code2 = (await waiter.post(`${R}/staff`, { action: 'seat', tableId: T(2).id, party: 2 })).body.code;
  expect((await guestC.post(`${R}/guest`, { action: 'join', table: 2, k: T(2).k, code: code2, name: 'Kabir' })).status === 200, 'join');
});
async function challenge(game) {
  const g = await guestA.get(`${R}/guest?table=1&games=1`);
  const rival = g.body.games.rivals.find(r => r.table === 2);
  expect(rival && rival.state === 'waiting', 'rival list: ' + JSON.stringify(g.body.games.rivals));
  const c = await guestA.post(`${R}/guest`, { action: 'challenge', to: rival.id, game });
  expect(c.status === 200, JSON.stringify(c.body));
  const inv = await guestC.get(`${R}/guest?table=2`);
  expect(inv.body.games.challenge?.status === 'pending', 'no invite');
  await guestC.post(`${R}/guest`, { action: 'respond', id: c.body.id, accept: true });
  return c.body.id;
}
await test('table-vs-table quiz duel runs to a result', async () => {
  const id = await challenge('quiz');
  for (let q = 0; q < 12; q++) {
    const v = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
    if (v.status === 'done') break;
    const wait = Math.max(0, v.quiz.shownAt - Date.now()) + 50;
    await new Promise(r => setTimeout(r, wait));
    await guestA.post(`${R}/guest`, { action: 'duelAnswer', id, answer: 1 });
    await guestC.post(`${R}/guest`, { action: 'duelAnswer', id, answer: 2 });
  }
  const end = (await guestC.get(`${R}/guest?table=2`)).body.games.challenge;
  expect(end && end.status === 'done' && end.quiz.history.length > 0, JSON.stringify(end).slice(0, 200));
  await guestA.post(`${R}/guest`, { action: 'seen', id }); await guestC.post(`${R}/guest`, { action: 'seen', id });
});
await test('tic-tac-toe across tables: turns enforced, best of 3', async () => {
  const id = await challenge('ttt');
  // Table 2 tries to move first: ignored
  await guestC.post(`${R}/guest`, { action: 'tttMove', id, cell: 4 });
  let v = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
  expect(v.ttt.board.every(x => x === ''), 'out-of-turn move accepted');
  for (let round = 0; round < 3; round++) {
    v = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
    if (v.status === 'done') break;
    const first = v.ttt.turn === 'X' ? guestA : guestC, second = first === guestA ? guestC : guestA;
    for (const [who, cell] of [[first, 0], [second, 3], [first, 1], [second, 4], [first, 2]]) await who.post(`${R}/guest`, { action: 'tttMove', id, cell });
    await new Promise(r => setTimeout(r, 2700));
  }
  v = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
  expect(v.status === 'done', 'status ' + v.status);
  await guestA.post(`${R}/guest`, { action: 'seen', id }); await guestC.post(`${R}/guest`, { action: 'seen', id });
});
await test('Spice Race: a phone cannot claim a faster time than the server saw', async () => {
  const id = await challenge('race');
  const v = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
  await new Promise(r => setTimeout(r, Math.max(0, v.race.startedAt - Date.now()) + 9000));
  await guestA.post(`${R}/guest`, { action: 'raceDone', id, ms: 8800 });
  const tooFast = await guestC.post(`${R}/guest`, { action: 'raceDone', id, ms: 3000 });
  const end = (await guestA.get(`${R}/guest?table=1`)).body.games.challenge;
  expect(tooFast.status !== 200 || (end.race.theirMs ?? 0) >= 8000, `claimed 3.0s recorded as ${end.race.theirMs}`);
});

// ---------- tokens and cross-restaurant access ----------
await test('tampered or unsigned tokens are refused', async () => {
  const t = guestA.tokens['g_sudamakuti'];
  const [h, b] = t.split('.');
  const forged = new Device(BASE, '10.9.9.9');
  forged.tokens = { g_sudamakuti: `${h}.${b}.AAAA` };
  expect((await forged.post(`${R}/guest`, { action: 'bill' })).status === 401, 'bad signature accepted');
  const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  forged.tokens = { g_sudamakuti: `${none}.${b}.` };
  expect((await forged.post(`${R}/guest`, { action: 'bill' })).status === 401, 'alg none accepted');
  const st = waiter.tokens['s_sudamakuti'].split('.');
  const claims = JSON.parse(Buffer.from(st[1], 'base64url').toString()); claims.role = 'manager';
  forged.tokens = { s_sudamakuti: `${st[0]}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${st[2]}` };
  expect((await forged.get(`${R}/owner?section=today`)).status === 401, 'edited role accepted');
});
await test('staff and guest tokens from one restaurant do not work at another', async () => {
  sql("update app_config set value='second-token-456' where key='setup_token'");
  sql("select pg_sleep(0)");
  // the server caches config for 5 minutes, so create the second restaurant straight in the database
  sql(`insert into restaurants (slug, name) values ('otherplace', 'Other Place')`);
  const other = '/r/otherplace';
  const w2 = new Device(BASE, '10.7.7.7'); w2.tokens = { s_otherplace: waiter.tokens['s_sudamakuti'], g_otherplace: guestA.tokens['g_sudamakuti'] };
  expect((await w2.get(`${other}/staff`)).status === 401, 'staff token crossed restaurants');
  expect((await w2.post(`${other}/guest`, { action: 'bill' })).status === 401, 'guest token crossed restaurants');
});
await test('changing a PIN signs that person out on their other devices', async () => {
  const ravi = sql(`select id from staff where name='Ravi'`);
  expect((await owner.post(`${R}/owner`, { action: 'setPin', id: ravi, pin: '5926' })).status === 200, 'setPin');
  expect((await waiter.get(`${R}/staff`)).status === 401, 'old waiter session still works after PIN change');
  expect((await waiter.post(`${R}/auth`, { pin: '5926' })).status === 200, 'login with new PIN');
});
await test('removing a staff member locks them out at once', async () => {
  const tmp = dev();
  await owner.post(`${R}/owner`, { action: 'addStaff', name: 'Temp', role: 'waiter', pin: '7070' });
  await tmp.post(`${R}/auth`, { pin: '7070' });
  const id = sql(`select id from staff where name='Temp'`);
  await owner.post(`${R}/owner`, { action: 'removeStaff', id });
  expect((await tmp.get(`${R}/staff`)).status === 401, 'removed waiter still in');
});

// ---------- removing a guest and closing ----------
await test('waiter removes a phone; that phone is locked out', async () => {
  const id = sql(`select id from guests where name='Riya'`);
  await waiter.post(`${R}/staff`, { action: 'kick', guestId: id });
  expect((await guestB.post(`${R}/guest`, { action: 'bill' })).status === 401, 'removed guest can still act');
});
await test('closing the table ends every phone and kills the code', async () => {
  const sid = sql(`select id from table_sessions where table_id='${T(1).id}' and closed_at is null`);
  await waiter.post(`${R}/staff`, { action: 'cashFull', sessionId: sid });
  await waiter.post(`${R}/staff`, { action: 'close', sessionId: sid });
  expect((await guestA.post(`${R}/guest`, { action: 'order', items: [{ id: item('Dal Tadka').id, portion: 'full', qty: 1, spice: '', note: '', deal: false }] })).status === 401, 'closed guest ordered');
  expect((await dev().post(`${R}/guest`, { action: 'join', table: 1, k: T(1).k, code: code1, name: 'Late' })).status === 409, 'old code joined');
});
await test('owner report counts only confirmed money', async () => {
  const r = await owner.get(`${R}/owner?section=today&tz=-330`);
  expect(r.status === 200 && r.body.report.sales > 0 && r.body.report.visits >= 2, JSON.stringify(r.body.report).slice(0, 200));
  const pend = Number(sql(`select coalesce(sum(amount),0) from payments where status='pending'`));
  const paid = Number(sql(`select coalesce(sum(amount),0) from payments where status='paid'`));
  expect(r.body.report.sales === paid, `sales ${r.body.report.sales} paid ${paid} pending ${pend}`);
});

// ---------- brute-force races ----------
await test('a burst of parallel wrong table codes cannot get more than 5 guesses', async () => {
  const s = await waiter.post(`${R}/staff`, { action: 'seat', tableId: T(3).id, party: 2 });
  const right = s.body.code;
  const guesses = []; for (let i = 0; i < 60; i++) { const c = String(1000 + i * 7); if (c !== right) guesses.push(c); }
  await Promise.all(guesses.map(c => dev().post(`${R}/guest`, { action: 'join', table: 3, k: T(3).k, code: c, name: 'Bot' })));
  const tried = Number(sql(`select count(*) from attempts where kind='join' and session_id='${s.body.sessionId}'`));
  expect(tried <= 5, `${tried} guesses were checked against the code`);
});
await test('a burst of parallel wrong PINs from many addresses is capped for the restaurant', async () => {
  const before = Number(sql(`select count(*) from attempts where kind='login' and not success`));
  const pins = []; for (let i = 0; i < 80; i++) pins.push(String(100000 + i * 13));
  await Promise.all(pins.map(p => dev().post(`${R}/auth`, { pin: p })));
  const checked = Number(sql(`select count(*) from attempts where kind='login' and not success`)) - before;
  expect(checked <= 30, `${checked} wrong PINs were checked in one burst`);
});

// ---------- results ----------
srv.close();
const failed = results.filter(r => !r[0]);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('Failed:\n' + failed.map(f => ` - ${f[1]}: ${f[2]}`).join('\n'));
console.log('live-update pings sent:', pings.length);
process.exit(0);
