-- Sold lots: when an auction closes with a winner, the lot itself is marked SOLD and a "sale" event is added to its
-- chain of custody. Run once in Supabase -> SQL Editor (safe to run again).

-- 1) sale columns on the lot
alter table public.coffee_lots
  add column if not exists sold_at    timestamptz,
  add column if not exists sold_price numeric(12,2),
  add column if not exists sold_to    uuid references public.profiles(id);
create index if not exists coffee_lots_sold_idx on public.coffee_lots(sold_at);

-- 2) farmers cannot edit sale fields; the server (close_auction) can
create or replace function public.guard_lot_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and coalesce(current_setting('apobrew.system', true), '') <> '1'
     and not public.is_staff() then
    if new.status is distinct from old.status then new.status := old.status; end if;
    new.grade := old.grade;
    new.defect_percentage := old.defect_percentage;
    new.farmer_id := old.farmer_id;
    new.lot_code := old.lot_code;
    new.sold_at := old.sold_at;
    new.sold_price := old.sold_price;
    new.sold_to := old.sold_to;
  end if;
  return new;
end $$;

-- 3) a sold lot cannot be auctioned again
create or replace function public.guard_auction_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare l public.coffee_lots;
begin
  select * into l from public.coffee_lots where id = new.lot_id;
  if l.id is null or l.farmer_id <> auth.uid() then raise exception 'You can only auction your own lots'; end if;
  if l.status <> 'verified' then raise exception 'Lot must be verified by a cooperative admin first'; end if;
  if l.sold_at is not null then raise exception 'This lot has already been sold'; end if;
  if l.grade is null then raise exception 'Lot must have an AI quality assessment first'; end if;
  if new.ends_at <= now() then raise exception 'End time must be in the future'; end if;
  new.seller_id := auth.uid();
  new.status := 'open';
  new.winner_id := null;
  new.winning_amount := null;
  return new;
end $$;

-- 4) closing an auction with a winner records the sale on the lot
create or replace function public.close_auction(p_auction_id uuid) returns public.auctions
language plpgsql security definer set search_path = public as $$
declare a public.auctions; top public.bids;
begin
  select * into a from public.auctions where id = p_auction_id for update;
  if a.id is null then raise exception 'Auction not found'; end if;
  if a.status = 'open' and a.ends_at <= now() then
    select * into top from public.bids where auction_id = a.id order by amount desc, created_at asc limit 1;
    update public.auctions
       set status = 'closed', winner_id = top.bidder_id, winning_amount = top.amount
     where id = a.id returning * into a;

    if top.id is not null then
      perform set_config('apobrew.system', '1', true);   -- lets this function change the protected sale fields
      update public.coffee_lots
         set sold_at = now(), sold_price = top.amount, sold_to = top.bidder_id
       where id = a.lot_id;
      insert into public.trace_events (lot_id, stage, event_date, notes, created_by)
      values (a.lot_id, 'sale', current_date,
              'Sold at auction for PHP ' || to_char(top.amount, 'FM999,999,990.00'), a.seller_id);
      perform set_config('apobrew.system', '', true);
    end if;
  end if;
  return a;
end $$;

-- 5) catch up: lots whose auctions already closed with a winner are marked sold, with a sale event
update public.coffee_lots l
   set sold_at = a.ends_at, sold_price = a.winning_amount, sold_to = a.winner_id
  from public.auctions a
 where a.lot_id = l.id and a.status = 'closed' and a.winner_id is not null and l.sold_at is null;

insert into public.trace_events (lot_id, stage, event_date, notes, created_by)
select l.id, 'sale', l.sold_at::date,
       'Sold at auction for PHP ' || to_char(l.sold_price, 'FM999,999,990.00'), l.farmer_id
  from public.coffee_lots l
 where l.sold_at is not null
   and not exists (select 1 from public.trace_events t where t.lot_id = l.id and t.stage = 'sale');

-- ...and auctions that ended but were never closed get closed now (this also records their sale)
select public.close_auction(id) from public.auctions where status = 'open' and ends_at <= now();
