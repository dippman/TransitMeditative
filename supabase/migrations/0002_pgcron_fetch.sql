-- Schedule a pg_cron job that pings the `fetch-cta` Edge Function once per minute.
-- Edge Function then fetches CTA and inserts a row into cta_snapshots, which
-- broadcasts to all subscribed clients via Realtime.
--
-- BEFORE applying this migration:
--   1. Enable extensions in the Supabase dashboard (Database → Extensions):
--        pg_cron, pg_net
--      (Vault is built into every project and does not need to be enabled.)
--   2. Deploy the function:    `supabase functions deploy fetch-cta --no-verify-jwt`
--   3. Set function secrets:   `supabase secrets set CTA_API_KEY=... CRON_SECRET=...`
--   4. Store the function URL and the CRON_SECRET bearer token in Vault by
--      running this once in the SQL editor (replace placeholders):
--
--        select vault.create_secret(
--          'https://<project-ref>.supabase.co/functions/v1/fetch-cta',
--          'fetch_cta_url'
--        );
--        select vault.create_secret(
--          '<CRON_SECRET value>',
--          'fetch_cta_token'
--        );
--
--      Vault keeps these out of cron's job definition (cron.job is readable
--      by any authenticated user with the right grants — never inline secrets).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove any prior version of the job before re-scheduling (idempotent).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'fetch-cta-every-minute') then
    perform cron.unschedule('fetch-cta-every-minute');
  end if;
end $$;

select cron.schedule(
  'fetch-cta-every-minute',
  '* * * * *',
  $job$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'fetch_cta_url'
    ),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'fetch_cta_token'
      ),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);
