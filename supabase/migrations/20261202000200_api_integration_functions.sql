-- SHOPYHAT API Integration System — Migration 2/4: server-side functions.
-- All functions are SECURITY DEFINER with an empty search_path and are executable by service_role ONLY.

create or replace function sh_private.int_norm_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text; plus boolean;
begin
  if p is null then return ''; end if;
  plus := left(btrim(p), 1) = '+';
  d := regexp_replace(p, '[^0-9]', '', 'g');
  if d ~ '^8801[3-9][0-9]{8}$' then return substr(d, 3); end if;   -- +8801XXXXXXXXX -> 01XXXXXXXXX
  if d ~ '^01[3-9][0-9]{8}$' then return d; end if;                -- local Bangladesh mobile
  if length(d) between 7 and 15 then return case when plus then '+' || d else d end; end if; -- international
  return '';
end $$;

create or replace function sh_private.int_rate_check(p_key text, p_limit integer, p_window_s integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz; n integer;
begin
  w := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_s, 1)) * greatest(p_window_s, 1));
  insert into public.sh_integration_rate_limits as r (key, window_start, hits) values (left(p_key, 200), w, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into n;
  if random() < 0.02 then delete from public.sh_integration_rate_limits where window_start < now() - interval '1 day'; end if;
  return n <= p_limit;
end $$;

create or replace function sh_private.int_claim_jobs(p_limit integer) returns setof public.sh_integration_jobs
language plpgsql security definer set search_path = '' as $$
begin
  update public.sh_integration_jobs set status = 'queued', locked_at = null
   where status = 'running' and locked_at < now() - interval '10 minutes';
  return query
  update public.sh_integration_jobs j
     set status = 'running', locked_at = now(), attempts = j.attempts + 1
   where j.id in (
     select id from public.sh_integration_jobs
      where status = 'queued' and run_at <= now()
      order by run_at, id
      limit greatest(1, least(coalesce(p_limit, 10), 25))
      for update skip locked)
  returning j.*;
end $$;

create or replace function sh_private.int_worker_verify(p_token text) returns boolean
language sql security definer stable set search_path = '' as $$
  select coalesce(length(p_token) >= 32, false) and exists (
    select 1 from vault.decrypted_secrets where name = 'sh_int_worker_token' and decrypted_secret = p_token);
$$;

-- Idempotent inbound order import. Re-delivery of the same external order can never create a second order.
create or replace function sh_private.int_import_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_int uuid; v_ext text; v_map public.sh_external_order_mappings%rowtype;
  v_req uuid; v_order uuid; v_no text; v_label text;
  v_name text; v_phone text; v_addr text; v_zone text; v_note text;
  v_item jsonb; v_var record; v_vid uuid; v_sku text; v_qty integer; v_price numeric;
  v_resolved jsonb := '[]'::jsonb; v_sub numeric := 0; v_ship numeric; v_disc numeric; v_total numeric;
  v_method text; v_pstatus text; v_status text; v_short text[] := '{}'; v_unmapped text[] := '{}';
  v_internal text; v_currency text; v_ext_no text; r jsonb;
begin
  v_int := (p ->> 'integration_id')::uuid;
  v_ext := nullif(btrim(p ->> 'external_order_id'), '');
  if v_int is null or v_ext is null then raise exception 'integration_id and external_order_id are required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('INT_IMPORT:' || v_int::text || ':' || v_ext));

  select * into v_map from public.sh_external_order_mappings where integration_id = v_int and direction = 'inbound' and external_order_id = v_ext;
  if found then return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_map.order_id); end if;

  select display_name into v_label from public.sh_integrations where id = v_int;
  if v_label is null then raise exception 'Unknown integration'; end if;

  v_name  := btrim(coalesce(p #>> '{customer,name}', ''));
  v_phone := sh_private.int_norm_phone(p #>> '{customer,phone}');
  v_addr  := btrim(coalesce(p #>> '{shipping_address,text}', ''));
  if length(v_name) not between 2 and 120 then raise exception 'Invalid customer name'; end if;
  if v_phone = '' then raise exception 'Invalid customer phone'; end if;
  if length(v_addr) not between 5 and 400 then raise exception 'Invalid delivery address'; end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') not between 1 and 50 then
    raise exception 'Order must contain 1 to 50 items';
  end if;

  v_ext_no := left(coalesce(nullif(btrim(p ->> 'external_number'), ''), v_ext), 80);
  v_req := md5('int:' || v_int::text || ':' || v_ext)::uuid;

  -- Safety net: an order with this deterministic request id already exists (mapping lost) -> re-link, do not duplicate.
  select id into v_order from public.sh_orders where request_id = v_req;
  if found then
    insert into public.sh_external_order_mappings (integration_id, order_id, external_order_id, external_number, direction, external_status)
    values (v_int, v_order, v_ext, v_ext_no, 'inbound', left(p ->> 'external_status', 120)) on conflict do nothing;
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_order);
  end if;

  for v_item in select value from jsonb_array_elements(p -> 'items') loop
    v_sku := btrim(coalesce(v_item ->> 'sku', ''));
    begin v_qty := (v_item ->> 'qty')::integer; exception when others then raise exception 'Invalid quantity for item %', v_sku; end;
    if v_qty is null or v_qty not between 1 and 20 then raise exception 'Quantity must be 1-20 for item % (got %)', v_sku, v_qty; end if;
    begin v_price := coalesce(nullif(v_item ->> 'unit_price', '')::numeric, 0); exception when others then raise exception 'Invalid price for item %', v_sku; end;
    if v_price < 0 then raise exception 'Negative price for item %', v_sku; end if;
    v_sub := v_sub + v_qty * v_price;

    v_vid := null;
    if v_sku <> '' then
      select variant_id into v_vid from public.sh_integration_sku_mappings where integration_id = v_int and lower(btrim(external_sku)) = lower(v_sku);
      if v_vid is null then select id into v_vid from public.sh_variants where lower(sku) = lower(v_sku) limit 1; end if;
    end if;
    if v_vid is not null then
      select v.id, v.product_id, v.color, v.stock, v.sku, pr.name as pname into v_var
        from public.sh_variants v join public.sh_products pr on pr.id = v.product_id where v.id = v_vid;
      if v_var.stock is not null and v_var.stock < v_qty then v_short := v_short || v_sku; end if;
      v_resolved := v_resolved || jsonb_build_object('vid', v_var.id, 'pid', v_var.product_id, 'name', coalesce(nullif(left(v_item ->> 'name', 200), ''), v_var.pname),
        'color', coalesce(nullif(left(v_item ->> 'color', 60), ''), v_var.color, ''), 'size', left(coalesce(v_item ->> 'size', ''), 80),
        'sku', coalesce(v_var.sku, v_sku), 'qty', v_qty, 'price', v_price, 'image', left(coalesce(v_item ->> 'image', ''), 500), 'stock', v_var.stock);
    else
      v_unmapped := v_unmapped || coalesce(nullif(v_sku, ''), left(coalesce(v_item ->> 'name', 'item'), 40));
      v_resolved := v_resolved || jsonb_build_object('vid', null, 'pid', null, 'name', coalesce(nullif(left(v_item ->> 'name', 200), ''), nullif(v_sku, ''), 'External item'),
        'color', left(coalesce(v_item ->> 'color', ''), 60), 'size', left(coalesce(v_item ->> 'size', ''), 80), 'sku', v_sku,
        'qty', v_qty, 'price', v_price, 'image', left(coalesce(v_item ->> 'image', ''), 500), 'stock', null);
    end if;
  end loop;

  begin v_ship := coalesce(nullif(p #>> '{totals,shipping}', '')::numeric, 0); exception when others then v_ship := 0; end;
  begin v_disc := coalesce(nullif(p #>> '{totals,discount}', '')::numeric, 0); exception when others then v_disc := 0; end;
  begin v_total := nullif(p #>> '{totals,total}', '')::numeric; exception when others then v_total := null; end;
  v_total := greatest(coalesce(v_total, v_sub - v_disc + v_ship), 0);
  v_ship := greatest(v_ship, 0); v_disc := greatest(v_disc, 0);

  v_method := left(upper(coalesce(nullif(btrim(p #>> '{payment,method}'), ''), 'COD')), 30);
  v_pstatus := case when lower(coalesce(p #>> '{payment,status}', '')) in ('paid', 'captured', 'success') then 'Paid - External'
                    when v_method = 'COD' then 'Unpaid - COD' else 'Pending Verification' end;
  v_status := coalesce(p ->> 'status', 'Pending');
  if v_status not in ('Pending','Confirmed','Processing','Ready to Ship','Shipped','Delivered','Cancelled','Return Requested','Returned') then v_status := 'Pending'; end if;
  v_zone := lower(coalesce(p ->> 'zone', ''));
  if v_zone not in ('dhaka', 'outside') then v_zone := case when v_addr ilike '%dhaka%' or v_addr ilike '%ঢাকা%' then 'dhaka' else 'outside' end; end if;
  v_currency := upper(coalesce(nullif(btrim(p ->> 'currency'), ''), 'BDT'));
  v_note := left(coalesce(p ->> 'note', ''), 500);

  v_internal := 'Imported from ' || v_label || ' #' || v_ext_no;
  if v_currency <> 'BDT' then v_internal := v_internal || ' | Currency ' || v_currency || ' (amounts NOT converted to BDT)'; end if;
  if array_length(v_unmapped, 1) > 0 then v_internal := v_internal || ' | UNMAPPED SKU: ' || array_to_string(v_unmapped, ', '); end if;
  if array_length(v_short, 1) > 0 then v_internal := v_internal || ' | STOCK SHORT: ' || array_to_string(v_short, ', '); end if;
  v_internal := left(v_internal, 900);

  v_no := 'EX-' || to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDD') || '-' || upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.sh_orders (request_id, order_number, customer_name, customer_phone, address, zone, customer_note, payment_method, payment_status,
                                status, subtotal, discount, shipping, total, coupon, transaction_id, sender_last4, internal_note, customer_email)
  values (v_req, v_no, v_name, v_phone, v_addr, v_zone, v_note, v_method, v_pstatus, v_status, v_sub, v_disc, v_ship, v_total, '',
          left(coalesce(p #>> '{payment,reference}', ''), 40), '', v_internal, null)
  returning id into v_order;

  for r in select value from jsonb_array_elements(v_resolved) loop
    insert into public.sh_order_items (order_id, product_id, variant_id, product_name, color, size, sku, qty, unit_price, line_total, image_url)
    values (v_order, nullif(r ->> 'pid', '')::uuid, nullif(r ->> 'vid', '')::uuid, r ->> 'name', r ->> 'color', r ->> 'size', coalesce(r ->> 'sku', ''),
            (r ->> 'qty')::integer, (r ->> 'price')::numeric, (r ->> 'qty')::integer * (r ->> 'price')::numeric, coalesce(r ->> 'image', ''));
    if v_status <> 'Cancelled' and nullif(r ->> 'vid', '') is not null and r ->> 'stock' is not null then
      update public.sh_variants set stock = greatest(stock - (r ->> 'qty')::integer, 0) where id = (r ->> 'vid')::uuid;
    end if;
  end loop;

  insert into public.sh_external_order_mappings (integration_id, order_id, external_order_id, external_number, direction, external_status)
  values (v_int, v_order, v_ext, v_ext_no, 'inbound', left(p ->> 'external_status', 120));

  insert into public.sh_order_history (order_id, action, after_value, actor)
  values (v_order, 'EXTERNAL_ORDER_IMPORTED', jsonb_build_object('integration', v_label, 'external_order_id', v_ext, 'unmapped_skus', to_jsonb(v_unmapped), 'stock_short', to_jsonb(v_short)), 'integration');

  return jsonb_build_object('ok', true, 'duplicate', false, 'order_id', v_order, 'order_number', v_no, 'unmapped_skus', to_jsonb(v_unmapped), 'stock_short', to_jsonb(v_short));
end $$;

-- Safe, forward-only order status transitions for integrations. Respects existing guard triggers (never forces them).
create or replace function sh_private.int_apply_order_status(p_order uuid, p_status text, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o record; ro integer; rn integer;
  ranks jsonb := '{"Pending":1,"Confirmed":2,"Processing":3,"Ready to Ship":4,"Shipped":5,"Delivered":6,"Return Requested":7,"Returned":8}'::jsonb;
begin
  if p_status not in ('Pending','Confirmed','Processing','Ready to Ship','Shipped','Delivered','Cancelled','Return Requested','Returned') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;
  select id, status into o from public.sh_orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;
  if o.status = p_status then return jsonb_build_object('ok', true, 'changed', false); end if;
  if o.status = 'Cancelled' then return jsonb_build_object('ok', false, 'error', 'order_is_cancelled'); end if;
  ro := (ranks ->> o.status)::integer;
  if p_status = 'Cancelled' then
    if ro >= 5 then return jsonb_build_object('ok', false, 'error', 'shipped_orders_use_return_workflow'); end if;
  else
    rn := (ranks ->> p_status)::integer;
    if rn <= ro then return jsonb_build_object('ok', true, 'changed', false, 'skipped', 'not_forward'); end if;
  end if;
  begin
    update public.sh_orders set status = p_status where id = p_order;
    insert into public.sh_order_history (order_id, action, before_value, after_value, actor)
    values (p_order, 'INTEGRATION_STATUS_UPDATE', jsonb_build_object('status', o.status), jsonb_build_object('status', p_status, 'source', left(p_source, 80)), 'integration');
    return jsonb_build_object('ok', true, 'changed', true, 'from', o.status, 'to', p_status);
  exception when others then
    return jsonb_build_object('ok', false, 'error', left(sqlerrm, 300));
  end;
end $$;

create or replace function sh_private.int_dashboard(p_days integer default 14) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d integer := greatest(1, least(coalesce(p_days, 14), 90)); r jsonb;
begin
  select jsonb_build_object(
    'integrations', (select jsonb_build_object('total', count(*), 'active', count(*) filter (where status = 'active'),
        'inactive', count(*) filter (where status in ('inactive','revoked')), 'error', count(*) filter (where status = 'error'),
        'couriers', count(*) filter (where kind = 'courier'), 'ecommerce', count(*) filter (where kind = 'ecommerce'), 'custom', count(*) filter (where kind = 'custom'))
        from public.sh_integrations),
    'requests', (select jsonb_build_object('total', count(*), 'ok', count(*) filter (where ok), 'failed', count(*) filter (where not ok), 'avg_ms', coalesce(round(avg(duration_ms)), 0))
        from public.sh_api_request_logs where created_at > now() - make_interval(days => d)),
    'series', coalesce((select jsonb_agg(to_jsonb(s) order by s.day) from (
        select to_char(date_trunc('day', created_at at time zone 'Asia/Dhaka'), 'YYYY-MM-DD') as day,
               count(*) filter (where ok) as ok, count(*) filter (where not ok) as failed
          from public.sh_api_request_logs where created_at > now() - make_interval(days => d) group by 1) s), '[]'::jsonb),
    'webhooks', (select jsonb_build_object('received', count(*) filter (where direction = 'inbound'), 'processed', count(*) filter (where status = 'processed'),
        'failed', count(*) filter (where status in ('failed','dead')), 'retrying', count(*) filter (where status = 'failed' and next_attempt_at is not null))
        from public.sh_webhook_events where created_at > now() - make_interval(days => d)),
    'orders_synced', (select jsonb_build_object('inbound', count(*) filter (where direction = 'inbound'), 'outbound', count(*) filter (where direction = 'outbound')) from public.sh_external_order_mappings),
    'shipments', (select jsonb_build_object('booked', count(*) filter (where booking_state = 'booked'), 'needs_review', count(*) filter (where booking_state = 'needs_review'),
        'delivered', count(*) filter (where internal_status = 'delivered'), 'returned', count(*) filter (where internal_status in ('returned','return_initiated')),
        'in_transit', count(*) filter (where booking_state = 'booked' and internal_status in ('picked_up','in_transit','out_for_delivery','pickup_pending','booked')))
        from public.sh_courier_shipments),
    'jobs', (select jsonb_build_object('queued', count(*) filter (where status = 'queued'), 'running', count(*) filter (where status = 'running'),
        'failed', count(*) filter (where status in ('failed','dead'))) from public.sh_integration_jobs),
    'health', coalesce((select jsonb_agg(to_jsonb(h) order by h.display_name) from (
        select i.id, i.display_name, i.kind, i.provider, i.status, i.last_test_ok, i.last_test_at, i.last_error,
               coalesce(l.ok, 0) as ok_24h, coalesce(l.failed, 0) as failed_24h, coalesce(l.avg_ms, 0) as avg_ms
          from public.sh_integrations i left join (
            select integration_id, count(*) filter (where ok) as ok, count(*) filter (where not ok) as failed, round(avg(duration_ms)) as avg_ms
              from public.sh_api_request_logs where created_at > now() - interval '24 hours' group by 1) l on l.integration_id = i.id) h), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select l.id, l.created_at, l.operation, l.method, l.status_code, l.ok, l.duration_ms, l.error, i.display_name
          from public.sh_api_request_logs l left join public.sh_integrations i on i.id = l.integration_id order by l.created_at desc limit 15) x), '[]'::jsonb),
    'top_errors', coalesce((select jsonb_agg(to_jsonb(e)) from (
        select left(error, 140) as error, count(*) as n from public.sh_api_request_logs
         where not ok and error is not null and created_at > now() - make_interval(days => d) group by 1 order by 2 desc limit 5) e), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function sh_private.int_purge() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare keep_logs integer; keep_raw integer; a integer; b integer; c integer; e integer;
begin
  select coalesce((value ->> 'logs')::integer, 90), coalesce((value ->> 'raw_payload')::integer, 7) into keep_logs, keep_raw
    from public.sh_integration_settings where integration_id is null and key = 'retention_days';
  keep_logs := coalesce(keep_logs, 90); keep_raw := coalesce(keep_raw, 7);
  delete from public.sh_api_request_logs where created_at < now() - make_interval(days => keep_logs); get diagnostics a = row_count;
  delete from public.sh_order_sync_logs where created_at < now() - make_interval(days => keep_logs); get diagnostics b = row_count;
  delete from public.sh_webhook_events where created_at < now() - make_interval(days => keep_logs); get diagnostics c = row_count;
  update public.sh_webhook_events set payload = null where payload is not null and created_at < now() - make_interval(days => keep_raw); get diagnostics e = row_count;
  delete from public.sh_integration_jobs where status in ('done','dead') and finished_at < now() - interval '30 days';
  return jsonb_build_object('api_logs', a, 'sync_logs', b, 'webhook_events', c, 'raw_payloads_cleared', e);
end $$;

-- public RPC wrappers (PostgREST only exposes the public schema) — service_role ONLY.
create or replace function public.sh_int_rate_check(p_key text, p_limit integer, p_window_s integer) returns boolean language sql security definer set search_path = '' as $$ select sh_private.int_rate_check(p_key, p_limit, p_window_s) $$;
create or replace function public.sh_int_claim_jobs(p_limit integer) returns setof public.sh_integration_jobs language sql security definer set search_path = '' as $$ select * from sh_private.int_claim_jobs(p_limit) $$;
create or replace function public.sh_int_import_order(p jsonb) returns jsonb language sql security definer set search_path = '' as $$ select sh_private.int_import_order(p) $$;
create or replace function public.sh_int_apply_order_status(p_order uuid, p_status text, p_source text) returns jsonb language sql security definer set search_path = '' as $$ select sh_private.int_apply_order_status(p_order, p_status, p_source) $$;
create or replace function public.sh_int_dashboard(p_days integer default 14) returns jsonb language sql security definer set search_path = '' as $$ select sh_private.int_dashboard(p_days) $$;
create or replace function public.sh_int_purge() returns jsonb language sql security definer set search_path = '' as $$ select sh_private.int_purge() $$;
create or replace function public.sh_int_worker_verify(p_token text) returns boolean language sql security definer stable set search_path = '' as $$ select sh_private.int_worker_verify(p_token) $$;
create or replace function public.sh_int_norm_phone(p text) returns text language sql immutable security definer set search_path = '' as $$ select sh_private.int_norm_phone(p) $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.sh_int_rate_check(text,integer,integer)','public.sh_int_claim_jobs(integer)','public.sh_int_import_order(jsonb)',
    'public.sh_int_apply_order_status(uuid,text,text)','public.sh_int_dashboard(integer)','public.sh_int_purge()',
    'public.sh_int_worker_verify(text)','public.sh_int_norm_phone(text)',
    'sh_private.int_rate_check(text,integer,integer)','sh_private.int_claim_jobs(integer)','sh_private.int_import_order(jsonb)',
    'sh_private.int_apply_order_status(uuid,text,text)','sh_private.int_dashboard(integer)','sh_private.int_purge()',
    'sh_private.int_worker_verify(text)','sh_private.int_norm_phone(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
