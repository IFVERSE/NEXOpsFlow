import { createBrowserClient } from '@supabase/ssr';
import { publicSupabaseConfig } from './config';

export function createClient() {
  const config = publicSupabaseConfig();
  if (!config) throw new Error('Supabase browser configuration is missing.');
  return createBrowserClient(config.url, config.key, {
    cookieOptions: { secure: process.env.NODE_ENV === 'production' },
  });
}
