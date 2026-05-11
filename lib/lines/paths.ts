// Schematic control points and station data for all 8 CTA rail lines.
// Coordinates live in a 0..1000 x 0..1000 viewBox: Howard north, 95th south,
// O'Hare NW, Forest Park W, Midway SW.
//
// Stations and controlPoints are decoupled: stations drive the visible
// ring+dot markers, controlPoints drive the smooth Catmull-Rom path. For
// non-Loop lines they're identical; for Loop-bound lines we splice the four
// Loop corners into controlPoints so trains physically circulate the
// rectangle. Trains bounce at the path's endpoints (see lib/mock.ts), which
// for terminating Loop lines means one clockwise + one counter-clockwise
// circulation per round trip.

import type { Point } from "@/lib/spline";
import { LOOP_CORNERS } from "@/lib/lines/loop";

export interface Station {
  id: string;
  name: string;
  point: Point;
  // CTA Train Tracker "mapid" — the 5-digit station code returned in
  // nextStaId on the positions API. Used to resolve waypoint ETAs to a
  // specific station along this line's path.
  ctaMapId: string;
}

export interface Line {
  id: string;
  name: string;
  color: string;       // main stroke
  glow: string;        // brighter variant used for the soft outer glow + train aura
  // Audio base pitch. Together the 8 lines form a D maj 9 chord
  // (D F# A + E G B C), giving every theme a built-in harmonic floor.
  baseFrequency: number;
  controlPoints: Point[];
  stations: Station[];
}

const s = (
  id: string,
  name: string,
  x: number,
  y: number,
  ctaMapId: string,
): Station => ({
  id,
  name,
  point: [x, y],
  ctaMapId,
});

// Convenience: build a non-Loop line where stations ARE the control points.
function straightLine(meta: Omit<Line, "controlPoints">): Line {
  return { ...meta, controlPoints: meta.stations.map((st) => st.point) };
}

// Convenience: append Loop circulation to a line that terminates at the Loop.
// `direction` is the order the corners are visited starting from the entry.
function terminatesAtLoop(
  meta: Omit<Line, "controlPoints">,
  circulation: Point[],
): Line {
  return {
    ...meta,
    controlPoints: [...meta.stations.map((st) => st.point), ...circulation],
  };
}

// Convenience: splice Loop traversal mid-path for a line that passes through.
function passesThroughLoop(
  meta: Omit<Line, "controlPoints">,
  afterStationId: string,
  traversal: Point[],
): Line {
  const points = meta.stations.map((st) => st.point);
  const idx = meta.stations.findIndex((st) => st.id === afterStationId);
  if (idx === -1) {
    throw new Error(
      `passesThroughLoop: station "${afterStationId}" not found on line ${meta.id}`,
    );
  }
  return {
    ...meta,
    controlPoints: [
      ...points.slice(0, idx + 1),
      ...traversal,
      ...points.slice(idx + 1),
    ],
  };
}

// Pre-computed corner sequences. Brown enters at NW and runs clockwise;
// Orange enters at SW and runs clockwise (down the south edge first);
// Pink enters at SW and runs counter-clockwise (up the west edge first);
// Purple enters at NW and runs counter-clockwise (down the west edge first);
// Green passes through, using only the top and east edges.
const LOOP_CW_FROM_NW: Point[] = [
  LOOP_CORNERS.NW,
  LOOP_CORNERS.NE,
  LOOP_CORNERS.SE,
  LOOP_CORNERS.SW,
  LOOP_CORNERS.NW,
];
const LOOP_CW_FROM_SW: Point[] = [
  LOOP_CORNERS.SW,
  LOOP_CORNERS.NW,
  LOOP_CORNERS.NE,
  LOOP_CORNERS.SE,
  LOOP_CORNERS.SW,
];
const LOOP_CCW_FROM_SW: Point[] = [
  LOOP_CORNERS.SW,
  LOOP_CORNERS.SE,
  LOOP_CORNERS.NE,
  LOOP_CORNERS.NW,
  LOOP_CORNERS.SW,
];
const LOOP_CCW_FROM_NW: Point[] = [
  LOOP_CORNERS.NW,
  LOOP_CORNERS.SW,
  LOOP_CORNERS.SE,
  LOOP_CORNERS.NE,
  LOOP_CORNERS.NW,
];
const LOOP_PASS_THROUGH_TOP_EAST: Point[] = [
  LOOP_CORNERS.NW,
  LOOP_CORNERS.NE,
  LOOP_CORNERS.SE,
];

