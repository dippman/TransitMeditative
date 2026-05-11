// Local-development CTA proxy.
//
// In production this route is intentionally unused: the browser subscribes
// to Supabase Realtime, which is fed by a `pg_cron` → Edge Function pipeline
// (see ARCHITECTURE.md). No CTA secret ever touches Vercel.
//
// For local development that route doesn't help — the Supabase env vars
// usually aren't set on a fresh checkout, and even if they were the dev
// would be staring at cached production data. So we keep this route as a
// dev-only fallback: `useTrainPositions` hits it when no Supabase client is
// configured. It reads `CTA_API_KEY` from `.env.local` and proxies a fresh
// request to the CTA Train Tracker API on each call.
//
// If the route is deployed without `CTA_API_KEY` set, it returns 500 — and
// the hook falls through to mock mode, which is the correct behavior.

import { NextResponse } from "next/server";
import { CtaApiError, fetchTrainPositions, parseRoutes } from "@/lib/cta/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const apiKey = process.env.CTA_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "No CTA_API_KEY in environment. This proxy is a local-development fallback; production should use the Supabase Realtime pipeline.",
      },
      { status: 500 },
    );
  }

  const { searchParams } = new URL(request.url);
  const routes = parseRoutes(searchParams.get("routes"));

  try {
    const data = await fetchTrainPositions(routes, apiKey, request.signal);
    return NextResponse.json(data, {
      headers: {
        // Short cache so simultaneous dev tabs / fast refreshes don't
        // hammer the CTA API.
        "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20",
      },
    });
  } catch (err) {
    if (err instanceof CtaApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
