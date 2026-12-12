-- ApoBrew AI — Supabase schema
-- Run this whole file once in: Supabase Dashboard -> SQL Editor -> New query.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null default '',
  role          text not null default 'farmer' check (role in ('farmer','buyer','coop_admin','admin')),
  organization  text,
  phone         text,
  municipality  text,
  verified      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Self-signup may only choose farmer or buyer. coop_admin / admin are granted manually (see README).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'farmer');
begin
  if r not in ('farmer','buyer') then r := 'farmer'; end if;
  insert into public.profiles (id, full_name, role, organization, phone, municipality, verified)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name',''),
          r,
          new.raw_user_meta_data->>'organization',
          new.raw_user_meta_data->>'phone',
          new.raw_user_meta_data->>'municipality',
          r = 'buyer');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helpers (security definer so RLS policies can use them without recursion)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_verified() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select verified from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('coop_admin','admin'), false) $$;

-- Non-sensitive profile columns, readable by everyone (public trace pages, auction seller/bidder names)
create or replace view public.public_profiles as
  select id, full_name, role, organization, municipality, verified from public.profiles;
grant select on public.public_profiles to anon, authenticated;

-- Users may not promote themselves or self-verify
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- SQL editor / service role
  if not public.is_staff() then
    new.role := old.role;
    new.verified := old.verified;
  elsif public.my_role() = 'coop_admin' and new.role is distinct from old.role then
    new.role := old.role;                          -- only a full admin changes roles
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- --------------------------------------------------------------- coffee lots
create table if not exists public.coffee_lots (
  id                 uuid primary key default gen_random_uuid(),
  lot_code           text not null unique default ('ABW-' || upper(substr(md5(random()::text), 1, 8))),
  farmer_id          uuid not null references public.profiles(id) on delete cascade,
  name               text not null,
  variety            text not null,                 -- Arabica, Robusta, Liberica, Excelsa...
  farm_name          text,
  municipality       text,
  barangay           text,
  altitude_masl      integer,
  harvest_date       date,
  processing_method  text,                          -- Washed, Natural, Honey, Wet-hulled...
  weight_kg          numeric(10,2),
  description        text,
  status             text not null default 'pending' check (status in ('pending','verified','rejected')),
  grade              smallint check (grade between 1 and 4),
  defect_percentage  numeric(5,2),
  sold_at            timestamptz,                   -- set by close_auction when a lot is sold at auction
  sold_price         numeric(12,2),
  sold_to            uuid references public.profiles(id),
  created_at         timestamptz not null default now()
);
create index if not exists coffee_lots_farmer_idx on public.coffee_lots(farmer_id);
create index if not exists coffee_lots_status_idx on public.coffee_lots(status);

-- Only staff may verify/reject; grade fields only change through assessments.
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
drop trigger if exists lots_guard on public.coffee_lots;
create trigger lots_guard before update on public.coffee_lots
  for each row execute function public.guard_lot_update();

