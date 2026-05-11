// Waypoint-driven train motion.
//
// Each CTA Train Tracker observation tells us (a) the train's current
// reported position, (b) its next station, and (c) the predicted arrival
// time there. That's enough to draw smooth, deterministic motion between
// every poll: anchor the displayed position at (anchorT, anchorTime) and
// glide toward (targetT, targetTime). When a new observation arrives,
// either refresh the segment we're already on (next station unchanged,
// arrT updated) or roll forward to a new segment (train passed a station).
//
// Why this beats velocity dead-reckoning: track-circuit updates are sparse
// and noisy, so velocity samples derived from them are noisy too. With ETA
// data we know exactly when the train should arrive — render time is the
// only free variable, and position is a closed-form function of it.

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
  // Most recently observed next-station mapid. When this advances between
  // polls, the train has just crossed a station; we roll the segment forward.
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

// When ETA data is missing (terminal stop, brand-new train), fall back to a
// gentle ease toward the latest fallback over this duration.
const FALLBACK_SEGMENT_MS = 30_000;

// Hold the rendered position a hair short of the target station, even when
// the segment's elapsed time has reached arrT. CTA predictions are noisy:
// if the train's actual arrival lags the prediction by a few seconds, this
// reserve keeps the dot visibly approaching rather than parked at the
// station — the next poll either confirms arrival (next station advances)
// or refreshes arrT, and motion continues without a stutter.
// Applies only to ETA segments; fallback-mode segments still reach their
// target so the dot doesn't drift eternally short of the reported position.
const STATION_REACH = 0.95;

function clampUnit(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

// Gentle deceleration in the final 15% of a segment. Velocity stays 1 for
// the linear head, then a cubic ramps it down to 0 at the segment end. The
// cubic f(x) = -x^3 + x^2 + x has f(0)=0, f(1)=1, f'(0)=1, f'(1)=0 — so it
// glues onto the linear head without a kink.
const TAIL_START = 0.85;
function easeOutNearStation(p: number): number {
  if (p <= TAIL_START) return p;
  const x = (p - TAIL_START) / (1 - TAIL_START);
  const tail = -x * x * x + x * x + x;
  return TAIL_START + tail * (1 - TAIL_START);
}

function deriveSegment(
  obs: TrainObservation,
  now: number,
  prevCurrentT: number | null,
): { anchorT: number; anchorTime: number; targetT: number; targetTime: number } {
  // Preferred path: real ETA. Anchor on (fallbackT, prdt), target on
  // (nextStaT, arrT). If prdt is in the future (clock skew), fall back to
  // anchoring at "now" so we don't sit idle waiting for prdt to pass.
  if (
    obs.prdtMs !== null &&
    obs.arrTMs !== null &&
    obs.nextStaT !== null &&
    obs.arrTMs > obs.prdtMs
  ) {
    const anchorTime = obs.prdtMs <= now ? obs.prdtMs : now;
    return {
      anchorT: obs.fallbackT,
      anchorTime,
      targetT: obs.nextStaT,
      targetTime: obs.arrTMs,
    };
  }
  // Fallback path: no ETA available. Glide from where we are now to the
  // newly-reported fallback position over a short fixed window. If we have
  // no prior position, snap.
  const anchorT = prevCurrentT ?? obs.fallbackT;
  return {
    anchorT,
    anchorTime: now,
    targetT: obs.fallbackT,
    targetTime: now + FALLBACK_SEGMENT_MS,
  };
}

export function createTrainState(
  obs: TrainObservation,
  now: number,
): TrainState {
  const seg = deriveSegment(obs, now, null);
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

// Fold a fresh observation into an existing state. Four cases:
//   - Teleport: snap.
//   - Same next station (ETA segment): keep the existing anchor in place,
//     only update targetTime. This preserves velocity continuity — the dot
//     doesn't visibly change pace on every poll when CTA is just refreshing
//     the same prediction with a slightly different arrT.
//   - Different next station: the train crossed a station between polls.
//     Re-anchor at the rendered position and target the new station.
//   - No ETA: glide-window fallback.
export function applyObservation(
  state: TrainState,
  obs: TrainObservation,
  now: number,
): void {
  const gap = obs.fallbackT - state.currentT;
  if (Math.abs(gap) > TELEPORT_DELTA) {
    const seg = deriveSegment(obs, now, null);
    state.anchorT = seg.anchorT;
    state.anchorTime = seg.anchorTime;
    state.targetT = seg.targetT;
    state.targetTime = seg.targetTime;
    state.currentT = obs.fallbackT;
    // Reset prevRenderedT to match so crossing detection doesn't fire for
    // every station between the old and new position.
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

  if (
    haveEta &&
    obs.nextStaMapId !== null &&
    obs.nextStaMapId === state.lastNextStaMapId
  ) {
    // Same segment refreshed. Don't disturb the anchor — that would create
    // a velocity discontinuity on every poll. Just re-time the target.
    state.targetTime = obs.arrTMs as number;
    state.targetT = obs.nextStaT as number;
    state.approaching = obs.approaching;
    state.delayed = obs.delayed;
    return;
  }

  if (haveEta) {
    // New segment (station advanced or first ETA we've seen for this train).
    // Anchor at the rendered position so the dot doesn't jump backward to
    // the API's stale fallback location.
    state.anchorT = state.currentT;
    state.anchorTime = now;
    state.targetT = obs.nextStaT as number;
    state.targetTime = obs.arrTMs as number;
  } else {
    // No usable ETA — glide to the new fallback over the short fallback
    // window. Same rule: anchor at the rendered position.
    state.anchorT = state.currentT;
    state.anchorTime = now;
    state.targetT = obs.fallbackT;
    state.targetTime = now + FALLBACK_SEGMENT_MS;
  }
  state.lastNextStaMapId = obs.nextStaMapId;
  state.approaching = obs.approaching;
  state.delayed = obs.delayed;
}

// Compute the rendered position for `now` and write it back to currentT.
// No accumulation, no per-frame state — position is a pure function of
// time and the current segment, so animation drift is impossible.
export function advanceTrainState(state: TrainState, now: number): void {
  const span = state.targetTime - state.anchorTime;
  let p: number;
  if (span <= 0) {
    p = 1;
  } else {
    p = clampUnit((now - state.anchorTime) / span);
  }
  let eased = easeOutNearStation(p);
  // Reserve a sliver of the segment for the next poll to confirm arrival;
  // see STATION_REACH. Only applied for ETA-driven segments.
  if (state.lastNextStaMapId !== null) eased *= STATION_REACH;
  state.prevRenderedT = state.currentT;
  state.currentT = state.anchorT + (state.targetT - state.anchorT) * eased;
  if (state.currentT < 0) state.currentT = 0;
  else if (state.currentT > 1) state.currentT = 1;
}
