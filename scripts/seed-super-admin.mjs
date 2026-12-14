import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPER_ADMIN_PASSWORD } = process.env;
const SUPABASE_ADMIN_KEY = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.SUPER_ADMIN_EMAIL ?? 'nicholasayuk1@gmail.com';
if (!SUPABASE_URL || !SUPABASE_ADMIN_KEY) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)');
if (!SUPER_ADMIN_PASSWORD || SUPER_ADMIN_PASSWORD.length < 16) throw new Error('Set a strong SUPER_ADMIN_PASSWORD');
if (!process.env.SUPER_ADMIN_EMAIL) {
  throw new Error('Set SUPER_ADMIN_EMAIL to the verified administrator account email before provisioning.');
}
const client = createClient(SUPABASE_URL, SUPABASE_ADMIN_KEY, { auth: { persistSession: false } });
const { data: existing, error: lookupError } = await client.auth.admin.listUsers({ perPage: 1000 });
if (lookupError) throw lookupError;
const existingUser = existing.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
let user = existingUser;
if (!user) {
  const { data, error } = await client.auth.admin.createUser({
    email, password: SUPER_ADMIN_PASSWORD, email_confirm: true,
    user_metadata: { display_name: email.split('@')[0] },
  });
  if (error) throw error;
  user = data.user;
} else {
  const { data, error } = await client.auth.admin.updateUserById(user.id, {
    password: SUPER_ADMIN_PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  user = data.user;
}
const { error: roleError } = await client.from('user_roles').upsert(
  { user_id: user.id, role: 'super_admin' }, { onConflict: 'user_id' },
);
if (roleError) throw roleError;
const { error: profileError } = await client.from('profiles').upsert(
  { id: user.id, display_name: user.user_metadata?.display_name ?? email.split('@')[0] },
  { onConflict: 'id', ignoreDuplicates: true },
);
if (profileError) throw profileError;
console.log('Super admin is ready');