-- ---------------------------------------------------------------- trace events
create table if not exists public.trace_events (
  id          uuid primary key default gen_random_uuid(),
  lot_id      uuid not null references public.coffee_lots(id) on delete cascade,
  stage       text not null check (stage in ('harvest','processing','drying','hulling','storage','grading','transport','sale')),
  event_date  date not null default current_date,
  notes       text,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists trace_events_lot_idx on public.trace_events(lot_id);

-- ---------------------------------------------------------------- images + AI
create table if not exists public.bean_images (
  id          uuid primary key default gen_random_uuid(),
  lot_id      uuid not null references public.coffee_lots(id) on delete cascade,
  path        text not null,
  uploaded_by uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table if not exists public.quality_assessments (
  id                 uuid primary key default gen_random_uuid(),
  lot_id             uuid not null references public.coffee_lots(id) on delete cascade,
  image_id           uuid references public.bean_images(id) on delete set null,
  total_beans        integer not null,
  defect_beans       integer not null,
  defect_percentage  numeric(5,2) not null,
  grade              smallint not null check (grade between 1 and 4),
  breakdown          jsonb not null default '{}'::jsonb,
  confidence         numeric(4,3),
  model_version      text not null default 'mock-v0',
  created_by         uuid references public.profiles(id),
  created_at         timestamptz not null default now()
);
create index if not exists qa_lot_idx on public.quality_assessments(lot_id);

-- Newest assessment sets the lot's grade
create or replace function public.apply_assessment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('apobrew.system', '1', true);   -- tells guard_lot_update this is a server-side change
  update public.coffee_lots
     set grade = new.grade, defect_percentage = new.defect_percentage
   where id = new.lot_id;
  perform set_config('apobrew.system', '', true);
  return new;
end $$;
drop trigger if exists qa_apply on public.quality_assessments;
create trigger qa_apply after insert on public.quality_assessments
  for each row execute function public.apply_assessment();

-- --------------------------------------------------------------------- auctions
create table if not exists public.auctions (
  id              uuid primary key default gen_random_uuid(),
  lot_id          uuid not null references public.coffee_lots(id) on delete cascade,
  seller_id       uuid not null references public.profiles(id),
  starting_price  numeric(12,2) not null check (starting_price > 0),
  min_increment   numeric(12,2) not null default 10 check (min_increment > 0),
  ends_at         timestamptz not null,
  status          text not null default 'open' check (status in ('open','closed','cancelled')),
  winner_id       uuid references public.profiles(id),
  winning_amount  numeric(12,2),
  created_at      timestamptz not null default now()
);
create unique index if not exists one_open_auction_per_lot on public.auctions(lot_id) where status = 'open';

create table if not exists public.bids (
  id          uuid primary key default gen_random_uuid(),
  auction_id  uuid not null references public.auctions(id) on delete cascade,
  bidder_id   uuid not null references public.profiles(id),
  amount      numeric(12,2) not null,
  created_at  timestamptz not null default now()
);
create index if not exists bids_auction_idx on public.bids(auction_id, amount desc);

-- Only verified, graded lots owned by the seller can be auctioned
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
drop trigger if exists auctions_guard on public.auctions;
create trigger auctions_guard before insert on public.auctions
  for each row execute function public.guard_auction_insert();

-- The ONLY way to bid: validates everything server-side
create or replace function public.place_bid(p_auction_id uuid, p_amount numeric) returns public.bids
language plpgsql security definer set search_path = public as $$
declare a public.auctions; hi numeric; minimum numeric; b public.bids; p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null or p.role <> 'buyer' then raise exception 'Only buyers can place bids'; end if;
  select * into a from public.auctions where id = p_auction_id for update;
  if a.id is null then raise exception 'Auction not found'; end if;
  if a.status <> 'open' or a.ends_at <= now() then raise exception 'Auction is closed'; end if;
  if a.seller_id = auth.uid() then raise exception 'You cannot bid on your own lot'; end if;
  select max(amount) into hi from public.bids where auction_id = a.id;
  minimum := case when hi is null then a.starting_price else hi + a.min_increment end;
  if p_amount < minimum then raise exception 'Bid must be at least %', minimum; end if;
  insert into public.bids (auction_id, bidder_id, amount) values (a.id, auth.uid(), p_amount) returning * into b;
  return b;
end $$;

-- Anyone may call this; it only closes an auction whose time has passed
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

create or replace function public.cancel_auction(p_auction_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.auctions set status = 'cancelled'
   where id = p_auction_id and status = 'open' and (seller_id = auth.uid() or public.is_staff())
     and not exists (select 1 from public.bids where auction_id = p_auction_id);
  if not found then raise exception 'Cannot cancel: auction not open, not yours, or already has bids'; end if;
end $$;

-- ---------------------------------------------------- evaluation + audit logs
create table if not exists public.evaluation_responses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  answers     jsonb not null,           -- { "functional_suitability": [5,4,..], ... }
  comments    text,
  created_at  timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  details     jsonb,
  created_at  timestamptz not null default now()
);

create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), tg_op, tg_table_name, new.id, to_jsonb(new) - 'description');
  return new;
end $$;
drop trigger if exists audit_lots on public.coffee_lots;
create trigger audit_lots after insert or update on public.coffee_lots for each row execute function public.audit_trigger();
drop trigger if exists audit_auctions on public.auctions;
create trigger audit_auctions after insert or update on public.auctions for each row execute function public.audit_trigger();
drop trigger if exists audit_bids on public.bids;
create trigger audit_bids after insert on public.bids for each row execute function public.audit_trigger();
drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles after update on public.profiles for each row execute function public.audit_trigger();

-- ------------------------------------------------------------------------- RLS
alter table public.profiles             enable row level security;
alter table public.coffee_lots          enable row level security;
alter table public.trace_events         enable row level security;
alter table public.bean_images          enable row level security;
alter table public.quality_assessments  enable row level security;
alter table public.auctions             enable row level security;
alter table public.bids                 enable row level security;
alter table public.evaluation_responses enable row level security;
alter table public.audit_logs           enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or public.is_staff());

