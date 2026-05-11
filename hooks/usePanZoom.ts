"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";

// SVG viewBox in user units: x/y top-left corner, w/h dimensions.
// Smaller w/h = zoomed in.
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const WHEEL_STEP = 1.15;       // per notch
const BUTTON_STEP = 1.25;       // per click
const MIN_SIZE = 120;           // tightest zoom-in (smaller = more zoomed)
const MAX_SIZE = 1600;          // loosest zoom-out

// Pointer-events powered pan + pinch + wheel zoom for an SVG element.
// Assumes preserveAspectRatio="xMidYMid meet" (content centered, no crop).
export function usePanZoom(initial: ViewBox) {
  const [viewBox, setViewBox] = useState<ViewBox>(initial);
  const svgRef = useRef<SVGSVGElement>(null);

  // pointerId -> last client position. Drives single-pointer pan and
  // two-pointer pinch. Stored in a ref so handler updates don't re-render.
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);

  const reset = useCallback(() => setViewBox(initial), [initial]);

  // When the container reshapes (rotate/resize), snap to the new fit. Compares
  // individual fields so a fresh object reference with the same numbers
  // doesn't pointlessly reset the user's view.
  useEffect(() => {
    setViewBox(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.x, initial.y, initial.w, initial.h]);

  // Anchor a zoom so the client-space point (cx, cy) stays fixed in SVG space.
  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setViewBox((vb) => {
      const svg = svgRef.current;
      if (!svg) return vb;
      const rect = svg.getBoundingClientRect();
      const pt = clientToSvg(rect, vb, cx, cy);
      const next = {
        x: pt.x - (pt.x - vb.x) * factor,
        y: pt.y - (pt.y - vb.y) * factor,
        w: vb.w * factor,
        h: vb.h * factor,
      };
      return clamp(next);
    });
  }, []);

  // +/- buttons zoom around the viewBox center.
  const zoomIn = useCallback(() => {
    setViewBox((vb) => zoomAroundCenter(vb, 1 / BUTTON_STEP));
  }, []);
  const zoomOut = useCallback(() => {
    setViewBox((vb) => zoomAroundCenter(vb, BUTTON_STEP));
  }, []);

  // Wheel listener is non-passive so we can preventDefault and stop the page
  // from scrolling under our zoom. Has to be attached imperatively because
  // React's onWheel is passive by default.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1 / WHEEL_STEP : WHEEL_STEP;
      zoomAt(factor, e.clientX, e.clientY);
    };
    svg.addEventListener("wheel", handler, { passive: false });
    return () => svg.removeEventListener("wheel", handler);
  }, [zoomAt]);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Capture so we keep getting moves even if pointer leaves the SVG.
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      pinch.current = {
        dist: Math.hypot(b.x - a.x, b.y - a.y),
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);

    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();

    if (pointers.current.size === 1) {
      // Single-pointer drag: pan.
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      setViewBox((vb) => {
        const scale = computeScale(rect, vb);
        return { ...vb, x: vb.x - dx / scale, y: vb.y - dy / scale };
      });
      return;
    }

    if (pointers.current.size >= 2 && pinch.current) {
      // Two-pointer pinch: zoom around the midpoint and pan with it.
      const [a, b] = Array.from(pointers.current.values());
      const newDist = Math.hypot(b.x - a.x, b.y - a.y);
      const newCx = (a.x + b.x) / 2;
      const newCy = (a.y + b.y) / 2;

      // Spread fingers (newDist > prevDist) -> factor < 1 -> smaller viewBox -> zoom in.
      const factor = newDist > 0 ? pinch.current.dist / newDist : 1;
      const panDx = newCx - pinch.current.cx;
      const panDy = newCy - pinch.current.cy;

      setViewBox((vb) => {
        const scale = computeScale(rect, vb);
        // Apply pan first.
        const panned: ViewBox = {
          ...vb,
          x: vb.x - panDx / scale,
          y: vb.y - panDy / scale,
        };
        // Then zoom anchored at the new midpoint.
        const pt = clientToSvg(rect, panned, newCx, newCy);
        return clamp({
          x: pt.x - (pt.x - panned.x) * factor,
          y: pt.y - (pt.y - panned.y) * factor,
          w: panned.w * factor,
          h: panned.h * factor,
        });
      });

      pinch.current = { dist: newDist, cx: newCx, cy: newCy };
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) {
      pinch.current = null;
    }
  };

  return {
    svgRef,
    viewBoxStr: `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    zoomIn,
    zoomOut,
    reset,
  };
}

function zoomAroundCenter(vb: ViewBox, factor: number): ViewBox {
  const cx = vb.x + vb.w / 2;
  const cy = vb.y + vb.h / 2;
  return clamp({
    x: cx - (cx - vb.x) * factor,
    y: cy - (cy - vb.y) * factor,
    w: vb.w * factor,
    h: vb.h * factor,
  });
}

// Clamp viewBox dimensions to sane min/max while preserving the center.
function clamp(vb: ViewBox): ViewBox {
  const clampSize = (size: number) =>
    Math.max(MIN_SIZE, Math.min(MAX_SIZE, size));
  const w = clampSize(vb.w);
  const h = clampSize(vb.h);
  // Re-center if size changed so we don't drift on clamp.
  const dx = (w - vb.w) / 2;
  const dy = (h - vb.h) / 2;
  return { x: vb.x - dx, y: vb.y - dy, w, h };
}

// With preserveAspectRatio="xMidYMid meet" the content is uniformly scaled
// to fit the smaller of width/height and centered on the other axis.
function computeScale(rect: DOMRect, vb: ViewBox): number {
  return Math.min(rect.width / vb.w, rect.height / vb.h);
}

function clientToSvg(
  rect: DOMRect,
  vb: ViewBox,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const scale = computeScale(rect, vb);
  const offsetX = (rect.width - vb.w * scale) / 2;
  const offsetY = (rect.height - vb.h * scale) / 2;
  return {
    x: vb.x + (clientX - rect.left - offsetX) / scale,
    y: vb.y + (clientY - rect.top - offsetY) / scale,
  };
}
