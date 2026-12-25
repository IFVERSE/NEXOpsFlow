create table public.seo_checks (
 id bigint generated always as identity primary key,
 candidate uuid not null references public.seo_candidates,
 revision int not null, checked_at timestamptz not null default now(),
 live_content text not null, report jsonb not null
);
alter table public.seo_checks enable row level security;
revoke all on public.seo_checks from public,anon,authenticated;
grant select on public.seo_checks to authenticated;
grant insert,select on public.seo_checks to service_role;
create policy engineering_checks on public.seo_checks for select to authenticated using (
 exists(select from public.seo_candidates c where c.id=seo_checks.candidate)
);
create function public.require_seo_check() returns trigger language plpgsql set search_path='' as $$
begin
 if new.state='approved' and old.path in ('public/robots.txt','public/sitemap.xml') and
    (select report->>'ready' from public.seo_checks where candidate=old.id and revision=old.revision
    and checked_at>now()-interval '24 hours' order by id desc limit 1) is distinct from 'true'
 then raise exception 'Fresh passing live check required'; end if;
 return new;
end $$;
create trigger require_seo_check before update on public.seo_candidates for each row execute function public.require_seo_check();
