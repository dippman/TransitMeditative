// Waypoint-driven train motion with speed clamping and smoothstep easing.
//
// Each CTA observation gives us (a) the train's reported position via
// lat/lon → fallbackT, (b) its next station's t-value on the rendered
// path, and (c) the predicted arrival time there. From these we build a
// segment (anchorT, anchorTime) → (targetT, targetTime). Position within
// the segment follows `smoothstep` (3x² − 2x³): velocity is zero at both
// ends, peaking in the middle. Trains visibly decelerate into every
// station, park cleanly at the platform, and accelerate smoothly out
// again — no velocity kink, no overshoot.
//
// Two guards tame CTA's noisier predictions:
//
//   - **Speed clamp.** If the implied segment speed exceeds MAX_SPEED,
//     stretch targetTime until it matches. Predictions like "arrive in 5s
//     at a station that's a quarter of the line away" don't trigger
//     visible dashes; they just become lateness.
//   - **Backward-hold.** If a new poll's target sits just behind currentT
//     in the previous direction of motion, hold position instead of
//     snapping the dot backward. Catches minor CTA prediction noise.

export interface TrainObservation {
  rn: string;
  // Path-t fallback derived from lat/lon. Used as the anchor position when
  // we don't have a usable prdt, and as a sanity check otherwise.
  fallbackT: number;
  // ms-epoch timestamps. Null when CTA omitted prdt/arrT (terminals or
  // freshly-spawned trains).
  prdtMs: number | null;
  arrTMs: number | null;
  // CTA mapid of the next station. Caller resolves it to a t-value on the
  // line's rendered path before passing it in.
  nextStaT: number | null;
  // Carried through for diagnostics / future use.
  nextStaMapId: string | null;
  approaching: boolean;
  delayed: boolean;
}

export interface TrainState {
  rn: string;
  // The two anchors of the current segment, in path-t and wall-clock ms.
  anchorT: number;
  anchorTime: number;
  targetT: number;
  targetTime: number;
  // Most recently observed next-station mapid. Used for diagnostics now —
  // the segment refresh logic no longer special-cases unchanged stations.
  lastNextStaMapId: string | null;
  approaching: boolean;
  delayed: boolean;
  // Cached rendered position, written each frame by advanceTrainState.
  currentT: number;
  // The previous frame's currentT, written before currentT is overwritten.
  // Crossing detection: a station t in [prevRenderedT, currentT] (or the
  // reversed interval for backward motion) was just crossed this frame.
  prevRenderedT: number;
}

// If the new observation says the train sits more than this far from where
// we have it, treat it as a respawn (CTA reuses run numbers) and snap.
const TELEPORT_DELTA = 0.4;

// When ETA data is missing (terminal stop, brand-new train), glide to the
// new fallback position over this fixed window.
const FALLBACK_SEGMENT_MS = 30_000;

// Upper bound on segment AVERAGE speed in normalized-path-t per ms. With
// smoothstep easing, peak speed (mid-segment) is 1.5× the average, so the
// dot's instantaneous velocity peaks at ~3e-6 t/ms ≈ one station per 17s.
// That's still ~7× real CTA pace, generous enough to never clamp normal
// motion, but tight enough to keep absurd "arrive in 5s" predictions
// from producing visible dashes.
const MAX_SPEED_T_PER_MS = 2e-6;

// If a new segment's target is behind currentT by less than this (in the
// last-known direction of motion), assume CTA prediction noise reversed
// briefly and hold position instead of snapping the dot backward.
const BACKWARD_HOLD_DELTA = 0.04;

