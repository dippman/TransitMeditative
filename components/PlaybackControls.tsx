"use client";

import { useCallback, useRef } from "react";
import { PLAYBACK_SPEEDS, type PlaybackSpeed } from "@/hooks/usePlayback";

interface PlaybackControlsProps {
  mode: "live" | "playback";
  speed: PlaybackSpeed;
  paused: boolean;
  displayTimeMs: number;
  earliestSnapshotMs: number | null;
  latestSnapshotMs: number | null;
  onSeek: (timeMs: number) => void;
  onSetSpeed: (speed: PlaybackSpeed) => void;
  onSetPaused: (paused: boolean) => void;
  onGoLive: () => void;
}

const LIVE_THRESHOLD_MS = 60_000; // within 1 min of latest → treat as live

function formatTimeLabel(ms: number, latestMs: number | null): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (latestMs !== null) {
    const ago = Math.max(0, latestMs - ms);
    if (ago < 60_000) return `${date} ${time} (just now)`;
    if (ago < 3_600_000) {
      const m = Math.round(ago / 60_000);
      return `${date} ${time} (${m} min ago)`;
    }
    const h = Math.round(ago / 3_600_000);
    if (h < 48) return `${date} ${time} (${h}h ago)`;
  }
  return `${date} ${time}`;
}

export function PlaybackControls({
  mode,
  speed,
  paused,
  displayTimeMs,
  earliestSnapshotMs,
  latestSnapshotMs,
  onSeek,
  onSetSpeed,
  onSetPaused,
  onGoLive,
}: PlaybackControlsProps) {
  const trackRef = useRef<HTMLDivElement>(null);

  // Effective bounds. If we have no data yet, use a 14-day window ending now
  // as a placeholder so the bar isn't empty.
  const nowMs = Date.now();
  const minMs = earliestSnapshotMs ?? nowMs - 14 * 24 * 60 * 60_000;
  const maxMs = latestSnapshotMs ?? nowMs;
  const span = Math.max(1, maxMs - minMs);

  const isLive = mode === "live";
  const caughtUp =
    latestSnapshotMs !== null &&
    displayTimeMs >= latestSnapshotMs - LIVE_THRESHOLD_MS;

  // The thumb position. In live mode it sits at the right edge; in
  // playback mode it reflects displayTimeMs.
  const thumbT = isLive
    ? 1
    : Math.max(0, Math.min(1, (displayTimeMs - minMs) / span));

  const handleScrub = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const target = minMs + ratio * span;
      if (latestSnapshotMs !== null && target >= latestSnapshotMs - LIVE_THRESHOLD_MS) {
        onGoLive();
      } else {
        onSeek(target);
      }
    },
    [minMs, span, latestSnapshotMs, onSeek, onGoLive],
  );

  const onTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      handleScrub(e.clientX);
    },
    [handleScrub],
  );
  const onTrackPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.buttons === 0) return;
      handleScrub(e.clientX);
    },
    [handleScrub],
  );

  // The pause/play button only makes sense in playback mode.
  const playPauseLabel = paused ? "▶" : "❚❚";

  return (
    <div
      className="absolute left-1/2 -translate-x-1/2 z-10 flex flex-col items-stretch gap-2"
      style={{
        // Sit just above LineControls (40px button + 16px gap) and clear
        // the iOS toolbar / home indicator with the safe-area inset.
        bottom: "calc(4.5rem + env(safe-area-inset-bottom))",
        // Cap at 360px on desktop; on mobile shrink to fit the viewport.
        width: "min(360px, calc(100vw - 2rem))",
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top row: time label + LIVE badge */}
      <div
        className="flex items-center justify-between px-3 py-1.5 rounded-full text-xs"
        style={{
          background: "rgba(8, 10, 16, 0.7)",
          border: "1px solid rgba(255,255,255,0.08)",
          backdropFilter: "blur(8px)",
          color: "rgba(255,255,255,0.85)",
        }}
      >
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatTimeLabel(displayTimeMs, latestSnapshotMs)}
        </span>
        {isLive ? (
          <span
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest"
            style={{ color: "#7ee787" }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "#7ee787",
                boxShadow: "0 0 8px #7ee78788",
              }}
            />
            Live
          </span>
        ) : (
          <button
            type="button"
            onClick={onGoLive}
            className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full transition-colors"
            style={{
              color: "rgba(255,255,255,0.6)",
              border: "1px solid rgba(255,255,255,0.18)",
            }}
            title={
              caughtUp
                ? "Caught up to live — click to resume realtime"
                : "Jump to current time"
            }
          >
            Go live
          </button>
        )}
      </div>

      {/* Scrubber */}
      <div
        ref={trackRef}
        className="relative cursor-pointer"
        style={{
          height: 22,
          padding: "9px 0",
        }}
        onPointerDown={onTrackPointerDown}
        onPointerMove={onTrackPointerMove}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: "50%",
            transform: "translateY(-50%)",
            height: 3,
            borderRadius: 999,
            background: "rgba(255,255,255,0.10)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            width: `${thumbT * 100}%`,
            top: "50%",
            transform: "translateY(-50%)",
            height: 3,
            borderRadius: 999,
            background: isLive ? "#7ee787" : "rgba(255,255,255,0.55)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: `calc(${thumbT * 100}% - 6px)`,
            top: "50%",
            transform: "translateY(-50%)",
            width: 12,
            height: 12,
            borderRadius: "50%",
            background: isLive ? "#7ee787" : "#ffffff",
            boxShadow: isLive
              ? "0 0 10px #7ee78788"
              : "0 0 6px rgba(255,255,255,0.5)",
          }}
        />
      </div>

      {/* Bottom row: play/pause + speed pills */}
      <div
        className="flex items-center justify-between px-2 py-1.5 rounded-full"
        style={{
          background: "rgba(8, 10, 16, 0.5)",
          border: "1px solid rgba(255,255,255,0.06)",
          backdropFilter: "blur(8px)",
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (isLive) return; // play/pause only meaningful in playback
            onSetPaused(!paused);
          }}
          disabled={isLive}
          className="text-xs px-2.5 py-1 rounded-full transition-colors"
          style={{
            color: isLive ? "rgba(255,255,255,0.25)" : "#fff",
            background: isLive ? "transparent" : "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.15)",
            minWidth: 32,
          }}
          title={isLive ? "Live mode" : paused ? "Resume playback" : "Pause"}
        >
          {playPauseLabel}
        </button>

        <div className="flex items-center gap-1">
          <span className="text-[10px] uppercase tracking-widest text-white/40 px-1">
            Speed
          </span>
          {PLAYBACK_SPEEDS.map((s) => {
            const active = s === speed && !isLive;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onSetSpeed(s)}
                disabled={isLive}
                className="text-[11px] px-2 py-0.5 rounded-full transition-colors"
                style={{
                  color: isLive
                    ? "rgba(255,255,255,0.25)"
                    : active
                      ? "#fff"
                      : "rgba(255,255,255,0.55)",
                  background: active ? "rgba(255,255,255,0.12)" : "transparent",
                  border: `1px solid ${active ? "rgba(255,255,255,0.25)" : "transparent"}`,
                }}
              >
                {s}×
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
