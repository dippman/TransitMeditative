// Supabase Edge Function: fetch-cta
// Invoked once per minute by a pg_cron job. Fetches the CTA Train Tracker
// snapshot, inserts one row into public.cta_snapshots, and lets Postgres
// fan out the change to all subscribed browsers via Realtime.
//
// Deploy: `supabase functions deploy fetch-cta --no-verify-jwt`
// Secrets: `supabase secrets set CTA_API_KEY=... CRON_SECRET=...`
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are auto-injected.)
//
// Auth: we disable JWT verification (the new sb_secret_/sb_publishable_ keys
// are not JWTs) and gate on a shared CRON_SECRET sent via Authorization header.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CTA_POSITIONS_URL =
  "https://lapi.transitchicago.com/api/1.0/ttpositions.aspx";
const VALID_ROUTES = ["Red", "Blue", "Brn", "G", "Org", "P", "Pink", "Y"];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) return json({ error: "CRON_SECRET not configured" }, 500);
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${cronSecret}`) {
    return json({ error: "Unauthorized" }, 401);
  }

  const apiKey = Deno.env.get("CTA_API_KEY");
  if (!apiKey) return json({ error: "CTA_API_KEY not configured" }, 500);

  const url = new URL(CTA_POSITIONS_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("rt", VALID_ROUTES.join(","));
  url.searchParams.set("outputType", "JSON");

  const ctaRes = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!ctaRes.ok) {
    return json({ error: `CTA returned ${ctaRes.status}` }, 502);
  }

  const payload = await ctaRes.json();
  const errCd = payload?.ctatt?.errCd;
  if (errCd !== "0") {
    return json(
      { error: `CTA error ${errCd}: ${payload?.ctatt?.errNm ?? "unknown"}` },
      502,
    );
  }

  const tmst = payload?.ctatt?.tmst;
  const parsed = tmst ? new Date(tmst) : new Date();
  const ctaTmst = Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { data, error } = await supabase
    .from("cta_snapshots")
    .insert({ cta_tmst: ctaTmst, payload })
    .select("id, fetched_at")
    .single();

  if (error) return json({ error: `Insert failed: ${error.message}` }, 502);

  return json({ ok: true, id: data.id, fetched_at: data.fetched_at });
});
