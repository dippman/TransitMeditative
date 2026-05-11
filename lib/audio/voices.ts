// Per-voice synthesis parameters. Each voice is a self-contained recipe for
// a single chime: oscillator stack + ADSR + optional filter + reverb send +
// stereo width. The AudioEngine interprets these to spawn one short sound
// event per station crossing. Pitch is supplied at play time as the line's
// baseFrequency (see lib/lines/paths.ts); each oscillator's
// frequencyMultiplier scales that pitch.
//
// Voices are *data*, not classes — so the catalog reads top-to-bottom as a
// menu. New themes / instruments just add entries; the engine never needs
// to change.

export type VoiceOscType = OscillatorType | "noise";

export interface VoiceOscillator {
  type: VoiceOscType;
  // Multiplier on the line's base frequency. 1 = fundamental, 0.5 = octave
  // below, 2 = octave above. Ignored when type === "noise".
  frequencyMultiplier: number;
  // Random ±cents of detune sprinkled at each trigger. Adds life to
  // unison stacks. Ignored when type === "noise".
  detuneRange?: number;
  // Relative gain within the voice. Engine multiplies by master + reverb.
  gainMultiplier: number;
}

export interface VoiceEnvelope {
  attack: number;  // seconds
  decay: number;   // seconds
  sustain: number; // 0..1 level after decay (before release)
  release: number; // seconds
}

export interface VoiceFilter {
  type: BiquadFilterType;
  frequency: number; // Hz
  Q: number;
}

export interface Voice {
  id: string;
  name: string;
  // Human-readable theme tag for UI grouping.
  theme: "meditative" | "piano" | "jazz" | "cyberpunk";
  oscillators: VoiceOscillator[];
  envelope: VoiceEnvelope;
  filter?: VoiceFilter;
  // 0..1, how much of this voice goes to the reverb bus.
  reverbSend: number;
  // 0..1, random pan magnitude per trigger. 0 = mono, 1 = full stereo.
  stereoWidth: number;
}

// ─────────────────────────────────────────────────────────────────────────
// Meditative — original DESIGN.md profiles, gentle and reverb-heavy.
// ─────────────────────────────────────────────────────────────────────────

const meditative: Voice[] = [
  {
    id: "med-bell",
    name: "Bell",
    theme: "meditative",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.7 },
      { type: "sine", frequencyMultiplier: 2, gainMultiplier: 0.25 },
    ],
    envelope: { attack: 0.005, decay: 1.6, sustain: 0, release: 0.4 },
    reverbSend: 0.55,
    stereoWidth: 0.4,
  },
  {
    id: "med-crystal",
    name: "Crystal",
    theme: "meditative",
    oscillators: [
      { type: "sine", frequencyMultiplier: 2, detuneRange: 7, gainMultiplier: 0.5 },
      { type: "sine", frequencyMultiplier: 3, detuneRange: 12, gainMultiplier: 0.3 },
    ],
    envelope: { attack: 0.003, decay: 1.0, sustain: 0, release: 0.6 },
    reverbSend: 0.6,
    stereoWidth: 0.6,
  },
  {
    id: "med-tibetan",
    name: "Tibetan",
    theme: "meditative",
    oscillators: [
      { type: "sine", frequencyMultiplier: 0.5, gainMultiplier: 0.7 },
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.5 },
      { type: "sine", frequencyMultiplier: 1.5, detuneRange: 4, gainMultiplier: 0.18 },
    ],
    envelope: { attack: 0.05, decay: 2.4, sustain: 0, release: 1.2 },
    reverbSend: 0.75,
    stereoWidth: 0.5,
  },
  {
    id: "med-pluck",
    name: "Pluck",
    theme: "meditative",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 1, gainMultiplier: 0.7 },
    ],
    envelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.2 },
    filter: { type: "lowpass", frequency: 2800, Q: 0.7 },
    reverbSend: 0.35,
    stereoWidth: 0.5,
  },
  {
    id: "med-pad",
    name: "Pad",
    theme: "meditative",
    oscillators: [
      { type: "sawtooth", frequencyMultiplier: 1, detuneRange: 6, gainMultiplier: 0.35 },
      { type: "sawtooth", frequencyMultiplier: 1, detuneRange: 6, gainMultiplier: 0.35 },
    ],
    envelope: { attack: 0.4, decay: 1.2, sustain: 0.3, release: 1.6 },
    filter: { type: "lowpass", frequency: 1500, Q: 1.0 },
    reverbSend: 0.7,
    stereoWidth: 0.8,
  },
];

