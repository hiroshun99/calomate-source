create table if not exists shokucho_ledger (
  user_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
