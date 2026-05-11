"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Discrete speed steps for the UI. Picked to cover "real-time browsing"
// (1×, 2×) and "see a whole day quickly" (30× → full 24h in 48 minutes).
export const PLAYBACK_SPEEDS = [1, 2, 5, 10, 30] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export interface UsePlaybackResult {
  // Read-only state (re-renders the UI).
  mode: "live" | "playback";
  speed: PlaybackSpeed;
  paused: boolean;
  // Display-only playback time. Updated 4× per second; do NOT use this
  // for the render clock — use getNow() instead.
  displayTimeMs: number;

  // Read-the-clock-now (cheap, ref-backed). Render code reads this each
  // RAF frame so it doesn't depend on re-render cadence.
  getNow: () => number;

  // Controls.
  seek: (timeMs: number) => void;       // enter playback mode at this instant
  setSpeed: (speed: PlaybackSpeed) => void;
  setPaused: (paused: boolean) => void;
  goLive: () => void;
}

interface ClockState {
  mode: "live" | "playback";
  speed: PlaybackSpeed;
  paused: boolean;
  // Anchors: at wall-clock anchorWallMs, the playback clock was
  // anchorPlaybackMs. Between anchors, playback time advances at speed×
  // wall-clock. Reanchor on every control change so motion is continuous.
  anchorPlaybackMs: number;
  anchorWallMs: number;
}

export function usePlayback(): UsePlaybackResult {
  const [mode, setModeState] = useState<"live" | "playback">("live");
  const [speed, setSpeedState] = useState<PlaybackSpeed>(1);
  const [paused, setPausedState] = useState(false);
  const [displayTimeMs, setDisplayTimeMs] = useState(() => Date.now());

  const clockRef = useRef<ClockState>({
    mode: "live",
    speed: 1,
    paused: false,
    anchorPlaybackMs: Date.now(),
    anchorWallMs: Date.now(),
  });

  const getNow = useCallback(() => {
    const c = clockRef.current;
    if (c.mode === "live") return Date.now();
    if (c.paused) return c.anchorPlaybackMs;
    return c.anchorPlaybackMs + (Date.now() - c.anchorWallMs) * c.speed;
  }, []);

  const reanchor = useCallback(() => {
    const c = clockRef.current;
    c.anchorPlaybackMs = getNow();
    c.anchorWallMs = Date.now();
  }, [getNow]);

  const seek = useCallback((timeMs: number) => {
    const c = clockRef.current;
    c.mode = "playback";
    c.anchorPlaybackMs = timeMs;
    c.anchorWallMs = Date.now();
    setModeState("playback");
    setDisplayTimeMs(timeMs);
  }, []);

  const setSpeed = useCallback(
    (s: PlaybackSpeed) => {
      reanchor();
      clockRef.current.speed = s;
      setSpeedState(s);
    },
    [reanchor],
  );

  const setPaused = useCallback(
    (p: boolean) => {
      reanchor();
      clockRef.current.paused = p;
      setPausedState(p);
    },
    [reanchor],
  );

  const goLive = useCallback(() => {
    clockRef.current.mode = "live";
    clockRef.current.paused = false;
    setModeState("live");
    setPausedState(false);
    setDisplayTimeMs(Date.now());
  }, []);

  // Display tick: 4 Hz is fine for the time readout / scrubber thumb.
  // Render loop reads getNow() at 60 Hz directly from the ref.
  useEffect(() => {
    const i = setInterval(() => setDisplayTimeMs(getNow()), 250);
    return () => clearInterval(i);
  }, [getNow]);

  return {
    mode,
    speed,
    paused,
    displayTimeMs,
    getNow,
    seek,
    setSpeed,
    setPaused,
    goLive,
  };
}
