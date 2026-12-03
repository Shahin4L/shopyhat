-- SHOPYHAT API Integration — Migration 4/4: worker schedule. Calls the function ONLY when there is work
-- (an active integration, an outbound webhook, a due job or a pending event), mirroring shopyhat-order-mail.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'shopyhat-integration-worker') then
    perform cron.unschedule('shopyhat-integration-worker');
  end if;
  perform cron.schedule('shopyhat-integration-worker', '* * * * *', $job$
    select net.http_post(
      url := 'https://xwfqgmgiunlxzvzoermn.supabase.co/functions/v1/shopyhat-integrations/worker',
      headers := jsonb_build_object('content-type', 'application/json', 'x-worker-token', (select decrypted_secret from vault.decrypted_secrets where name = 'sh_int_worker_token')),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    )
    where exists (select 1 from public.sh_integrations where status = 'active')
       or exists (select 1 from public.sh_webhook_endpoints where direction = 'outbound' and active)
       or exists (select 1 from public.sh_integration_jobs where status = 'queued' and run_at <= now())
       or exists (select 1 from public.sh_webhook_events where status in ('received','failed','processing') and next_attempt_at <= now());
  $job$);
end $$;
