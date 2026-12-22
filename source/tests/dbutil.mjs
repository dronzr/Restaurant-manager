// Creates a fresh test database from the repo's own migrations. Uses PGHOST, PGPORT and PGUSER.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIG = path.resolve(HERE, '../supabase/migrations');
const host = process.env.PGHOST || 'localhost', port = process.env.PGPORT || '5432', user = process.env.PGUSER || 'postgres';
const base = ['-h', host, '-p', port, '-U', user, '-v', 'ON_ERROR_STOP=1', '-q'];
export const psql = (db, ...args) => execFileSync('psql', [...base, '-d', db, ...args], { encoding: 'utf8' });
export function freshDb(name) {
  psql('postgres', '-c', `drop database if exists ${name} with (force)`, '-c', `create database ${name}`);
  psql(name, '-f', path.join(HERE, 'supabase_shim.sql'));
  for (const m of readdirSync(MIG).filter(f => f.endsWith('.sql')).sort()) psql(name, '-f', path.join(MIG, m));
  psql(name, '-c', "update app_config set value='test-setup-token-123' where key='setup_token'; update app_config set value='https://example.test/site' where key='app_url';");
  const pw = process.env.PGPASSWORD ? `:${encodeURIComponent(process.env.PGPASSWORD)}` : '';
  return host.startsWith('/') ? `postgresql://${user}@/${name}?host=${encodeURIComponent(host)}&port=${port}` : `postgresql://${user}${pw}@${host}:${port}/${name}`;
}
