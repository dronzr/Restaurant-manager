// Runs the app's real Edge Function entry (source/edge/index.ts) on Node, against the local Postgres.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
export const pings = [], emails = [], gatewayOrders = [];
// payments Razorpay "has" for an order, set by a test: { [orderId]: [{ id, status }] }
export const gatewayPayments = {};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('/realtime/v1/api/broadcast')) { pings.push(...JSON.parse(init.body).messages.map(m => m.topic)); return new Response('{}', { status: 202 }); }
  // stand-ins for Razorpay and Resend, so no real money or mail moves in tests
  if (String(url) === 'https://api.razorpay.com/v1/orders') { const b = JSON.parse(init.body); const id = 'order_test' + (gatewayOrders.length + 1); gatewayOrders.push({ id, ...b, auth: init.headers.Authorization }); return Response.json({ id, amount: b.amount, currency: 'INR' }); }
  { const m = /^https:\/\/api\.razorpay\.com\/v1\/orders\/([^/]+)\/payments$/.exec(String(url)); if (m) return Response.json({ items: gatewayPayments[decodeURIComponent(m[1])] || [] }); }
  if (String(url) === 'https://api.resend.com/emails') { emails.push(JSON.parse(init.body)); return Response.json({ id: 'email_test' }); }
  return realFetch(url, init);
};
export async function start(port) {
  let handler;
  globalThis.Deno = { env: { get: k => process.env[k] }, serve: h => { handler = h; } };
  await import(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../edge/index.ts')).href);
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const out = await handler(r);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  await new Promise(r => srv.listen(port, '127.0.0.1', r));
  return srv;
}
