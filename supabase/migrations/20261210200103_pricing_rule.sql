create view app.price_tier_now_v
with (security_invoker = true)
as
select distinct on (t.product_id, t.customer_type, t.min_qty) t.*
from public.price_tiers t
where t.effective_from <= date_trunc('milliseconds', app.now())
order by t.product_id, t.customer_type, t.min_qty, t.effective_from desc;

create view app.customer_price_now_v
with (security_invoker = true)
as
select distinct on (cp.customer_id, cp.product_id) cp.*
from public.customer_prices cp
where cp.effective_from <= date_trunc('milliseconds', app.now())
order by cp.customer_id, cp.product_id, cp.effective_from desc;

create function app.price_for(product_id uuid, customer_id uuid, qty integer, at timestamptz)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  at_ms timestamptz := date_trunc('milliseconds', price_for.at);
  special_amount integer;
  buyer_type public.price_audience;
  base_amount integer;
  tier_amount integer;
begin
  if price_for.customer_id is not null then
    select cp.amount into special_amount
    from public.customer_prices cp
    where cp.customer_id = price_for.customer_id and cp.product_id = price_for.product_id and cp.effective_from <= at_ms
    order by cp.effective_from desc
    limit 1;

    if special_amount is not null then
      return special_amount;
    end if;

    select c.customer_type into buyer_type
    from public.customers c
    where c.id = price_for.customer_id;
  end if;

  base_amount := app.price_at(price_for.product_id, at_ms);

  if base_amount is null then
    return null;
  end if;

  select min(t.amount) into tier_amount
  from (
    select distinct on (pt.customer_type, pt.min_qty) pt.amount
    from public.price_tiers pt
    where pt.product_id = price_for.product_id
      and pt.effective_from <= at_ms
      and pt.min_qty <= price_for.qty
      and (pt.customer_type is null or pt.customer_type = buyer_type)
    order by pt.customer_type, pt.min_qty, pt.effective_from desc
  ) t;

  return least(base_amount, tier_amount);
end;
$$;

create function app.price_tier_json(tier_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', t.id,
    'product_id', t.product_id,
    'customer_type', t.customer_type,
    'min_qty', t.min_qty,
    'amount', t.amount,
    'effective_from', app.iso(t.effective_from)
  ))
  from public.price_tiers t
  where t.id = price_tier_json.tier_id
$$;

create function app.pricing_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tiers', coalesce(
      (
        select jsonb_agg(app.price_tier_json(t.id) order by t.product_id, t.customer_type nulls first, t.min_qty)
        from app.price_tier_now_v t
        where t.amount is not null
      ),
      '[]'::jsonb
    ),
    'customerPrices', coalesce(
      (
        select jsonb_agg(
          app.camel_keys(jsonb_build_object('customer_id', cp.customer_id, 'product_id', cp.product_id, 'amount', cp.amount, 'effective_from', app.iso(cp.effective_from)))
          order by cp.customer_id, cp.product_id
        )
        from app.customer_price_now_v cp
        where cp.amount is not null
      ),
      '[]'::jsonb
    ),
    'customerTypes', coalesce(
      (select jsonb_object_agg(c.id, c.customer_type) from public.customers c where c.customer_type <> 'retail'),
      '{}'::jsonb
    )
  )
$$;

create or replace function app.product_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'kind', p.kind,
    'container_type', p.container_type,
    'parent_id', p.parent_id,
    'variation_label', p.variation_label,
    'active', p.active,
    'current_price', app.price_at(p.id, app.now()),
    'upcoming_prices', coalesce(
      (
        select jsonb_agg(jsonb_build_object('amount', pr.amount, 'effectiveFrom', app.iso(pr.effective_from)) order by pr.effective_from)
        from public.prices pr
        where pr.product_id = p.id and pr.effective_from > date_trunc('milliseconds', app.now())
      ),
      '[]'::jsonb
    ),
    'created_at', app.iso(p.created_at),
    'updated_at', app.iso(p.updated_at)
  ))
  from public.products p
  where p.id = product_json.id
$$;

create or replace function app.list_products(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  include_inactive_text text := nullif(query ->> 'includeInactive', '');
  should_include_inactive boolean;
begin
  if include_inactive_text is not null and not include_inactive_text = any (array['yes', 'no']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'includeInactive'));
  end if;

  should_include_inactive := include_inactive_text = 'yes';

  if should_include_inactive and actor.active_role <> 'owner' then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return (
    select coalesce(
      jsonb_agg(
        app.product_json(p.id)
        order by coalesce(root.created_at, p.created_at), coalesce(p.parent_id, p.id), p.parent_id is not null, p.created_at, p.id
      ),
      '[]'::jsonb
    )
    from public.products p
    left join public.products root on root.id = p.parent_id
    where should_include_inactive or p.active
  );
end;
$$;

revoke all on app.price_tier_now_v, app.customer_price_now_v from public, anon, authenticated;
revoke execute on function app.price_for(uuid, uuid, integer, timestamptz) from public, anon, authenticated;
revoke execute on function app.price_tier_json(uuid) from public, anon, authenticated;
revoke execute on function app.pricing_snapshot() from public, anon, authenticated;
