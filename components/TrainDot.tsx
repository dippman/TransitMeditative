"use client";

import { forwardRef } from "react";

interface TrainDotProps {
  color: string;
  glow: string;
  // Stagger pulse animations across trains so they don't all breathe in lockstep.
  pulseDelaySeconds?: number;
}

// Layered glow at (0,0). The parent <g> handles per-frame translation;
// the inner <g> handles the CSS pulse so the two transforms don't fight.
export const TrainDot = forwardRef<SVGGElement, TrainDotProps>(
  function TrainDot({ color, glow, pulseDelaySeconds = 0 }, ref) {
    return (
      <g
        ref={ref}
        className="tp-train-pulse"
        style={{ animationDelay: `${pulseDelaySeconds}s` }}
      >
        <circle r={14} fill={glow} opacity={0.06} />
        <circle r={9} fill={glow} opacity={0.18} filter="url(#train-glow)" />
        <circle r={5} fill={color} opacity={0.92} />
        <circle r={1.6} fill="#ffffff" opacity={0.95} />
      </g>
    );
  },
);
