begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

select has_schema('seed', 'schema seed exists');

select ok(
  not has_schema_privilege('anon', 'seed', 'usage') and not has_schema_privilege('authenticated', 'seed', 'usage'),
  'anon and authenticated have no usage on schema seed'
);

select is(seed.id(1, 1), '00000000-0000-4000-8000-000100000001'::uuid, 'id(1, 1): group 1 padded to 0001, n 1 padded to 00000001');
select is(seed.id(33, 123), '00000000-0000-4000-8000-003300000123'::uuid, 'id(33, 123): group 0033, n 00000123');

select is(seed.id_group('employee'), 1, 'id_group employee = ID_GROUP.employee 1');
select is(seed.id_group('drawerSession'), 11, 'id_group drawerSession = ID_GROUP.drawerSession 11');
select is(seed.id_group('clientOp'), 35, 'id_group clientOp = ID_GROUP.clientOp 35');
select throws_ok($$select seed.id_group('nope')$$, 'P0001', 'seed.id_group: unknown group nope', 'id_group rejects a name ID_GROUP does not have');

select lives_ok('select seed.reset_prng()', 'reset_prng seeds streams 0..15 with state = idx');

select is(
  array[seed.rand(0) * 4294967296, seed.rand(0) * 4294967296, seed.rand(0) * 4294967296, seed.rand(0) * 4294967296, seed.rand(0) * 4294967296],
  array[1144304738, 1416247, 958946056, 627933444, 2007157716]::float8[],
  'mulberry32(0) x 2^32: state 0 + 0x6d2b79f5 = 1831565813, t = imul(s ^ s>>>15, 1|s) = 4269581823, t = (t + imul(t ^ t>>>7, 61|t)) ^ t = 1144366260, (t ^ t>>>14) >>> 0 = 1144304738'
);
select is(
  array[seed.rand(1) * 4294967296, seed.rand(1) * 4294967296, seed.rand(1) * 4294967296, seed.rand(1) * 4294967296, seed.rand(1) * 4294967296],
  array[2693262067, 11749833, 2265367787, 4213581821, 4159151403]::float8[],
  'mulberry32(1) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(2) * 4294967296, seed.rand(2) * 4294967296, seed.rand(2) * 4294967296, seed.rand(2) * 4294967296, seed.rand(2) * 4294967296],
  array[3153583793, 1395857638, 1225337227, 2310499808, 3759333107]::float8[],
  'mulberry32(2) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(3) * 4294967296, seed.rand(3) * 4294967296, seed.rand(3) * 4294967296, seed.rand(3) * 4294967296, seed.rand(3) * 4294967296],
  array[3093350482, 166052715, 1959330548, 321813351, 3277083196]::float8[],
  'mulberry32(3) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(4) * 4294967296, seed.rand(4) * 4294967296, seed.rand(4) * 4294967296, seed.rand(4) * 4294967296, seed.rand(4) * 4294967296],
  array[3966987260, 1430421160, 952056385, 351504504, 1005010505]::float8[],
  'mulberry32(4) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(5) * 4294967296, seed.rand(5) * 4294967296, seed.rand(5) * 4294967296, seed.rand(5) * 4294967296, seed.rand(5) * 4294967296],
  array[2962560684, 3318907087, 943874942, 2676532661, 365661495]::float8[],
  'mulberry32(5) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(6) * 4294967296, seed.rand(6) * 4294967296, seed.rand(6) * 4294967296, seed.rand(6) * 4294967296, seed.rand(6) * 4294967296],
  array[2258064501, 10065456, 2848299567, 868282189, 2328385914]::float8[],
  'mulberry32(6) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(7) * 4294967296, seed.rand(7) * 4294967296, seed.rand(7) * 4294967296, seed.rand(7) * 4294967296, seed.rand(7) * 4294967296],
  array[50271532, 266108690, 4195786334, 3002305430, 2239590375]::float8[],
  'mulberry32(7) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(8) * 4294967296, seed.rand(8) * 4294967296, seed.rand(8) * 4294967296, seed.rand(8) * 4294967296, seed.rand(8) * 4294967296],
  array[671282643, 2685180315, 1291344547, 2989100903, 2512594957]::float8[],
  'mulberry32(8) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(9) * 4294967296, seed.rand(9) * 4294967296, seed.rand(9) * 4294967296, seed.rand(9) * 4294967296, seed.rand(9) * 4294967296],
  array[853534204, 3655922532, 608880792, 3529053154, 3108716229]::float8[],
  'mulberry32(9) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(10) * 4294967296, seed.rand(10) * 4294967296, seed.rand(10) * 4294967296, seed.rand(10) * 4294967296, seed.rand(10) * 4294967296],
  array[2156039273, 3940575822, 2969189523, 3445004764, 1964593796]::float8[],
  'mulberry32(10) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(11) * 4294967296, seed.rand(11) * 4294967296, seed.rand(11) * 4294967296, seed.rand(11) * 4294967296, seed.rand(11) * 4294967296],
  array[2197249643, 2276102492, 2611849345, 2534707746, 3654058086]::float8[],
  'mulberry32(11) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(12) * 4294967296, seed.rand(12) * 4294967296, seed.rand(12) * 4294967296, seed.rand(12) * 4294967296, seed.rand(12) * 4294967296],
  array[1237598750, 324989476, 2491772807, 4043112305, 656148980]::float8[],
  'mulberry32(12) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(13) * 4294967296, seed.rand(13) * 4294967296, seed.rand(13) * 4294967296, seed.rand(13) * 4294967296, seed.rand(13) * 4294967296],
  array[2432337258, 1546691432, 303185372, 206875054, 157929676]::float8[],
  'mulberry32(13) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(14) * 4294967296, seed.rand(14) * 4294967296, seed.rand(14) * 4294967296, seed.rand(14) * 4294967296, seed.rand(14) * 4294967296],
  array[1923965576, 1828838565, 2193439812, 1519771395, 834503441]::float8[],
  'mulberry32(14) first 5 outputs x 2^32 match the JS reference'
);
select is(
  array[seed.rand(15) * 4294967296, seed.rand(15) * 4294967296, seed.rand(15) * 4294967296, seed.rand(15) * 4294967296, seed.rand(15) * 4294967296],
  array[1021515132, 1735702445, 1729991922, 1916277357, 956705704]::float8[],
  'mulberry32(15) first 5 outputs x 2^32 match the JS reference'
);

