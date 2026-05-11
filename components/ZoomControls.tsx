"use client";

interface ZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}

export function ZoomControls({ onZoomIn, onZoomOut, onReset }: ZoomControlsProps) {
  return (
    <div className="absolute bottom-4 right-4 flex flex-col gap-2 z-10">
      <ControlButton label="Zoom in" onClick={onZoomIn}>
        <PlusGlyph />
      </ControlButton>
      <ControlButton label="Zoom out" onClick={onZoomOut}>
        <MinusGlyph />
      </ControlButton>
      <ControlButton label="Reset view" onClick={onReset}>
        <ResetGlyph />
      </ControlButton>
    </div>
  );
}

function ControlButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  // stopPropagation so a tap doesn't initiate a pan on the SVG underneath.
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      className="w-12 h-12 flex items-center justify-center rounded-md border border-white/15 bg-black/45 backdrop-blur-sm text-white/70 hover:border-white/60 hover:text-white/95 active:bg-white/10 transition-colors"
    >
      {children}
    </button>
  );
}

function PlusGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <line x1="8" y1="3" x2="8" y2="13" strokeLinecap="round" />
      <line x1="3" y1="8" x2="13" y2="8" strokeLinecap="round" />
    </svg>
  );
}

function MinusGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <line x1="3" y1="8" x2="13" y2="8" strokeLinecap="round" />
    </svg>
  );
}

function ResetGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <rect x="3" y="3" width="10" height="10" rx="1.5" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}
