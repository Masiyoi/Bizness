-- Run once in the Supabase SQL editor (project "Bizness").

alter table subscribers
  add column if not exists unsubscribe_token uuid default gen_random_uuid(),
  add column if not exists unsubscribed_at timestamptz;

update subscribers set unsubscribe_token = gen_random_uuid() where unsubscribe_token is null;

create unique index if not exists subscribers_unsubscribe_token_idx
  on subscribers (unsubscribe_token);

create table if not exists campaigns (
  id              bigserial primary key,
  subject         text not null,
  payload         jsonb not null,
  recipient_count int not null default 0,
  sent_count      int not null default 0,
  status          text not null default 'sending',  -- sending | sent | partial | failed
  created_at      timestamptz not null default now()
);
