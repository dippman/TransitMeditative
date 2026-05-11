// Raw CTA API response -> per-line train observations.
//
// Each observation carries:
//   - fallbackT: lat/lon mapped (approximately) onto the schematic path.
//   - prdtMs / arrTMs: ETA waypoint timestamps from the API, rebased onto
//     the client clock so callers can compare to Date.now() directly.
//   - nextStaMapId: the CTA mapid of the next station — the renderer
//     resolves this to a precise t-value on the line's rendered path.
//
// The geo-to-t fallback is intentionally crude: it picks the nearest
// schematic control point in normalized lat/lon space. The schematic
// distorts geography on purpose, so this only needs to be "near the right
// station, headed roughly the right way" — the smooth motion comes from
// the ETA waypoints, not from the geo fallback.

import type { RawCtaPositionsResponse, RawCtaTrain } from "@/types";
import { LINES, type Line } from "@/lib/lines/paths";
import type { TrainObservation } from "@/lib/interpolation";

// Rough CTA service area bounding box. Howard/95th set the lat extent;
// O'Hare/Hyde Park set the lon extent.
const LAT_MIN = 41.72;
const LAT_MAX = 42.08;
const LON_MIN = -87.91;
const LON_MAX = -87.59;

// Schematic content extent (matches the viewBox used by paths.ts).
const SVG_X_MAX = 1000;
const SVG_Y_MAX = 1000;

function geoToT(lat: number, lon: number, line: Line): number {
  const normLat = (lat - LAT_MIN) / (LAT_MAX - LAT_MIN);
  const normLon = (lon - LON_MIN) / (LON_MAX - LON_MIN);

  let bestDist = Infinity;
  let bestT = 0;
  const pts = line.controlPoints;
  for (let i = 0; i < pts.length; i++) {
    // SVG y increases downward, lat increases northward — invert one axis.
    const sx = pts[i][0] / SVG_X_MAX;
    const sy = 1 - pts[i][1] / SVG_Y_MAX;
    const dx = normLon - sx;
    const dy = normLat - sy;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      bestT = i / Math.max(1, pts.length - 1);
    }
  }
  return bestT;
}

function isUsableCoord(raw: RawCtaTrain): boolean {
  const lat = parseFloat(raw.lat);
  const lon = parseFloat(raw.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0;
}

// CTA timestamps look like "2025-05-11T14:32:00" with no timezone. Date.parse
// would interpret them in the *client's* local TZ, which is wrong unless the
// client happens to be in Chicago. Solution: parse the same way for every
// field in a response, compute the offset between the API's `tmst` and our
// own clock at receipt time, and rebase all per-train timestamps by that
// offset. Robust to TZ + clock skew.
function parseNaive(stamp: string | undefined | null): number | null {
  if (!stamp) return null;
  const ms = Date.parse(stamp);
  return Number.isFinite(ms) ? ms : null;
}

// Pre-built lowercase id -> line map so we can match the CTA response's
// route name case-insensitively without scanning LINES per route.
const LINE_BY_LOWER_ID: Map<string, Line> = new Map(
  LINES.map((l) => [l.id.toLowerCase(), l] as const),
);

let warnedNoRoutes = false;

// `referenceNow` lets callers rebase CTA's prdt/arrT timestamps onto a
// clock other than the wall clock. Live mode passes `Date.now()` (the
// default); playback mode passes the current playback time, so the
// observations' arrival predictions stay in the right reference frame
// for the interpolation engine to use as `now`.
export function transformCtaResponse(
  response: RawCtaPositionsResponse,
  referenceNow: number = Date.now(),
): Record<string, TrainObservation[]> {
  const result: Record<string, TrainObservation[]> = {};
  for (const line of LINES) result[line.id] = [];
  if (!response.ctatt?.route) {
    if (!warnedNoRoutes) {
      warnedNoRoutes = true;
      console.warn("[transit-pulse] CTA response had no route field:", response);
    }
    return result;
  }

  // Compute the server-to-reference clock offset once per response.
  const tmstNaive = parseNaive(response.ctatt.tmst);
  const clockOffset = tmstNaive !== null ? referenceNow - tmstNaive : 0;
  const rebase = (naive: number | null): number | null =>
    naive === null ? null : naive + clockOffset;

  const routes = Array.isArray(response.ctatt.route)
    ? response.ctatt.route
    : [response.ctatt.route];

  for (const route of routes) {
    const rawName = String(route["@name"] ?? "").trim();
    const line = LINE_BY_LOWER_ID.get(rawName.toLowerCase());
    if (!line) continue;
    const trains = Array.isArray(route.train)
      ? route.train
      : route.train
        ? [route.train]
        : [];
    for (const raw of trains) {
      if (!isUsableCoord(raw)) continue;
      result[line.id].push({
        rn: String(raw.rn),
        fallbackT: geoToT(parseFloat(raw.lat), parseFloat(raw.lon), line),
        prdtMs: rebase(parseNaive(raw.prdt)),
        arrTMs: rebase(parseNaive(raw.arrT)),
        nextStaT: null, // resolved at render time once path is sampled
        nextStaMapId: raw.nextStaId ? String(raw.nextStaId) : null,
        approaching: String(raw.isApp) === "1",
        delayed: String(raw.isDly) === "1",
      });
    }
  }
  return result;
}
