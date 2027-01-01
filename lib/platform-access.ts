import { cache } from 'react';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { serverSupabaseConfig } from '@/utils/supabase/config';

export const platformSession = cache(async () => {
  if (!serverSupabaseConfig()) return { state: 'unavailable' } as const;
  try {
    const supabase = createClient(await cookies());
    const { data, error } = await supabase.auth.getClaims();
    if (error && (!error.status || error.status >= 500 || error.status === 429)) {
      return { state: 'unavailable' } as const;
    }
    const claims = data?.claims;
    const userId = claims?.sub;
    const metadata = claims?.user_metadata && typeof claims.user_metadata === 'object'
      ? claims.user_metadata as Record<string, unknown>
      : undefined;
    const displayName = typeof metadata?.display_name === 'string' ? metadata.display_name.trim().slice(0, 80) : '';
    return userId ? { state: 'ready', supabase, userId, displayName: displayName || undefined } as const
      : { state: 'signed-out' } as const;
  } catch {
    return { state: 'unavailable' } as const;
  }
});

export const canReviewSeo = cache(async () => {
  const session = await platformSession();
  if (session.state !== 'ready') return false;
  const { data } = await session.supabase.from('user_roles').select('role')
    .eq('user_id', session.userId).eq('role', 'super_admin').maybeSingle();
  return !!data;
});

export const canUseSettings = cache(async () => {
  const session = await platformSession();
  if (session.state !== 'ready') return false;
  const organizationId = (await cookies()).get('nexops-org')?.value || process.env.NEXOPS_ORGANIZATION_ID;
  let query = session.supabase.from('organization_memberships').select('organization_id').eq('role', 'admin').limit(1);
  if (organizationId) query = query.eq('organization_id', organizationId);
  const { data } = await query;
  return !!data?.length;
});
