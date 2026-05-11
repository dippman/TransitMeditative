// Themes are curated ensembles: each picks a voice per CTA line so the
// eight lines together form a coherent musical voicing rather than eight
// copies of the same sound. Picking a theme writes its instrumentation
// wholesale into the app's lineVoices state; the user can then override
// any one line via the per-line picker.

export type ThemeId = "meditative" | "piano" | "jazz" | "cyberpunk";

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  // Line id -> voice id. Keys must match LINES[*].id.
  instrumentation: Record<string, string>;
}

export const THEMES: readonly Theme[] = [
  {
    id: "meditative",
    name: "Meditative",
    description: "Soft bells, bowls, and pads — the original ambient voicing.",
    instrumentation: {
      Red: "med-tibetan",
      Blue: "med-bell",
      Brn: "med-pad",
      G: "med-crystal",
      Org: "med-pluck",
      Pink: "med-bell",
      P: "med-tibetan",
      Y: "med-crystal",
    },
  },
  {
    id: "piano",
    name: "Piano",
    description: "An ensemble of keyboards: grand, felt, music box, celesta.",
    instrumentation: {
      Red: "piano-grand",
      Blue: "piano-felt",
      Brn: "piano-bright",
      G: "piano-music-box",
      Org: "piano-harp",
      Pink: "piano-glass",
      P: "piano-low",
      Y: "piano-celesta",
    },
  },
  {
    id: "jazz",
    name: "Jazz",
    description: "Pizzicato bass, brushed percussion, vibraphone, muted brass.",
    instrumentation: {
      Red: "jazz-upright-bass",
      Blue: "jazz-brushed-snare",
      Brn: "jazz-rhodes",
      G: "jazz-vibraphone",
      Org: "jazz-walking-bass",
      Pink: "jazz-muted-trumpet",
      P: "jazz-brush-cymbal",
      Y: "jazz-wood-block",
    },
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    description: "Square pulses, detuned saws, resonant filters.",
    instrumentation: {
      Red: "cyber-square-pulse",
      Blue: "cyber-detuned-saw",
      Brn: "cyber-sub-bass-fm",
      G: "cyber-crystal-arp",
      Org: "cyber-filtered-noise",
      Pink: "cyber-wavetable-lead",
      P: "cyber-resonant-blip",
      Y: "cyber-bit-crushed-sine",
    },
  },
];

export const THEMES_BY_ID: Map<ThemeId, Theme> = new Map(
  THEMES.map((t) => [t.id, t] as const),
);
