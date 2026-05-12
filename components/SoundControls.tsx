"use client";

import { useState } from "react";
import type { Line } from "@/lib/lines/paths";
import { THEMES, type ThemeId } from "@/lib/audio/themes";
import { VOICES, VOICE_BY_ID } from "@/lib/audio/voices";

interface SoundControlsProps {
  lines: readonly Line[];
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  lineVoices: Record<string, string>;
  onLineVoiceChange: (lineId: string, voiceId: string) => void;
  muted: boolean;
  onMuteChange: (muted: boolean) => void;
  // Optional one-shot preview when picking a voice.
  onPreview?: (lineId: string, voiceId: string) => void;
  // Lazy AudioContext start — called on first interaction.
  onUserGesture?: () => void;
}

// Voices grouped by theme for the per-line dropdown menu.
const VOICES_BY_THEME = {
  meditative: VOICES.filter((v) => v.theme === "meditative"),
  piano: VOICES.filter((v) => v.theme === "piano"),
  jazz: VOICES.filter((v) => v.theme === "jazz"),
  cyberpunk: VOICES.filter((v) => v.theme === "cyberpunk"),
} as const;

export function SoundControls({
  lines,
  theme,
  onThemeChange,
  lineVoices,
  onLineVoiceChange,
  muted,
  onMuteChange,
  onPreview,
  onUserGesture,
}: SoundControlsProps) {
  const [openLineId, setOpenLineId] = useState<string | null>(null);

  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-10">
      {/* Theme pills + mute */}
      <div
        className="flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-2xl"
        style={{
          background: "rgba(8, 10, 16, 0.7)",
          border: "1px solid rgba(255,255,255,0.08)",
          backdropFilter: "blur(8px)",
          maxWidth: "calc(100vw - 1rem)",
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="text-[10px] uppercase tracking-widest text-white/40 px-2">
          Theme
        </span>
        {THEMES.map((t) => {
          const active = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                onUserGesture?.();
                onThemeChange(t.id);
              }}
              title={t.description}
              className="text-xs px-2.5 py-1 rounded-full transition-colors"
              style={{
                color: active ? "#fff" : "rgba(255,255,255,0.55)",
                background: active ? "rgba(255,255,255,0.12)" : "transparent",
                border: active
                  ? "1px solid rgba(255,255,255,0.25)"
                  : "1px solid transparent",
              }}
            >
              {t.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            onUserGesture?.();
            onMuteChange(!muted);
          }}
          title={muted ? "Unmute" : "Mute"}
          aria-pressed={!muted}
          className="text-base px-2.5 py-1 rounded-full transition-colors"
          style={{
            color: muted ? "rgba(255,255,255,0.35)" : "#fff",
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>
      </div>

      {/* Per-line voice pickers. Wraps onto multiple rows on narrow
          screens so the 8 buttons don't overflow the viewport. */}
      <div
        className="flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-2xl"
        style={{
          background: "rgba(8, 10, 16, 0.5)",
          border: "1px solid rgba(255,255,255,0.06)",
          backdropFilter: "blur(8px)",
          maxWidth: "calc(100vw - 1rem)",
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {lines.map((line) => {
          const currentVoiceId = lineVoices[line.id];
          const currentVoice = currentVoiceId
            ? VOICE_BY_ID.get(currentVoiceId)
            : undefined;
          const isOpen = openLineId === line.id;
          return (
            <div key={line.id} className="relative">
              <button
                type="button"
                onClick={() => {
                  onUserGesture?.();
                  setOpenLineId(isOpen ? null : line.id);
                }}
                title={`${line.name}: ${currentVoice?.name ?? "—"}`}
                className="flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-full transition-colors"
                style={{
                  color: "rgba(255,255,255,0.7)",
                  background: isOpen
                    ? "rgba(255,255,255,0.10)"
                    : "transparent",
                  border: `1px solid ${isOpen ? "rgba(255,255,255,0.25)" : "transparent"}`,
                }}
              >
                <span
                  className="inline-block rounded-full"
                  style={{
                    width: 8,
                    height: 8,
                    background: line.color,
                    boxShadow: `0 0 6px ${line.glow}88`,
                  }}
                />
                <span className="max-w-[88px] truncate">
                  {currentVoice?.name ?? "—"}
                </span>
                <span style={{ opacity: 0.6 }}>▾</span>
              </button>
              {isOpen && (
                <div
                  className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 rounded-lg overflow-hidden"
                  style={{
                    background: "rgba(8, 10, 16, 0.95)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    backdropFilter: "blur(10px)",
                    minWidth: 180,
                    maxHeight: 360,
                    overflowY: "auto",
                    zIndex: 20,
                  }}
                >
                  {(["meditative", "piano", "jazz", "cyberpunk"] as const).map(
                    (themeId) => (
                      <div key={themeId}>
                        <div
                          className="px-3 py-1 text-[9px] uppercase tracking-widest"
                          style={{
                            color: "rgba(255,255,255,0.35)",
                            background: "rgba(255,255,255,0.03)",
                          }}
                        >
                          {themeId}
                        </div>
                        {VOICES_BY_THEME[themeId].map((v) => {
                          const selected = v.id === currentVoiceId;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                onLineVoiceChange(line.id, v.id);
                                onPreview?.(line.id, v.id);
                              }}
                              className="w-full text-left text-xs px-3 py-1.5 transition-colors flex items-center justify-between"
                              style={{
                                color: selected
                                  ? "#fff"
                                  : "rgba(255,255,255,0.7)",
                                background: selected
                                  ? "rgba(255,255,255,0.08)"
                                  : "transparent",
                              }}
                              onMouseEnter={(e) => {
                                if (!selected)
                                  e.currentTarget.style.background =
                                    "rgba(255,255,255,0.04)";
                              }}
                              onMouseLeave={(e) => {
                                if (!selected)
                                  e.currentTarget.style.background =
                                    "transparent";
                              }}
                            >
                              <span>{v.name}</span>
                              {selected && <span>✓</span>}
                            </button>
                          );
                        })}
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
