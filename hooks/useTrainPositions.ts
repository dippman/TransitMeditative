"use client";

import { useEffect, useRef, useState } from "react";
import { LINES } from "@/lib/lines/paths";
import { transformCtaResponse } from "@/lib/cta/transform";
import {
  createMockSimulation,
  tickMockSimulation,
  type MockSimulation,
} from "@/lib/mock";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { TrainObservation } from "@/lib/interpolation";
import type { RawCtaPositionsResponse } from "@/types";

const MOCK_INTERVAL_MS = 3_000;

export type DataMode = "live" | "mock";

export interface UseTrainPositionsResult {
  observations: Record<string, TrainObservation[]>;
  mode: DataMode;
  lastUpdated: number | null;
  error: string | null;
}

function emptyObservations(): Record<string, TrainObservation[]> {
  return Object.fromEntries(LINES.map((l) => [l.id, [] as TrainObservation[]]));
}

function logFirstSnapshot(
  source: DataMode,
  snapshot: Record<string, TrainObservation[]>,
): void {
  const counts = Object.fromEntries(
    Object.entries(snapshot).map(([k, v]) => [k, v.length]),
  );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.info(
    `[transit-pulse] first ${source} snapshot: ${total} trains`,
    counts,
  );
}

export function useTrainPositions(): UseTrainPositionsResult {
  const [observations, setObservations] = useState(emptyObservations);
  const [mode, setMode] = useState<DataMode>("live");
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mockRef = useRef<MockSimulation | null>(null);
  const loggedFirstRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let mockTimeout: ReturnType<typeof setTimeout> | null = null;

    const applyPayload = (payload: RawCtaPositionsResponse) => {
      const transformed = transformCtaResponse(payload);
      if (cancelled) return;
      if (!loggedFirstRef.current) {
        loggedFirstRef.current = true;
        logFirstSnapshot("live", transformed);
      }
      setObservations(transformed);
      setLastUpdated(Date.now());
      setError(null);
    };

    const runMockLoop = () => {
      if (cancelled) return;
      setMode("mock");
      if (!mockRef.current) mockRef.current = createMockSimulation();
      const snapshot = tickMockSimulation(mockRef.current, MOCK_INTERVAL_MS);
      if (cancelled) return;
      if (!loggedFirstRef.current) {
        loggedFirstRef.current = true;
        logFirstSnapshot("mock", snapshot);
      }
      setObservations(snapshot);
      setLastUpdated(Date.now());
      mockTimeout = setTimeout(runMockLoop, MOCK_INTERVAL_MS);
    };

    const supabase = getSupabaseBrowser();
    if (!supabase) {
      // No Supabase configured (dev/offline) — run mock mode.
      runMockLoop();
      return () => {
        cancelled = true;
        if (mockTimeout) clearTimeout(mockTimeout);
      };
    }

    // Seed with latest snapshot, then subscribe to inserts.
    void supabase
      .from("cta_snapshots")
      .select("payload")
      .order("fetched_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error: selectError }) => {
        if (cancelled) return;
        if (selectError) {
          setError(`Supabase read failed: ${selectError.message}`);
          return;
        }
        if (data?.payload) {
          applyPayload(data.payload as RawCtaPositionsResponse);
        }
      });

    const channel = supabase
      .channel("cta_snapshots_inserts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "cta_snapshots" },
        (msg) => {
          const row = msg.new as { payload?: RawCtaPositionsResponse };
          if (row.payload) applyPayload(row.payload);
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      if (mockTimeout) clearTimeout(mockTimeout);
      void supabase.removeChannel(channel);
    };
  }, []);

  return { observations, mode, lastUpdated, error };
}
