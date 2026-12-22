// Minimal stand-ins for next/server so the same route code runs in a Supabase Edge Function.
// Cookies become tokens carried in headers, because the site (GitHub Pages) and the API (supabase.co) are on different domains.
export class NextRequest extends Request {
  nextUrl: URL;
  private _tokens: Record<string, string>;
  cookies: { get(name: string): { value: string } | undefined };
  constructor(r: Request) {
    super(r);
    this.nextUrl = new URL(r.url);
    try { this._tokens = JSON.parse(r.headers.get('x-zaika-tokens') || '{}'); } catch { this._tokens = {}; }
    this.cookies = { get: (name: string) => (typeof this._tokens[name] === 'string' && this._tokens[name] ? { value: this._tokens[name] } : undefined) };
  }
}
export class NextResponse extends Response {
  private _set: Record<string, string> = {};
  cookies: { set(name: string, value: string, opts?: { maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string }): void };
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init);
    this.cookies = { set: (name, value, opts) => { this._set[name] = opts && opts.maxAge === 0 ? '' : value; this.headers.set('x-zaika-set-tokens', JSON.stringify(this._set)); } };
  }
  static json(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
    return new NextResponse(JSON.stringify(body), { status: init?.status || 200, headers: { 'content-type': 'application/json', ...(init?.headers || {}) } });
  }
}