// ─────────────────────────────────────────────────────────────────────────
// Piano — short attack, light reverb, tonal.
// ─────────────────────────────────────────────────────────────────────────

const piano: Voice[] = [
  {
    id: "piano-grand",
    name: "Grand piano",
    theme: "piano",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 1, gainMultiplier: 0.6 },
      { type: "sine", frequencyMultiplier: 2, gainMultiplier: 0.25 },
      { type: "sine", frequencyMultiplier: 3, gainMultiplier: 0.08 },
    ],
    envelope: { attack: 0.004, decay: 0.9, sustain: 0, release: 0.4 },
    filter: { type: "lowpass", frequency: 3500, Q: 0.7 },
    reverbSend: 0.25,
    stereoWidth: 0.3,
  },
  {
    id: "piano-felt",
    name: "Felt piano",
    theme: "piano",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.6 },
      { type: "triangle", frequencyMultiplier: 2, gainMultiplier: 0.15 },
    ],
    envelope: { attack: 0.012, decay: 1.1, sustain: 0, release: 0.5 },
    filter: { type: "lowpass", frequency: 1800, Q: 0.7 },
    reverbSend: 0.4,
    stereoWidth: 0.3,
  },
  {
    id: "piano-bright",
    name: "Bright piano",
    theme: "piano",
    oscillators: [
      { type: "sawtooth", frequencyMultiplier: 1, gainMultiplier: 0.35 },
      { type: "triangle", frequencyMultiplier: 2, gainMultiplier: 0.25 },
    ],
    envelope: { attack: 0.003, decay: 0.7, sustain: 0, release: 0.3 },
    filter: { type: "lowpass", frequency: 4800, Q: 0.8 },
    reverbSend: 0.25,
    stereoWidth: 0.3,
  },
  {
    id: "piano-music-box",
    name: "Music box",
    theme: "piano",
    oscillators: [
      { type: "sine", frequencyMultiplier: 2, gainMultiplier: 0.5 },
      { type: "sine", frequencyMultiplier: 4, detuneRange: 5, gainMultiplier: 0.25 },
      { type: "sine", frequencyMultiplier: 6, gainMultiplier: 0.08 },
    ],
    envelope: { attack: 0.002, decay: 0.55, sustain: 0, release: 0.25 },
    reverbSend: 0.35,
    stereoWidth: 0.5,
  },
  {
    id: "piano-harp",
    name: "Plucked harp",
    theme: "piano",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 1, gainMultiplier: 0.6 },
      { type: "sine", frequencyMultiplier: 2, gainMultiplier: 0.18 },
    ],
    envelope: { attack: 0.002, decay: 0.8, sustain: 0, release: 0.3 },
    filter: { type: "lowpass", frequency: 3200, Q: 0.6 },
    reverbSend: 0.3,
    stereoWidth: 0.5,
  },
  {
    id: "piano-glass",
    name: "Glass piano",
    theme: "piano",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.55 },
      { type: "sine", frequencyMultiplier: 2.005, gainMultiplier: 0.25 },
      { type: "sine", frequencyMultiplier: 3.99, gainMultiplier: 0.1 },
    ],
    envelope: { attack: 0.004, decay: 1.0, sustain: 0, release: 0.4 },
    reverbSend: 0.45,
    stereoWidth: 0.5,
  },
  {
    id: "piano-low",
    name: "Low piano",
    theme: "piano",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 0.5, gainMultiplier: 0.6 },
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.3 },
    ],
    envelope: { attack: 0.006, decay: 1.2, sustain: 0, release: 0.5 },
    filter: { type: "lowpass", frequency: 1400, Q: 0.7 },
    reverbSend: 0.3,
    stereoWidth: 0.3,
  },
  {
    id: "piano-celesta",
    name: "Celesta",
    theme: "piano",
    oscillators: [
      { type: "sine", frequencyMultiplier: 2, gainMultiplier: 0.5 },
      { type: "sine", frequencyMultiplier: 4, gainMultiplier: 0.2 },
    ],
    envelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.2 },
    reverbSend: 0.4,
    stereoWidth: 0.5,
  },
];

// ─────────────────────────────────────────────────────────────────────────
// Jazz — varied: pizz bass, brushed percussion, tonal pads, tuned wood.
// ─────────────────────────────────────────────────────────────────────────

