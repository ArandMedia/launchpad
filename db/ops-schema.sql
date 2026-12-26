-- ArandMedia shared ops database (Neon project "arandmedia-ops").
-- Separate from LaunchPAD's Prisma database on purpose: LaunchPAD preview
-- builds run `prisma migrate deploy` against the live database, so nothing
-- here is a Prisma migration. Apply by hand (or with the Neon console).
-- Every row carries the brand it belongs to.

create table if not exists brands (
  id text primary key,
  name text not null,
  voice text not null default '',
  rules jsonb not null default '[]'::jsonb,
  channels text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Every hand-off between departments goes through the orchestrator as a work order.
create table if not exists work_orders (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  week text not null,
  from_dept text not null,
  to_dept text not null,
  kind text not null,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'blocked')),
  parent_id uuid references work_orders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_orders_brand_week on work_orders (brand_id, week);

-- Each piece of content from idea to posted.
create table if not exists content_items (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  week text not null,
  work_order_id uuid references work_orders(id),
  format text not null check (format in ('short_video', 'long_video', 'carousel', 'post', 'email')),
  platforms text[] not null default '{}',
  stage text not null default 'idea' check (stage in ('idea', 'brief', 'draft', 'ready', 'approved', 'changes', 'rejected', 'scheduled', 'posted')),
  title text not null,
  hook text not null default '',
  script text not null default '',
  shot_list jsonb not null default '[]'::jsonb,
  caption text not null default '',
  hashtags text[] not null default '{}',
  slot text not null default '',
  notes text not null default '',
  content_hash text not null default '',
  created_by text not null default 'orchestrator',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_items_brand_week on content_items (brand_id, week);

-- Andrew's yes or no on each item, tied to the exact version he saw.
create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id),
  decision text not null check (decision in ('approved', 'changes', 'rejected')),
  note text not null,
  content_hash text not null,
  decided_by text not null default 'owner' check (decided_by = 'owner'),
  decided_at timestamptz not null default now()
);

-- Each live post and its numbers.
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  content_item_id uuid references content_items(id),
  platform text not null,
  format text not null,
  url text not null default '',
  posted_at timestamptz,
  views integer not null default 0,
  likes integer not null default 0,
  comments integer not null default 0,
  shares integer not null default 0,
  saves integer not null default 0,
  clicks integer not null default 0,
  followers_gained integer not null default 0,
  measured_at timestamptz not null default now()
);
create index if not exists posts_brand on posts (brand_id, posted_at);

create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  source text not null,
  interest text not null default '',
  stage text not null default 'new' check (stage in ('new', 'contacted', 'booked', 'won', 'lost')),
  created_at timestamptz not null default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  source text not null,
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null default 'usd',
  external_id text not null default '',
  occurred_at timestamptz not null default now()
);

create table if not exists scorecard_weekly (
  brand_id text not null references brands(id),
  week text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (brand_id, week)
);
