-- Security fix: stop anyone on the internet from reading or inserting orders directly.
-- Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query → Run).
--
-- After this, the orders table can only be reached through the website's /api functions,
-- which use the service role key on the server and check who is asking.

drop policy if exists "Allow public read" on orders;
drop policy if exists "Allow public insert" on orders;
-- Older names for the same open policies (found on the live project on 2026-12-11).
drop policy if exists "Allow anon order inserts" on orders;
drop policy if exists "Allow authenticated order inserts" on orders;
drop policy if exists "Allow users to read own orders" on orders;

-- Keep RLS on. The service role bypasses RLS, so the API keeps working.
alter table orders enable row level security;

-- Optional: signed-in customers may read their own orders directly. Nothing else is allowed
-- for the public "anon" / "authenticated" roles.
drop policy if exists "Users see own orders" on orders;
create policy "Users see own orders" on orders for select using (auth.uid() = user_id);

-- One order per PayPal payment. This also speeds up the duplicate-payment check in /api/orders,
-- so the older plain index is no longer needed. Orders without a PayPal id are not affected.
--
-- If this step fails with "could not create unique index", some payment is already saved twice.
-- List them with the query below, delete the extra copies by hand, then run this file again:
--   select paypal_transaction_id, array_agg(order_id order by created_at) as orders
--   from orders where paypal_transaction_id is not null
--   group by paypal_transaction_id having count(*) > 1;
create unique index if not exists orders_paypal_transaction_id_unique
  on orders (paypal_transaction_id) where paypal_transaction_id is not null;
drop index if exists idx_orders_paypal_transaction_id;

-- Order stages the admin page can set. NOT VALID skips checking rows that already exist,
-- so this can't fail on old data; every new insert/update must use one of the five values.
alter table orders drop constraint if exists orders_admin_status_check;
alter table orders add constraint orders_admin_status_check
  check (admin_status in ('pending', 'preparing', 'ready', 'completed', 'cancelled')) not valid;
