insert into public.customers (
  id, first_name, last_name, address, phone, rider_id, credit_enabled, credit_limit, deposit_waived, created_at, updated_at
)
select c.id, c.first_name, c.last_name, c.address, c.phone, c.rider_id, c.credit_enabled, c.credit_limit, c.deposit_waived, m.at, m.at
from (
  values
    (seed.id(3, 1), 'Aling Rosa', 'Hernandez', '12 Sampaguita St., Brgy. San Isidro, Taytay, Rizal', '09170000001', seed.id(1, 3), false, null::int, false),
    (seed.id(3, 2), 'Mang Tomas', 'Villaruel', '45 Mabini St., Brgy. Poblacion, Cainta, Rizal', '09170000002', seed.id(1, 4), true, 200000, false),
    (seed.id(3, 3), 'Nenita', 'Ocampo', '78 Ilang-Ilang St., Brgy. Dolores, Taytay, Rizal', '09170000003', seed.id(1, 7), false, null, true),
    (seed.id(3, 4), 'Renato', 'Gonzales', '23 Kalachuchi St., Brgy. Muzon, San Mateo, Rizal', '09170000004', seed.id(1, 1), true, 150000, false),
    (seed.id(3, 5), 'Estrella', 'Manalo', '9 Rizal Ave., Brgy. San Juan, Taytay, Rizal', '09170000005', seed.id(1, 3), false, null, false),
    (seed.id(3, 6), 'Bienvenido', 'Torres', '56 Bonifacio St., Brgy. Santa Ana, Taytay, Rizal', '09170000006', seed.id(1, 4), true, 100000, false),
    (seed.id(3, 7), 'Corazon', 'Ferrer', '3 Molave St., Brgy. Dolores, Taytay, Rizal', '09170000007', seed.id(1, 7), false, null, false),
    (seed.id(3, 8), 'Danilo', 'Aquino', '88 Narra St., Brgy. Muzon, San Mateo, Rizal', '09170000008', seed.id(1, 1), true, 250000, true),
    (seed.id(3, 9), 'Perlita', 'Magsino', '14 Acacia St., Brgy. Poblacion, Cainta, Rizal', '09170000009', seed.id(1, 3), false, null, false),
    (seed.id(3, 10), 'Armando', 'Salvador', '31 Yakal St., Brgy. San Isidro, Taytay, Rizal', '09170000010', seed.id(1, 4), true, 120000, false),
    (seed.id(3, 11), 'Josefina', 'Ramos', '67 Katmon St., Brgy. Santa Ana, Taytay, Rizal', '09170000011', seed.id(1, 7), false, null, false),
    (seed.id(3, 12), 'Eduardo', 'Mercado', '5 Waling-Waling St., Brgy. Dolores, Taytay, Rizal', '09170000012', null::uuid, true, 100000, false),
    (seed.id(3, 13), 'Marilou', 'Espino', '21 Camia St., Brgy. Muzon, San Mateo, Rizal', '09170000013', null, false, null, true),
    (seed.id(3, 14), 'Rogelio', 'Pascual', '40 Anahaw St., Brgy. San Juan, Taytay, Rizal', '09170000014', null, true, 200000, false),
    (seed.id(3, 15), 'Teresita', 'Navarro', '17 Adelfa St., Brgy. Poblacion, Cainta, Rizal', '09170000015', null, false, null, false)
) as c (id, first_name, last_name, address, phone, rider_id, credit_enabled, credit_limit, deposit_waived)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

insert into public.customer_ownerships (id, customer_id, rider_id, event, by_employee_id, created_at, updated_at)
select seed.id(14, n), c.id, c.rider_id, 'created'::public.customer_ownership_event, seed.id(1, 1), c.created_at, c.created_at
from generate_series(1, 15) as n
join public.customers as c on c.id = seed.id(3, n)
on conflict (id) do nothing;
