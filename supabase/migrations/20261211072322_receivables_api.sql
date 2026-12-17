create function app.receivable_entries(for_customer uuid, as_of timestamptz default null)
returns table (
  ref_type text,
  ref_id uuid,
  kind text,
  occurred_at timestamptz,
  description text,
  charge integer,
  credit integer,
  open_amount bigint,
  balance bigint
)
language sql
stable
set search_path = ''
as $$
  with lines as (
    select
      'delivery'::text as ref_type,
      d.id as ref_id,
      'charge'::text as kind,
      d.created_at as occurred_at,
      coalesce(
        'Delivery: ' || (
          select string_agg(dl.qty || ' x ' || p.name, ', ' order by p.name)
          from public.delivery_lines dl
          join public.products p on p.id = dl.product_id
          where dl.delivery_id = d.id
        ),
        'Delivery'
      ) as description,
      d.amount as charge,
      0 as credit
    from public.deliveries d
    where d.customer_id = receivable_entries.for_customer
      and d.payment_type = 'credit'
      and d.voided_at is null
      and (receivable_entries.as_of is null or d.created_at <= receivable_entries.as_of)
    union all
    select
      'walk_in_sale'::text,
      w.id,
      'charge'::text,
      w.created_at,
      coalesce(
        'Walk-in sale: ' || (
          select string_agg(wl.qty || ' x ' || p.name, ', ' order by p.name)
          from public.walk_in_sale_lines wl
          join public.products p on p.id = wl.product_id
          where wl.sale_id = w.id
        ),
        'Walk-in sale'
      ),
      w.amount,
      0
    from public.walk_in_sales w
    where w.customer_id = receivable_entries.for_customer
      and w.payment_type = 'credit'
      and w.voided_at is null
      and (receivable_entries.as_of is null or w.created_at <= receivable_entries.as_of)
    union all
    select
      'payment'::text,
      pm.id,
      'payment'::text,
      pm.created_at,
      case pm.method when 'cash' then 'Payment (cash)' else 'Payment (e-wallet)' end,
      0,
      pm.amount
    from public.payments pm
    where pm.customer_id = receivable_entries.for_customer
      and pm.voided_at is null
      and (receivable_entries.as_of is null or pm.created_at <= receivable_entries.as_of)
    union all
    select
      'adjustment'::text,
      a.id,
      'adjustment'::text,
      a.created_at,
      'Adjustment: ' || a.reason,
      greatest(a.amount, 0),
      greatest(-a.amount, 0)
    from public.credit_adjustments a
    where a.customer_id = receivable_entries.for_customer
      and (receivable_entries.as_of is null or a.created_at <= receivable_entries.as_of)
  )
  select
    l.ref_type,
    l.ref_id,
    l.kind,
    l.occurred_at,
    l.description,
    l.charge,
    l.credit,
    case when l.charge > 0 then f.unpaid end,
    sum(l.charge - l.credit) over (order by l.occurred_at, l.ref_id)
  from lines l
  left join app.credit_fifo(receivable_entries.as_of) f
    on f.ref_id = l.ref_id and f.customer_id = receivable_entries.for_customer
$$;

