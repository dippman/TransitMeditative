"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LinePath } from "@/components/LinePath";
import { ZoomControls } from "@/components/ZoomControls";
import { LineControls } from "@/components/LineControls";
import { SoundControls } from "@/components/SoundControls";
import { PlaybackControls } from "@/components/PlaybackControls";
import { LINES } from "@/lib/lines/paths";
import { LOOP } from "@/lib/lines/loop";
import { THEMES_BY_ID, type ThemeId } from "@/lib/audio/themes";
import { usePanZoom, type ViewBox } from "@/hooks/usePanZoom";
import { useTrainPositions } from "@/hooks/useTrainPositions";
import { useAudio } from "@/hooks/useAudio";
import { usePlayback } from "@/hooks/usePlayback";

// Bounding box of the schematic content (derived once from paths.ts).
// Used to center the initial viewBox no matter the screen aspect.
const CONTENT = { minX: 30, maxX: 620, minY: 20, maxY: 950 } as const;
const CONTENT_CX = (CONTENT.minX + CONTENT.maxX) / 2;
const CONTENT_CY = (CONTENT.minY + CONTENT.maxY) / 2;
const CONTENT_W = CONTENT.maxX - CONTENT.minX;
const CONTENT_H = CONTENT.maxY - CONTENT.minY;
const CONTENT_ASPECT = CONTENT_W / CONTENT_H;
const FIT_PADDING = 1.05;

// Choose a viewBox whose aspect matches the container so we don't letterbox.
// The content sits in the middle band; the rest is dark backdrop.
function fitViewBox(containerAspect: number): ViewBox {
  let w: number;
  let h: number;
  if (containerAspect >= CONTENT_ASPECT) {
    h = CONTENT_H * FIT_PADDING;
    w = h * containerAspect;
  } else {
    w = CONTENT_W * FIT_PADDING;
    h = w / containerAspect;
  }
  return { x: CONTENT_CX - w / 2, y: CONTENT_CY - h / 2, w, h };
}

