// Test-only stand-in for @supabase/supabase-js: the subset of the PostgREST query builder this app uses,
// run straight against a local Postgres with `pg`. Behaves like PostgREST for the calls the app makes.
import pg from 'pg';

const TS_OIDS = [1184, 1114];
for (const oid of TS_OIDS) pg.types.setTypeParser(oid, v => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
pg.types.setTypeParser(20, v => Number(v));

let pool;
let fkCache;
export const testHooks = { queries: 0, failNext: null };
function getPool() {
  if (!pool) pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 20 });
  return pool;
}
export async function closePool() { if (pool) await pool.end(); pool = null; }
async function fks() {
  if (fkCache) return fkCache;
  const { rows } = await getPool().query(`
    select tc.table_name as src, kcu.column_name as col, ccu.table_name as dst
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
    join information_schema.constraint_column_usage ccu on tc.constraint_name = ccu.constraint_name and tc.table_schema = ccu.table_schema
    where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`);
  fkCache = rows;
  return rows;
}
const qi = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('bad identifier ' + s); return '"' + s + '"'; };

function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

class Builder {
  constructor(table) { this.table = table; this.op = 'select'; this.cols = '*'; this.where = []; this.params = []; this.orders = []; this.lim = null; this.mode = 'many'; this.countOpt = null; this.head = false; this.returning = false; }
  p(v) { this.params.push(v); return '$' + this.params.length; }
  select(cols = '*', opts = {}) { if (this.op === 'select') { this.cols = cols; this.countOpt = opts.count || null; this.head = !!opts.head; } else { this.returning = true; this.cols = cols; } return this; }
  insert(rows) { this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; }
  upsert(rows, opts = {}) { this.insert(rows); this.upsertOn = opts.onConflict || 'pk'; this.ignoreDup = !!opts.ignoreDuplicates; return this; }
  update(obj) { this.op = 'update'; this.values = obj; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.where.push(`${qi(c)} = ${this.p(v)}`); return this; }
  neq(c, v) { this.where.push(`${qi(c)} <> ${this.p(v)}`); return this; }
  gte(c, v) { this.where.push(`${qi(c)} >= ${this.p(v)}`); return this; }
  gt(c, v) { this.where.push(`${qi(c)} > ${this.p(v)}`); return this; }
  lt(c, v) { this.where.push(`${qi(c)} < ${this.p(v)}`); return this; }
  lte(c, v) { this.where.push(`${qi(c)} <= ${this.p(v)}`); return this; }
  is(c, v) { if (v !== null) throw new Error('is() only with null here'); this.where.push(`${qi(c)} is null`); return this; }
  not(c, op, v) { if (op !== 'is' || v !== null) throw new Error('not() only is null here'); this.where.push(`${qi(c)} is not null`); return this; }
  in(c, arr) { if (!arr.length) { this.where.push('false'); return this; } this.where.push(`${qi(c)} = any(${this.p(arr)})`); return this; }
  or(expr) {
    const parts = splitTop(expr).map(part => {
      const m = part.match(/^([a-z_]+)\.(eq|in)\.(.*)$/);
      if (!m) throw new Error('unsupported or() ' + part);
      if (m[2] === 'eq') return `${qi(m[1])}::text = ${this.p(m[3])}`;
      const vals = m[3].replace(/^\(|\)$/g, '').split(',').filter(Boolean);
      return `${qi(m[1])}::text = any(${this.p(vals)})`;
    });
    this.where.push('(' + parts.join(' or ') + ')');
    return this;
  }
  order(c, o = {}) { this.orders.push(`${qi(c)} ${o.ascending === false ? 'desc' : 'asc'}`); return this; }
  limit(n) { this.lim = n; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  then(res, rej) { return this.run().then(res, rej); }

  async parseCols(cols, alias) {
    const items = splitTop(cols === '*' ? '*' : cols);
    const plain = [], embeds = [];
    for (const it of items) {
      const m = it.match(/^([a-z_]+)\((.*)\)$/);
      if (m) embeds.push({ table: m[1], cols: m[2] });
      else plain.push(it === '*' ? `${alias}.*` : `${alias}.${qi(it)}`);
    }
    const all = await fks();
    for (const e of embeds) {
      const fk = all.find(f => f.src === this.table && f.dst === e.table);
      if (!fk) throw new Error(`no relation ${this.table} -> ${e.table}`);
      const sub = e.cols.split(',').map(s => s.trim());
      const obj = sub.map(c => `'${c}', e_${e.table}.${qi(c)}`).join(', ');
      plain.push(`(select json_build_object(${obj}) from ${qi(e.table)} e_${e.table} where e_${e.table}.id = ${alias}.${qi(fk.col)}) as ${qi(e.table)}`);
    }
    return plain.join(', ');
  }
  async run() {
    testHooks.queries++;
    const t = qi(this.table);
    const where = this.where.length ? ' where ' + this.where.join(' and ') : '';
    let sql;
    try {
      if (this.op === 'select') {
        if (this.head) {
          const { rows } = await getPool().query(`select count(*)::int as n from ${t} a${where}`, this.params);
          return { data: null, error: null, count: rows[0].n };
        }
        sql = `select ${await this.parseCols(this.cols, 'a')} from ${t} a${where}` + (this.orders.length ? ' order by ' + this.orders.map(o => 'a.' + o).join(', ') : '') + (this.lim != null ? ` limit ${Number(this.lim)}` : '');
      } else if (this.op === 'insert') {
        const keys = [...new Set(this.rows.flatMap(r => Object.keys(r)))];
        const valuesSql = this.rows.map(r => '(' + keys.map(k => r[k] === undefined ? 'default' : this.p(enc(r[k]))).join(', ') + ')').join(', ');
        let conflict = '';
        if (this.upsertOn) {
          const cols = this.upsertOn === 'pk'
            ? (await getPool().query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary`, [t])).rows.map(r => r.attname)
            : this.upsertOn.split(',').map(c => c.trim());
          const rest = keys.filter(k => !cols.includes(k));
          conflict = ` on conflict (${cols.map(qi).join(', ')}) ` + (this.ignoreDup || !rest.length ? 'do nothing' : 'do update set ' + rest.map(k => `${qi(k)} = excluded.${qi(k)}`).join(', '));
        }
        sql = `insert into ${t} (${keys.map(qi).join(', ')}) values ${valuesSql}${conflict} returning *`;
      } else if (this.op === 'update') {
        const sets = Object.entries(this.values).filter(([, v]) => v !== undefined).map(([k, v]) => `${qi(k)} = ${this.p(enc(v))}`).join(', ');
        sql = `update ${t} a set ${sets}${where} returning *`;
      } else {
        sql = `delete from ${t} a${where} returning *`;
      }
      let { rows } = await getPool().query(sql, this.params);
      if (this.op !== 'select') {
        if (!this.returning) return finish(this.mode, null, true);
        if (this.cols !== '*') {
          const ids = rows.map(r => r.id);
          const b = new Builder(this.table); b.cols = this.cols; b.in('id', ids);
          const sel = await b.run();
          rows = sel.data;
        }
      }
      return finish(this.mode, rows);
    } catch (e) {
      return { data: null, error: { message: e.message, code: e.code } };
    }
  }
}
function enc(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v; }
function finish(mode, rows, noData) {
  if (noData) return { data: null, error: null };
  if (mode === 'single') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: `JSON object requested, ${rows.length} rows returned`, code: 'PGRST116' } };
  if (mode === 'maybe') return rows.length <= 1 ? { data: rows[0] || null, error: null } : { data: null, error: { message: 'multiple rows', code: 'PGRST116' } };
  return { data: rows, error: null };
}

export const uploads = [];
export function createClient(url) {
  return {
    from: t => new Builder(t),
    rpc: async (fn, args = {}) => {
      testHooks.queries++;
      const keys = Object.keys(args);
      try {
        const { rows } = await getPool().query(`select * from ${qi(fn)}(${keys.map((k, i) => `${qi(k)} => $${i + 1}`).join(', ')})`, keys.map(k => enc(args[k])));
        // PostgREST returns a scalar for scalar functions and a row set for table functions
        if (rows.length === 1 && Object.keys(rows[0]).length === 1 && Object.keys(rows[0])[0] === fn) return { data: rows[0][fn], error: null };
        return { data: rows, error: null };
      } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
    },
    storage: { from: bucket => ({
      upload: async (path, body, opts) => { uploads.push({ bucket, path, size: body.length, type: opts.contentType }); return { error: null }; },
      getPublicUrl: path => ({ data: { publicUrl: `${url}/storage/v1/object/public/${bucket}/${path}` } }),
    }) },
  };
}
