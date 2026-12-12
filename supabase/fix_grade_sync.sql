-- FIX: the AI grade was saved on the assessment but never copied onto the lot, so lots stayed "ungraded" and could not be
-- auctioned. Cause: the lot guard (farmers cannot edit grades) also blocked the grade-sync trigger.
-- Run once in Supabase -> SQL Editor (safe to run again). Requires supabase/sold_lots.sql to have been run first.

-- 1) make sure the guard lets server-side functions through (same as sold_lots.sql)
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

-- 2) the grade-sync trigger now identifies itself as a server-side change
create or replace function public.apply_assessment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('apobrew.system', '1', true);
  update public.coffee_lots
     set grade = new.grade, defect_percentage = new.defect_percentage
   where id = new.lot_id;
  perform set_config('apobrew.system', '', true);
  return new;
end $$;

-- 3) catch up: copy the newest assessment's grade onto every lot that has one
update public.coffee_lots l
   set grade = q.grade, defect_percentage = q.defect_percentage
  from (select distinct on (lot_id) lot_id, grade, defect_percentage
          from public.quality_assessments
         order by lot_id, created_at desc) q
 where q.lot_id = l.id
   and (l.grade is distinct from q.grade or l.defect_percentage is distinct from q.defect_percentage);

-- 4) sales are recorded only by the system (when an auction closes), never typed in by hand
drop policy if exists te_insert on public.trace_events;
create policy te_insert on public.trace_events for insert to authenticated
  with check (created_by = auth.uid() and stage <> 'sale' and exists (select 1 from public.coffee_lots l where l.id = lot_id
        and (l.farmer_id = auth.uid() or public.is_staff())));

-- OPTIONAL clean-up: "sale" entries that people typed in by hand (no auction behind them) claim a sale that never
-- happened. Review them first, then un-comment the delete to remove them:
--   select lot_id, stage, event_date, created_at from public.trace_events
--    where stage = 'sale' and (notes is null or notes not like 'Sold at auction%');
--   delete from public.trace_events
--    where stage = 'sale' and (notes is null or notes not like 'Sold at auction%');