export function TransitCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [initialViewBox, setInitialViewBox] = useState<ViewBox>(() =>
    fitViewBox(16 / 9),
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      setInitialViewBox(fitViewBox(rect.width / rect.height));
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const {
    svgRef,
    viewBoxStr,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    zoomIn,
    zoomOut,
    reset,
  } = usePanZoom(initialViewBox);

  // All lines start visible; toggle from the bottom controls.
  const [activeLines, setActiveLines] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(LINES.map((l) => [l.id, true])),
  );
  const [hoveredLine, setHoveredLine] = useState<string | null>(null);

  // Audio: active theme + per-line voice + mute. Selecting a theme
  // overwrites lineVoices wholesale (per-line picker can still override
  // afterward, until the next theme switch).
  const [theme, setThemeState] = useState<ThemeId>("meditative");
  const [lineVoices, setLineVoices] = useState<Record<string, string>>(
    () => ({ ...THEMES_BY_ID.get("meditative")!.instrumentation }),
  );
  const [muted, setMuted] = useState(false);

  const lineBaseFrequencies = useMemo(
    () => Object.fromEntries(LINES.map((l) => [l.id, l.baseFrequency])),
    [],
  );

  const { trigger, preview, ensureStarted } = useAudio({
    lineVoices,
    lineBaseFrequencies,
    muted,
    masterVolume: 0.25,
  });

  const handleThemeChange = useCallback((next: ThemeId) => {
    const t = THEMES_BY_ID.get(next);
    if (!t) return;
    setThemeState(next);
    setLineVoices({ ...t.instrumentation });
  }, []);

  const handleLineVoiceChange = useCallback(
    (lineId: string, voiceId: string) => {
      setLineVoices((prev) => ({ ...prev, [lineId]: voiceId }));
    },
    [],
  );

  const handleUserGesture = useCallback(() => {
    void ensureStarted();
  }, [ensureStarted]);

  // Auto-resume on the first user gesture anywhere on the page. Covers
  // direct loads of /visualize that bypassed the start screen — the
  // AudioContext stays suspended otherwise.
  useEffect(() => {
    const onFirstGesture = () => {
      void ensureStarted();
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: false });
    window.addEventListener("keydown", onFirstGesture, { once: false });
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
    };
  }, [ensureStarted]);

  const toggleLine = useCallback(
    (id: string) => {
      handleUserGesture();
      setActiveLines((prev) => ({ ...prev, [id]: !prev[id] }));
    },
    [handleUserGesture],
  );

  const playback = usePlayback();
  const {
    observations,
    earliestSnapshotMs,
    latestSnapshotMs,
    playbackAvailable,
  } = useTrainPositions({
    playbackMode: playback.mode,
    getNow: playback.getNow,
  });

  // Hide-UI toggle. Fades the overlay controls out; the eye button itself
  // stays visible so the user can bring them back.
  const [uiHidden, setUiHidden] = useState(false);

  return (
    <div ref={containerRef} className="relative w-full h-full select-none">
      <svg
        ref={svgRef}
        viewBox={viewBoxStr}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full block"
        style={{ touchAction: "none", cursor: "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        role="img"
        aria-label="Schematic visualization of Chicago CTA rail lines"
      >
        <defs>
          <radialGradient
            id="bg"
            gradientUnits="userSpaceOnUse"
            cx={CONTENT_CX}
            cy={CONTENT_CY + 40}
            r={700}
          >
            <stop offset="0%" stopColor="#0c1018" />
            <stop offset="55%" stopColor="#06080e" />
            <stop offset="100%" stopColor="#020308" />
          </radialGradient>
          {/* Glow effects now use stacked semi-transparent strokes / circles
              instead of feGaussianBlur — mobile GPUs rasterize SVG filters
              poorly, and the stacked approach is visually indistinguishable
              at the widths we use. */}
        </defs>

        {/* Oversized background so panning/zooming never reveals raw page bg. */}
        <rect
          x={-2000}
          y={-2000}
          width={5000}
          height={5000}
          fill="url(#bg)"
        />

        {/* Downtown Loop outline behind the lines — subtle, breathes. */}
        <rect
          x={LOOP.x}
          y={LOOP.y}
          width={LOOP.width}
          height={LOOP.height}
          rx={LOOP.rx}
          ry={LOOP.rx}
          fill="none"
          stroke="#3a4458"
          strokeWidth={1}
          className="tp-breathe-loop"
        />

        {LINES.map((line) => (
          <LinePath
            key={line.id}
            line={line}
            observations={observations[line.id] ?? []}
            isActive={activeLines[line.id]}
            isHovered={hoveredLine === line.id}
            isDimmed={hoveredLine !== null && hoveredLine !== line.id}
            onHoverChange={setHoveredLine}
            onStationCrossing={trigger}
            getNow={playback.getNow}
          />
        ))}
      </svg>

      {/* Hideable overlay group. A static-positioned wrapper that fades on
          uiHidden; children keep their own absolute positioning relative to
          the canvas container. */}
      <div
        style={{
          opacity: uiHidden ? 0 : 1,
          pointerEvents: uiHidden ? "none" : "auto",
          transition: "opacity 280ms ease",
        }}
        aria-hidden={uiHidden}
      >
        <SoundControls
          lines={LINES}
          theme={theme}
          onThemeChange={handleThemeChange}
          lineVoices={lineVoices}
          onLineVoiceChange={handleLineVoiceChange}
          muted={muted}
          onMuteChange={setMuted}
          onPreview={preview}
          onUserGesture={handleUserGesture}
        />
        <LineControls
          lines={LINES}
          activeLines={activeLines}
          hoveredLine={hoveredLine}
          onToggle={toggleLine}
          onHoverChange={setHoveredLine}
        />
        {playbackAvailable && (
          <PlaybackControls
            mode={playback.mode}
            speed={playback.speed}
            paused={playback.paused}
            displayTimeMs={playback.displayTimeMs}
            earliestSnapshotMs={earliestSnapshotMs}
            latestSnapshotMs={latestSnapshotMs}
            onSeek={playback.seek}
            onSetSpeed={playback.setSpeed}
            onSetPaused={playback.setPaused}
            onGoLive={playback.goLive}
          />
        )}
        <ZoomControls onZoomIn={zoomIn} onZoomOut={zoomOut} onReset={reset} />
      </div>

      {/* Always-visible UI toggle. Stays outside the fading group. */}
      <button
        type="button"
        aria-label={uiHidden ? "Show interface" : "Hide interface"}
        aria-pressed={uiHidden}
        title={uiHidden ? "Show interface" : "Hide interface"}
        onClick={() => setUiHidden((v) => !v)}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-4 left-4 z-20 w-10 h-10 flex items-center justify-center rounded-full border border-white/15 bg-black/45 backdrop-blur-sm text-white/70 hover:border-white/60 hover:text-white/95 active:bg-white/10 transition-colors"
      >
        {uiHidden ? (
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
            <line x1="2" y1="2" x2="22" y2="22" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}
