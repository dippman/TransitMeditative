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
//
// Five concentric circles with decreasing radius and increasing opacity
// fake a soft falloff without an feGaussianBlur filter — the filter
// version was a major mobile-rasterization cost.
export const TrainDot = forwardRef<SVGGElement, TrainDotProps>(
  function TrainDot({ color, glow, pulseDelaySeconds = 0 }, ref) {
    return (
      <g
        ref={ref}
        className="tp-train-pulse"
        style={{ animationDelay: `${pulseDelaySeconds}s` }}
      >
        <circle r={16} fill={glow} opacity={0.04} />
        <circle r={11} fill={glow} opacity={0.10} />
        <circle r={7} fill={glow} opacity={0.22} />
        <circle r={4.2} fill={color} opacity={0.92} />
        <circle r={1.5} fill="#ffffff" opacity={0.95} />
      </g>
    );
  },
);
