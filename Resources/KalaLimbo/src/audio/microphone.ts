import { computeRms, detectPitchYinFrame } from '../analysis/yin';
import { midiToNoteName } from '../domain/tuning';
import { SharedAudioEngine } from './synth';

export const MIC_POLL_INTERVAL_MS = 33; // ~30 checks/sec
export const MIC_REFRACTORY_MS = 120;
export const MIC_RMS_GATE = 0.008;
export const MIC_MIN_CONFIDENCE = 0.8;

export type MicLiveStatus = {
  active: boolean;
  detectedMidi: number | null;
  detectedNoteName: string | null;
  detectedHz: number | null;
  confidence: number | null;
  error: string | null;
};

export type MicPitchOnsetEvent = {
  midi: number;
  noteName: string;
  frequencyHz: number;
  confidence: number;
  timestampMs: number;
};

export function checkMicrophoneSupport(): { supported: true } | { supported: false; reason: string } {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Microphone is unavailable outside a browser window.' };
  }

  const isLocalhost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '[::1]';

  if (!window.isSecureContext && !isLocalhost) {
    return {
      supported: false,
      reason:
        'Microphone access requires HTTPS (or localhost). Open KalaLimbo over https:// to enable physical kalimba detection.',
    };
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return {
      supported: false,
      reason:
        'This browser does not expose navigator.mediaDevices.getUserMedia. You can still practise using the virtual kalimba tines or keyboard.',
    };
  }

  return { supported: true };
}

function formatGetUserMediaError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow microphone access in your browser address bar settings and click "Enable microphone" to retry.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone hardware was found. Connect a microphone or practise with the virtual kalimba tines instead.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Your microphone is currently busy or unreadable by another application. Close other audio apps and try again.';
    }
    if (err.name === 'SecurityError') {
      return 'Microphone access was blocked by browser security policy. Ensure you are visiting over HTTPS.';
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  return `Could not access microphone (${msg}). You can continue practising with virtual tines.`;
}

export class MicrophonePitchTracker {
  private engine: SharedAudioEngine;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private recentValid: Array<{ midiFloat: number; midi: number; hz: number; confidence: number }> =
    [];
  private armedAfterGateDrop = true;
  private lastTriggeredMidi: number | null = null;
  private lastTriggerTimeMs = 0;
  private prevRms = 0;

  private onStatusChange: (status: MicLiveStatus) => void;
  private onOnset: (onset: MicPitchOnsetEvent) => void;

  constructor(params: {
    engine: SharedAudioEngine;
    onStatusChange: (status: MicLiveStatus) => void;
    onOnset: (onset: MicPitchOnsetEvent) => void;
  }) {
    this.engine = params.engine;
    this.onStatusChange = params.onStatusChange;
    this.onOnset = params.onOnset;
  }

  public isActive(): boolean {
    return this.stream !== null;
  }

  public async enable(): Promise<boolean> {
    this.stop();

    const envCheck = checkMicrophoneSupport();
    if (!envCheck.supported) {
      this.onStatusChange({
        active: false,
        detectedMidi: null,
        detectedNoteName: null,
        detectedHz: null,
        confidence: null,
        error: envCheck.reason,
      });
      return false;
    }

    let ctx: AudioContext;
    try {
      ctx = await this.engine.ensureRunningContext();
    } catch (err) {
      this.onStatusChange({
        active: false,
        detectedMidi: null,
        detectedNoteName: null,
        detectedHz: null,
        confidence: null,
        error: err instanceof Error ? err.message : 'Could not start audio engine for microphone.',
      });
      return false;
    }

    let mediaStream: MediaStream;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (firstErr) {
      // Retry with basic { audio: true } only if strict constraints failed, not if permission was denied
      if (
        firstErr instanceof DOMException &&
        (firstErr.name === 'NotAllowedError' ||
          firstErr.name === 'PermissionDeniedError' ||
          firstErr.name === 'NotFoundError' ||
          firstErr.name === 'SecurityError')
      ) {
        this.onStatusChange({
          active: false,
          detectedMidi: null,
          detectedNoteName: null,
          detectedHz: null,
          confidence: null,
          error: formatGetUserMediaError(firstErr),
        });
        return false;
      }

      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (retryErr) {
        this.onStatusChange({
          active: false,
          detectedMidi: null,
          detectedNoteName: null,
          detectedHz: null,
          confidence: null,
          error: formatGetUserMediaError(retryErr),
        });
        return false;
      }
    }

    this.stream = mediaStream;
    this.sourceNode = ctx.createMediaStreamSource(mediaStream);
    this.analyser = ctx.createAnalyser();
    // Ensure ~85-93 ms window at 44.1/48 kHz (4096) and 22.05 kHz (2048)
    this.analyser.fftSize = ctx.sampleRate > 32000 ? 4096 : 2048;
    this.analyser.smoothingTimeConstant = 0;

    // Connect ONLY to analyser, never to destination speakers
    this.sourceNode.connect(this.analyser);

    const buffer = new Float32Array(this.analyser.fftSize);
    const scratchCmndf = new Float64Array(Math.ceil(ctx.sampleRate / 180) + 8);

    this.recentValid = [];
    this.armedAfterGateDrop = true;
    this.lastTriggeredMidi = null;
    this.lastTriggerTimeMs = 0;
    this.prevRms = 0;

    this.onStatusChange({
      active: true,
      detectedMidi: null,
      detectedNoteName: null,
      detectedHz: null,
      confidence: null,
      error: null,
    });

    this.pollTimer = setInterval(() => {
      this.pollFrame(buffer, ctx.sampleRate, scratchCmndf);
    }, MIC_POLL_INTERVAL_MS);

    return true;
  }

