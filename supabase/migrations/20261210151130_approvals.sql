create function app.list_approvals(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  status_text text := nullif(query ->> 'status', '');
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if status_text is not null and not status_text = any (array['pending', 'handled']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'status'));
  end if;

  with feed as (
    select 'void'::text as kind, v.id, v.created_at, case when v.status = 'pending' then 'pending' else 'handled' end as status
    from public.voids v
    where v.status = 'pending' or v.decided_at > v.created_at
    union all
    select 'loan', l.id, l.created_at, case when l.status = 'requested' then 'pending' else 'handled' end
    from public.loans l
    union all
    select 'waiver', a.id, a.created_at, case when a.status = 'pending' then 'pending' else 'handled' end
    from public.approval_requests a
    where a.kind = 'waiver'
    union all
    select 'customer', c.id, c.created_at, 'pending'
    from public.customers c
    where c.status = 'pending'
    union all
    select 'sync_conflict', s.id, s.created_at, case when s.status = 'pending' then 'pending' else 'handled' end
    from public.sync_conflicts s
  ),
  filtered as (
    select f.kind, f.id, f.created_at
    from feed f
    where status_text is null or f.status = status_text
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        jsonb_build_object(
          'kind', p.kind,
          'id', p.id,
          'createdAt', app.iso(p.created_at),
          'requestedByName', h.requested_by_name,
          'status', case when d.decision is null then 'pending' else 'handled' end,
          'decision', d.decision,
          'decidedByName', h.decided_by_name,
          'decidedAt', app.iso(h.decided_at),
          'decisionReason', h.decision_reason,
          'item', h.item
        )
        order by p.created_at desc, p.id desc
      )
      from (
        select f.kind, f.id, f.created_at
        from filtered f
        order by f.created_at desc, f.id desc
        offset bounds.skip
        limit bounds.page_size
      ) p
      cross join lateral (
        select
          app.with_void_refunds(jsonb_build_array(app.to_void(v))) -> 0 as item,
          v.requested_by_name,
          v.approved_by_name as decided_by_name,
          v.decided_at,
          v.decision_reason::text as decision_reason,
          v.status::text as item_status
        from app.void_query v
        where p.kind = 'void' and v.id = p.id
        union all
        select
          app.with_installments(jsonb_build_array(app.to_loan(l))) -> 0,
          l.employee_name,
          l.approved_by_name,
          l.decided_at,
          l.decision_reason::text,
          l.status::text
        from app.loan_query l
        where p.kind = 'loan' and l.id = p.id
        union all
        select
          app.to_waiver_request(w),
          w.requested_by_name,
          w.decided_by_name,
          w.decided_at,
          w.decision_reason::text,
          w.status::text
        from app.waiver_request_query w
        where p.kind = 'waiver' and w.id = p.id
        union all
        select
          app.to_customer(c),
          coalesce((
            select app.full_name(e.first_name, e.last_name)
            from public.customer_ownerships o
            join public.employees e on e.id = o.by_employee_id
            where o.customer_id = c.id and o.event = 'created'
            order by o.created_at, o.id
            limit 1
          ), ''),
          null::text,
          null::timestamptz,
          null::text,
          'pending'
        from app.customer_v c
        where p.kind = 'customer' and c.id = p.id
        union all
        select
          app.to_sync_conflict(s),
          s.rider_name,
          s.decided_by_name,
          s.decided_at,
          s.decision_reason::text,
          s.status::text
        from app.sync_conflict_v s
        where p.kind = 'sync_conflict' and s.conflict_id = p.id
      ) h
      cross join lateral (
        select case h.item_status
          when 'approved' then 'approved'
          when 'released' then 'approved'
          when 'paid' then 'approved'
          when 'rejected' then 'rejected'
          when 'accepted' then 'accepted'
          when 'voided' then 'voided'
        end as decision
      ) d
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function api.list_approvals(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_approvals(query)
$$;

revoke execute on function
  app.list_approvals(jsonb),
  api.list_approvals(jsonb)
from public, anon;

grant execute on function
  app.list_approvals(jsonb),
  api.list_approvals(jsonb)
to authenticated;
