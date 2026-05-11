"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioEngine } from "@/lib/audio/AudioEngine";
import { VOICE_BY_ID, type Voice } from "@/lib/audio/voices";

// Per-line minimum interval between chimes (ms). Prevents busy lines from
// turning into a wash; matches the design-doc throttle.
const MIN_LINE_INTERVAL_MS = 800;

export interface UseAudioOptions {
  // Per-line voice id, mirrors the consumer's lineVoices state.
  lineVoices: Record<string, string>;
  // Per-line base frequency, normally taken from the line definitions.
  lineBaseFrequencies: Record<string, number>;
  muted: boolean;
  masterVolume: number;
}

export interface UseAudioResult {
  // Fire a chime for `lineId`. No-op if muted, throttled (per-line), or
  // if the engine hasn't been started yet.
  trigger: (lineId: string) => void;
  // Preview a specific voice on a specific line — bypasses throttling,
  // intended for the voice picker UI.
  preview: (lineId: string, voiceId: string) => void;
  // Resume the AudioContext. Must be called from a user-gesture handler.
  ensureStarted: () => Promise<void>;
  ready: boolean;
}

export function useAudio(opts: UseAudioOptions): UseAudioResult {
  const engineRef = useRef<AudioEngine | null>(null);
  if (engineRef.current === null && typeof window !== "undefined") {
    engineRef.current = AudioEngine.shared();
  }
  const lastByLineRef = useRef<Map<string, number>>(new Map());
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [ready, setReady] = useState(false);

  // Keep the engine's mute/volume in sync with prop changes.
  useEffect(() => {
    engineRef.current?.setMuted(opts.muted);
  }, [opts.muted]);
  useEffect(() => {
    engineRef.current?.setMasterVolume(opts.masterVolume);
  }, [opts.masterVolume]);

  const ensureStarted = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    await engine.ensureStarted();
    setReady(engine.ready);
  }, []);

  const resolveVoice = (lineId: string): Voice | undefined => {
    const voiceId = optsRef.current.lineVoices[lineId];
    if (!voiceId) return undefined;
    return VOICE_BY_ID.get(voiceId);
  };

  const trigger = useCallback((lineId: string) => {
    const engine = engineRef.current;
    if (!engine || !engine.ready) return;
    if (optsRef.current.muted) return;
    const now = performance.now();
    const last = lastByLineRef.current.get(lineId) ?? 0;
    if (now - last < MIN_LINE_INTERVAL_MS) return;
    const voice = resolveVoice(lineId);
    if (!voice) return;
    const freq = optsRef.current.lineBaseFrequencies[lineId];
    if (!freq) return;
    lastByLineRef.current.set(lineId, now);
    engine.playChime(voice, freq);
  }, []);

  const preview = useCallback((lineId: string, voiceId: string) => {
    const engine = engineRef.current;
    if (!engine || !engine.ready) return;
    const voice = VOICE_BY_ID.get(voiceId);
    if (!voice) return;
    const freq = optsRef.current.lineBaseFrequencies[lineId];
    if (!freq) return;
    engine.playChime(voice, freq);
  }, []);

  return { trigger, preview, ensureStarted, ready };
}