  private pollFrame(
    buffer: Float32Array<ArrayBuffer>,
    sampleRate: number,
    scratchCmndf: Float64Array,
  ): void {
    if (!this.analyser || !this.stream) return;

    this.analyser.getFloatTimeDomainData(buffer);
    const rawRms = computeRms(buffer);

    if (rawRms < MIC_RMS_GATE) {
      this.recentValid = [];
      this.armedAfterGateDrop = true;
      this.lastTriggeredMidi = null;
      this.prevRms = rawRms;
      this.onStatusChange({
        active: true,
        detectedMidi: null,
        detectedNoteName: null,
        detectedHz: null,
        confidence: null,
        error: null,
      });
      return;
    }

    const est = detectPitchYinFrame(buffer, sampleRate, {
      minFreqHz: 200,
      maxFreqHz: 1400,
      minConfidence: MIC_MIN_CONFIDENCE,
      rmsGate: MIC_RMS_GATE,
      scratchCmndf,
    });

    const isRearticulated = rawRms > Math.max(MIC_RMS_GATE * 1.8, this.prevRms * 1.45);
    this.prevRms = rawRms;

    if (!est) {
      this.recentValid = [];
      return;
    }

    this.recentValid.push({
      midiFloat: est.midiFloat,
      midi: est.midi,
      hz: est.frequencyHz,
      confidence: est.confidence,
    });
    if (this.recentValid.length > 3) {
      this.recentValid.shift();
    }

    // Require 3 consecutive valid estimates within 1 semitone before presenting a stable pitch
    if (this.recentValid.length < 3) {
      return;
    }

    const [e0, e1, e2] = this.recentValid as [
      (typeof this.recentValid)[0],
      (typeof this.recentValid)[0],
      (typeof this.recentValid)[0],
    ];
    if (
      Math.abs(e0.midiFloat - e1.midiFloat) > 1.0 ||
      Math.abs(e1.midiFloat - e2.midiFloat) > 1.0 ||
      Math.abs(e0.midiFloat - e2.midiFloat) > 1.0
    ) {
      return;
    }

    const medianMidi = [e0.midi, e1.midi, e2.midi].sort((a, b) => a - b)[1]!;
    const avgHz = (e0.hz + e1.hz + e2.hz) / 3;
    const avgConfidence = (e0.confidence + e1.confidence + e2.confidence) / 3;
    const noteName = midiToNoteName(medianMidi);

    this.onStatusChange({
      active: true,
      detectedMidi: medianMidi,
      detectedNoteName: noteName,
      detectedHz: Number(avgHz.toFixed(1)),
      confidence: Number(avgConfidence.toFixed(2)),
      error: null,
    });

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const refractoryElapsed = nowMs - this.lastTriggerTimeMs >= MIC_REFRACTORY_MS;
    const shouldTrigger =
      refractoryElapsed &&
      (this.armedAfterGateDrop || medianMidi !== this.lastTriggeredMidi || isRearticulated);

    if (shouldTrigger) {
      this.armedAfterGateDrop = false;
      this.lastTriggeredMidi = medianMidi;
      this.lastTriggerTimeMs = nowMs;
      this.onOnset({
        midi: medianMidi,
        noteName,
        frequencyHz: avgHz,
        confidence: avgConfidence,
        timestampMs: nowMs,
      });
    }
  }

  public stop(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
      this.analyser = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this.stream = null;
    }

    this.recentValid = [];
    this.armedAfterGateDrop = true;
    this.lastTriggeredMidi = null;

    this.onStatusChange({
      active: false,
      detectedMidi: null,
      detectedNoteName: null,
      detectedHz: null,
      confidence: null,
      error: null,
    });
  }
}