-- lots: verified lots are public (traceability pages); owners and staff see everything of theirs
drop policy if exists lots_select on public.coffee_lots;
create policy lots_select on public.coffee_lots for select to anon, authenticated
  using (status = 'verified' or farmer_id = auth.uid() or public.is_staff());
drop policy if exists lots_insert on public.coffee_lots;
create policy lots_insert on public.coffee_lots for insert to authenticated
  with check (farmer_id = auth.uid() and public.my_role() = 'farmer' and public.is_verified());
drop policy if exists lots_update on public.coffee_lots;
create policy lots_update on public.coffee_lots for update to authenticated
  using (farmer_id = auth.uid() or public.is_staff());
drop policy if exists lots_delete on public.coffee_lots;
create policy lots_delete on public.coffee_lots for delete to authenticated
  using ((farmer_id = auth.uid() and status = 'pending') or public.is_staff());

-- child tables follow the lot's visibility
drop policy if exists te_select on public.trace_events;
create policy te_select on public.trace_events for select to anon, authenticated
  using (exists (select 1 from public.coffee_lots l where l.id = lot_id
        and (l.status = 'verified' or l.farmer_id = auth.uid() or public.is_staff())));
drop policy if exists te_insert on public.trace_events;
create policy te_insert on public.trace_events for insert to authenticated
  with check (created_by = auth.uid() and stage <> 'sale' and exists (select 1 from public.coffee_lots l where l.id = lot_id
        and (l.farmer_id = auth.uid() or public.is_staff())));

drop policy if exists bi_select on public.bean_images;
create policy bi_select on public.bean_images for select to anon, authenticated
  using (exists (select 1 from public.coffee_lots l where l.id = lot_id
        and (l.status = 'verified' or l.farmer_id = auth.uid() or public.is_staff())));
drop policy if exists bi_insert on public.bean_images;
create policy bi_insert on public.bean_images for insert to authenticated
  with check (uploaded_by = auth.uid() and exists (select 1 from public.coffee_lots l where l.id = lot_id and l.farmer_id = auth.uid()));

drop policy if exists qa_select on public.quality_assessments;
create policy qa_select on public.quality_assessments for select to anon, authenticated
  using (exists (select 1 from public.coffee_lots l where l.id = lot_id
        and (l.status = 'verified' or l.farmer_id = auth.uid() or public.is_staff())));
drop policy if exists qa_insert on public.quality_assessments;
create policy qa_insert on public.quality_assessments for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from public.coffee_lots l where l.id = lot_id and l.farmer_id = auth.uid()));

-- auctions and bids (writes go through guarded triggers / RPCs)
drop policy if exists auctions_select on public.auctions;
create policy auctions_select on public.auctions for select to anon, authenticated using (true);
drop policy if exists auctions_insert on public.auctions;
create policy auctions_insert on public.auctions for insert to authenticated with check (seller_id = auth.uid());

drop policy if exists bids_select on public.bids;
create policy bids_select on public.bids for select to anon, authenticated using (true);
-- no insert policy on bids: use place_bid()

-- evaluation
drop policy if exists eval_insert on public.evaluation_responses;
create policy eval_insert on public.evaluation_responses for insert to authenticated with check (user_id = auth.uid());
drop policy if exists eval_select on public.evaluation_responses;
create policy eval_select on public.evaluation_responses for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- audit
drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select to authenticated using (public.is_staff());

grant execute on function public.place_bid(uuid, numeric) to authenticated;
grant execute on function public.close_auction(uuid) to anon, authenticated;
grant execute on function public.cancel_auction(uuid) to authenticated;

-- -------------------------------------------------------------------- realtime
do $$ begin
  alter publication supabase_realtime add table public.bids;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.auctions;
exception when duplicate_object then null; end $$;

-- --------------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('bean-images', 'bean-images', true)
  on conflict (id) do nothing;

drop policy if exists "bean images public read" on storage.objects;
create policy "bean images public read" on storage.objects for select using (bucket_id = 'bean-images');
drop policy if exists "bean images owner upload" on storage.objects;
create policy "bean images owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'bean-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "bean images owner delete" on storage.objects;
create policy "bean images owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'bean-images' and (storage.foldername(name))[1] = auth.uid()::text);
