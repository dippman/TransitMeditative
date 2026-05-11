// Server-side CTA Train Tracker API client.
// Docs: https://www.transitchicago.com/developers/ttdocs/

import type { RawCtaPositionsResponse } from "@/types";

const CTA_POSITIONS_URL =
  "https://lapi.transitchicago.com/api/1.0/ttpositions.aspx";

export const VALID_ROUTES = [
  "Red",
  "Blue",
  "Brn",
  "G",
  "Org",
  "P",
  "Pink",
  "Y",
] as const;

export type ValidRoute = (typeof VALID_ROUTES)[number];

export class CtaApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CtaApiError";
  }
}

export function parseRoutes(input: string | null): ValidRoute[] {
  if (!input) return [...VALID_ROUTES];
  const requested = input.split(",").map((r) => r.trim()).filter(Boolean);
  const valid = new Set<string>(VALID_ROUTES);
  const filtered = requested.filter((r): r is ValidRoute => valid.has(r));
  return filtered.length > 0 ? filtered : [...VALID_ROUTES];
}

export async function fetchTrainPositions(
  routes: ValidRoute[],
  apiKey: string,
  signal?: AbortSignal,
): Promise<RawCtaPositionsResponse> {
  const url = new URL(CTA_POSITIONS_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("rt", routes.join(","));
  url.searchParams.set("outputType", "JSON");

  const response = await fetch(url.toString(), {
    signal,
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new CtaApiError(
      `CTA API returned ${response.status}`,
      response.status,
    );
  }

  const data = (await response.json()) as RawCtaPositionsResponse;

  if (data.ctatt.errCd !== "0") {
    throw new CtaApiError(
      `CTA API error ${data.ctatt.errCd}: ${data.ctatt.errNm ?? "unknown"}`,
      502,
    );
  }

  return data;
}