const jazz: Voice[] = [
  {
    id: "jazz-upright-bass",
    name: "Upright bass",
    theme: "jazz",
    oscillators: [
      { type: "sine", frequencyMultiplier: 0.5, gainMultiplier: 0.7 },
      { type: "triangle", frequencyMultiplier: 1, gainMultiplier: 0.25 },
    ],
    envelope: { attack: 0.01, decay: 0.7, sustain: 0, release: 0.25 },
    filter: { type: "lowpass", frequency: 900, Q: 1.2 },
    reverbSend: 0.2,
    stereoWidth: 0.2,
  },
  {
    id: "jazz-brushed-snare",
    name: "Brushed snare",
    theme: "jazz",
    oscillators: [
      { type: "noise", frequencyMultiplier: 1, gainMultiplier: 0.6 },
    ],
    envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.1 },
    filter: { type: "bandpass", frequency: 3200, Q: 1.1 },
    reverbSend: 0.25,
    stereoWidth: 0.6,
  },
  {
    id: "jazz-rhodes",
    name: "Rhodes",
    theme: "jazz",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.6 },
      { type: "sine", frequencyMultiplier: 2, detuneRange: 4, gainMultiplier: 0.3 },
      { type: "triangle", frequencyMultiplier: 0.5, gainMultiplier: 0.15 },
    ],
    envelope: { attack: 0.005, decay: 1.3, sustain: 0, release: 0.5 },
    filter: { type: "lowpass", frequency: 2400, Q: 0.7 },
    reverbSend: 0.4,
    stereoWidth: 0.45,
  },
  {
    id: "jazz-vibraphone",
    name: "Vibraphone",
    theme: "jazz",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.55 },
      { type: "sine", frequencyMultiplier: 4, gainMultiplier: 0.18 },
    ],
    envelope: { attack: 0.005, decay: 1.5, sustain: 0, release: 0.7 },
    reverbSend: 0.5,
    stereoWidth: 0.55,
  },
  {
    id: "jazz-walking-bass",
    name: "Walking bass",
    theme: "jazz",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 0.5, gainMultiplier: 0.75 },
    ],
    envelope: { attack: 0.005, decay: 0.45, sustain: 0, release: 0.15 },
    filter: { type: "lowpass", frequency: 800, Q: 1.0 },
    reverbSend: 0.15,
    stereoWidth: 0.15,
  },
  {
    id: "jazz-muted-trumpet",
    name: "Muted trumpet",
    theme: "jazz",
    oscillators: [
      { type: "sawtooth", frequencyMultiplier: 1, gainMultiplier: 0.4 },
      { type: "square", frequencyMultiplier: 1, gainMultiplier: 0.12 },
    ],
    envelope: { attack: 0.02, decay: 0.7, sustain: 0.15, release: 0.4 },
    filter: { type: "bandpass", frequency: 1500, Q: 2.5 },
    reverbSend: 0.35,
    stereoWidth: 0.3,
  },
  {
    id: "jazz-brush-cymbal",
    name: "Brush cymbal",
    theme: "jazz",
    oscillators: [
      { type: "noise", frequencyMultiplier: 1, gainMultiplier: 0.5 },
    ],
    envelope: { attack: 0.002, decay: 0.6, sustain: 0, release: 0.4 },
    filter: { type: "highpass", frequency: 4500, Q: 0.7 },
    reverbSend: 0.5,
    stereoWidth: 0.7,
  },
  {
    id: "jazz-wood-block",
    name: "Wood block",
    theme: "jazz",
    oscillators: [
      { type: "triangle", frequencyMultiplier: 4, gainMultiplier: 0.7 },
    ],
    envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 },
    filter: { type: "highpass", frequency: 1200, Q: 0.8 },
    reverbSend: 0.15,
    stereoWidth: 0.4,
  },
];

// ─────────────────────────────────────────────────────────────────────────
// Cyberpunk — harsh waveforms, lower reverb, more bite.
// ─────────────────────────────────────────────────────────────────────────

