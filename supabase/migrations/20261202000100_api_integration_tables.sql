-- SHOPYHAT API Integration System — Migration 1/4: tables, constraints, RLS.
-- ADDITIVE ONLY: creates new sh_int_* / integration tables. No existing table is altered.
-- All writes happen through the shopyhat-integrations Edge Function (service role).
-- Browser sessions get read-only access governed by sh_private.staff_role().

create table if not exists public.sh_integrations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('courier','ecommerce','custom')),
  provider text not null check (provider ~ '^[a-z0-9_]{2,40}$'),
  display_name text not null check (length(btrim(display_name)) between 2 and 100),
  environment text not null default 'production' check (environment in ('sandbox','production')),
  base_url text check (base_url is null or (base_url ~ '^https://' and length(base_url) <= 300)),
  auth_type text not null default 'none' check (auth_type in ('none','api_key','bearer','basic','custom_header','oauth2_client_credentials','provider')),
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config)='object' and octet_length(config::text) <= 16000),
  status text not null default 'inactive' check (status in ('inactive','active','error','revoked')),
  direction text not null default 'outbound' check (direction in ('outbound','inbound','both')),
  is_default boolean not null default false,
  priority integer not null default 100,
  timeout_ms integer not null default 15000 check (timeout_ms between 1000 and 60000),
  retry_max integer not null default 3 check (retry_max between 0 and 10),
  retry_backoff_s integer not null default 60 check (retry_backoff_s between 5 and 86400),
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_status integer,
  last_error text,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sh_integrations_name_uq on public.sh_integrations (lower(display_name));
create unique index if not exists sh_integrations_default_uq on public.sh_integrations (kind) where is_default;
create index if not exists sh_integrations_kind_status_ix on public.sh_integrations (kind, status);

-- Credential VERSIONS. Secret values live only in Supabase Vault; this table holds metadata (never secrets).
create table if not exists public.sh_integration_credentials (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  version integer not null check (version >= 1),
  vault_secret_id uuid not null,
  fields text[] not null default '{}',
  status text not null default 'active' check (status in ('active','rotated','revoked')),
  expires_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (integration_id, version)
);
create unique index if not exists sh_integration_credentials_active_uq on public.sh_integration_credentials (integration_id) where status = 'active';

create table if not exists public.sh_integration_endpoints (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9_.-]{2,60}$'),
  operation text not null default 'custom' check (operation in ('test','create_order','track','cancel','list_orders','get_order','update_status','custom')),
  method text not null default 'GET' check (method in ('GET','POST','PUT','PATCH','DELETE')),
  path text not null check (length(path) between 1 and 300),
  headers jsonb not null default '{}'::jsonb check (jsonb_typeof(headers)='object'),
  query jsonb not null default '{}'::jsonb check (jsonb_typeof(query)='object'),
  body_format text not null default 'json' check (body_format in ('json','xml','graphql','form','none')),
  body_template text check (body_template is null or length(body_template) <= 20000),
  response_mapping jsonb not null default '{}'::jsonb check (jsonb_typeof(response_mapping)='object'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (integration_id, name)
);

create table if not exists public.sh_integration_field_mappings (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound')),
  entity text not null check (entity in ('order','customer','item','shipment')),
  target_field text not null check (length(target_field) between 1 and 80),
  source_path text not null check (length(source_path) between 1 and 200),
  transform text not null default 'none' check (transform in ('none','trim','upper','lower','phone_bd','number','string','date_iso','join_lines')),
  default_value text,
  required boolean not null default false,
  created_at timestamptz not null default now(),
  unique (integration_id, direction, entity, target_field)
);

create table if not exists public.sh_integration_status_mappings (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  scope text not null check (scope in ('order','shipment')),
  external_status text not null check (length(btrim(external_status)) between 1 and 120),
  internal_status text not null,
  created_at timestamptz not null default now(),
  check (
    (scope = 'order' and internal_status in ('Pending','Confirmed','Processing','Ready to Ship','Shipped','Delivered','Cancelled','Return Requested','Returned'))
    or
    (scope = 'shipment' and internal_status in ('booked','pickup_pending','picked_up','in_transit','out_for_delivery','delivered','partial_delivered','delivery_failed','hold','return_initiated','returned','cancelled','unknown'))
  )
);
create unique index if not exists sh_integration_status_map_uq on public.sh_integration_status_mappings (integration_id, scope, lower(btrim(external_status)));

