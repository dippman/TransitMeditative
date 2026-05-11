// Mock CTA simulation. Produces observations in the same shape the live
// API transform produces, including synthetic ETAs to the "next station"
// — that way mock and live data exercise the same waypoint-driven motion
// path through interpolation.ts.

import { LINES } from "@/lib/lines/paths";
import type { TrainObservation } from "@/lib/interpolation";

interface SimulatedTrain {
  rn: string;
  t: number;             // current path-t (index-based)
  speed: number;         // signed t-units per ms
  approaching: boolean;
  delayed: boolean;
}

export interface MockSimulation {
  trainsByLine: Record<string, SimulatedTrain[]>;
}

// Per design doc: 0.00003 .. 0.00007 t-units/ms.
const MIN_SPEED = 0.00003;
const MAX_SPEED = 0.00007;

function randomSpeed(): number {
  const magnitude = MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED);
  return Math.random() < 0.5 ? magnitude : -magnitude;
}

export function createMockSimulation(): MockSimulation {
  const trainsByLine: Record<string, SimulatedTrain[]> = {};
  for (const line of LINES) {
    const count = 3 + Math.floor(Math.random() * 3);
    const trains: SimulatedTrain[] = [];
    for (let i = 0; i < count; i++) {
      trains.push({
        rn: `${line.id}-mock-${i}`,
        t: (i + 0.5) / count + (Math.random() - 0.5) * 0.05,
        speed: randomSpeed(),
        approaching: Math.random() < 0.15,
        delayed: Math.random() < 0.05,
      });
    }
    trainsByLine[line.id] = trains;
  }
  return { trainsByLine };
}

// For each mock train, look up which station it's heading toward next and
// estimate when it'll arrive there given the current simulated speed.
// Returns null if no station lies ahead in the direction of travel.
function nextStationWaypoint(
  trainT: number,
  trainSpeed: number,
  stationTs: ReadonlyArray<{ t: number; mapId: string }>,
  now: number,
): { mapId: string; arrTMs: number } | null {
  if (trainSpeed === 0 || stationTs.length === 0) return null;
  if (trainSpeed > 0) {
    for (const st of stationTs) {
      if (st.t > trainT + 1e-4) {
        const dt = (st.t - trainT) / trainSpeed;
        return { mapId: st.mapId, arrTMs: now + dt };
      }
    }
  } else {
    for (let i = stationTs.length - 1; i >= 0; i--) {
      const st = stationTs[i];
      if (st.t < trainT - 1e-4) {
        const dt = (st.t - trainT) / trainSpeed; // both negative => positive dt
        return { mapId: st.mapId, arrTMs: now + dt };
      }
    }
  }
  return null;
}

// Per-line ordered station list keyed by index-based t. Pre-computed so we
// don't rebuild it every tick. The renderer holds the authoritative
// rendered-path t-values; here we just need stations sorted so we can pick
// the "next" one in the direction of travel.
const STATION_TS_BY_LINE: Record<
  string,
  ReadonlyArray<{ t: number; mapId: string }>
> = Object.fromEntries(
  LINES.map((l) => {
    const n = Math.max(1, l.stations.length - 1);
    return [
      l.id,
      l.stations.map((st, i) => ({ t: i / n, mapId: st.ctaMapId })),
    ] as const;
  }),
);

// Advance the simulation by `dtMs` and emit observations. Trains bounce at
// the path endpoints; flags occasionally flip so the visualization shows
// approaching/delayed states even in mock mode.
export function tickMockSimulation(
  sim: MockSimulation,
  dtMs: number,
): Record<string, TrainObservation[]> {
  const now = Date.now();
  const result: Record<string, TrainObservation[]> = {};
  for (const [lineId, trains] of Object.entries(sim.trainsByLine)) {
    const observations: TrainObservation[] = [];
    const stationTs = STATION_TS_BY_LINE[lineId] ?? [];
    for (const train of trains) {
      train.t += train.speed * dtMs;
      if (train.t >= 1) {
        train.t = 1 - (train.t - 1);
        train.speed = -Math.abs(train.speed);
      } else if (train.t <= 0) {
        train.t = -train.t;
        train.speed = Math.abs(train.speed);
      }
      if (Math.random() < 0.04) train.approaching = !train.approaching;
      if (Math.random() < 0.01) train.delayed = !train.delayed;

      const wp = nextStationWaypoint(train.t, train.speed, stationTs, now);
      observations.push({
        rn: train.rn,
        fallbackT: train.t,
        prdtMs: now,
        arrTMs: wp ? wp.arrTMs : null,
        nextStaT: null,
        nextStaMapId: wp ? wp.mapId : null,
        approaching: train.approaching,
        delayed: train.delayed,
      });
    }
    result[lineId] = observations;
  }
  return result;
}
