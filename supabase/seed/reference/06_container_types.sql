insert into public.container_types (code, deliverable, deposit_amount)
values
  ('round', true, 20000),
  ('slim', false, 15000)
on conflict (code) do nothing;
