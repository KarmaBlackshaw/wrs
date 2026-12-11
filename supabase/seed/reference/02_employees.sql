do $$
declare
  e record;
begin
  for e in
    select v.id, v.username, v.first_name, v.last_name, v.phone, v.hire_date::date as hire_date, v.role_id::uuid as role_id
    from (
      values
        (seed.id(1, 1), 'owner', 'Demo', 'Owner', '09171234567', '2025-06-01', '00000000-0000-4000-a000-000000000001'),
        (seed.id(1, 2), 'cashier', 'Ligaya', 'Santos', '09182345678', '2025-06-01', '00000000-0000-4000-a000-000000000002'),
        (seed.id(1, 3), 'rider1', 'Mario', 'Cruz', '09193456789', '2025-06-01', '00000000-0000-4000-a000-000000000003'),
        (seed.id(1, 4), 'rider2', 'Ramil', 'Bautista', '09204567890', '2025-08-15', '00000000-0000-4000-a000-000000000003'),
        (seed.id(1, 5), 'washer', 'Boyet', 'Reyes', '09215678901', '2025-09-01', '00000000-0000-4000-a000-000000000004'),
        (seed.id(1, 6), 'helper', 'Fernando', 'Dela Cruz', '09226789012', '2025-11-03', '00000000-0000-4000-a000-000000000005'),
        (seed.id(1, 7), 'multi', 'Corazon', 'Villanueva', '09237890123', '2026-06-15', '00000000-0000-4000-a000-000000000002')
    ) as v (id, username, first_name, last_name, phone, hire_date, role_id)
    order by v.id
  loop
    if not exists (select 1 from auth.users as u where u.id = e.id) then
      perform app.auth_user_create(e.id, e.username, 'wrs12345');
    end if;

    insert into public.employees (id, username, first_name, last_name, phone, hire_date, role_id)
    values (e.id, e.username, e.first_name, e.last_name, e.phone, e.hire_date, e.role_id)
    on conflict (id) do nothing;
  end loop;
end;
$$;
