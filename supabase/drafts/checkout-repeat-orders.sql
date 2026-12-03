-- Remove per-customer phone order cap. Preserve the existing global overload guard and request-id idempotency.
CREATE OR REPLACE FUNCTION sh_private.enforce_checkout_limits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare all_count int;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('SHOPYHAT_GLOBAL_ORDER_LIMIT'));
  select count(*) into all_count from public.sh_orders where created_at > now()-interval '60 minutes';
  if all_count >= 80 then raise exception 'Order service temporarily busy. Try again later or contact support.'; end if;
  return new;
end $function$;
