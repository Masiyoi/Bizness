-- Run once in the Supabase SQL editor, BEFORE deploying the new backend.

alter table orders
  add column if not exists review_email_sent_at timestamptz,
  add column if not exists review_email_attempts int not null default 0;

-- Mark every existing order as handled so past customers (and your recent test orders,
-- which already got the instant review email) are NOT emailed again.
update orders set review_email_sent_at = now() where review_email_sent_at is null;

create index if not exists orders_review_email_due_idx
  on orders (created_at) where review_email_sent_at is null;
