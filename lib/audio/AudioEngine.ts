// Web Audio engine. One AudioContext, one master gain, one convolver-based
// reverb bus. Each chime is a single short event: oscillator(s) or a noise
// burst through an ADSR-shaped gain, optional biquad filter, stereo panner,
// then into the master and (in parallel) the reverb send.
//
// Lifecycle:
//   const engine = AudioEngine.shared();   // module-level singleton, lazy
//   await engine.ensureStarted();          // must follow a user gesture
//   engine.playChime(voice, baseFrequency); // fire-and-forget
//
// Nodes are spawned per chime and self-terminate via `stop()`/`disconnect()`
// once the envelope's release tail completes — no node pool.

import type { Voice } from "@/lib/audio/voices";

const REVERB_TAIL_SECONDS = 4;
const DEFAULT_MASTER_VOLUME = 0.25;

export class AudioEngine {
  private static instance: AudioEngine | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  // Voices' wet send connects to `convolver`; `reverbOut` controls the
  // overall reverb level into the master.
  private convolver: ConvolverNode | null = null;
  private reverbOut: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private _muted = false;
  private _masterVolume = DEFAULT_MASTER_VOLUME;

  static shared(): AudioEngine {
    if (!AudioEngine.instance) AudioEngine.instance = new AudioEngine();
    return AudioEngine.instance;
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  // Call from a user-gesture handler. Idempotent: subsequent calls just
  // resume the context if the tab was suspended.
  async ensureStarted(): Promise<void> {
    if (typeof window === "undefined") return;
    if (!this.ctx) this.buildGraph();
    if (this.ctx && this.ctx.state !== "running") {
      try {
        await this.ctx.resume();
      } catch {
        // Browser denied autoplay — the next user gesture will retry.
      }
    }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted ? 0 : this._masterVolume;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(target, now, 0.02);
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  setMasterVolume(volume: number): void {
    this._masterVolume = Math.max(0, Math.min(1, volume));
    if (!this._muted && this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this._masterVolume, now, 0.02);
    }
  }

  get masterVolume(): number {
    return this._masterVolume;
  }

  // Fire a single chime. Safe to call before ensureStarted (no-op).
  playChime(voice: Voice, baseFrequency: number): void {
    if (!this.ctx || !this.masterGain || !this.convolver) return;
    if (this._muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const env = voice.envelope;
    const totalDuration = env.attack + env.decay + env.release;

    // Envelope gain: ADSR with sustain held between decay end and release
    // start. For percussive voices (sustain = 0), this simplifies to AR.
    const envGain = ctx.createGain();
    envGain.gain.setValueAtTime(0, t0);
    envGain.gain.linearRampToValueAtTime(1, t0 + env.attack);
    envGain.gain.linearRampToValueAtTime(env.sustain, t0 + env.attack + env.decay);
    envGain.gain.linearRampToValueAtTime(0, t0 + totalDuration);

    // Optional filter in the signal chain.
    let last: AudioNode = envGain;
    if (voice.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = voice.filter.type;
      filter.frequency.setValueAtTime(voice.filter.frequency, t0);
      filter.Q.setValueAtTime(voice.filter.Q, t0);
      last.connect(filter);
      last = filter;
    }

    // Stereo panner — random pan per trigger within ±stereoWidth.
    const pan = (Math.random() * 2 - 1) * voice.stereoWidth;
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t0);
    last.connect(panner);

    // Dry → master, wet send → reverb bus.
    const drySend = ctx.createGain();
    drySend.gain.setValueAtTime(1 - voice.reverbSend * 0.5, t0);
    panner.connect(drySend);
    drySend.connect(this.masterGain);
    if (voice.reverbSend > 0 && this.convolver) {
      const wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(voice.reverbSend, t0);
      panner.connect(wetSend);
      wetSend.connect(this.convolver);
    }

    // Spawn sources for each voice oscillator entry.
    const sources: Array<OscillatorNode | AudioBufferSourceNode> = [];
    const sourceGains: GainNode[] = [];
    for (const osc of voice.oscillators) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(osc.gainMultiplier, t0);
      gain.connect(envGain);
      sourceGains.push(gain);

      if (osc.type === "noise") {
        const source = ctx.createBufferSource();
        source.buffer = this.getNoiseBuffer();
        source.connect(gain);
        source.start(t0);
        source.stop(t0 + totalDuration + 0.05);
        sources.push(source);
      } else {
        const source = ctx.createOscillator();
        source.type = osc.type;
        source.frequency.setValueAtTime(
          baseFrequency * osc.frequencyMultiplier,
          t0,
        );
        if (osc.detuneRange) {
          source.detune.setValueAtTime(
            (Math.random() * 2 - 1) * osc.detuneRange,
            t0,
          );
        }
        source.connect(gain);
        source.start(t0);
        source.stop(t0 + totalDuration + 0.05);
        sources.push(source);
      }
    }

    // Cleanup after the longest source ends. Disconnect the envelope graph
    // so it's eligible for GC.
    const cleanupAt = totalDuration + 0.1;
    setTimeout(() => {
      for (const s of sources) {
        try {
          s.disconnect();
        } catch {
          /* already disconnected */
        }
      }
      for (const g of sourceGains) {
        try {
          g.disconnect();
        } catch {
          /* noop */
        }
      }
      try {
        envGain.disconnect();
      } catch {
        /* noop */
      }
    }, cleanupAt * 1000);
  }

  private buildGraph(): void {
    const Ctx = (typeof window !== "undefined" &&
      ((window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext || window.AudioContext)) as
      | typeof AudioContext
      | undefined;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(
      this._muted ? 0 : this._masterVolume,
      ctx.currentTime,
    );
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    const convolver = ctx.createConvolver();
    convolver.buffer = synthIR(ctx, REVERB_TAIL_SECONDS);
    const reverbOut = ctx.createGain();
    reverbOut.gain.setValueAtTime(0.6, ctx.currentTime);
    convolver.connect(reverbOut);
    reverbOut.connect(masterGain);
    this.convolver = convolver;
    this.reverbOut = reverbOut;
  }

  private getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    if (!this.ctx) throw new Error("AudioEngine: noise requested before ctx");
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * 0.5); // 0.5s of mono noise
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }
}

// Synthetic impulse response: exponentially-decaying white noise. Cheap,
// no asset load, and gives a soft non-specific "room" that flatters every
// voice without ever sounding like a real space.
function synthIR(ctx: AudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Decay curve: e^(-3t) — drops to ~5% at t=1. Slight stereo decorrelation.
      const env = Math.exp(-3 * t);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return buffer;
}

