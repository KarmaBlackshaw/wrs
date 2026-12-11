create function app.get_receipt_report(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  matched app.receipt_v[];
  filters jsonb := '[]'::jsonb;
  scope_value text := coalesce(nullif(query ->> 'scope', ''), 'all');
begin
  perform app.require_role('owner');

  select coalesce(array_agg(s order by s.receipt_date, s.created_at, s.id), '{}')
  into matched
  from app.search_receipts(query) s;

  if cardinality(matched) > 200 then
    perform app.raise_error(
      422,
      'receipt.report_too_large',
      'Too many receipts for one report. Narrow the filters.',
      jsonb_build_object('count', cardinality(matched), 'max', 200)
    );
  end if;

  if scope_value = 'personal' then
    filters := filters || to_jsonb('Personal only'::text);
  elsif nullif(query ->> 'businessId', '') is not null then
    filters := filters || to_jsonb('Business: ' || coalesce(
      (select b.name from public.receipt_businesses b where b.id = (query ->> 'businessId')::uuid),
      'Unknown'
    ));
  elsif scope_value = 'business' then
    filters := filters || to_jsonb('All businesses'::text);
  end if;

  if nullif(query ->> 'categoryId', '') is not null then
    filters := filters || to_jsonb('Category: ' || coalesce(
      (select c.name from public.receipt_categories c where c.id = (query ->> 'categoryId')::uuid),
      'Unknown'
    ));
  end if;

  if nullif(query ->> 'tagId', '') is not null then
    filters := filters || to_jsonb('Tag: ' || coalesce(
      (select t.name from public.receipt_tags t where t.id = (query ->> 'tagId')::uuid),
      'Unknown'
    ));
  end if;

  if nullif(query ->> 'from', '') is not null then
    filters := filters || to_jsonb('From ' || (query ->> 'from'));
  end if;

  if nullif(query ->> 'to', '') is not null then
    filters := filters || to_jsonb('Until ' || (query ->> 'to'));
  end if;

  if nullif(app.js_trim(query ->> 'q'), '') is not null then
    filters := filters || to_jsonb('Search: ' || app.js_trim(query ->> 'q'));
  end if;

  return jsonb_build_object(
    'generatedAt', app.iso(app.now()),
    'filters', filters,
    'totals', jsonb_build_object(
      'count', cardinality(matched),
      'total', (select coalesce(sum(m.total), 0) from unnest(matched) m),
      'tax', (select coalesce(sum(m.tax), 0) from unnest(matched) m)
    ),
    'byCategory', coalesce((
      select jsonb_agg(
        jsonb_build_object('label', g.label, 'count', g.count, 'total', g.total)
        order by g.total desc, g.label
      )
      from (
        select coalesce(m.category_label, 'Uncategorized') as label, count(*) as count, sum(m.total) as total
        from unnest(matched) m
        group by 1
      ) g
    ), '[]'::jsonb),
    'byBusiness', coalesce((
      select jsonb_agg(
        jsonb_build_object('label', g.label, 'count', g.count, 'total', g.total)
        order by g.total desc, g.label
      )
      from (
        select coalesce(m.business_name, 'Personal') as label, count(*) as count, sum(m.total) as total
        from unnest(matched) m
        group by 1
      ) g
    ), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(app.to_receipt(m)) from unnest(matched) m), '[]'::jsonb)
  );
end;
$$;

create function api.get_receipt_report(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_receipt_report(query)
$$;

revoke execute on function app.get_receipt_report(jsonb), api.get_receipt_report(jsonb) from public, anon;
grant execute on function app.get_receipt_report(jsonb), api.get_receipt_report(jsonb) to authenticated;
