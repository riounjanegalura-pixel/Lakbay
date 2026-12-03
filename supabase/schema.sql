-- Lakbay: run this once in Supabase (SQL Editor > New query > paste > Run). Safe to run again.
-- Demo only: anyone who has the app's public key can read and change this data.
create table if not exists public.lakbay_state (
  id text primary key,
  data jsonb not null,
  version bigint not null default 1
);

alter table public.lakbay_state enable row level security;
grant select, insert, update on public.lakbay_state to anon;

drop policy if exists "demo read" on public.lakbay_state;
create policy "demo read" on public.lakbay_state for select to anon using (true);

drop policy if exists "demo insert" on public.lakbay_state;
create policy "demo insert" on public.lakbay_state for insert to anon with check (id = 'main');

drop policy if exists "demo update" on public.lakbay_state;
create policy "demo update" on public.lakbay_state for update to anon using (id = 'main') with check (id = 'main');
