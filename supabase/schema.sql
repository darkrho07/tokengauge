-- Optional Supabase PostgreSQL schema for TokenGauge.
-- Core calculator and local report preview work without running this migration.

create extension if not exists pgcrypto;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique check (char_length(public_id) >= 8),
  created_at timestamptz not null default now(),
  pricing_version text not null,
  current_monthly_cost numeric(14, 4) not null check (current_monthly_cost >= 0),
  optimized_monthly_cost numeric(14, 4) not null check (optimized_monthly_cost >= 0),
  monthly_savings numeric(14, 4) not null check (monthly_savings >= 0),
  annual_savings numeric(14, 4) not null check (annual_savings >= 0),
  report_data jsonb not null
);

create index if not exists idx_reports_public_id on public.reports (public_id);
create index if not exists idx_reports_created_at on public.reports (created_at desc);

create table if not exists public.workloads (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  provider text not null,
  model text not null,
  task_type text not null,
  request_volume bigint not null check (request_volume >= 0),
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workloads_report_id on public.workloads (report_id);

-- Private lead storage: intentionally separate from public reports.
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.reports(id) on delete set null,
  email text not null,
  company_name text,
  role text,
  spending_band text,
  created_at timestamptz not null default now()
);

create index if not exists idx_leads_created_at on public.leads (created_at desc);

-- Optional mirrored model catalog table.
create table if not exists public.model_catalog (
  id text primary key,
  provider text not null,
  model_name text not null,
  pricing_data jsonb not null,
  quality_tiers jsonb not null,
  sources jsonb not null,
  verified_at date not null
);

-- Enable Row Level Security on every table.
alter table public.reports enable row level security;
alter table public.workloads enable row level security;
alter table public.leads enable row level security;
alter table public.model_catalog enable row level security;

-- Public read access is restricted strictly to non-PII catalog and report tables
-- via server-side API routes. Direct browser access to leads is blocked entirely.
drop policy if exists "Allow service role full access reports" on public.reports;
create policy "Allow service role full access reports"
  on public.reports for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Allow service role full access workloads" on public.workloads;
create policy "Allow service role full access workloads"
  on public.workloads for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Allow service role full access leads" on public.leads;
create policy "Allow service role full access leads"
  on public.leads for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Public read model catalog" on public.model_catalog;
create policy "Public read model catalog"
  on public.model_catalog for select
  using (true);
