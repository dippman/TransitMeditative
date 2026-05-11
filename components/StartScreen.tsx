"use client";

import { useRouter } from "next/navigation";
import { AudioEngine } from "@/lib/audio/AudioEngine";

export function StartScreen() {
  const router = useRouter();

  const handleBegin = () => {
    // Resume the AudioContext under this user gesture so chimes work
    // immediately when /visualize mounts. The engine is a module-level
    // singleton; /visualize picks up the already-running context.
    void AudioEngine.shared().ensureStarted();
    router.push("/visualize");
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="w-full max-w-md flex flex-col gap-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl tracking-wide">Transit Pulse</h1>
          <p className="text-sm text-[color:var(--muted)] leading-relaxed">
            A meditative visualization of Chicago&apos;s CTA rail system.
            Trains drift as glowing dots along smooth schematic lines, chiming
            softly as they pass stations.
          </p>
        </header>

        <button
          onClick={handleBegin}
          className="border border-white/30 hover:border-white/80 hover:bg-white/5 transition-colors rounded px-4 py-3 text-sm uppercase tracking-widest"
        >
          Begin
        </button>
      </div>
    </main>
  );
}