create table if not exists public.sh_integration_sku_mappings (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  external_sku text not null check (length(btrim(external_sku)) between 1 and 120),
  variant_id uuid not null references public.sh_variants(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists sh_integration_sku_map_uq on public.sh_integration_sku_mappings (integration_id, lower(btrim(external_sku)));

create table if not exists public.sh_webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid references public.sh_integrations(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound')),
  name text not null check (length(btrim(name)) between 2 and 100),
  api_version text not null default 'v1' check (api_version ~ '^v[0-9]{1,2}$'),
  public_token text unique check (public_token is null or public_token ~ '^[0-9a-f]{32,64}$'),
  target_url text check (target_url is null or (target_url ~ '^https://' and length(target_url) <= 400)),
  secret_vault_id uuid,
  events text[] not null default '{}',
  active boolean not null default true,
  last_event_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((direction = 'inbound' and public_token is not null) or (direction = 'outbound' and target_url is not null))
);
create index if not exists sh_webhook_endpoints_integration_ix on public.sh_webhook_endpoints (integration_id);

create table if not exists public.sh_webhook_events (
  id bigint generated always as identity primary key,
  endpoint_id uuid references public.sh_webhook_endpoints(id) on delete set null,
  integration_id uuid references public.sh_integrations(id) on delete set null,
  direction text not null check (direction in ('inbound','outbound')),
  event_type text not null check (length(event_type) between 1 and 80),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) <= 200),
  signature_valid boolean,
  status text not null default 'received' check (status in ('received','processing','processed','failed','ignored','dead')),
  payload jsonb,
  payload_redacted jsonb,
  attempts integer not null default 0,
  next_attempt_at timestamptz,
  http_status integer,
  response_ms integer,
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create unique index if not exists sh_webhook_events_idem_uq on public.sh_webhook_events (endpoint_id, idempotency_key) where idempotency_key is not null;
create index if not exists sh_webhook_events_status_ix on public.sh_webhook_events (status, next_attempt_at);
create index if not exists sh_webhook_events_created_ix on public.sh_webhook_events (created_at desc);
create index if not exists sh_webhook_events_integration_ix on public.sh_webhook_events (integration_id, created_at desc);

create table if not exists public.sh_api_request_logs (
  id bigint generated always as identity primary key,
  integration_id uuid references public.sh_integrations(id) on delete set null,
  operation text not null default 'custom',
  method text not null,
  url_host text,
  url_path text,
  request_headers jsonb,
  request_body text,
  status_code integer,
  ok boolean not null default false,
  duration_ms integer,
  error text,
  response_snippet text,
  correlation_id uuid,
  actor text,
  created_at timestamptz not null default now()
);
create index if not exists sh_api_logs_integration_ix on public.sh_api_request_logs (integration_id, created_at desc);
create index if not exists sh_api_logs_created_ix on public.sh_api_request_logs (created_at desc);
create index if not exists sh_api_logs_ok_ix on public.sh_api_request_logs (ok, created_at desc);

create table if not exists public.sh_order_sync_logs (
  id bigint generated always as identity primary key,
  integration_id uuid references public.sh_integrations(id) on delete set null,
  order_id uuid references public.sh_orders(id) on delete set null,
  external_id text,
  direction text not null check (direction in ('inbound','outbound','shipment')),
  action text not null,
  status text not null check (status in ('success','failed','skipped','duplicate','retry','conflict')),
  attempt integer not null default 1,
  error text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sh_order_sync_logs_integration_ix on public.sh_order_sync_logs (integration_id, created_at desc);
create index if not exists sh_order_sync_logs_order_ix on public.sh_order_sync_logs (order_id);
create index if not exists sh_order_sync_logs_status_ix on public.sh_order_sync_logs (status, created_at desc);

create table if not exists public.sh_external_order_mappings (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  order_id uuid not null references public.sh_orders(id) on delete cascade,
  external_order_id text not null check (length(external_order_id) between 1 and 200),
  external_number text,
  direction text not null check (direction in ('inbound','outbound')),
  external_status text,
  sync_status text not null default 'synced' check (sync_status in ('synced','pending','failed','conflict')),
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists sh_ext_order_map_ext_uq on public.sh_external_order_mappings (integration_id, direction, external_order_id);
create unique index if not exists sh_ext_order_map_order_uq on public.sh_external_order_mappings (integration_id, direction, order_id);

create table if not exists public.sh_integration_settings (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid references public.sh_integrations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_.]{2,80}$'),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create unique index if not exists sh_integration_settings_uq on public.sh_integration_settings (coalesce(integration_id,'00000000-0000-0000-0000-000000000000'::uuid), key);

create table if not exists public.sh_integration_jobs (
  id bigint generated always as identity primary key,
  integration_id uuid references public.sh_integrations(id) on delete cascade,
  job_type text not null check (job_type in ('book_shipment','sync_shipment','pull_orders','push_order','process_webhook','deliver_webhook','import_order')),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text unique check (idempotency_key is null or length(idempotency_key) <= 200),
  status text not null default 'queued' check (status in ('queued','running','done','failed','dead')),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists sh_integration_jobs_due_ix on public.sh_integration_jobs (status, run_at);

create table if not exists public.sh_courier_shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sh_orders(id) on delete cascade,
  integration_id uuid not null references public.sh_integrations(id) on delete restrict,
  provider text not null,
  booking_state text not null default 'submitting' check (booking_state in ('submitting','booked','needs_review','cancelled','failed')),
  consignment_id text,
  tracking_code text,
  merchant_ref text,
  status_raw text,
  internal_status text not null default 'unknown',
  cod_amount numeric(12,2) not null default 0 check (cod_amount >= 0),
  cod_collected_amount numeric(12,2),
  delivery_fee numeric(12,2),
  label_url text check (label_url is null or label_url ~ '^https://'),
  last_event_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One LIVE shipment per order => duplicate booking is blocked at the database level.
create unique index if not exists sh_courier_shipments_live_order_uq on public.sh_courier_shipments (order_id) where booking_state in ('submitting','booked','needs_review');
create unique index if not exists sh_courier_shipments_consignment_uq on public.sh_courier_shipments (integration_id, consignment_id) where consignment_id is not null;
create index if not exists sh_courier_shipments_poll_ix on public.sh_courier_shipments (booking_state, last_synced_at);

create table if not exists public.sh_courier_locations (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null references public.sh_integrations(id) on delete cascade,
  kind text not null check (kind in ('city','zone','area','store','hub')),
  external_id text not null,
  name text not null,
  parent_external_id text,
  fetched_at timestamptz not null default now(),
  unique (integration_id, kind, external_id)
);
create index if not exists sh_courier_locations_lookup_ix on public.sh_courier_locations (integration_id, kind, lower(name));

create table if not exists public.sh_integration_rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

-- updated_at maintenance (own function; does not touch existing triggers)
create or replace function sh_private.int_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['sh_integrations','sh_integration_endpoints','sh_webhook_endpoints','sh_courier_shipments'] loop
    execute format('drop trigger if exists sh_int_touch on public.%I', t);
    execute format('create trigger sh_int_touch before update on public.%I for each row execute function sh_private.int_touch()', t);
  end loop;
end $$;

-- RLS: enabled everywhere. Browser (authenticated staff) gets SELECT only; every write is service-role.
do $$
declare t text;
begin
  foreach t in array array['sh_integrations','sh_integration_credentials','sh_integration_endpoints','sh_integration_field_mappings','sh_integration_status_mappings','sh_integration_sku_mappings','sh_webhook_endpoints','sh_webhook_events','sh_api_request_logs','sh_order_sync_logs','sh_external_order_mappings','sh_integration_settings','sh_integration_jobs','sh_courier_shipments','sh_courier_locations','sh_integration_rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;

-- Credentials, rate limits: NO browser policy at all (service role only).
revoke all on public.sh_integration_credentials from authenticated;
revoke all on public.sh_integration_rate_limits from authenticated;

do $$
declare t text;
begin
  -- Configuration & mappings: owner/manager
  foreach t in array array['sh_integrations','sh_integration_endpoints','sh_integration_field_mappings','sh_integration_status_mappings','sh_integration_sku_mappings','sh_webhook_endpoints','sh_integration_settings','sh_courier_locations'] loop
    execute format('drop policy if exists sh_int_staff_read on public.%I', t);
    execute format($p$create policy sh_int_staff_read on public.%I for select to authenticated using (sh_private.staff_role() = any (array['owner','manager']))$p$, t);
  end loop;
  -- Operational data: owner/manager/operator
  foreach t in array array['sh_webhook_events','sh_api_request_logs','sh_order_sync_logs','sh_external_order_mappings','sh_integration_jobs','sh_courier_shipments'] loop
    execute format('drop policy if exists sh_int_staff_read on public.%I', t);
    execute format($p$create policy sh_int_staff_read on public.%I for select to authenticated using (sh_private.staff_role() = any (array['owner','manager','operator']))$p$, t);
  end loop;
end $$;

comment on table public.sh_integrations is 'API Integration module: one row per connected courier / e-commerce / custom API. No secrets here.';
comment on table public.sh_integration_credentials is 'Credential versions. Secret material lives in Supabase Vault only.';
