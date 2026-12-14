-- Examtice release candidates are source text, never executed in the portal.
create table public.seo_candidates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces,
  path text not null check (path ~ '^[a-zA-Z0-9_./\[\]-]+$' and path !~ '(^/|\.\.|//)'),
  original text not null,
  content text not null check (octet_length(content) between 1 and 150000),
  revision int not null default 1,
  state text not null default 'staged' check (state in ('staged','changes_requested','approved','pushed')),
  editor uuid references auth.users,
  reviewer uuid references auth.users,
  note text not null default '',
  unique(workspace_id,path)
);
create table public.seo_reviews (
  id bigint generated always as identity primary key,
  candidate uuid not null references public.seo_candidates,
  revision int not null, state text not null, note text not null,
  snapshot text not null, actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
alter table public.seo_candidates enable row level security;
alter table public.seo_reviews enable row level security;
revoke all on public.seo_candidates,public.seo_reviews from public,anon,authenticated;
grant select on public.seo_candidates,public.seo_reviews to authenticated;
grant select,insert on public.seo_candidates to service_role;
create policy scoped_engineering on public.seo_candidates for select to authenticated using (
  exists(select from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=seo_candidates.workspace_id and m.user_id=(select auth.uid())
    and w.key='workspace-7' and m.role_key in ('reviewer','admin'))
);
create policy scoped_history on public.seo_reviews for select to authenticated using (
  exists(select from public.seo_candidates c where c.id=seo_reviews.candidate)
);

create function public.review_candidate(file_id uuid, expected int, decision text, reason text, replacement text)
returns void language plpgsql security definer set search_path='' as $$
declare f public.seo_candidates%rowtype; actor_id uuid:=auth.uid();
begin
  select * into strict f from public.seo_candidates where id=file_id for update;
  if not exists(select from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
      where m.workspace_id=f.workspace_id and w.key='workspace-7' and m.user_id=actor_id
      and m.role_key in ('reviewer','admin')) then raise insufficient_privilege; end if;
  if f.revision<>expected or decision is null or decision not in ('edit','changes_requested','approved','pushed')
    or length(trim(coalesce(reason,''))) not between 3 and 2000 then raise exception 'Invalid or stale review'; end if;
  if decision='edit' then
    if replacement is null or replacement=f.content or trim(replacement)='' then raise exception 'No correction'; end if;
    f.content:=replacement; f.editor:=actor_id; f.reviewer:=null; f.state:='staged';
  elsif decision='approved' then
    if f.state<>'staged' or f.editor=actor_id then raise exception 'Independent review required'; end if;
    f.reviewer:=actor_id; f.state:=decision;
  elsif decision='pushed' then
    if f.state<>'approved' or reason !~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/commit/[a-fA-F0-9]{40}$'
      then raise exception 'Commit evidence required'; end if;
    f.state:=decision;
  else
    f.state:=decision; f.reviewer:=null;
  end if;
  update public.seo_candidates set revision=expected+1, state=f.state, editor=f.editor, reviewer=f.reviewer,
    note=trim(reason),content=f.content where id=file_id;
  insert into public.seo_reviews(candidate,revision,state,note,snapshot,actor)
    values(file_id,expected+1,f.state,trim(reason),f.content,actor_id);
end $$;
revoke execute on function public.review_candidate(uuid,int,text,text,text) from public,anon;
grant execute on function public.review_candidate(uuid,int,text,text,text) to authenticated;
