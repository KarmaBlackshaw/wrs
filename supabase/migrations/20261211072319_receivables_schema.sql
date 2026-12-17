alter type public.cash_source add value if not exists 'owner';

create table public.credit_adjustments (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  customer_id uuid not null references public.customers (id),
  amount integer not null check (amount <> 0),
  reason varchar(255) not null check (length(btrim(reason)) > 0),
  created_by uuid not null references public.employees (id)
);

create index credit_adjustments_updated_at_index on public.credit_adjustments (updated_at);
create index credit_adjustments_customer_id_index on public.credit_adjustments (customer_id);
create index credit_adjustments_created_by_index on public.credit_adjustments (created_by);

create trigger touch_updated_at before update on public.credit_adjustments for each row execute function app.touch_updated_at();

alter table public.credit_adjustments enable row level security;
revoke all on public.credit_adjustments from anon, authenticated;
grant select on public.credit_adjustments to authenticated;
create policy credit_adjustments_select on public.credit_adjustments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

insert into public.attachment_record_types (record_type, record_table, view_roles, edit_roles, owner_column, self_can_edit)
values ('credit_adjustment', 'credit_adjustments', array['owner']::public.role[], array['owner']::public.role[], null, false);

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
    least(i.amount, greatest(0, sum(i.amount) over (partition by i.customer_id order by i.created_at, i.ref_id) - coalesce(p.paid, 0)))
  from (
    select d.customer_id, 'delivery'::text as ref_type, d.id as ref_id, d.created_at, d.amount
    from public.deliveries d
    where d.payment_type = 'credit'
      and d.voided_at is null
      and (credit_fifo.as_of is null or d.created_at <= credit_fifo.as_of)
    union all
    select w.customer_id, 'walk_in_sale'::text, w.id, w.created_at, w.amount
    from public.walk_in_sales w
    where w.payment_type = 'credit'
      and w.voided_at is null
      and w.customer_id is not null
      and (credit_fifo.as_of is null or w.created_at <= credit_fifo.as_of)
    union all
    select a.customer_id, 'adjustment'::text, a.id, a.created_at, a.amount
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

create or replace view app.customer_balances_v
with (security_invoker = true)
as
select
  c.id as customer_id,
  coalesce(d.credit, 0) + coalesce(w.credit, 0) + coalesce(a.net, 0) - coalesce(p.paid, 0) as credit_balance,
  coalesce(e.deposit, 0) as deposit_on_file,
  coalesce(h.held_by_type, '{}'::jsonb) as held_by_type,
  coalesce(h.total, 0) as containers_held,
  d.last_delivered_at,
  app.manila_date(d.last_delivered_at) + c.delivery_interval_days as next_due_on,
  u.oldest_unpaid_on
from public.customers c
left join (
  select
    dl.customer_id,
    sum(case when dl.payment_type = 'credit' then dl.amount else 0 end) as credit,
    max(dl.created_at) as last_delivered_at
  from public.deliveries dl
  where dl.voided_at is null
  group by dl.customer_id
) d on d.customer_id = c.id
left join (
  select ws.customer_id, sum(ws.amount) as credit
  from public.walk_in_sales ws
  where ws.payment_type = 'credit' and ws.voided_at is null and ws.customer_id is not null
  group by ws.customer_id
) w on w.customer_id = c.id
left join (
  select ca.customer_id, sum(ca.amount) as net
  from public.credit_adjustments ca
  group by ca.customer_id
) a on a.customer_id = c.id
left join (
  select pm.customer_id, sum(pm.amount) as paid
  from public.payments pm
  where pm.voided_at is null
  group by pm.customer_id
) p on p.customer_id = c.id
left join (
  select
    de.customer_id,
    sum(case de.kind when 'collected' then de.amount when 'waived' then 0 else -de.amount end) as deposit
  from public.deposit_entries de
  group by de.customer_id
) e on e.customer_id = c.id
left join (
  select t.customer_id, jsonb_object_agg(t.container_type, t.qty) as held_by_type, sum(t.qty)::bigint as total
  from (
    select
      cm.customer_id,
      cm.container_type,
      sum(case when cm.to_location = 'customer' then cm.qty when cm.from_location = 'customer' then -cm.qty else 0 end) as qty
    from public.container_movements cm
    where cm.customer_id is not null
    group by cm.customer_id, cm.container_type
  ) t
  group by t.customer_id
) h on h.customer_id = c.id
left join (
  select f.customer_id, min(app.manila_date(f.created_at)) as oldest_unpaid_on
  from app.credit_fifo(null) f
  where f.unpaid > 0
  group by f.customer_id
) u on u.customer_id = c.id;
