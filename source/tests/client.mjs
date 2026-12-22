// A fake phone or tablet: keeps its own tokens like the site's localStorage does.
export class Device {
  constructor(base, ip = '10.0.0.1') { this.base = base; this.tokens = {}; this.ip = ip; }
  async call(method, url, body) {
    const headers = { 'x-zaika-tokens': JSON.stringify(this.tokens), 'x-forwarded-for': this.ip };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(this.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('x-zaika-set-tokens');
    if (set) for (const [k, v] of Object.entries(JSON.parse(set))) { if (v) this.tokens[k] = v; else delete this.tokens[k]; }
    let json = null; try { json = await res.json(); } catch { /* empty */ }
    return { status: res.status, body: json };
  }
  get(u) { return this.call('GET', u); }
  post(u, b) { return this.call('POST', u, b); }
}