select is((select count(seed.rand(15)) from generate_series(1, 994)), 994::bigint, 'mulberry32(15) advances 994 more draws');
select is(seed.rand(15) * 4294967296, 1894767243::float8, 'mulberry32(15) 1000th output x 2^32 = 1894767243 (JS reference)');
select throws_ok('select seed.rand(99)', 'P0001', 'seed.rand: unknown stream 99', 'rand rejects a stream reset_prng did not seed');

select lives_ok('select seed.reset_prng()', 'reset_prng again');
select is(
  array[seed.between(2, 1, 10), seed.between(2, 1, 10), seed.between(2, 1, 10)],
  array[8, 4, 3],
  'between(stream 2, 1, 10): 1 + floor(3153583793/2^32 * 10) = 8, then 4, then 3'
);
select is(
  array[seed.pick(3, array['a', 'b', 'c']), seed.pick(3, array['a', 'b', 'c']), seed.pick(3, array['a', 'b', 'c'])],
  array['c', 'a', 'b'],
  'pick(stream 3, [a,b,c]): items[floor(3093350482/2^32 * 3) = 2] = c, then a, then b'
);
select is(
  array[seed.clock(425), seed.clock(1140), seed.clock(5)],
  array['07:05', '19:00', '00:05'],
  'clock: 425 min = 07:05, 1140 = 19:00, 5 = 00:05'
);

delete from seed.counters where group_id = 99;
select is(
  array[seed.next_id(99), seed.next_id(99)],
  array[seed.id(99, 1), seed.id(99, 2)],
  'next_id(99) starts at 1 and increments by 1 like nextId'
);

select set_config('wrs.seed_run_now', '', true);
select is(seed.run_now(), now(), 'run_now with no capture returns the transaction start');
select is(current_setting('wrs.seed_run_now')::timestamptz, now(), 'run_now stores the captured instant in wrs.seed_run_now');

select set_config('wrs.seed_run_now', '2026-12-09T17:30:00Z', true);
select set_config('wrs.seed_days', '', true);
select is(
  array[cardinality(seed.window()), extract(day from (seed.window())[1])::int, extract(day from (seed.window())[46])::int],
  array[46, 26, 10],
  'window(): run_now 2026-12-09 17:30Z = Manila 2026-12-10 01:30, 46 dates 2026-10-26..2026-12-10'
);
select is(
  seed.window(3),
  array['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']::date[],
  'window(3): 4 Manila dates ending today 2026-12-10'
);
select set_config('wrs.seed_days', '10', true);
select is(cardinality(seed.window()), 11, 'window() with wrs.seed_days 10 returns 11 dates');
select set_config('wrs.seed_days', '', true);

select is(
  array[seed.at('2026-12-10', '01:00'), seed.at('2026-12-10', '19:00'), seed.at('2026-12-09', '19:00')],
  array['2026-12-09T17:00:00Z', '2026-12-09T17:30:00Z', '2026-12-09T11:00:00Z']::timestamptz[],
  'at: 2026-12-10 01:00 +08 = 2026-12-09 17:00Z; 2026-12-10 19:00 is after run_now so clamps to 17:30Z; 2026-12-09 19:00 +08 = 11:00Z'
);

