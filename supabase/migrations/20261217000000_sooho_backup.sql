-- Supabase 예비 합주 신호: 서비스 역할만 조회/삽입 가능. 클라이언트 직접 접근 차단.
create table if not exists public.sooho_backup_band (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default clock_timestamp(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 4600)
);
create index if not exists sooho_backup_band_created on public.sooho_backup_band(created_at);
alter table public.sooho_backup_band enable row level security;
revoke all on public.sooho_backup_band from anon, authenticated;
grant select, insert, delete on public.sooho_backup_band to service_role;
grant usage, select on sequence public.sooho_backup_band_id_seq to service_role;
create table if not exists public.sooho_backup_login (
  ip_hash text primary key,
  started_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0
);
alter table public.sooho_backup_login enable row level security;
revoke all on public.sooho_backup_login from anon, authenticated;
grant select, insert, update, delete on public.sooho_backup_login to service_role;

create or replace function public.sooho_backup_gate(p_ip text, p_bad boolean)
returns boolean language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if p_bad then
    insert into public.sooho_backup_login(ip_hash, started_at, attempts)
    values (p_ip, clock_timestamp(), 1)
    on conflict (ip_hash) do update set
      attempts = case when sooho_backup_login.started_at < clock_timestamp() - interval '1 minute' then 1 else sooho_backup_login.attempts + 1 end,
      started_at = case when sooho_backup_login.started_at < clock_timestamp() - interval '1 minute' then clock_timestamp() else sooho_backup_login.started_at end
    returning attempts into n;
  else
    select attempts into n from public.sooho_backup_login where ip_hash = p_ip and started_at >= clock_timestamp() - interval '1 minute';
  end if;
  if random() < 0.02 then delete from public.sooho_backup_login where started_at < clock_timestamp() - interval '1 hour'; end if;
  return coalesce(n, 0) <= 10;
end $$;
revoke all on function public.sooho_backup_gate(text,boolean) from public, anon, authenticated;
grant execute on function public.sooho_backup_gate(text,boolean) to service_role;

create or replace function public.sooho_backup_send(p_payload jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  -- 직렬화해서 ID 순서와 커밋 순서가 일치하도록 함.
  perform pg_advisory_xact_lock(94172408);
  delete from public.sooho_backup_band where created_at < clock_timestamp() - interval '60 seconds';
  insert into public.sooho_backup_band(payload) values (p_payload);
end $$;
revoke all on function public.sooho_backup_send(jsonb) from public, anon, authenticated;
grant execute on function public.sooho_backup_send(jsonb) to service_role;
