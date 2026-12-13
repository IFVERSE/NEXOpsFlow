'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createClient } from '@supabase/supabase-js';
import { publicSupabaseConfig } from '@/utils/supabase/config';

export default function EmailRecovery({children}:{children:ReactNode}) {
  const [tokens,setTokens] = useState<{access_token:string;refresh_token:string}>();
  const [error,setError] = useState('');
  const [pending,setPending] = useState(false);
  useEffect(()=>{
    const p = new URLSearchParams(window.location.hash.slice(1));
    if (!p.has('access_token') && !p.has('error')) return;
    window.history.replaceState(null,'','/reset-password');
    const access_token=p.get('access_token'), refresh_token=p.get('refresh_token');
    if (p.get('type')==='recovery' && access_token && refresh_token) setTokens({access_token,refresh_token});
    else setError('This recovery link is invalid or expired. Request a new email.');
  },[]);
  if (!tokens) return <>{error && <p role="alert">{error}</p>}{children}</>;
  return <>
    <h2 id="reset-title">Set your password</h2>
    <form onSubmit={async event=>{
      event.preventDefault();
      if (pending) return;
      const form=new FormData(event.currentTarget);
      const password=String(form.get('password'));
      if (password!==form.get('confirm')) return setError('Passwords must match.');
      const config=publicSupabaseConfig();
      if (!config) return setError('Recovery service unavailable.');
      setPending(true);
      try {
        const client=createClient(config.url, config.key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
        const session=await client.auth.setSession(tokens);
        if (session.error || !session.data.user) {
          setTokens(undefined);
          setError('This link expired. Request a new email.');
          return;
        }
        const updated=await client.auth.updateUser({password});
        if (updated.error) return setError('Password not saved. Choose a different strong password or request a new link.');
        await client.auth.signOut({scope:'local'}).catch(()=>undefined);
        location.replace('/sign-in?status=changed');
      } catch { setError('Connection failed. Please retry.'); }
      finally { setPending(false); }
    }}>
      <fieldset disabled={pending}>
        <label>New password (12 or more characters)<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required/></label>
        <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={256} required/></label>
        <button className="btn">Save password</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
  </>;
}