const cyberpunk: Voice[] = [
  {
    id: "cyber-square-pulse",
    name: "Square pulse",
    theme: "cyberpunk",
    oscillators: [
      { type: "square", frequencyMultiplier: 1, gainMultiplier: 0.4 },
      { type: "square", frequencyMultiplier: 0.5, gainMultiplier: 0.25 },
    ],
    envelope: { attack: 0.003, decay: 0.35, sustain: 0, release: 0.1 },
    filter: { type: "lowpass", frequency: 2400, Q: 1.4 },
    reverbSend: 0.15,
    stereoWidth: 0.35,
  },
  {
    id: "cyber-detuned-saw",
    name: "Detuned saw",
    theme: "cyberpunk",
    oscillators: [
      { type: "sawtooth", frequencyMultiplier: 1, detuneRange: 18, gainMultiplier: 0.35 },
      { type: "sawtooth", frequencyMultiplier: 1, detuneRange: 18, gainMultiplier: 0.35 },
    ],
    envelope: { attack: 0.004, decay: 0.5, sustain: 0, release: 0.2 },
    filter: { type: "lowpass", frequency: 2200, Q: 2.0 },
    reverbSend: 0.2,
    stereoWidth: 0.7,
  },
  {
    id: "cyber-sub-bass-fm",
    name: "Sub-bass FM",
    theme: "cyberpunk",
    oscillators: [
      { type: "sine", frequencyMultiplier: 0.5, gainMultiplier: 0.8 },
      { type: "square", frequencyMultiplier: 1, detuneRange: 9, gainMultiplier: 0.12 },
    ],
    envelope: { attack: 0.002, decay: 0.7, sustain: 0, release: 0.25 },
    filter: { type: "lowpass", frequency: 600, Q: 1.5 },
    reverbSend: 0.1,
    stereoWidth: 0.15,
  },
  {
    id: "cyber-crystal-arp",
    name: "Crystal arp",
    theme: "cyberpunk",
    oscillators: [
      { type: "square", frequencyMultiplier: 2, gainMultiplier: 0.3 },
      { type: "sine", frequencyMultiplier: 4, gainMultiplier: 0.2 },
    ],
    envelope: { attack: 0.002, decay: 0.25, sustain: 0, release: 0.08 },
    filter: { type: "bandpass", frequency: 2800, Q: 3.5 },
    reverbSend: 0.25,
    stereoWidth: 0.6,
  },
  {
    id: "cyber-filtered-noise",
    name: "Filtered noise",
    theme: "cyberpunk",
    oscillators: [
      { type: "noise", frequencyMultiplier: 1, gainMultiplier: 0.55 },
    ],
    envelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.1 },
    filter: { type: "bandpass", frequency: 1600, Q: 4 },
    reverbSend: 0.2,
    stereoWidth: 0.7,
  },
  {
    id: "cyber-wavetable-lead",
    name: "Wavetable lead",
    theme: "cyberpunk",
    oscillators: [
      { type: "sawtooth", frequencyMultiplier: 1, detuneRange: 10, gainMultiplier: 0.32 },
      { type: "square", frequencyMultiplier: 1, gainMultiplier: 0.2 },
      { type: "triangle", frequencyMultiplier: 2, gainMultiplier: 0.12 },
    ],
    envelope: { attack: 0.004, decay: 0.55, sustain: 0, release: 0.25 },
    filter: { type: "lowpass", frequency: 3200, Q: 1.6 },
    reverbSend: 0.2,
    stereoWidth: 0.55,
  },
  {
    id: "cyber-resonant-blip",
    name: "Resonant blip",
    theme: "cyberpunk",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.4 },
      { type: "square", frequencyMultiplier: 2, gainMultiplier: 0.2 },
    ],
    envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.06 },
    filter: { type: "bandpass", frequency: 1800, Q: 8 },
    reverbSend: 0.15,
    stereoWidth: 0.4,
  },
  {
    id: "cyber-bit-crushed-sine",
    name: "Bit-crushed sine",
    theme: "cyberpunk",
    oscillators: [
      { type: "sine", frequencyMultiplier: 1, gainMultiplier: 0.45 },
      { type: "square", frequencyMultiplier: 2, gainMultiplier: 0.18 },
    ],
    envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.08 },
    filter: { type: "highpass", frequency: 400, Q: 0.7 },
    reverbSend: 0.2,
    stereoWidth: 0.5,
  },
];

export const VOICES: readonly Voice[] = [
  ...meditative,
  ...piano,
  ...jazz,
  ...cyberpunk,
];

export const VOICE_BY_ID: Map<string, Voice> = new Map(
  VOICES.map((v) => [v.id, v] as const),
);
