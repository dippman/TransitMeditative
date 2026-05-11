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

const LOCAL_POLL_INTERVAL_MS = 60_000;
const MOCK_INTERVAL_MS = 3_000;

// Playback driver settings.
const PLAYBACK_TICK_MS = 50;          // 20 Hz; fast enough for 30× without missing snapshots
const PLAYBACK_BUFFER_TARGET = 30;    // fetch this many snapshots at a time
const PLAYBACK_REFILL_THRESHOLD = 5;  // refill when fewer than this remain
const SEEK_BACKWARD_TOLERANCE_MS = 1_000;
const SEEK_FORWARD_TOLERANCE_MS = 5 * 60_000; // 5 min ahead is normal advance, beyond that is a jump

export type DataMode = "live" | "mock";

export interface UseTrainPositionsOptions {
  // Mode the consumer wants: "live" follows realtime inserts; "playback"
  // drives observations from buffered snapshots ahead of getNow().
  playbackMode: "live" | "playback";
  // Current effective render time. Live mode passes Date.now(); playback
  // mode advances this at speed × wall-clock.
  getNow: () => number;
}

export interface UseTrainPositionsResult {
  observations: Record<string, TrainObservation[]>;
  mode: DataMode;
  lastUpdated: number | null;
  error: string | null;
  // History bounds for the scrubber. Null until first query resolves.
  earliestSnapshotMs: number | null;
  latestSnapshotMs: number | null;
  // True iff Supabase is configured (i.e., there's history to scrub).
  playbackAvailable: boolean;
}

function emptyObservations(): Record<string, TrainObservation[]> {
  return Object.fromEntries(LINES.map((l) => [l.id, [] as TrainObservation[]]));
}

