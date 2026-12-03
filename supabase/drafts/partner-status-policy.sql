-- Queue only actual new status transitions; never replay history. Reuse existing private queue.
create or replace function sh_private.queue_partner_status_transition()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare r record; rule jsonb; act text; staff_change boolean;
begin
 if new.status is not distinct from old.status then return new; end if;
 select exists(select 1 from public.sh_staff s where s.active and s.role in ('owner','manager','operator') and lower(s.email)=lower(coalesce(auth.jwt()->>'email',''))) into staff_change;
 -- Courier-originated status changes should not echo back. Cancellation can also originate from the customer workflow.
 if not staff_change and new.status <> 'Cancelled' then return new; end if;
 for r in
  select i.id integration_id,i.kind,s.id shipment_id,null::uuid mapping_id, cfg.value policy
  from public.sh_courier_shipments s join public.sh_integrations i on i.id=s.integration_id
  left join public.sh_integration_settings cfg on cfg.integration_id=i.id and cfg.key='status_outbound'
  where s.order_id=new.id and s.booking_state='booked' and i.status='active'
  union all
  select i.id,i.kind,null::uuid,m.id,cfg.value
  from public.sh_external_order_mappings m join public.sh_integrations i on i.id=m.integration_id
  left join public.sh_integration_settings cfg on cfg.integration_id=i.id and cfg.key='status_outbound'
  where m.order_id=new.id and m.direction='outbound' and m.sync_status='synced' and i.status='active' and staff_change
 loop
  rule:=r.policy->new.status;
  act:=coalesce(rule->>'action',case when r.kind='courier' and new.status='Cancelled' then 'cancel' else 'local' end);
  if act in ('cancel','native','endpoint') then
   insert into public.sh_integration_jobs(job_type,integration_id,payload,idempotency_key,max_attempts)
   values('push_order',r.integration_id,jsonb_build_object('mode','local_status','order_id',new.id,'order_status',new.status,'action',act,'target',rule->>'target','shipment_id',r.shipment_id,'mapping_id',r.mapping_id),
   'status-policy:'||coalesce(r.shipment_id,r.mapping_id)::text||':'||new.status||':'||pg_catalog.txid_current()::text,1)
   on conflict(idempotency_key) do nothing;
  end if;
 end loop;
 return new;
end $function$;
revoke all on function sh_private.queue_partner_status_transition() from public,anon,authenticated;
drop trigger if exists sh_partner_status_transition on public.sh_orders;
create trigger sh_partner_status_transition after update of status on public.sh_orders for each row execute function sh_private.queue_partner_status_transition();
