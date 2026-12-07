import { Buffer } from 'node:buffer';
(globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
declare const Deno: { env: { get(k: string): string | undefined } };
(globalThis as unknown as { __ZENV: Record<string, string> }).__ZENV = {
  NEXT_PUBLIC_SUPABASE_URL: Deno.env.get('SUPABASE_URL') || '',
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
};
