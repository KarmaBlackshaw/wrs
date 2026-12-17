begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ht_pre_trips as
select t.id from public.trips t;

create temp table ht_pre_ops as
select o.id from public.client_ops o;

select is(
  (select jsonb_build_object('name', h.name, 'day', h.day_fn, 'after', h.after_fn) from seed.hooks h where h.idx = 1),
  jsonb_build_object('name', 'trips', 'day', 'seed.hook_trips_day(date,boolean,uuid)', 'after', null),
  'register_hook(1, trips): fixed PRNG index 1, a day function and no after function, as 10_trips.ts exports only day()'
);

select is(
  (
    select count(*)::int
    from unnest(array[
      'seed.hook_trips_apply(text,jsonb)',
      'seed.hook_trips_deliver(timestamptz,uuid,uuid)',
      'seed.hook_trips_run(date,jsonb)',
      'seed.hook_trips_day(date,boolean,uuid)'
    ]) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'the four hook functions are executable by neither anon nor authenticated'
);

select is(
  extract(dow from date '2026-12-06')::int,
  0,
  'fixture: 2026-12-06 is a Sunday (2026-01-01 is a Thursday, 339 days later = 48 weeks + 3 days -> Sunday)'
);

select lives_ok(
  $$select seed.hook_trips_day(date '2026-12-06', false, null)$$,
  'hook_trips_day on a past Sunday returns without acting (TS: isSunday && !isToday)'
);

select is(
  (select count(*)::int from public.trips t where t.id not in (select p.id from ht_pre_trips p)),
  0,
  'a past Sunday creates no trip'
);

select seed.act(seed.id(1, 3), 'rider', seed.at(current_date, '09:00'));

select throws_like(
  $$select seed.hook_trips_apply('delivery.create', jsonb_build_object(
    'id', seed.id(13, 99999999),
    'tripId', seed.id(12, 99999999),
    'customerId', seed.id(3, 1),
    'lines', jsonb_build_array(jsonb_build_object('productId', seed.id(4, 1), 'qty', 1, 'emptiesCollected', 0, 'unitPrice', 0)),
    'paymentType', 'cash'
  ))$$,
  'delivery.create on % was not applied: ["reference.not_found"]',
  'hook_trips_apply raises with the conflict codes when apply_op does not return applied (delivery on an unknown trip = reference.not_found 422)'
);

select pg_temp.as_postgres();

select lives_ok(
  $$select seed.run_history(2, array[1])$$,
  'run_history(2, [1]) loads out, delivers, receives and reconciles for 3 days without error'
);

create temp view ht_trips as
select t.* from public.trips t where t.id not in (select p.id from ht_pre_trips p);

create temp view ht_days as
select d as day, d = (seed.window(2))[3] as is_today
from unnest(seed.window(2)) as d;

select ok(
  (select count(*) from ht_trips) >= 3,
  'at least 3 trips: today always runs all 3 riders, even on a Sunday'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('rider', t.rider_id, 'status', t.status::text) order by t.rider_id)
    from ht_trips t
    where app.manila_date(t.loaded_at) = (seed.window(2))[3]
  ),
  jsonb_build_array(
    jsonb_build_object('rider', seed.scoped_id(1, 3), 'status', 'open'),
    jsonb_build_object('rider', seed.scoped_id(1, 4), 'status', 'returning'),
    jsonb_build_object('rider', seed.scoped_id(1, 7), 'status', 'returned')
  ),
  'today: slot 0 rider1 open, slot 1 rider2 returning, slot 2 multi returned (TODAY_STATUSES[slot]); riders in slot order id(1,3), id(1,4), id(1,7)'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('ended', t.ended_at is not null, 'returned', t.returned_at is not null, 'reconciled', t.reconciled_at is not null) order by t.rider_id)
    from ht_trips t
    where app.manila_date(t.loaded_at) = (seed.window(2))[3]
  ),
  jsonb_build_array(
    jsonb_build_object('ended', false, 'returned', false, 'reconciled', false),
    jsonb_build_object('ended', true, 'returned', false, 'reconciled', false),
    jsonb_build_object('ended', true, 'returned', true, 'reconciled', false)
  ),
  'today: open has no end; returning has trip.end only; returned has end and receive but no reconcile'
);

select is(
  (
    select count(*)::int
    from ht_trips t
    where app.manila_date(t.loaded_at) < (seed.window(2))[3]
      and not (t.status = 'reconciled' and t.created_by = seed.scoped_id(1, 2) and t.received_by = seed.scoped_id(1, 2) and t.reconciled_by = seed.scoped_id(1, 1))
  ),
  0,
  'past days: every trip is reconciled, loaded and received by the cashier id(1,2) and reconciled by the owner id(1,1)'
);

select ok(
  (
    select bool_and(
      case
        when extract(dow from h.day) = 0 and not h.is_today then n.trips = 0
        when h.is_today then n.trips = 3
        else n.trips in (2, 3)
      end
    )
    from ht_days h
    cross join lateral (select count(*) as trips from ht_trips t where app.manila_date(t.loaded_at) = h.day) n
  ),
  'per day: 0 trips on a past Sunday, 3 today, 2 or 3 otherwise (rider1 and rider2 always, multi when rand < 0.5)'
);