// Smoothstep easing. f(0)=0, f(1)=1, f'(0)=f'(1)=0 — zero velocity at
// both ends of every segment. The dot decelerates into each station, sits
// cleanly at the platform when p reaches 1, and accelerates back out when
// the next poll seeds a new segment.
function smoothstep(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

// Given a candidate segment, lengthen targetTime if the implied speed
// exceeds MAX_SPEED_T_PER_MS. Returns the (possibly stretched) targetTime;
// other fields are unchanged.
function clampedTargetTime(
  anchorT: number,
  targetT: number,
  anchorTime: number,
  targetTime: number,
): number {
  const distance = Math.abs(targetT - anchorT);
  if (distance === 0) return targetTime;
  const minSpan = distance / MAX_SPEED_T_PER_MS;
  const proposedSpan = targetTime - anchorTime;
  if (proposedSpan < minSpan) return anchorTime + minSpan;
  return targetTime;
}

function deriveSegment(
  obs: TrainObservation,
  now: number,
): { anchorT: number; anchorTime: number; targetT: number; targetTime: number } {
  if (
    obs.prdtMs !== null &&
    obs.arrTMs !== null &&
    obs.nextStaT !== null &&
    obs.arrTMs > obs.prdtMs
  ) {
    const anchorTime = obs.prdtMs <= now ? obs.prdtMs : now;
    const targetTime = clampedTargetTime(
      obs.fallbackT,
      obs.nextStaT,
      anchorTime,
      obs.arrTMs,
    );
    return {
      anchorT: obs.fallbackT,
      anchorTime,
      targetT: obs.nextStaT,
      targetTime,
    };
  }
  return {
    anchorT: obs.fallbackT,
    anchorTime: now,
    targetT: obs.fallbackT,
    targetTime: now + FALLBACK_SEGMENT_MS,
  };
}

export function createTrainState(
  obs: TrainObservation,
  now: number,
): TrainState {
  const seg = deriveSegment(obs, now);
  return {
    rn: obs.rn,
    anchorT: seg.anchorT,
    anchorTime: seg.anchorTime,
    targetT: seg.targetT,
    targetTime: seg.targetTime,
    lastNextStaMapId: obs.nextStaMapId,
    approaching: obs.approaching,
    delayed: obs.delayed,
    currentT: obs.fallbackT,
    prevRenderedT: obs.fallbackT,
  };
}

// Fold a fresh observation into an existing state. Three cases:
//   - Teleport: snap.
//   - ETA available: re-anchor at currentT and target the new station; the
//     speed clamp and backward-hold guard prevent visible jolts when the
//     new segment would have an absurd velocity or a slight reversal.
//   - No ETA: glide to fallbackT over the fallback window.
export function applyObservation(
  state: TrainState,
  obs: TrainObservation,
  now: number,
): void {
  const gap = obs.fallbackT - state.currentT;
  if (Math.abs(gap) > TELEPORT_DELTA) {
    const seg = deriveSegment(obs, now);
    state.anchorT = seg.anchorT;
    state.anchorTime = seg.anchorTime;
    state.targetT = seg.targetT;
    state.targetTime = seg.targetTime;
    state.currentT = obs.fallbackT;
    state.prevRenderedT = obs.fallbackT;
    state.lastNextStaMapId = obs.nextStaMapId;
    state.approaching = obs.approaching;
    state.delayed = obs.delayed;
    return;
  }

  const haveEta =
    obs.prdtMs !== null &&
    obs.arrTMs !== null &&
    obs.nextStaT !== null &&
    obs.arrTMs > now;

  let anchorT = state.currentT;
  const anchorTime = now;
  let targetT: number;
  let targetTime: number;
  if (haveEta) {
    targetT = obs.nextStaT as number;
    targetTime = obs.arrTMs as number;
  } else {
    targetT = obs.fallbackT;
    targetTime = now + FALLBACK_SEGMENT_MS;
  }

  // Backward-correction guard. If we were moving in one direction and the
  // new target sits just behind us in that direction, we likely coasted
  // past the actual station — hold position until the predictions catch up
  // instead of snapping the dot backward.
  const prevDir = Math.sign(state.targetT - state.anchorT);
  const reversal = (targetT - anchorT) * prevDir;
  if (prevDir !== 0 && reversal < 0 && -reversal <= BACKWARD_HOLD_DELTA) {
    targetT = anchorT;
  }

  state.anchorT = anchorT;
  state.anchorTime = anchorTime;
  state.targetT = targetT;
  state.targetTime = clampedTargetTime(anchorT, targetT, anchorTime, targetTime);
  state.lastNextStaMapId = obs.nextStaMapId;
  state.approaching = obs.approaching;
  state.delayed = obs.delayed;
}

// Compute the rendered position for `now` and write it back to currentT.
// Position is anchorT + smoothstep((now - anchorTime) / span) * distance.
// Once elapsed exceeds span the dot parks at targetT until the next poll
// supplies a new segment — that's the visible "stopped at the station"
// pause. Position is a pure function of time, so animation drift is
// impossible.
export function advanceTrainState(state: TrainState, now: number): void {
  state.prevRenderedT = state.currentT;
  const span = state.targetTime - state.anchorTime;
  if (span <= 0) {
    state.currentT = state.targetT;
  } else {
    const elapsed = now - state.anchorTime;
    const p = elapsed >= span ? 1 : elapsed / span;
    const eased = smoothstep(p);
    state.currentT = state.anchorT + (state.targetT - state.anchorT) * eased;
  }
  if (state.currentT < 0) state.currentT = 0;
  else if (state.currentT > 1) state.currentT = 1;
}
