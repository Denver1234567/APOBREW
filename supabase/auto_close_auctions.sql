-- Close expired auctions automatically (every minute), without anyone having to open the page.
-- Run once in the Supabase SQL Editor. Requires the pg_cron extension (available on all Supabase plans).

create extension if not exists pg_cron;

-- replace any earlier schedule with the same name
do $$ begin
  perform cron.unschedule('close-expired-auctions');
exception when others then null;
end $$;

select cron.schedule(
  'close-expired-auctions',
  '* * * * *',
  $$ select public.close_auction(id) from public.auctions where status = 'open' and ends_at <= now() $$
);

-- check it: select * from cron.job where jobname = 'close-expired-auctions';
