"use client";

import type { Line } from "@/lib/lines/paths";

interface LineControlsProps {
  lines: readonly Line[];
  activeLines: Record<string, boolean>;
  hoveredLine: string | null;
  onToggle: (id: string) => void;
  onHoverChange: (id: string | null) => void;
}

export function LineControls({
  lines,
  activeLines,
  hoveredLine,
  onToggle,
  onHoverChange,
}: LineControlsProps) {
  return (
    <div
      className="absolute left-1/2 -translate-x-1/2 flex gap-1.5 z-10"
      style={{ bottom: "calc(1rem + env(safe-area-inset-bottom))" }}
    >
      {lines.map((line) => {
        const isActive = activeLines[line.id];
        const isHighlighted = hoveredLine === line.id;
        return (
          <button
            key={line.id}
            type="button"
            aria-label={`Toggle ${line.name}`}
            aria-pressed={isActive}
            title={line.name}
            onClick={() => onToggle(line.id)}
            onMouseEnter={() => onHoverChange(line.id)}
            onMouseLeave={() => onHoverChange(null)}
            onPointerDown={(e) => e.stopPropagation()}
            className="relative flex items-center justify-center w-10 h-10 rounded-full transition-all duration-300"
            style={{
              borderWidth: 1.5,
              borderStyle: "solid",
              borderColor: isActive
                ? line.color
                : "rgba(255, 255, 255, 0.10)",
              background: isActive ? `${line.color}20` : "transparent",
              boxShadow: isHighlighted
                ? `0 0 14px 1px ${line.glow}55`
                : undefined,
            }}
          >
            <span
              className="block rounded-full transition-all duration-300"
              style={{
                width: 10,
                height: 10,
                background: line.color,
                opacity: isActive ? 1 : 0.18,
                boxShadow: isActive ? `0 0 6px ${line.glow}aa` : undefined,
              }}
            />
          </button>
        );
      })}
    </div>
  );
}
