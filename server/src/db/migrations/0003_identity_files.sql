create table public.employee_credentials (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz(3) not null default now()
);

create trigger touch_updated_at before update on public.employee_credentials
for each row execute function app.touch_updated_at();

create table public.sessions (
  token_hash bytea primary key,
  employee_id uuid not null references public.employees (id) on delete cascade,
  created_at timestamptz(3) not null,
  last_used_at timestamptz(3) not null,
  constraint sessions_token_hash_check check (octet_length(token_hash) = 32)
);

create index sessions_employee_id_index on public.sessions (employee_id);

create table public.file_objects (
  id uuid primary key,
  created_at timestamptz(3) not null,
  uploaded_by uuid references public.employees (id),
  mime text not null,
  size integer not null,
  constraint file_objects_size_check check (size >= 0)
);

create index file_objects_uploaded_by_index on public.file_objects (uploaded_by);