create function app.aging_totals(for_customer uuid, as_of timestamptz, as_of_day date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_agg(
    jsonb_build_object('bucket', b.bucket, 'total', coalesce(t.total, 0))
    order by b.n
  )
  from unnest(array['current', '7', '15', '30+']) with ordinality as b (bucket, n)
  left join (
    select
      case
        when aging_totals.as_of_day - app.manila_date(f.created_at) >= 30 then '30+'
        when aging_totals.as_of_day - app.manila_date(f.created_at) >= 15 then '15'
        when aging_totals.as_of_day - app.manila_date(f.created_at) >= 7 then '7'
        else 'current'
      end as bucket,
      sum(f.unpaid)::bigint as total
    from app.credit_fifo(aging_totals.as_of) f
    where f.customer_id = aging_totals.for_customer and f.unpaid > 0
    group by 1
  ) t on t.bucket = b.bucket
$$;

create view app.receivable_v
with (security_invoker = true)
as
select
  v.id as customer_id,
  v.first_name,
  v.last_name,
  app.full_name(v.first_name, v.last_name) as name,
  v.phone,
  v.credit_balance,
  coalesce(v.credit_limit_override, v.setting_credit_limit) as credit_limit,
  v.aging_bucket,
  v.oldest_unpaid_on,
  coalesce(b.current_amount, 0)::bigint as current_amount,
  coalesce(b.days_7_amount, 0)::bigint as days_7_amount,
  coalesce(b.days_15_amount, 0)::bigint as days_15_amount,
  coalesce(b.days_30_amount, 0)::bigint as days_30_amount,
  (
    select max(p.created_at)
    from public.payments p
    where p.customer_id = v.id and p.voided_at is null
  ) as last_payment_at
from app.customer_v v
left join (
  select
    f.customer_id,
    sum(f.unpaid) filter (where t.today - app.manila_date(f.created_at) < 7) as current_amount,
    sum(f.unpaid) filter (where t.today - app.manila_date(f.created_at) between 7 and 14) as days_7_amount,
    sum(f.unpaid) filter (where t.today - app.manila_date(f.created_at) between 15 and 29) as days_15_amount,
    sum(f.unpaid) filter (where t.today - app.manila_date(f.created_at) >= 30) as days_30_amount
  from app.credit_fifo(null) f
  cross join (select app.manila_today() as today) t
  where f.unpaid > 0
  group by f.customer_id
) b on b.customer_id = v.id;

create function app.to_receivable(receivable app.receivable_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'customerId', receivable.customer_id,
    'name', receivable.name,
    'phone', receivable.phone,
    'creditBalance', receivable.credit_balance,
    'creditLimit', receivable.credit_limit,
    'agingBucket', receivable.aging_bucket,
    'oldestUnpaidOn', receivable.oldest_unpaid_on,
    'lastPaymentAt', app.iso(receivable.last_payment_at),
    'buckets', jsonb_build_object(
      'current', receivable.current_amount,
      '7', receivable.days_7_amount,
      '15', receivable.days_15_amount,
      '30+', receivable.days_30_amount
    )
  )
$$;

create function app.list_receivables(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  search text;
  aging_value text := nullif(query ->> 'aging', '');
  total bigint;
  items jsonb;
  totals jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  search := app.js_trim(query ->> 'q');

  if length(search) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  search := nullif(search, '');

  if aging_value is not null and not aging_value = any (array['current', '7', '15', '30+']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'aging'));
  end if;

  with filtered as (
    select r
    from app.receivable_v r
    where r.credit_balance > 0
      and (aging_value is null or r.aging_bucket = aging_value)
      and (search is null or app.matches(r.name, search) or app.matches(r.phone, search))
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_receivable(paged.r) order by (paged.r).credit_balance desc, (paged.r).customer_id)
      from (
        select f.r
        from filtered f
        order by (f.r).credit_balance desc, (f.r).customer_id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  select jsonb_build_object(
    'balance', coalesce(sum(r.credit_balance), 0)::bigint,
    'customers', count(*),
    'buckets', jsonb_build_object(
      'current', coalesce(sum(r.current_amount), 0)::bigint,
      '7', coalesce(sum(r.days_7_amount), 0)::bigint,
      '15', coalesce(sum(r.days_15_amount), 0)::bigint,
      '30+', coalesce(sum(r.days_30_amount), 0)::bigint
    )
  ) into totals
  from app.receivable_v r
  where r.credit_balance > 0;

  return app.page_json(items, total, bounds.page, bounds.page_size) || jsonb_build_object('totals', totals);
end;
$$;

create function app.get_customer_ledger(id uuid, query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  summary jsonb;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  select app.to_receivable(r) into summary
  from app.receivable_v r
  where r.customer_id = get_customer_ledger.id;

  if summary is null then
    perform app.raise_error(404, 'not_found', 'Customer not found.');
  end if;

  with entries as (
    select e.*
    from app.receivable_entries(get_customer_ledger.id) e
  )
  select
    (select count(*) from entries),
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', paged.ref_id,
          'refType', paged.ref_type,
          'kind', paged.kind,
          'occurredAt', app.iso(paged.occurred_at),
          'description', paged.description,
          'charge', paged.charge,
          'credit', paged.credit,
          'openAmount', paged.open_amount,
          'balance', paged.balance
        )
        order by paged.occurred_at desc, paged.ref_id desc
      )
      from (
        select e.*
        from entries e
        order by e.occurred_at desc, e.ref_id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size) || jsonb_build_object('summary', summary);
end;
$$;

create function app.get_customer_statement(id uuid, query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  from_text text := query ->> 'from';
  to_text text := query ->> 'to';
  from_day date;
  to_day date;
  summary jsonb;
  as_of timestamptz;
  opening bigint;
  closing bigint;
  total_charges bigint;
  total_credits bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  if from_text is null or from_text !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(from_text, 'date') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'from'));
  end if;

  if to_text is null or to_text !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(to_text, 'date') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  from_day := from_text::date;
  to_day := to_text::date;

  if to_day < from_day or to_day - from_day > 366 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  select app.to_receivable(r) into summary
  from app.receivable_v r
  where r.customer_id = get_customer_statement.id;

  if summary is null then
    perform app.raise_error(404, 'not_found', 'Customer not found.');
  end if;

  as_of := app.manila_day_start(to_day + 1) - interval '1 millisecond';

  with entries as (
    select e.*
    from app.receivable_entries(get_customer_statement.id, as_of) e
  )
  select
    coalesce((select sum(e.charge - e.credit) from entries e where app.manila_date(e.occurred_at) < from_day), 0),
    coalesce((select sum(e.charge - e.credit) from entries e), 0),
    coalesce((select sum(e.charge) from entries e where app.manila_date(e.occurred_at) >= from_day), 0),
    coalesce((select sum(e.credit) from entries e where app.manila_date(e.occurred_at) >= from_day), 0),
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', e.ref_id,
          'refType', e.ref_type,
          'kind', e.kind,
          'occurredAt', app.iso(e.occurred_at),
          'description', e.description,
          'charge', e.charge,
          'credit', e.credit,
          'balance', e.balance
        )
        order by e.occurred_at, e.ref_id
      )
      from entries e
      where app.manila_date(e.occurred_at) >= from_day
    )
  into opening, closing, total_charges, total_credits, items;

  return jsonb_build_object(
    'customer', summary - 'buckets' - 'agingBucket' - 'oldestUnpaidOn' - 'lastPaymentAt' - 'creditBalance',
    'from', from_text,
    'to', to_text,
    'openingBalance', opening,
    'totalCharges', total_charges,
    'totalCredits', total_credits,
    'closingBalance', closing,
    'entries', coalesce(items, '[]'::jsonb),
    'aging', app.aging_totals(get_customer_statement.id, as_of, to_day),
    'generatedAt', app.iso(app.now())
  );
