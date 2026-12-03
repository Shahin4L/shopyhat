-- SHOPYHAT API Integration — Migration 3/4: default settings + worker token (generated inside Vault; never in code).
insert into public.sh_integration_settings (integration_id, key, value)
select null, v.key, v.value::jsonb from (values
  ('courier_rules', '{"mode":"manual","rules":[],"fallback_integration_id":null}'),
  ('shipment_to_order', '{"booked":"Ready to Ship","pickup_pending":"Ready to Ship","picked_up":"Shipped","in_transit":"Shipped","out_for_delivery":"Shipped","delivered":"Delivered","return_initiated":"Return Requested","returned":"Returned","partial_delivered":null,"delivery_failed":null,"hold":null,"cancelled":null,"unknown":null}'),
  ('auto_book', '{"enabled":false,"status":"Ready to Ship"}'),
  ('retention_days', '{"logs":90,"raw_payload":7}'),
  ('default_weight_g', '500'),
  ('allowed_hosts', '[]')
) as v(key, value)
where not exists (select 1 from public.sh_integration_settings s where s.integration_id is null and s.key = v.key);

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'sh_int_worker_token') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'sh_int_worker_token', 'SHOPYHAT integration worker auth');
  end if;
end $$;
