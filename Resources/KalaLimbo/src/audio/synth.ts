import { midiToFrequencyHz } from '../domain/tuning';

export type ScheduledVoiceHandle = {
  cancel: (nowContextSec: number) => void;
};

export type SynthTriggerDiagnostic = {
  midi: number;
  frequencyHz: number;
  whenContextSec: number;
  durationSec: number;
};

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const std = window.AudioContext;
  if (std) return std;
  const webkit = (window as unknown as { webkitAudioContext?: AudioContextConstructor })
    .webkitAudioContext;
  return webkit ?? null;
}

export class SharedAudioEngine {
  private ctx: AudioContext | null = null;
  private synthGain: GainNode | null = null;
  private backingGain: GainNode | null = null;
  private tabVolume = 0.85;
  private backingVolume = 0.8;
  private diagnosticsListeners: Set<(ev: SynthTriggerDiagnostic) => void> = new Set();

  public isWebAudioSupported(): boolean {
    return getAudioContextConstructor() !== null;
  }

  public getContextIfCreated(): AudioContext | null {
    return this.ctx;
  }

  /**
   * Creates or resumes the shared AudioContext strictly following a user gesture.
   */
  public async ensureRunningContext(): Promise<AudioContext> {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      throw new Error(
        'Web Audio API is not supported in this browser. Try a current version of Chrome, Firefox, Safari, or Edge.',
      );
    }

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new Ctor();
      this.synthGain = this.ctx.createGain();
      this.synthGain.gain.value = this.tabVolume;
      this.synthGain.connect(this.ctx.destination);

      this.backingGain = this.ctx.createGain();
      this.backingGain.gain.value = this.backingVolume;
      this.backingGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        throw new Error(
          `Browser blocked audio playback (${
            err instanceof Error ? err.message : 'context suspended'
          }). Click Play or tap any kalimba tine directly to enable sound.`,
        );
      }
    }

    if (this.ctx.state !== 'running') {
      throw new Error(
        `Audio engine is currently "${this.ctx.state}". Click Play or press a tine button to retry resuming audio.`,
      );
    }

    return this.ctx;
  }

  public getSynthDestination(): GainNode | null {
    return this.synthGain;
  }

  public getBackingDestination(): GainNode | null {
    return this.backingGain;
  }

  public setTabVolume(volume: number): void {
    this.tabVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    if (this.synthGain && this.ctx) {
      this.synthGain.gain.setTargetAtTime(this.tabVolume, this.ctx.currentTime, 0.015);
    }
  }

  public setBackingVolume(volume: number, muted = false): void {
    this.backingVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.8));
    if (this.backingGain && this.ctx) {
      const target = muted ? 0 : this.backingVolume;
      this.backingGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  public onSynthTrigger(listener: (ev: SynthTriggerDiagnostic) => void): () => void {
    this.diagnosticsListeners.add(listener);
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  /**
   * Schedules a synthesized kalimba tine pluck using fundamental + quiet overtones,
   * ~5 ms quick attack, ~0.7 s exponential decay, and automatic node cleanup.
   */
  public scheduleKalimbaNote(params: {
    midi: number;
    whenContextSec: number;
    durationSec?: number;
    velocity?: number;
  }): ScheduledVoiceHandle | null {
    if (!this.ctx || !this.synthGain) return null;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const start = Math.max(now, params.whenContextSec);
    const velocity = Math.max(0.05, Math.min(1, params.velocity ?? 0.8));
    const isBassTine = params.midi < 60;
    const naturalDecaySec = Math.max(
      0.35,
      Math.min(1.5, (params.durationSec ?? 0.5) + (isBassTine ? 0.57 : 0.45)),
    );
    const attackEnd = start + 0.005; // ~5 ms attack
    const decayEnd = start + naturalDecaySec; // ~0.7-0.8 s decay
    const stopTime = decayEnd + 0.025;

    const f0 = midiToFrequencyHz(params.midi);
    const peakGain = 0.28 * velocity;

    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, start);
    noteGain.gain.linearRampToValueAtTime(peakGain, attackEnd);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, decayEnd);
    noteGain.gain.linearRampToValueAtTime(0.00001, stopTime);
    noteGain.connect(this.synthGain);

    // Fundamental sine
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(f0, start);
    osc1.connect(noteGain);

    // Soft 2nd harmonic partial (warmer on F3-B3 bass tines for small speakers)
    const overtone2Gain = ctx.createGain();
    overtone2Gain.gain.setValueAtTime(isBassTine ? 0.22 : 0.14, start);
    overtone2Gain.gain.exponentialRampToValueAtTime(0.01, start + (isBassTine ? 0.36 : 0.28));
    overtone2Gain.connect(noteGain);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(f0 * 2, start);
    osc2.connect(overtone2Gain);

    // Brief metallic tine ping partial (~5.8x fundamental, very fast decay)
    const pingGain = ctx.createGain();
    const nyquist = ctx.sampleRate * 0.45;
    const usePing = f0 * 5.8 < nyquist;
    let oscPing: OscillatorNode | null = null;

    if (usePing) {
      pingGain.gain.setValueAtTime(0.05, start);
      pingGain.gain.exponentialRampToValueAtTime(0.0005, start + 0.055);
      pingGain.connect(noteGain);

      oscPing = ctx.createOscillator();
      oscPing.type = 'sine';
      oscPing.frequency.setValueAtTime(f0 * 5.8, start);
      oscPing.connect(pingGain);
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        osc1.disconnect();
        osc2.disconnect();
        oscPing?.disconnect();
        overtone2Gain.disconnect();
        pingGain.disconnect();
        noteGain.disconnect();
      } catch {
        // Ignore already-disconnected errors
      }
    };

    osc1.onended = cleanup;

    osc1.start(start);
    osc2.start(start);
    oscPing?.start(start);

    osc1.stop(stopTime + 0.005);
    osc2.stop(stopTime + 0.005);
    oscPing?.stop(Math.min(stopTime, start + 0.07));

    const diag: SynthTriggerDiagnostic = {
      midi: params.midi,
      frequencyHz: f0,
      whenContextSec: start,
      durationSec: naturalDecaySec,
    };
    for (const listener of this.diagnosticsListeners) {
      listener(diag);
    }

    let canceled = false;
    return {
      cancel: (cancelCtxSec: number) => {
        if (canceled || cleaned) return;
        canceled = true;
        const t = Math.max(ctx.currentTime, cancelCtxSec);
        try {
          noteGain.gain.cancelScheduledValues(t);
          noteGain.gain.setValueAtTime(Math.max(0.0001, peakGain * 0.25), t);
          noteGain.gain.linearRampToValueAtTime(0.00001, t + 0.01);
          osc1.stop(t + 0.015);
          osc2.stop(t + 0.015);
          oscPing?.stop(t + 0.015);
        } catch {
          cleanup();
        }
      },
    };
  }

  public async playImmediateTine(midi: number, velocity = 0.85): Promise<void> {
    const ctx = await this.ensureRunningContext();
    this.scheduleKalimbaNote({
      midi,
      whenContextSec: ctx.currentTime,
      durationSec: 0.45,
      velocity,
    });
  }
}

export const sharedAudioEngine = new SharedAudioEngine();
