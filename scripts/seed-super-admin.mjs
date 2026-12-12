import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPER_ADMIN_PASSWORD } = process.env;
if (!SUPER_ADMIN_PASSWORD || SUPER_ADMIN_PASSWORD.length < 16) throw new Error('Set a strong SUPER_ADMIN_PASSWORD');
const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data, error } = await client.auth.admin.createUser({
  email: 'nicholasayuk1@gmail.com',
  password: SUPER_ADMIN_PASSWORD,
  email_confirm: true,
});
if (error) throw error;
await client.from('user_roles').insert({ user_id: data.user.id, role: 'super_admin' }).throwOnError();
console.log('Super admin created');