end;
$$;

create function app.record_receivable_payment(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  invalid_field text;
  payment_id uuid;
  paying_customer_id uuid;
  payment_amount integer;
  payment_method public.payment_method;
  has_customer boolean;
  owed bigint;
  payment jsonb;
begin
  if jsonb_typeof(record_receivable_payment.body) is distinct from 'object' then
    invalid_field := 'body';
  elsif record_receivable_payment.body ? 'id'
    and (jsonb_typeof(record_receivable_payment.body -> 'id') is distinct from 'string' or not app.is_uuid(record_receivable_payment.body ->> 'id')) then
    invalid_field := 'id';
  elsif jsonb_typeof(record_receivable_payment.body -> 'customerId') is distinct from 'string' or not app.is_uuid(record_receivable_payment.body ->> 'customerId') then
    invalid_field := 'customerId';
  elsif not app.is_json_number(record_receivable_payment.body -> 'amount', 1, 2147483647, true) then
    invalid_field := 'amount';
  elsif jsonb_typeof(record_receivable_payment.body -> 'method') is distinct from 'string'
    or not (record_receivable_payment.body ->> 'method') = any (enum_range(null::public.payment_method)::text[]) then
    invalid_field := 'method';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  payment_id := coalesce((record_receivable_payment.body ->> 'id')::uuid, gen_random_uuid());
  paying_customer_id := (record_receivable_payment.body ->> 'customerId')::uuid;
  payment_amount := (record_receivable_payment.body ->> 'amount')::numeric::integer;
  payment_method := (record_receivable_payment.body ->> 'method')::public.payment_method;

  select true into has_customer
  from public.customers c
  where c.id = paying_customer_id
  for update;

  if has_customer is null then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  owed := (app.get_customer(paying_customer_id) ->> 'creditBalance')::bigint;

  if payment_amount > owed then
    perform app.violation(
      'payment.over_balance',
      'Payment is more than the customer owes.',
      jsonb_build_object('customerId', paying_customer_id, 'amount', payment_amount, 'creditBalance', owed)
    );
  end if;

  insert into public.payments (id, customer_id, amount, method, collected_by, source)
  values (payment_id, paying_customer_id, payment_amount, payment_method, actor.id, 'owner'::public.cash_source);

  select app.to_payment(v) into payment
  from app.payment_v v
  where v.id = payment_id;

  return payment;
end;
$$;

create function app.create_credit_adjustment(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  invalid_field text;
  adjustment_id uuid;
  adjusted_customer_id uuid;
  adjustment_amount integer;
  adjustment_reason text;
  has_customer boolean;
  owed bigint;
  adjustment public.credit_adjustments;
begin
  if jsonb_typeof(create_credit_adjustment.body) is distinct from 'object' then
    invalid_field := 'body';
  elsif create_credit_adjustment.body ? 'id'
    and (jsonb_typeof(create_credit_adjustment.body -> 'id') is distinct from 'string' or not app.is_uuid(create_credit_adjustment.body ->> 'id')) then
    invalid_field := 'id';
  elsif jsonb_typeof(create_credit_adjustment.body -> 'customerId') is distinct from 'string' or not app.is_uuid(create_credit_adjustment.body ->> 'customerId') then
    invalid_field := 'customerId';
  elsif not app.is_json_number(create_credit_adjustment.body -> 'amount', -2147483647, 2147483647, true)
    or (create_credit_adjustment.body ->> 'amount')::numeric = 0 then
    invalid_field := 'amount';
  elsif jsonb_typeof(create_credit_adjustment.body -> 'reason') is distinct from 'string'
    or length(app.js_trim(create_credit_adjustment.body ->> 'reason')) not between 1 and 255 then
    invalid_field := 'reason';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  adjustment_id := coalesce((create_credit_adjustment.body ->> 'id')::uuid, gen_random_uuid());
  adjusted_customer_id := (create_credit_adjustment.body ->> 'customerId')::uuid;
  adjustment_amount := (create_credit_adjustment.body ->> 'amount')::numeric::integer;
  adjustment_reason := app.js_trim(create_credit_adjustment.body ->> 'reason');

  select true into has_customer
  from public.customers c
  where c.id = adjusted_customer_id
  for update;

  if has_customer is null then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  owed := (app.get_customer(adjusted_customer_id) ->> 'creditBalance')::bigint;

  if adjustment_amount < 0 and -adjustment_amount::bigint > owed then
    perform app.violation(
      'payment.over_balance',
      'Adjustment is more than the customer owes.',
      jsonb_build_object('customerId', adjusted_customer_id, 'amount', adjustment_amount, 'creditBalance', owed)
    );
  end if;

  insert into public.credit_adjustments (id, customer_id, amount, reason, created_by)
  values (adjustment_id, adjusted_customer_id, adjustment_amount, adjustment_reason, actor.id)
  returning * into adjustment;

  return jsonb_build_object(
    'id', adjustment.id,
    'customerId', adjustment.customer_id,
    'amount', adjustment.amount,
    'reason', adjustment.reason,
    'createdBy', adjustment.created_by,
    'createdAt', app.iso(adjustment.created_at)
  );
end;
$$;

create function api.list_receivables(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_receivables(query)
$$;

create function api.get_customer_ledger(id uuid, query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_customer_ledger(id, query)
$$;

create function api.get_customer_statement(id uuid, query jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_customer_statement(id, query)
$$;

create function api.record_receivable_payment(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.record_receivable_payment(body)
$$;

create function api.create_credit_adjustment(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_credit_adjustment(body)
$$;

revoke all on app.receivable_v from public, anon, authenticated;

revoke execute on function
  app.receivable_entries(uuid, timestamptz),
  app.aging_totals(uuid, timestamptz, date),
  app.to_receivable(app.receivable_v)
from public, anon, authenticated;

revoke execute on function
  app.list_receivables(jsonb),
  app.get_customer_ledger(uuid, jsonb),
  app.get_customer_statement(uuid, jsonb),
  app.record_receivable_payment(jsonb),
  app.create_credit_adjustment(jsonb),
  api.list_receivables(jsonb),
  api.get_customer_ledger(uuid, jsonb),
  api.get_customer_statement(uuid, jsonb),
  api.record_receivable_payment(jsonb),
  api.create_credit_adjustment(jsonb)
from public, anon;

grant execute on function
  app.list_receivables(jsonb),
  app.get_customer_ledger(uuid, jsonb),
  app.get_customer_statement(uuid, jsonb),
  app.record_receivable_payment(jsonb),
  app.create_credit_adjustment(jsonb),
  api.list_receivables(jsonb),
  api.get_customer_ledger(uuid, jsonb),
  api.get_customer_statement(uuid, jsonb),
  api.record_receivable_payment(jsonb),
  api.create_credit_adjustment(jsonb)
to authenticated;