export const LINES: Line[] = [
  straightLine({
    id: "Red",
    name: "Red Line",
    color: "#C60C30",
    glow: "#ff2040",
    baseFrequency: 261.63, // C4
    stations: [
      s("red-howard", "Howard", 260, 90, "40900"),
      s("red-loyola", "Loyola", 290, 165, "41300"),
      s("red-bryn-mawr", "Bryn Mawr", 320, 235, "41380"),
      s("red-wilson", "Wilson", 350, 290, "40540"),
      s("red-addison", "Addison", 370, 335, "41420"),
      s("red-belmont", "Belmont", 385, 380, "41320"),
      s("red-fullerton", "Fullerton", 405, 420, "41220"),
      s("red-north-clybourn", "North/Clybourn", 425, 450, "40650"),
      s("red-chicago", "Chicago", 455, 480, "41450"),
      s("red-grand", "Grand", 475, 505, "40330"),
      s("red-lake", "Lake", 490, 530, "41660"),
      s("red-monroe", "Monroe", 498, 555, "41090"),
      s("red-jackson", "Jackson", 502, 580, "40560"),
      s("red-roosevelt", "Roosevelt", 512, 620, "41400"),
      s("red-chinatown", "Cermak-Chinatown", 525, 670, "41000"),
      s("red-sox-35th", "Sox-35th", 538, 730, "40190"),
      s("red-garfield", "Garfield", 548, 810, "41170"),
      s("red-63rd", "63rd", 552, 855, "40910"),
      s("red-95th", "95th/Dan Ryan", 560, 940, "40450"),
    ],
  }),

  straightLine({
    id: "Blue",
    name: "Blue Line",
    color: "#00A1DE",
    glow: "#00c8ff",
    baseFrequency: 329.63, // E4
    stations: [
      s("blue-ohare", "O'Hare", 50, 230, "40890"),
      s("blue-rosemont", "Rosemont", 95, 255, "40820"),
      s("blue-cumberland", "Cumberland", 135, 275, "40230"),
      s("blue-harlem", "Harlem", 175, 295, "40750"),
      s("blue-jefferson-park", "Jefferson Park", 215, 320, "41280"),
      s("blue-montrose", "Montrose", 260, 345, "41330"),
      s("blue-logan-square", "Logan Square", 320, 385, "41020"),
      s("blue-california", "California", 360, 415, "40570"),
      s("blue-western", "Western", 395, 440, "40670"),
      s("blue-damen", "Damen", 425, 460, "40590"),
      s("blue-division", "Division", 445, 475, "40320"),
      s("blue-chicago", "Chicago", 458, 490, "41410"),
      s("blue-grand", "Grand", 465, 510, "40490"),
      s("blue-clark-lake", "Clark/Lake", 470, 530, "40380"),
      s("blue-monroe", "Monroe", 470, 555, "40790"),
      s("blue-jackson", "Jackson", 468, 580, "40070"),
      s("blue-uic-halsted", "UIC-Halsted", 430, 620, "40350"),
      s("blue-racine", "Racine", 380, 645, "40470"),
      s("blue-medical", "Illinois Medical", 320, 665, "40810"),
      s("blue-western-w", "Western (Forest Park)", 260, 680, "40220"),
      s("blue-kedzie", "Kedzie-Homan", 200, 695, "40250"),
      s("blue-pulaski", "Pulaski", 145, 705, "40920"),
      s("blue-forest-park", "Forest Park", 65, 715, "40390"),
    ],
  }),

  terminatesAtLoop(
    {
      id: "Brn",
      name: "Brown Line",
      color: "#62361B",
      glow: "#a06030",
      baseFrequency: 392.00, // G4
      stations: [
        s("brn-kimball", "Kimball", 130, 160, "41290"),
        s("brn-kedzie", "Kedzie", 165, 180, "41180"),
        s("brn-francisco", "Francisco", 195, 200, "40870"),
        s("brn-western", "Western", 230, 220, "41480"),
        s("brn-rockwell", "Rockwell", 260, 240, "41010"),
        s("brn-damen", "Damen", 290, 260, "40090"),
        s("brn-montrose", "Montrose", 315, 285, "41500"),
        s("brn-irving-park", "Irving Park", 335, 310, "41460"),
        s("brn-addison", "Addison", 350, 335, "41440"),
        s("brn-paulina", "Paulina", 365, 355, "41310"),
        s("brn-southport", "Southport", 378, 370, "40360"),
        s("brn-belmont", "Belmont", 395, 385, "41320"),
        s("brn-wellington", "Wellington", 405, 405, "41210"),
        s("brn-diversey", "Diversey", 412, 420, "40530"),
        s("brn-fullerton", "Fullerton", 418, 432, "41220"),
        // Last four stations sit on the NW approach to the Loop, OUTSIDE
        // the rectangle. Previously these were placed inside the Loop and
        // the path had to switch back NW to reach the entry corner.
        s("brn-armitage", "Armitage", 419, 437, "40660"),
        s("brn-sedgwick", "Sedgwick", 421, 441, "40800"),
        s("brn-chicago", "Chicago", 424, 445, "40710"),
        s("brn-mart", "Merchandise Mart", 427, 448, "40460"),
      ],
    },
    LOOP_CW_FROM_NW,
  ),

  passesThroughLoop(
    {
      id: "G",
      name: "Green Line",
      color: "#009B3A",
      glow: "#00dd55",
      baseFrequency: 440.00, // A4
      stations: [
        // West branch runs Lake St — geographically east-west. Gentle SE
        // slope so the line arrives just NW of the NW corner instead of
        // diving inside the Loop and switching back upward.
        s("g-harlem-lake", "Harlem/Lake", 75, 405, "40020"),
        s("g-oak-park", "Oak Park", 115, 412, "41350"),
        s("g-ridgeland", "Ridgeland", 150, 418, "40610"),
        s("g-austin", "Austin", 185, 425, "41260"),
        s("g-central-lake", "Central", 220, 430, "40280"),
        s("g-laramie", "Laramie", 255, 435, "40700"),
        s("g-cicero", "Cicero", 290, 440, "40480"),
        s("g-pulaski", "Pulaski", 325, 443, "40030"),
        s("g-conservatory", "Conservatory", 360, 446, "41670"),
        s("g-kedzie", "Kedzie", 390, 448, "41070"),
        s("g-california", "California", 420, 449, "41360"),
        // South side of the line picks up at Roosevelt, south of the Loop.
        s("g-roosevelt", "Roosevelt", 525, 605, "41400"),
        s("g-cermak", "Cermak-McCormick", 540, 650, "41690"),
        s("g-35-bronzeville", "35th-Bronzeville", 555, 720, "41120"),
        s("g-indiana", "Indiana", 562, 760, "40300"),
        s("g-43rd", "43rd", 570, 800, "41270"),
        s("g-51st", "51st", 578, 835, "40130"),
        s("g-garfield", "Garfield", 583, 870, "40510"),
        s("g-cottage-grove", "Cottage Grove", 590, 910, "40720"),
      ],
    },
    "g-california",
    LOOP_PASS_THROUGH_TOP_EAST,
  ),

  terminatesAtLoop(
    {
      id: "Org",
      name: "Orange Line",
      color: "#F9461C",
      glow: "#ff6830",
      baseFrequency: 293.66, // D4
      stations: [
        s("org-midway", "Midway", 170, 885, "40930"),
        s("org-pulaski", "Pulaski", 240, 845, "40960"),
        s("org-kedzie", "Kedzie", 295, 805, "41150"),
        s("org-western", "Western", 345, 760, "40310"),
        s("org-35-archer", "35th/Archer", 390, 715, "40120"),
        s("org-ashland", "Ashland", 425, 670, "41060"),
        s("org-halsted", "Halsted", 455, 630, "41130"),
        s("org-roosevelt", "Roosevelt", 480, 600, "41400"),
      ],
    },
    LOOP_CW_FROM_SW,
  ),

  terminatesAtLoop(
    {
      id: "Pink",
      name: "Pink Line",
      color: "#E27EA6",
      glow: "#ff99cc",
      baseFrequency: 369.99, // F#4
      stations: [
        s("pink-54-cermak", "54th/Cermak", 55, 610, "40580"),
        s("pink-cicero", "Cicero", 105, 600, "40420"),
        s("pink-kostner", "Kostner", 145, 592, "40600"),
        s("pink-pulaski", "Pulaski", 185, 585, "40150"),
        s("pink-central-park", "Central Park", 225, 578, "40780"),
        s("pink-kedzie", "Kedzie", 265, 572, "41040"),
        s("pink-california", "California", 305, 568, "40440"),
        s("pink-western", "Western", 345, 565, "40740"),
        s("pink-damen", "Damen", 380, 562, "40210"),
        s("pink-18th", "18th", 415, 558, "40830"),
        s("pink-polk", "Polk", 440, 558, "41030"),
      ],
    },
    LOOP_CCW_FROM_SW,
  ),

  terminatesAtLoop(
    {
      id: "P",
      name: "Purple Line",
      color: "#522398",
      glow: "#8844dd",
      baseFrequency: 493.88, // B4
      stations: [
        s("p-linden", "Linden", 215, 30, "41050"),
        s("p-central", "Central", 225, 55, "41250"),
        s("p-noyes", "Noyes", 235, 70, "40400"),
        s("p-foster", "Foster", 245, 80, "40520"),
        s("p-davis", "Davis", 252, 92, "40050"),
        s("p-dempster", "Dempster", 258, 102, "40690"),
        s("p-main", "Main", 262, 115, "40270"),
        s("p-south-blvd", "South Boulevard", 264, 128, "40840"),
        s("p-howard", "Howard", 268, 142, "40900"),
        s("p-belmont", "Belmont (express)", 395, 370, "41320"),
        s("p-fullerton", "Fullerton (express)", 415, 415, "41220"),
        // Co-located with brn-mart on the NW approach to the Loop (same
        // physical station). Was inside the Loop rectangle, which forced
        // the path to switch back to reach the NW circulation entry.
        s("p-mart", "Merchandise Mart", 427, 448, "40460"),
      ],
    },
    LOOP_CCW_FROM_NW,
  ),

  straightLine({
    id: "Y",
    name: "Yellow Line",
    color: "#F9E300",
    glow: "#ffff44",
    baseFrequency: 587.33, // D5
    stations: [
      s("y-dempster-skokie", "Dempster-Skokie", 175, 95, "40140"),
      s("y-oakton-skokie", "Oakton-Skokie", 215, 92, "41680"),
      s("y-howard", "Howard", 258, 95, "40900"),
    ],
  }),
];

export const LINES_BY_ID: Record<string, Line> = Object.fromEntries(
  LINES.map((l) => [l.id, l]),
);

// Per-line: CTA mapid -> Station. Transfer stations like Belmont (41320)
// appear on Red, Brown, and Purple — each line gets its own entry pointing
// at its local copy of that station.
export const STATIONS_BY_MAPID_BY_LINE: Record<string, Map<string, Station>> =
  Object.fromEntries(
    LINES.map((l) => [
      l.id,
      new Map(l.stations.map((st) => [st.ctaMapId, st] as const)),
    ]),
  );
