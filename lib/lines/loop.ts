// Shared geometry for the downtown Loop rectangle.
// Brown, Orange, Pink, and Green all route through this circuit.

export const LOOP = {
  x: 430,
  y: 450,
  width: 140,
  height: 110,
  rx: 6,
} as const;

export const LOOP_CORNERS = {
  NW: [LOOP.x, LOOP.y] as const,
  NE: [LOOP.x + LOOP.width, LOOP.y] as const,
  SE: [LOOP.x + LOOP.width, LOOP.y + LOOP.height] as const,
  SW: [LOOP.x, LOOP.y + LOOP.height] as const,
};
