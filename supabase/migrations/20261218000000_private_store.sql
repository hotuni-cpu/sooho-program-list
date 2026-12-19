-- Optional independent primary store. Only the service role can see names and pointers.
begin;
insert into storage.buckets (id,name,public) values ('sooho-private','sooho-private',false)
on conflict (id) do nothing;
do $$ begin
 if not exists (select 1 from storage.buckets where id='sooho-private' and public=false)
 then raise exception 'Expected a private bucket'; end if;
end $$;
-- Restrictive policy also applies when a project has permissive policies for other buckets.
drop policy if exists sooho_isolate_objects on storage.objects;
create policy sooho_isolate_objects on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id <> 'sooho-private') with check(bucket_id <> 'sooho-private');
create table if not exists public.sooho_objects (
  k text primary key, version uuid not null, size bigint not null check(size>=0),
  mime text not null, sha text, uploaded timestamptz not null default clock_timestamp()
);
alter table public.sooho_objects enable row level security;
revoke all on public.sooho_objects from public,anon,authenticated;
grant select,insert,update,delete on public.sooho_objects to service_role;
create or replace function public.sooho_swap(p_key text,p_expected text,p_version uuid,p_size bigint,p_mime text,p_sha text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare current_version uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_key,0));
 select version into current_version from public.sooho_objects where k=p_key;
 if p_expected='*' and current_version is not null then return false; end if;
 if p_expected is not null and p_expected<>'*' and current_version::text is distinct from p_expected then return false; end if;
 if p_version is null then delete from public.sooho_objects where k=p_key;
 else
   insert into public.sooho_objects(k,version,size,mime,sha) values(p_key,p_version,p_size,p_mime,p_sha)
   on conflict(k) do update set version=excluded.version,size=excluded.size,mime=excluded.mime,sha=excluded.sha,uploaded=clock_timestamp();
 end if;
 return true;
end $$;
create or replace function public.sooho_keys(p_prefix text,p_after text,p_limit int)
returns table(k text,size bigint,uploaded timestamptz) language sql stable security invoker set search_path=public as $$
 select o.k,o.size,o.uploaded from public.sooho_objects o
 where starts_with(o.k,p_prefix) and o.k collate "C" > p_after collate "C"
 order by o.k collate "C" limit least(1000,greatest(1,p_limit))
$$;
revoke all on function public.sooho_swap(text,text,uuid,bigint,text,text),public.sooho_keys(text,text,int) from public,anon,authenticated;
grant execute on function public.sooho_swap(text,text,uuid,bigint,text,text),public.sooho_keys(text,text,int) to service_role;
commit;
