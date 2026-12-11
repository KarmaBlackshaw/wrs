create table public.receipt_businesses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(100) not null check (char_length(name) >= 1)
);

create unique index receipt_businesses_name_unique on public.receipt_businesses (lower(name));

create table public.receipt_categories (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  parent_id uuid references public.receipt_categories (id) on delete cascade,
  name varchar(100) not null check (char_length(name) >= 1)
);

create unique index receipt_categories_name_unique
  on public.receipt_categories (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index receipt_categories_parent_id_index on public.receipt_categories (parent_id);

create table public.receipt_tags (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(50) not null check (char_length(name) >= 1)
);

create unique index receipt_tags_name_unique on public.receipt_tags (lower(name));

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  file_id uuid not null unique references public.files (id),
  business_id uuid references public.receipt_businesses (id),
  category_id uuid references public.receipt_categories (id) on delete set null,
  merchant varchar(255) not null check (char_length(merchant) >= 1),
  receipt_date date not null,
  total integer not null check (total > 0),
  tax integer not null default 0 check (tax >= 0 and tax <= total),
  note varchar(1000),
  created_by uuid not null references public.employees (id)
);

create index receipts_business_id_index on public.receipts (business_id);
create index receipts_category_id_index on public.receipts (category_id);
create index receipts_created_by_index on public.receipts (created_by);
create index receipts_receipt_date_index on public.receipts (receipt_date desc, created_at desc, id desc);

create table public.receipt_tag_links (
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  tag_id uuid not null references public.receipt_tags (id) on delete cascade,
  primary key (receipt_id, tag_id)
);

create index receipt_tag_links_tag_id_index on public.receipt_tag_links (tag_id);

create trigger touch_updated_at before update on public.receipt_businesses for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.receipt_categories for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.receipt_tags for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.receipts for each row execute function app.touch_updated_at();

alter table public.receipt_businesses enable row level security;
alter table public.receipt_categories enable row level security;
alter table public.receipt_tags enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_tag_links enable row level security;

revoke all on public.receipt_businesses, public.receipt_categories, public.receipt_tags, public.receipts, public.receipt_tag_links
from anon, authenticated;

grant select on public.receipt_businesses, public.receipt_categories, public.receipt_tags, public.receipts, public.receipt_tag_links
to authenticated;

create policy receipt_businesses_select on public.receipt_businesses for select to authenticated using ((select app.has_role('owner')));
create policy receipt_categories_select on public.receipt_categories for select to authenticated using ((select app.has_role('owner')));
create policy receipt_tags_select on public.receipt_tags for select to authenticated using ((select app.has_role('owner')));
create policy receipts_select on public.receipts for select to authenticated using ((select app.has_role('owner')));
create policy receipt_tag_links_select on public.receipt_tag_links for select to authenticated using ((select app.has_role('owner')));
