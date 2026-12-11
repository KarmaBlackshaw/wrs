create or replace function seed.hook_waiver_requests_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  approved_customer_id uuid;
  pending_customer_id uuid;
  request jsonb;
begin
  select c.id into approved_customer_id
  from public.customers c
  where c.rider_id = seed.scoped_id(1, 3) and not c.deposit_waived
  order by c.id
  limit 1;

  select c.id into pending_customer_id
  from public.customers c
  where c.rider_id = seed.scoped_id(1, 4) and not c.deposit_waived
  order by c.id
  limit 1;

  if approved_customer_id is null or pending_customer_id is null then
    raise exception 'Waiver seeds need an unwaived customer for rider1 and rider2';
  end if;

  perform seed.act(seed.scoped_id(1, 3), 'rider', seed.at(p_dates[greatest(1, cardinality(p_dates) - 15)], '11:00'));
  request := app.request_waiver(seed.next_id(seed.id_group('approvalRequest')), approved_customer_id);

  perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_dates[greatest(1, cardinality(p_dates) - 14)], '09:00'));
  perform app.approve_waiver_request((request ->> 'id')::uuid);

  perform seed.act(seed.scoped_id(1, 4), 'rider', seed.at(p_dates[cardinality(p_dates)], '09:15'));
  perform app.request_waiver(seed.next_id(seed.id_group('approvalRequest')), pending_customer_id);

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_dates[cardinality(p_dates)], '08:45'));
  perform app.create_customer(jsonb_build_object(
    'firstName', 'Estrella',
    'lastName', 'Manalo',
    'phone', seed.scoped_phone('09171234567'),
    'address', '22 Sampaguita St., Brgy. San Juan, Taytay, Rizal',
    'allowDuplicateName', true
  ));
end;
$$;

revoke all on function seed.hook_waiver_requests_after(date[], date) from public, anon, authenticated;

select seed.register_hook(13, 'waiver_requests', null, 'seed.hook_waiver_requests_after(date[], date)');