function logFirstSnapshot(
  source: string,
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

interface SnapshotRow {
  payload: RawCtaPositionsResponse;
  fetched_at: string;
}

function parseTs(s: string): number {
  return new Date(s).getTime();
}

export function useTrainPositions(
  opts: UseTrainPositionsOptions,
): UseTrainPositionsResult {
  const [observations, setObservations] = useState(emptyObservations);
  const [mode, setMode] = useState<DataMode>("live");
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [earliestSnapshotMs, setEarliestSnapshotMs] = useState<number | null>(
    null,
  );
  const [latestSnapshotMs, setLatestSnapshotMs] = useState<number | null>(null);

  const optsRef = useRef(opts);
  optsRef.current = opts;

  const mockRef = useRef<MockSimulation | null>(null);
  const loggedFirstRef = useRef(false);

  const supabase = (() => {
    // Resolved once; we don't want a re-render to swap clients mid-run.
    // useRef would also work but a self-invoking init keeps it tidy.
    return typeof window === "undefined" ? null : getSupabaseBrowser();
  })();
  const playbackAvailable = supabase !== null;

  useEffect(() => {
    let cancelled = false;
    let mockTimeout: ReturnType<typeof setTimeout> | null = null;
    let localPollTimeout: ReturnType<typeof setTimeout> | null = null;
    let playbackTimeout: ReturnType<typeof setTimeout> | null = null;

    const applyPayload = (
      payload: RawCtaPositionsResponse,
      referenceNow: number,
      source: string,
    ) => {
      const transformed = transformCtaResponse(payload, referenceNow);
      if (cancelled) return;
      if (!loggedFirstRef.current) {
        loggedFirstRef.current = true;
        logFirstSnapshot(source, transformed);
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

    const startLocalPolling = async (): Promise<boolean> => {
      const routes = LINES.map((l) => l.id).join(",");
      const url = `/api/cta/positions?routes=${encodeURIComponent(routes)}`;

      const fetchOnce = async (): Promise<boolean> => {
        try {
          const res = await fetch(url);
          if (!res.ok) {
            if (!cancelled) setError(`CTA proxy returned ${res.status}`);
            return false;
          }
          const payload = (await res.json()) as RawCtaPositionsResponse;
          applyPayload(payload, Date.now(), "local-cta");
          return true;
        } catch (e) {
          if (!cancelled)
            setError(e instanceof Error ? e.message : "Network error");
          return false;
        }
      };

      const firstOk = await fetchOnce();
      if (!firstOk) return false;

      const scheduleNext = () => {
        if (cancelled) return;
        localPollTimeout = setTimeout(async () => {
          if (cancelled) return;
          await fetchOnce();
          scheduleNext();
        }, LOCAL_POLL_INTERVAL_MS);
      };
      scheduleNext();
      return true;
    };

    // ─── Supabase path: live realtime + playback buffer driver ────────────
    if (supabase) {
      // Buffer of upcoming snapshots for the playback driver. Sorted
      // ascending by fetched_at. Always ≥ current playback time.
      const buffer: SnapshotRow[] = [];
      let lastSeenPlaybackTime = optsRef.current.getNow();
      let lastSeenMode = optsRef.current.playbackMode;
      let refillInFlight = false;

      // Initial range queries: earliest (for scrubber min), latest (for
      // both "live" initial paint and the scrubber max).
      void supabase
        .from("cta_snapshots")
        .select("fetched_at")
        .order("fetched_at", { ascending: true })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (cancelled || !data) return;
          setEarliestSnapshotMs(parseTs(data.fetched_at));
        });

      void supabase
        .from("cta_snapshots")
        .select("payload, fetched_at")
        .order("fetched_at", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data, error: selectError }) => {
          if (cancelled) return;
          if (selectError) {
            setError(`Supabase read failed: ${selectError.message}`);
            return;
          }
          if (!data) return;
          const ts = parseTs(data.fetched_at);
          setLatestSnapshotMs(ts);
          if (optsRef.current.playbackMode === "live") {
            applyPayload(data.payload, Date.now(), "supabase-seed");
          }
        });

      // Realtime: always subscribed so we know when new data lands.
      // Inserts only feed observations in live mode; in playback mode they
      // just update the scrubber's right edge.
      const channel = supabase
        .channel("cta_snapshots_inserts")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "cta_snapshots" },
          (msg) => {
            const row = msg.new as {
              payload?: RawCtaPositionsResponse;
              fetched_at?: string;
            };
            if (!row.payload || !row.fetched_at) return;
            const ts = parseTs(row.fetched_at);
            setLatestSnapshotMs((prev) => (prev === null || ts > prev ? ts : prev));
            if (optsRef.current.playbackMode === "live") {
              applyPayload(row.payload, Date.now(), "supabase-realtime");
            }
          },
        )
        .subscribe();

      const refillBuffer = async (fromTime: number) => {
        if (refillInFlight) return;
        refillInFlight = true;
        try {
          const lastInBuffer =
            buffer.length > 0 ? parseTs(buffer[buffer.length - 1].fetched_at) : null;
          const startMs = lastInBuffer !== null ? lastInBuffer : fromTime - 60_000;
          const { data, error: selectError } = await supabase
            .from("cta_snapshots")
            .select("payload, fetched_at")
            .gt("fetched_at", new Date(startMs).toISOString())
            .order("fetched_at", { ascending: true })
            .limit(PLAYBACK_BUFFER_TARGET);
          if (cancelled || selectError || !data) return;
          // Filter for type safety; Supabase typing is loose.
          for (const row of data) {
            if (row.payload && row.fetched_at) {
              buffer.push(row as SnapshotRow);
            }
          }
        } finally {
          refillInFlight = false;
        }
      };

      // When the user seeks (clears buffer and asks for a new window),
      // we want the snapshot at-or-just-before the target time too so the
      // dot positions reflect that moment instead of waiting for the
      // next forward snapshot to land.
      const seekTo = async (targetTime: number) => {
        buffer.length = 0;
        const { data: priorList } = await supabase
          .from("cta_snapshots")
          .select("payload, fetched_at")
          .lte("fetched_at", new Date(targetTime).toISOString())
          .order("fetched_at", { ascending: false })
          .limit(1);
        if (cancelled) return;
        if (priorList && priorList[0]) {
          const row = priorList[0] as SnapshotRow;
          applyPayload(row.payload, targetTime, "supabase-seek");
        }
        await refillBuffer(targetTime);
      };

      const playbackTick = async () => {
        if (cancelled) return;
        const now = optsRef.current.getNow();
        const mode = optsRef.current.playbackMode;

        // Mode change.
        if (mode !== lastSeenMode) {
          lastSeenMode = mode;
          if (mode === "playback") {
            await seekTo(now);
          } else {
            // Just went live — drop buffer; realtime / latest paint takes over.
            buffer.length = 0;
            const { data } = await supabase
              .from("cta_snapshots")
              .select("payload, fetched_at")
              .order("fetched_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (!cancelled && data) {
              applyPayload(data.payload, Date.now(), "supabase-relive");
            }
          }
          lastSeenPlaybackTime = now;
          return;
        }

        if (mode !== "playback") return;

        // Seek detection — playback time jumped beyond what wall-clock
        // advance would explain. Reload the window around the new time.
        const delta = now - lastSeenPlaybackTime;
        if (delta < -SEEK_BACKWARD_TOLERANCE_MS || delta > SEEK_FORWARD_TOLERANCE_MS) {
          await seekTo(now);
          lastSeenPlaybackTime = now;
          return;
        }
        lastSeenPlaybackTime = now;

        // Apply any buffered snapshots whose timestamps the playback clock
        // has crossed. Multiple per tick is fine at high speeds.
        while (buffer.length > 0 && parseTs(buffer[0].fetched_at) <= now) {
          const snap = buffer.shift()!;
          applyPayload(snap.payload, now, "supabase-playback");
        }

        if (buffer.length < PLAYBACK_REFILL_THRESHOLD && !refillInFlight) {
          await refillBuffer(now);
        }
      };

      const scheduleTick = () => {
        if (cancelled) return;
        playbackTimeout = setTimeout(async () => {
          await playbackTick();
          scheduleTick();
        }, PLAYBACK_TICK_MS);
      };
      scheduleTick();

      return () => {
        cancelled = true;
        if (playbackTimeout) clearTimeout(playbackTimeout);
        void supabase.removeChannel(channel);
      };
    }

    // ─── No Supabase: local CTA proxy or mock ─────────────────────────────
    void startLocalPolling().then((ok) => {
      if (!ok && !cancelled) runMockLoop();
    });

    return () => {
      cancelled = true;
      if (mockTimeout) clearTimeout(mockTimeout);
      if (localPollTimeout) clearTimeout(localPollTimeout);
    };
  }, [supabase]);

  return {
    observations,
    mode,
    lastUpdated,
    error,
    earliestSnapshotMs,
    latestSnapshotMs,
    playbackAvailable,
  };
}
