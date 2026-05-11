create table public.cta_snapshots (
  id          bigserial primary key,
  fetched_at  timestamptz not null default now(),
  cta_tmst    timestamptz not null,
  payload     jsonb not null
);

create index cta_snapshots_fetched_at_desc on public.cta_snapshots (fetched_at desc);

alter publication supabase_realtime add table public.cta_snapshots;

alter table public.cta_snapshots enable row level security;

create policy "anon read snapshots"
  on public.cta_snapshots
  for select
  to anon
  using (true);
