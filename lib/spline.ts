// Catmull-Rom spline -> cubic Bezier SVG path conversion.
// Handles for the segment P1->P2 are computed from the neighboring points:
//   B1 = P1 + (P2 - P0) * tension
//   B2 = P2 - (P3 - P1) * tension
// Endpoints are mirrored so the curve passes through every input point.
// tension=1/6 is the classic uniform Catmull-Rom; higher values produce
// more pronounced curves through each control point.

export type Point = readonly [number, number];

const DEFAULT_TENSION = 0.28;

export function catmullRomToSvgPath(
  points: readonly Point[],
  tension: number = DEFAULT_TENSION,
): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y}`;
  }
  if (points.length === 2) {
    const [[x0, y0], [x1, y1]] = points;
    return `M ${x0} ${y0} L ${x1} ${y1}`;
  }

  const segments: string[] = [];
  const [x0, y0] = points[0];
  segments.push(`M ${x0} ${y0}`);

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;

    const c1x = p1[0] + (p2[0] - p0[0]) * tension;
    const c1y = p1[1] + (p2[1] - p0[1]) * tension;
    const c2x = p2[0] - (p3[0] - p1[0]) * tension;
    const c2y = p2[1] - (p3[1] - p1[1]) * tension;

    segments.push(
      `C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0]} ${p2[1]}`,
    );
  }

  return segments.join(" ");
}
