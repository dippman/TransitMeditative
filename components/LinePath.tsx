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

// Sample the rendered path at PATH_SAMPLES evenly-spaced t values and find,
// for each station, the t at which the path is closest to that station's
// schematic point. Returns a Map keyed by CTA mapid so the waypoint
// interpolator can resolve `nextStaId` directly to a t value on the rendered
// curve — not on the index-based control-point grid.
const PATH_SAMPLES = 600;
function sampleStationTs(
  pathEl: SVGPathElement,
  stations: ReadonlyArray<Station>,
): Map<string, number> {
  const total = pathEl.getTotalLength();
  if (total === 0) return new Map();
  const result = new Map<string, number>();
  // Pre-compute the sampled points once per line.
  const xs = new Float32Array(PATH_SAMPLES + 1);
  const ys = new Float32Array(PATH_SAMPLES + 1);
  for (let i = 0; i <= PATH_SAMPLES; i++) {
    const p = pathEl.getPointAtLength((i / PATH_SAMPLES) * total);
    xs[i] = p.x;
    ys[i] = p.y;
  }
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
    result.set(st.ctaMapId, bestIdx / PATH_SAMPLES);
  }
  return result;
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
  // CTA mapid -> rendered-path t, populated when the path mounts. Empty
  // until the path element is available; observations that arrive before
  // that fall back to fallbackT-driven motion.
  const stationTLookupRef = useRef<Map<string, number>>(new Map());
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

  // Build the station-t lookup once the path is in the DOM. Re-run if the
  // line definition changes (it doesn't in practice, but cheap to be safe).
  useEffect(() => {
    if (!isActive) return;
    const pathEl = pathRef.current;
    if (!pathEl) return;
    // getTotalLength returns 0 before the path is laid out on the first
    // tick after mount — defer once if so.
    const build = () => {
      const sampled = sampleStationTs(pathEl, line.stations);
      if (sampled.size > 0) stationTLookupRef.current = sampled;
    };
    build();
    if (stationTLookupRef.current.size === 0) {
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
  // No React updates, no per-frame accumulation.
  useEffect(() => {
    if (!isActive) return;
    const pathEl = pathRef.current;
    if (!pathEl) return;

    let totalLength = pathEl.getTotalLength();
    if (totalLength === 0) {
      requestAnimationFrame(() => {
        totalLength = pathEl.getTotalLength();
      });
    }

    let rafId = 0;

    const tick = () => {
      const now = getNowRef.current ? getNowRef.current() : Date.now();
      const stationTs = stationTLookupRef.current;
      const onCrossing = crossingCbRef.current;
      let firedThisFrame = false;
      for (const state of statesRef.current.values()) {
        advanceTrainState(state, now);
        // Station-crossing detection. A station t lying strictly between
        // prevRenderedT and currentT was crossed this frame. We fire at
        // most one crossing event per line per frame (the audio layer
        // throttles further); breaking after the first hit per line is
        // a free correctness optimization, not a behavioral one.
        if (onCrossing && !firedThisFrame && state.prevRenderedT !== state.currentT) {
          const lo = Math.min(state.prevRenderedT, state.currentT);
          const hi = Math.max(state.prevRenderedT, state.currentT);
          for (const t of stationTs.values()) {
            if (t > lo && t <= hi) {
              onCrossing(line.id);
              firedThisFrame = true;
              break;
            }
          }
        }
        const point = pathEl.getPointAtLength(state.currentT * totalLength);
        const group = trainGroupRefs.current.get(state.rn);
        if (group) {
          group.setAttribute("transform", `translate(${point.x},${point.y})`);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [pathD, isActive]);

  if (!isActive) return null;

  const dataState = isHovered ? "hovered" : isDimmed ? "dimmed" : undefined;

  return (
    <g
      data-line={line.id}
      data-tp-state={dataState}
      onMouseEnter={() => onHoverChange(line.id)}
      onMouseLeave={() => onHoverChange(null)}
    >
      <path
        d={pathD}
        stroke={line.glow}
        strokeWidth={4}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter="url(#line-glow)"
        pointerEvents="none"
        className="tp-breathe-glow"
      />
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
