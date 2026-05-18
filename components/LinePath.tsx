"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Line, Station } from "@/lib/lines/paths";
import { catmullRomToSvgPath } from "@/lib/spline";
import {
  advanceTrainState,
  applyObservation,
  createTrainState,
  type TrainObservation,
  type TrainState,
} from "@/lib/interpolation";
import { StationMarker } from "@/components/StationMarker";
import { TrainDot } from "@/components/TrainDot";

interface LinePathProps {
  line: Line;
  observations: TrainObservation[];
  isActive: boolean;
  isHovered: boolean;
  isDimmed: boolean;
  onHoverChange: (id: string | null) => void;
  // Called once per RAF frame in which any train on this line crosses a
  // station — the audio layer is expected to throttle so this can fire
  // freely. Pass `null`/undefined to disable.
  onStationCrossing?: (lineId: string) => void;
  // Render clock. Live mode returns Date.now(); playback mode returns
  // the playback-clock time. Default to Date.now() so callers that don't
  // care about playback keep working.
  getNow?: () => number;
}

// Stable per-train pulse delay so animations don't reset every poll. Hash
// the run number so trains keep the same pulse offset across renders.
function pulseDelayFor(rn: string): number {
  let hash = 0;
  for (let i = 0; i < rn.length; i++) {
    hash = (hash * 31 + rn.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 260) / 100; // 0.00 .. 2.59 s
}

// Pre-sampled rendered path. We sample once on mount via `getPointAtLength`
// (which is slow on mobile) and from then on the RAF loop reads from these
// `Float32Array`s with array indexing + linear interpolation. That trades
// one O(n) build for O(1) per-train per-frame lookups, eliminating what
// used to be the dominant per-frame cost on mobile.
interface PathSamples {
  xs: Float32Array;
  ys: Float32Array;
}

const PATH_SAMPLES = 600;

function samplePath(
  pathEl: SVGPathElement,
  stations: ReadonlyArray<Station>,
): { samples: PathSamples; stationT: Map<string, number> } | null {
  const total = pathEl.getTotalLength();
  if (total === 0) return null;
  const xs = new Float32Array(PATH_SAMPLES + 1);
  const ys = new Float32Array(PATH_SAMPLES + 1);
  for (let i = 0; i <= PATH_SAMPLES; i++) {
    const p = pathEl.getPointAtLength((i / PATH_SAMPLES) * total);
    xs[i] = p.x;
    ys[i] = p.y;
  }
  const stationT = new Map<string, number>();
  for (const st of stations) {
    const [sx, sy] = st.point;
    let bestDist = Infinity;
    let bestIdx = 0;
    for (let i = 0; i <= PATH_SAMPLES; i++) {
      const dx = xs[i] - sx;
      const dy = ys[i] - sy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    stationT.set(st.ctaMapId, bestIdx / PATH_SAMPLES);
  }
  return { samples: { xs, ys }, stationT };
}

export function LinePath({
  line,
  observations,
  isActive,
  isHovered,
  isDimmed,
  onHoverChange,
  onStationCrossing,
  getNow,
}: LinePathProps) {
  const pathRef = useRef<SVGPathElement | null>(null);
  // Active TrainState per run number. Survives across renders so the
  // interpolation has continuity. Ref-stored so per-frame updates don't
  // trigger React re-renders.
  const statesRef = useRef<Map<string, TrainState>>(new Map());
  const trainGroupRefs = useRef<Map<string, SVGGElement>>(new Map());
  // CTA mapid -> rendered-path t, populated when the path mounts.
  const stationTLookupRef = useRef<Map<string, number>>(new Map());
  // Pre-sampled (x, y) along the rendered curve. The RAF loop reads from
  // these instead of calling getPointAtLength every frame.
  const pathSamplesRef = useRef<PathSamples | null>(null);
  // Latest crossing callback, read each frame so the RAF closure isn't
  // recreated when the parent passes a new function identity.
  const crossingCbRef = useRef<typeof onStationCrossing>(undefined);
  crossingCbRef.current = onStationCrossing;
  // Same trick for the render clock — playback mode swaps Date.now() for
  // a playback-time getter, and we don't want to tear down the RAF loop
  // every time the parent re-renders.
  const getNowRef = useRef<typeof getNow>(undefined);
  getNowRef.current = getNow;

  const pathD = useMemo(
    () => catmullRomToSvgPath(line.controlPoints),
    [line.controlPoints],
  );

  // Build samples + station-t lookup once the path is in the DOM. Defer
  // by one frame if getTotalLength reports 0 (pre-layout).
  useEffect(() => {
    if (!isActive) return;
    const pathEl = pathRef.current;
    if (!pathEl) return;
    const build = () => {
      const result = samplePath(pathEl, line.stations);
      if (result) {
        pathSamplesRef.current = result.samples;
        stationTLookupRef.current = result.stationT;
      }
    };
    build();
    if (!pathSamplesRef.current) {
      const raf = requestAnimationFrame(build);
      return () => cancelAnimationFrame(raf);
    }
  }, [line.stations, isActive, pathD]);

  // Fold each fresh observation set into the per-train states. New trains
  // get bootstrapped via createTrainState; departed trains drop out of
  // the map. Each observation's nextStaMapId is resolved to a rendered-path
  // t-value here, where the lookup lives.
  useEffect(() => {
    if (!isActive) return;
    const now = getNowRef.current ? getNowRef.current() : Date.now();
    const states = statesRef.current;
    const lookup = stationTLookupRef.current;
    const seen = new Set<string>();
    for (const raw of observations) {
      seen.add(raw.rn);
      const resolved: TrainObservation = {
        ...raw,
        nextStaT:
          raw.nextStaMapId !== null
            ? (lookup.get(raw.nextStaMapId) ?? null)
            : null,
      };
      const existing = states.get(raw.rn);
      if (existing) applyObservation(existing, resolved, now);
      else states.set(raw.rn, createTrainState(resolved, now));
    }
    for (const rn of Array.from(states.keys())) {
      if (!seen.has(rn)) states.delete(rn);
    }
  }, [observations, isActive]);

  // RAF loop: per frame, recompute each train's position from the current
  // segment's anchor/target and mutate the group's transform directly.
  // No React updates, no per-frame accumulation, no per-train allocation.
  useEffect(() => {
    if (!isActive) return;
    let rafId = 0;

    const tick = () => {
      const samples = pathSamplesRef.current;
      const now = getNowRef.current ? getNowRef.current() : Date.now();
      const onCrossing = crossingCbRef.current;
      let firedThisFrame = false;
      const stationTs = stationTLookupRef.current;

      // If samples aren't ready yet (first frame after mount), just
      // schedule the next frame — the path-sample effect will populate
      // them shortly.
      if (samples) {
        const xs = samples.xs;
        const ys = samples.ys;
        const max = xs.length - 1;

        for (const state of statesRef.current.values()) {
          advanceTrainState(state, now);

          if (
            onCrossing &&
            !firedThisFrame &&
            state.prevRenderedT !== state.currentT
          ) {
            const lo =
              state.prevRenderedT < state.currentT
                ? state.prevRenderedT
                : state.currentT;
            const hi =
              state.prevRenderedT < state.currentT
                ? state.currentT
                : state.prevRenderedT;
            for (const t of stationTs.values()) {
              if (t > lo && t <= hi) {
                onCrossing(line.id);
                firedThisFrame = true;
                break;
              }
            }
          }

          // Cached-sample lookup + linear interp. Hot path; no allocations.
          let t = state.currentT;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const f = t * max;
          const idx = f >= max ? max - 1 : f < 0 ? 0 : f | 0;
          const frac = f - idx;
          const x = xs[idx] + (xs[idx + 1] - xs[idx]) * frac;
          const y = ys[idx] + (ys[idx + 1] - ys[idx]) * frac;

          const group = trainGroupRefs.current.get(state.rn);
          if (group) {
            group.setAttribute("transform", `translate(${x},${y})`);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [pathD, isActive, line.id]);

  if (!isActive) return null;

  const dataState = isHovered ? "hovered" : isDimmed ? "dimmed" : undefined;

  return (
    <g
      data-line={line.id}
      data-tp-state={dataState}
      onMouseEnter={() => onHoverChange(line.id)}
      onMouseLeave={() => onHoverChange(null)}
    >
      {/* Glow halo. Two stacked semi-transparent strokes give a soft
          falloff without an feGaussianBlur filter — the filtered version
          was the main mobile-rasterization cost. The group's opacity is
          modulated by the existing tp-breathe-glow animation. */}
      <g className="tp-breathe-glow" pointerEvents="none">
        <path
          d={pathD}
          stroke={line.glow}
          strokeWidth={10}
          strokeOpacity={0.18}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={pathD}
          stroke={line.glow}
          strokeWidth={5}
          strokeOpacity={0.45}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        ref={pathRef}
        d={pathD}
        stroke={line.color}
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
        className="tp-breathe-main"
      />
      <path
        d={pathD}
        stroke="transparent"
        strokeWidth={20}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="stroke"
      />

      <g>
        {line.stations.map((station) => (
          <StationMarker
            key={station.id}
            x={station.point[0]}
            y={station.point[1]}
            color={line.color}
            name={station.name}
          />
        ))}
      </g>

      <g>
        {observations.map((obs) => (
          <g
            key={obs.rn}
            ref={(el) => {
              if (el) trainGroupRefs.current.set(obs.rn, el);
              else trainGroupRefs.current.delete(obs.rn);
            }}
          >
            <TrainDot
              color={line.color}
              glow={line.glow}
              pulseDelaySeconds={pulseDelayFor(obs.rn)}
            />
          </g>
        ))}
      </g>

      <g aria-hidden>
        {line.stations.map((station) => (
          <text
            key={`${station.id}-label`}
            x={station.point[0] + 7}
            y={station.point[1] + 2.5}
            fill={line.color}
            className="tp-station-label"
          >
            {station.name}
          </text>
        ))}
      </g>
    </g>
  );
}