select is(
  (select count(*)::int from ht_trips t where t.rider_id not in (seed.scoped_id(1, 3), seed.scoped_id(1, 4), seed.scoped_id(1, 7))),
  0,
  'trips belong only to SEED_ACTOR rider1, rider2 and multi'
);

select ok(
  (select count(*) from public.deliveries d join ht_trips t on t.id = d.trip_id) >= 3,
  'deliveries are created: every trip has at least one stop (stops falls back to the first customer), so at least 3 on 3 trips'
);

select is(
  (
    select count(*)::int
    from public.deliveries d
    join ht_trips t on t.id = d.trip_id
    where not exists (select 1 from public.employee_roles er where er.employee_id = t.rider_id and er.role = 'rider')
  ),
  0,
  'every delivery trip belongs to a rider holding the rider role'
);

select is(
  (
    select count(*)::int
    from ht_trips t
    where not exists (select 1 from public.deliveries d where d.trip_id = t.id)
  ),
  0,
  'every seeded trip has at least one delivery'
);

select is(
  (
    select count(*)::int
    from public.deliveries d
    join ht_trips t on t.id = d.trip_id
    join public.delivery_lines dl on dl.delivery_id = d.id
    group by d.id, d.amount
    having not (
      count(*) = 1
      and min(dl.product_id::text) = seed.id(4, 1)::text
      and min(dl.qty) between 1 and 3
      and min(dl.unit_price) = app.price_for(seed.id(4, 1), d.customer_id, min(dl.qty), d.created_at)
      and d.amount = min(dl.qty) * min(dl.unit_price)
      and min(dl.empties_collected) between 0 and min(dl.qty)
    )
    limit 1
  ),
  null,
  'delivery worked example: one round-refill line, qty 1..3, unit price = the customer''s price in effect at the delivery time, amount = qty * unit price, empties collected <= qty (qty 2 at price 3500 -> amount 7000)'
);

select is(
  (
    select count(*)::int
    from public.deliveries d
    join ht_trips t on t.id = d.trip_id
    where d.payment_type::text <> all (array['cash', 'e_wallet', 'credit']) or d.id not between seed.scoped_id(13, 0) and seed.scoped_id(13, 99999999)
  ),
  0,
  'deliveries use only cash, e_wallet or credit and ids from the delivery group 13'
);

select is(
  (
    select count(*)::int
    from public.client_ops o
    where o.id not in (select p.id from ht_pre_ops p)
      and (o.status <> 'applied' or o.id not between seed.scoped_id(35, 0) and seed.scoped_id(35, 99999999))
  ),
  0,
  'every sync op the hook sent was applied, with ids from the clientOp group 35'
);

select is(
  (
    select jsonb_build_object(
      'deliveries', count(*) filter (where o.kind = 'delivery.create'),
      'ends', count(*) filter (where o.kind = 'trip.end'),
      'payments', count(*) filter (where o.kind = 'payment.create')
    )
    from public.client_ops o
    where o.id not in (select p.id from ht_pre_ops p)
  ),
  jsonb_build_object(
    'deliveries', (select count(*) from public.deliveries d join ht_trips t on t.id = d.trip_id),
    'ends', (select count(*) from ht_trips t where t.status <> 'open'),
    'payments', (select count(*) from public.payments p join ht_trips t on t.id = p.trip_id)
  ),
  'client_ops: one delivery.create per delivery, one trip.end per trip that is not open, one payment.create per trip payment'
);

select is(
  (
    select count(*)::int
    from app.trip_v v
    join ht_trips t on t.id = v.id
    where v.status in ('returned', 'reconciled') and v.cash_variance <> 0
  ),
  0,
  'receive remits exactly expectedCash, so cash variance is 0 on every received trip'
);

select is(
  (
    select count(*)::int
    from ht_trips t
    join public.trip_lines tl on tl.trip_id = t.id
    left join lateral (
      select coalesce(sum(dl.qty), 0) as delivered, coalesce(sum(dl.empties_collected), 0) as empties
      from public.deliveries d
      join public.delivery_lines dl on dl.delivery_id = d.id
      where d.trip_id = t.id and d.voided_at is null
    ) x on true
    where tl.loaded < x.delivered
      or (t.status in ('returned', 'reconciled') and (tl.returned_full <> tl.loaded - x.delivered or tl.returned_empty <> x.empties))
  ),
  0,
  'loaded >= delivered (loaded = 3 * stops + 0..2, qty <= 3); received lines return full = loaded - delivered and empty = empties collected'
);

select seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(current_date, '09:00'));

select is(
  (
    select count(*)::int
    from ht_trips t
    where app.get_trip_detail(t.id)::text ~ '\+00:00'
  ),
  0,
  'no +00:00 in any seeded trip detail json'
);

select pg_temp.as_postgres();

select is(
  (
    select count(*)::int
    from public.drawer_sessions s
    where s.cashier_id = seed.scoped_id(1, 2) and s.closed_at is null
      and s.id in (select t.received_drawer_session_id from ht_trips t where t.received_drawer_session_id is not null)
  ),
  (
    select case when count(*) filter (where t.received_drawer_session_id is not null) > 0 then 1 else 0 end
    from ht_trips t
    where app.manila_date(t.loaded_at) = (seed.window(2))[3]
  ),
  'drawer: a returned trip with cash remitted records the cashier drawer session; only today session is still open'
);

select * from finish();
rollback;
