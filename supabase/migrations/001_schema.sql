-- SEYPEC QC app: schema (Supabase / Postgres). Run migrations in order 001 -> 005.
-- Source of truth for logic: QMS_QC_Register_v2_8.xlsx

create type app_role as enum ('operator','qa_officer','manager');

create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  role       app_role not null default 'operator',
  created_at timestamptz not null default now()
);

-- ---------- Reference data (Specs, Tanks, Lists sheets) ----------
create table products (
  name                 text primary key,
  density_min_15       numeric(6,1),          -- kg/m3 at 15 C
  density_max_15       numeric(6,1),
  visual_accepted      text,                  -- any option word contained in this text is accepted
  water_accepted       text,
  conductivity_min     numeric(7,1),          -- pS/m, only assessed when BOTH are set
  conductivity_max     numeric(7,1),
  source_note          text
);

create table tanks (
  tank_no        int primary key,
  tank_type      text not null check (tank_type in ('Service tank','Storage')),
  usual_product  text,                        -- free text (includes Sludge)
  barcode        text unique,                 -- value printed on the tank tag / scanned in the app
  active         boolean not null default true
);

create table settings (
  key    text primary key,
  value  text not null,
  note   text
);

create table visual_options (value text primary key, sort int not null default 0);
create table water_options  (value text primary key, sort int not null default 0);

create table equipment (
  equipment_id  text primary key,             -- hydrometer / thermometer / conductivity meter ID (barcode)
  kind          text not null check (kind in ('Hydrometer','Thermometer','Conductivity meter','Other')),
  cal_due       date,
  active        boolean not null default true
);

-- ASTM D1250 / API 11.1 Table 53B grid: one row per observed temperature (15.0-80.0 C, 0.5 steps).
-- rho15[i] is density at 15 C for observed density (699 + i) kg/m3, i = 1..311 (700..1010).
create table density_grid (
  temp_c  numeric(4,1) primary key,
  rho15   numeric(5,1)[] not null check (array_length(rho15,1) = 311)
);

-- ---------- QC register ----------
create table qc_samples (
  id                   uuid primary key default gen_random_uuid(),
  sample_date          date not null default current_date,
  sample_time          time,
  tank_no              int not null references tanks(tank_no),
  tank_type            text,                               -- auto
  ambient_temp_c       numeric(5,2),
  product              text not null references products(name),
  visual               text references visual_options(value),
  product_temp_c       numeric(5,2),
  density_g_cm3        numeric(6,4),                       -- as read from hydrometer
  density_kg_m3        numeric(7,1),                       -- auto = round(g/cm3 * 1000, 1)
  density_15           numeric(6,1),                       -- auto, Table 53B, null = not in table
  water_content        text references water_options(value),
  water_removed_l      numeric(8,1),
  conductivity_ps_m    numeric(7,1),
  conductivity_temp_c  numeric(5,2),
  batch_sample_id      text,                               -- scanned barcode
  sampled_by           uuid references profiles(id) default auth.uid(),
  checked_by           uuid references profiles(id),
  hydrometer_id        text references equipment(equipment_id),
  thermometer_id       text references equipment(equipment_id),
  density_test_method  text,
  comments             text,
  result               text,                               -- auto: Pass / Review sample / Incomplete
  review_reason        text,                               -- auto
  retest_required      boolean not null default false,     -- auto
  next_qc              date,                               -- auto
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index on qc_samples (tank_no, sample_date desc);
create index on qc_samples (result);
create unique index on qc_samples (batch_sample_id) where batch_sample_id is not null;

-- ---------- Non-conformance (CAPA) ----------
create sequence ncr_seq;
create table nonconformances (
  id                 uuid primary key default gen_random_uuid(),
  ncr_no             text unique not null default ('NCR-' || to_char(now(),'YYYY') || '-' || lpad(nextval('ncr_seq')::text,4,'0')),
  source             text not null check (source in ('QC sample','Maintenance','Inspection / audit','Other')),
  qc_sample_id       uuid references qc_samples(id) on delete set null,
  maintenance_id     uuid,
  tank_no            int references tanks(tank_no),
  product            text references products(name),
  description        text not null,
  severity           text not null default 'Minor' check (severity in ('Minor','Major','Critical')),
  immediate_action   text,
  corrective_action  text,
  owner              text,
  due_date           date,
  status             text not null default 'Open' check (status in ('Open','Action in progress','Awaiting verification','Closed')),
  raised_by          uuid references profiles(id) default auth.uid(),
  raised_at          timestamptz not null default now(),
  verified_by        uuid references profiles(id),
  closed_at          timestamptz,
  constraint ncr_close_needs_action check (status <> 'Closed' or (corrective_action is not null and owner is not null))
);
create index on nonconformances (status, due_date);

-- ---------- Maintenance reporting ----------
create sequence mnt_seq;
create table maintenance_reports (
  id            uuid primary key default gen_random_uuid(),
  report_no     text unique not null default ('MNT-' || to_char(now(),'YYYY') || '-' || lpad(nextval('mnt_seq')::text,4,'0')),
  tank_no       int references tanks(tank_no),
  asset         text not null,
  category      text not null check (category in ('Pump','Valve','Gauge / instrument','Hose / coupling','Tank structure','Electrical','Lab equipment','Other')),
  priority      text not null default 'Medium' check (priority in ('Low','Medium','High','Critical')),
  description   text not null,
  photo_path    text,                                         -- Supabase Storage path in bucket 'photos'
  status        text not null default 'Open' check (status in ('Open','In progress','Awaiting parts','Closed')),
  reported_by   uuid references profiles(id) default auth.uid(),
  assigned_to   text,
  reported_at   timestamptz not null default now(),
  closed_at     timestamptz,
  closure_note  text,
  constraint mnt_close_needs_note check (status <> 'Closed' or closure_note is not null)
);
create index on maintenance_reports (status, priority);

alter table nonconformances
  add constraint nonconformances_maintenance_fk foreign key (maintenance_id) references maintenance_reports(id) on delete set null;
