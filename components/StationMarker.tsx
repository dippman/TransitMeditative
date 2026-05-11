"use client";

interface StationMarkerProps {
  x: number;
  y: number;
  color: string;
  name: string;
}

export function StationMarker({ x, y, color, name }: StationMarkerProps) {
  return (
    <g className="station-marker" pointerEvents="all">
      <title>{name}</title>
      <circle
        cx={x}
        cy={y}
        r={4.5}
        fill="none"
        stroke={color}
        strokeWidth={1}
        className="tp-breathe-station-ring"
      />
      <circle cx={x} cy={y} r={2} fill={color} opacity={0.9} />
    </g>
  );
}
