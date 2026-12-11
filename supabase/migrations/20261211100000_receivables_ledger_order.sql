set local lock_timeout = '5s';

alter table public.credit_adjustments add column seq bigint generated always as identity;

create or replace function app.credit_fifo(as_of timestamptz default null)
returns table (customer_id uuid, ref_type text, ref_id uuid, created_at timestamptz, amount integer, unpaid bigint)
language sql
stable
set search_path = ''
as $$
  select
    i.customer_id,
    i.ref_type,
    i.ref_id,
    i.created_at,
    i.amount,
    least(i.amount, greatest(0, sum(i.amount) over (partition by i.customer_id order by i.created_at, i.kind_rank, i.seq, i.ref_id) - coalesce(p.paid, 0)))
  from (
    select d.customer_id, 'delivery'::text as ref_type, d.id as ref_id, d.created_at, d.amount, 0 as kind_rank, null::bigint as seq
    from public.deliveries d
    where d.payment_type = 'credit'
      and d.voided_at is null
      and (credit_fifo.as_of is null or d.created_at <= credit_fifo.as_of)
    union all
    select w.customer_id, 'walk_in_sale'::text, w.id, w.created_at, w.amount, 0, null
    from public.walk_in_sales w
    where w.payment_type = 'credit'
      and w.voided_at is null
      and w.customer_id is not null
      and (credit_fifo.as_of is null or w.created_at <= credit_fifo.as_of)
    union all
    select a.customer_id, 'adjustment'::text, a.id, a.created_at, a.amount, 1, a.seq
    from public.credit_adjustments a
    where a.amount > 0
      and (credit_fifo.as_of is null or a.created_at <= credit_fifo.as_of)
  ) i
  left join (
    select r.customer_id, sum(r.amount) as paid
    from (
      select pm.customer_id, pm.amount
      from public.payments pm
      where pm.voided_at is null
        and (credit_fifo.as_of is null or pm.created_at <= credit_fifo.as_of)
      union all
      select a.customer_id, -a.amount
      from public.credit_adjustments a
      where a.amount < 0
        and (credit_fifo.as_of is null or a.created_at <= credit_fifo.as_of)
    ) r
    group by r.customer_id
  ) p on p.customer_id = i.customer_id
$$;

drop function app.receivable_entries(uuid, timestamptz);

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
  balance bigint,
  entry_order bigint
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
      0 as credit,
      0 as kind_rank,
      null::bigint as seq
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
      0,
      0,
      null
    from public.walk_in_sales w
    where w.customer_id = receivable_entries.for_customer
      and w.payment_type = 'credit'
      and w.voided_at is null
      and (receivable_entries.as_of is null or w.created_at <= receivable_entries.as_of)
    union all
    select
      'adjustment'::text,
      a.id,
      'adjustment'::text,
      a.created_at,
      'Adjustment: ' || a.reason,
      greatest(a.amount, 0),
      greatest(-a.amount, 0),
      1,
      a.seq
    from public.credit_adjustments a
    where a.customer_id = receivable_entries.for_customer
      and (receivable_entries.as_of is null or a.created_at <= receivable_entries.as_of)
    union all
    select
      'payment'::text,
      pm.id,
      'payment'::text,
      pm.created_at,
      case pm.method when 'cash' then 'Payment (cash)' else 'Payment (e-wallet)' end,
      0,
      pm.amount,
      2,
      null
    from public.payments pm
    where pm.customer_id = receivable_entries.for_customer
      and pm.voided_at is null
      and (receivable_entries.as_of is null or pm.created_at <= receivable_entries.as_of)
  ),
  ordered as (
    select l.*, row_number() over (order by l.occurred_at, l.kind_rank, l.seq, l.ref_id) as entry_order
    from lines l
  )
  select
    o.ref_type,
    o.ref_id,
    o.kind,
    o.occurred_at,
    o.description,
    o.charge,
    o.credit,
    case when o.charge > 0 then f.unpaid end,
    sum(o.charge - o.credit) over (order by o.entry_order),
    o.entry_order
  from ordered o
  left join app.credit_fifo(receivable_entries.as_of) f
    on f.ref_id = o.ref_id and f.customer_id = receivable_entries.for_customer
$$;

revoke execute on function app.receivable_entries(uuid, timestamptz) from public, anon, authenticated;

create or replace function app.get_customer_ledger(id uuid, query jsonb default '{}')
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
        order by paged.entry_order desc
      )
      from (
        select e.*
        from entries e
        order by e.entry_order desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size) || jsonb_build_object('summary', summary);
end;
$$;

create or replace function app.get_customer_statement(id uuid, query jsonb)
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
        order by e.entry_order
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
