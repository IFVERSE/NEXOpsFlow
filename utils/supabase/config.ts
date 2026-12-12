export function publicSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function serverSupabaseConfig() {
  const publicConfig = publicSupabaseConfig();
  if (publicConfig) return publicConfig;
  const { NEXOPS_SUPABASE_URL: url, NEXOPS_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  return url && key ? { url, key } : null;
}

export function localExecutionEnabled() {
  return process.env.NODE_ENV === 'development' && process.env.NEXOPS_LOCAL_EXECUTION === '1';
}