select seed.act('00000000-0000-4000-8000-000100000002', 'cashier', '2026-12-09T11:00:00Z');
select is(
  array[auth.uid()::text, current_setting('request.jwt.claims')::jsonb ->> 'role', current_setting('request.headers')::jsonb ->> 'x-active-role'],
  array['00000000-0000-4000-8000-000100000002', 'authenticated', 'cashier'],
  'act: auth.uid() = actor, role claim authenticated, x-active-role header cashier'
);
select is(current_setting('wrs.now')::timestamptz, '2026-12-09T11:00:00Z'::timestamptz, 'act: wrs.now = at when before run_now');

select seed.act('00000000-0000-4000-8000-000100000001', null, '2026-12-10T11:00:00Z');
select is(
  array[current_setting('wrs.now')::timestamptz::text, current_setting('request.headers')],
  array['2026-12-09T17:30:00Z'::timestamptz::text, '{}'],
  'act: wrs.now clamps to run_now 17:30Z; no active role leaves headers {}'
);

create temp table hook_log (seq int generated always as identity, entry text not null);

create or replace function seed.hook_drawer_open(p_day date, p_is_today boolean)
returns uuid
language sql
as $$
  insert into pg_temp.hook_log (entry) values (format('open %s', p_day));
  select seed.id(11, extract(day from p_day)::int);
$$;

create or replace function seed.hook_drawer_close(p_day date, p_session_id uuid)
returns void
language sql
as $$
  insert into pg_temp.hook_log (entry) values (format('close %s %s', p_day, right(p_session_id::text, 2)));
$$;

create or replace function seed.hook_alpha_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language sql
as $$
  insert into pg_temp.hook_log (entry) values (format('alpha %s %s %s', p_day, p_is_today, right(p_session_id::text, 2)));
$$;

create or replace function seed.hook_alpha_after(p_dates date[], p_today date)
returns void
language sql
as $$
  insert into pg_temp.hook_log (entry) values (format('alpha-after %s %s %s %s', cardinality(p_dates), p_dates[1], p_today, cardinality(seed.window())));
$$;

create or replace function seed.hook_beta_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language sql
as $$
  insert into pg_temp.hook_log (entry) values (format('beta %s %s %s', p_day, p_is_today, right(p_session_id::text, 2)));
$$;

delete from seed.hooks where idx is not null;
select seed.register_hook(2, 'beta', 'seed.hook_beta_day(date, boolean, uuid)');
select seed.register_hook(1, 'alpha', 'seed.hook_alpha_day(date, boolean, uuid)', 'seed.hook_alpha_after(date[], date)');

select is(
  (select array_agg(h.name order by h.idx) from seed.hooks as h),
  array['alpha', 'beta'],
  'register_hook stores hooks by fixed index'
);

select seed.rand(0);
select lives_ok('select seed.run_history(1)', 'run_history(1) runs the stub hooks');
select is(
  (select array_agg(l.entry order by l.seq) from pg_temp.hook_log as l),
  array[
    'open 2026-12-09',
    'alpha 2026-12-09 f 09',
    'beta 2026-12-09 f 09',
    'close 2026-12-09 09',
    'open 2026-12-10',
    'alpha 2026-12-10 t 10',
    'beta 2026-12-10 t 10',
    'alpha-after 2 2026-12-09 2026-12-10 2'
  ],
  'run_history(1): per date open, hooks in idx order with the session, close unless today; then after hooks once with (dates, today); window() inside the run follows p_days'
);
select is(seed.rand(0) * 4294967296, 1144304738::float8, 'run_history resets every stream like fresh mulberry32 instances');
select is(current_setting('wrs.seed_days'), '', 'run_history(1) sets wrs.seed_days for its hooks (window() inside sees 2 dates) and restores the prior value afterwards');

delete from pg_temp.hook_log where seq > 0;
select lives_ok('select seed.run_history(1, array[2])', 'run_history(1, [2]) runs only hook 2');
select is(
  (select array_agg(l.entry order by l.seq) from pg_temp.hook_log as l),
  array[
    'open 2026-12-09',
    'beta 2026-12-09 f 09',
    'close 2026-12-09 09',
    'open 2026-12-10',
    'beta 2026-12-10 t 10'
  ],
  'p_only [2] skips alpha day and after hooks; drawer open and close still run'
);

delete from pg_temp.hook_log where seq > 0;
select lives_ok('select seed.run_history(null, array[]::int[])', 'run_history() with no hooks selected');
select is(
  (select array[count(*) filter (where l.entry like 'open %'), count(*) filter (where l.entry like 'close %'), count(*)] from pg_temp.hook_log as l),
  array[46, 45, 91]::bigint[],
  'run_history() default window: 46 drawer opens, 45 closes (today stays open), nothing else'
);

select * from finish();
rollback;
