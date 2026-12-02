import { sortSourceNotes } from '../domain/notes';
import { frequencyHzToMidiFloat } from '../domain/tuning';
import { SourceNote } from '../domain/types';

export const KALIMBA_MIN_DETECT_HZ = 160;
export const KALIMBA_MAX_DETECT_HZ = 1400;

export type PitchAnalysisParams = {
  frameDurationSec: number; // ~0.09288 s (2048 @ 22050 Hz)
  hopDurationSec: number; // ~0.02322 s (512 @ 22050 Hz)
  minFreqHz: number; // 160 Hz (covers 21-key F3 = 174.61 Hz with margin)
  maxFreqHz: number; // 1400 Hz
  minConfidence: number; // 0.80
  rmsGate: number; // 0.01 relative to peak-normalized input
  minNoteDurationSec: number; // 0.080 s
  maxGapMergeSec: number; // 0.070 s
};

export const DEFAULT_PITCH_ANALYSIS_PARAMS: PitchAnalysisParams = {
  frameDurationSec: 2048 / 22050,
  hopDurationSec: 512 / 22050,
  minFreqHz: KALIMBA_MIN_DETECT_HZ,
  maxFreqHz: KALIMBA_MAX_DETECT_HZ,
  minConfidence: 0.8,
  rmsGate: 0.01,
  minNoteDurationSec: 0.08,
  maxGapMergeSec: 0.07,
};

export type FramePitchEstimate = {
  frequencyHz: number;
  midiFloat: number;
  midi: number;
  confidence: number;
  rms: number;
};

export type AudioAnalysisResult = {
  sourceNotes: SourceNote[];
  warnings: string[];
  totalFrames: number;
  voicedFrames: number;
  decodedDurationSec: number;
};

/**
 * Downmixes multi-channel audio buffers by arithmetic mean without modifying originals.
 */
export function downmixChannelsToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  const length = channels[0]!.length;
  const out = new Float32Array(length);
  if (channels.length === 1) {
    out.set(channels[0]!);
    return out;
  }

  const invCount = 1 / channels.length;
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c]!;
    const limit = Math.min(length, ch.length);
    for (let i = 0; i < limit; i++) {
      out[i] = out[i]! + ch[i]! * invCount;
    }
  }
  return out;
}

/**
 * Creates a peak-normalized copy of mono samples with an explicit silence guard.
 * Never mutates the input buffer.
 */
export function createPeakNormalizedCopy(mono: Float32Array): {
  normalized: Float32Array;
  peak: number;
  isSilent: boolean;
} {
  let peak = 0;
  for (let i = 0; i < mono.length; i++) {
    const v = Math.abs(mono[i]!);
    if (Number.isFinite(v) && v > peak) {
      peak = v;
    }
  }

  const copy = new Float32Array(mono.length);
  if (peak < 1e-5) {
    return { normalized: copy, peak, isSilent: true };
  }

  const invPeak = 1 / peak;
  for (let i = 0; i < mono.length; i++) {
    const sample = mono[i]!;
    copy[i] = Number.isFinite(sample) ? sample * invPeak : 0;
  }
  return { normalized: copy, peak, isSilent: false };
}

export function computeRms(samples: Float32Array, offset = 0, length = samples.length): number {
  const end = Math.min(samples.length, offset + length);
  const count = end - offset;
  if (count <= 0) return 0;

  let sumSq = 0;
  for (let i = offset; i < end; i++) {
    const x = samples[i]!;
    sumSq += x * x;
  }
  return Math.sqrt(sumSq / count);
}

/**
 * Pure TypeScript YIN monophonic pitch estimator on a single frame.
 * Uses actual sampleRate; rejects weak, nonfinite, or out-of-range pitches.
 */
export function detectPitchYinFrame(
  samples: Float32Array,
  sampleRate: number,
  options: {
    offset?: number;
    frameLength?: number;
    minFreqHz?: number;
    maxFreqHz?: number;
    minConfidence?: number;
    rmsGate?: number;
    scratchCmndf?: Float64Array;
  } = {},
): FramePitchEstimate | null {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return null;

  const offset = options.offset ?? 0;
  const frameLength = options.frameLength ?? samples.length - offset;
  if (frameLength < 16 || offset < 0 || offset + frameLength > samples.length) {
    return null;
  }

  const minFreqHz = options.minFreqHz ?? DEFAULT_PITCH_ANALYSIS_PARAMS.minFreqHz;
  const maxFreqHz = options.maxFreqHz ?? DEFAULT_PITCH_ANALYSIS_PARAMS.maxFreqHz;
  const minConfidence = options.minConfidence ?? DEFAULT_PITCH_ANALYSIS_PARAMS.minConfidence;
  const rmsGate = options.rmsGate ?? DEFAULT_PITCH_ANALYSIS_PARAMS.rmsGate;

  const rms = computeRms(samples, offset, frameLength);
  if (!Number.isFinite(rms) || rms < rmsGate) {
    return null;
  }

  // Ensure signal is active across both central quarters of the analysis frame so
  // short transient blips (< 80 ms) are not dilated by 93 ms window overhang.
  const q1 = offset + Math.floor(frameLength * 0.25);
  const q2 = offset + Math.floor(frameLength * 0.5);
  const qLen = Math.max(8, Math.floor(frameLength * 0.25));
  if (
    computeRms(samples, q1, qLen) < rmsGate * 0.7 ||
    computeRms(samples, q2, qLen) < rmsGate * 0.7
  ) {
    return null;
  }

  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  const tauMax = Math.min(Math.floor(frameLength / 2), Math.ceil(sampleRate / minFreqHz));
  if (tauMax <= tauMin || frameLength - tauMax < tauMax) {
    return null;
  }

  const windowSize = frameLength - tauMax;
  const cmndf =
    options.scratchCmndf && options.scratchCmndf.length > tauMax + 1
      ? options.scratchCmndf
      : new Float64Array(tauMax + 2);

  cmndf[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= tauMax; tau++) {
    let diff = 0;
    for (let j = 0; j < windowSize; j++) {
      const delta = samples[offset + j]! - samples[offset + j + tau]!;
      diff += delta * delta;
    }
    runningSum += diff;
    cmndf[tau] = runningSum > 1e-18 ? (diff * tau) / runningSum : 1;
  }

  const threshold = Math.max(0.01, 1 - minConfidence);
  let bestTau = -1;

  // Search starting from tau = 2 (not tauMin) so frequencies > maxFreqHz hit their true
  // fundamental lag < tauMin first and get rejected by the maxFreqHz check below,
  // rather than aliasing onto a subharmonic lag inside [tauMin, tauMax].
  for (let tau = 2; tau <= tauMax; tau++) {
    if (cmndf[tau]! <= threshold) {
      while (tau + 1 <= tauMax && cmndf[tau + 1]! < cmndf[tau]!) {
        tau += 1;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1 || bestTau < tauMin) {
    return null;
  }

  let refinedTau = bestTau;
  let minVal = cmndf[bestTau]!;

  if (bestTau > 1 && bestTau < tauMax) {
    const yPrev = cmndf[bestTau - 1]!;
    const yCurr = cmndf[bestTau]!;
    const yNext = cmndf[bestTau + 1]!;
    const denom = 2 * (yPrev + yNext - 2 * yCurr);
    if (denom > 1e-12) {
      const shift = Math.max(-0.5, Math.min(0.5, (yPrev - yNext) / denom));
      refinedTau = bestTau + shift;
      minVal = Math.max(0, yCurr + 0.5 * (yNext - yPrev) * shift);
    }
  }

  if (refinedTau <= 0) return null;
  const frequencyHz = sampleRate / refinedTau;
  if (
    !Number.isFinite(frequencyHz) ||
    frequencyHz < minFreqHz ||
    frequencyHz > maxFreqHz
  ) {
    return null;
  }

  const confidence = Math.max(0, Math.min(1, 1 - minVal));
  if (!Number.isFinite(confidence) || confidence < minConfidence) {
    return null;
  }

  const midiFloat = frequencyHzToMidiFloat(frequencyHz);
  if (!Number.isFinite(midiFloat)) return null;
  const midi = Math.round(midiFloat);
  if (midi < 0 || midi > 127) return null;

  return {
    frequencyHz,
    midiFloat,
    midi,
    confidence,
    rms,
  };
}

function medianOf3(a: number, b: number, c: number): number {
  if ((a <= b && b <= c) || (c <= b && b <= a)) return b;
  if ((b <= a && a <= c) || (c <= a && a <= b)) return a;
  return c;
}

type RawSegment = {
  midi: number;
  startSec: number;
  endSec: number;
  confidenceSum: number;
  rmsSum: number;
  frameCount: number;
};

/**
 * Full reproducible monophonic audio-to-note pipeline (Section 10.2):
 * 1. Peak-normalize copy with silence check.
 * 2. Sliding YIN pitch detection using actual sampleRate.
 * 3. 3-point median smoothing over voiced runs.
 * 4. Collapse adjacent same-MIDI frames, merge gaps <= 70 ms, discard < 80 ms.
 * 5. Clamp bounds to decoded duration and summarize confidence + RMS velocity.
 */
export function analyzeMonoAudioSamples(
  monoSamples: Float32Array,
  sampleRate: number,
  params: Partial<PitchAnalysisParams> = {},
  onProgress?: (completedFrames: number, totalFrames: number) => void,
): AudioAnalysisResult {
  const cfg: PitchAnalysisParams = { ...DEFAULT_PITCH_ANALYSIS_PARAMS, ...params };
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || monoSamples.length === 0) {
    return {
      sourceNotes: [],
      warnings: ['Audio buffer is empty or has an invalid sample rate.'],
      totalFrames: 0,
      voicedFrames: 0,
      decodedDurationSec: 0,
    };
  }

  const decodedDurationSec = monoSamples.length / sampleRate;
  const { normalized, isSilent } = createPeakNormalizedCopy(monoSamples);
  if (isSilent) {
    return {
      sourceNotes: [],
      warnings: [
        'The audio appears silent or extremely quiet. No melody notes could be detected.',
      ],
      totalFrames: 0,
      voicedFrames: 0,
      decodedDurationSec,
    };
  }

  const frameLength = Math.max(64, Math.round(cfg.frameDurationSec * sampleRate));
  const hopLength = Math.max(16, Math.round(cfg.hopDurationSec * sampleRate));

  if (normalized.length < frameLength) {
    return {
      sourceNotes: [],
      warnings: ['Audio recording is shorter than a single analysis window (~93 ms).'],
      totalFrames: 0,
      voicedFrames: 0,
      decodedDurationSec,
    };
  }

  const totalFrames = Math.floor((normalized.length - frameLength) / hopLength) + 1;
  const tauMaxEstimate = Math.ceil(sampleRate / cfg.minFreqHz) + 4;
  const scratchCmndf = new Float64Array(tauMaxEstimate);

  const rawEstimates: Array<FramePitchEstimate | null> = new Array(totalFrames);
  let voicedFrames = 0;
  let lastProgressTime = 0;

  for (let f = 0; f < totalFrames; f++) {
    const offset = f * hopLength;
    const est = detectPitchYinFrame(normalized, sampleRate, {
      offset,
      frameLength,
      minFreqHz: cfg.minFreqHz,
      maxFreqHz: cfg.maxFreqHz,
      minConfidence: cfg.minConfidence,
      rmsGate: cfg.rmsGate,
      scratchCmndf,
    });
    rawEstimates[f] = est;
    if (est !== null) voicedFrames += 1;

    if (onProgress) {
      const now = typeof performance !== 'undefined' ? performance.now() : f * 5;
      if (f === totalFrames - 1 || now - lastProgressTime >= 180) {
        lastProgressTime = now;
        onProgress(f + 1, totalFrames);
      }
    }
  }

  // Median smoothing over 3 valid pitch estimates
  const smoothedMidi: Array<number | null> = rawEstimates.map((e) => (e ? e.midi : null));
  for (let f = 1; f < totalFrames - 1; f++) {
    const prev = rawEstimates[f - 1];
    const curr = rawEstimates[f];
    const next = rawEstimates[f + 1];
    if (prev && curr && next) {
      smoothedMidi[f] = medianOf3(prev.midi, curr.midi, next.midi);
    }
  }

  // Collapse adjacent same-MIDI voiced frames into segments
  const hopSec = hopLength / sampleRate;
  const rawSegments: RawSegment[] = [];

  for (let f = 0; f < totalFrames; f++) {
    const midi = smoothedMidi[f];
    const est = rawEstimates[f];
    if (midi === null || midi === undefined || !est) continue;

    const frameStartSec = f * hopSec;
    const frameEndSec = Math.min(decodedDurationSec, (f + 1) * hopSec);
    const lastSeg = rawSegments[rawSegments.length - 1];

    if (lastSeg && lastSeg.midi === midi && Math.abs(frameStartSec - lastSeg.endSec) <= 1e-6) {
      lastSeg.endSec = frameEndSec;
      lastSeg.confidenceSum += est.confidence;
      lastSeg.rmsSum += est.rms;
      lastSeg.frameCount += 1;
    } else {
      rawSegments.push({
        midi,
        startSec: frameStartSec,
        endSec: frameEndSec,
        confidenceSum: est.confidence,
        rmsSum: est.rms,
        frameCount: 1,
      });
    }
  }

  // Merge short gaps <= maxGapMergeSec between consecutive same-MIDI segments
  const mergedSegments: RawSegment[] = [];
  for (const seg of rawSegments) {
    const prev = mergedSegments[mergedSegments.length - 1];
    if (
      prev &&
      prev.midi === seg.midi &&
      seg.startSec - prev.endSec <= cfg.maxGapMergeSec + 1e-9
    ) {
      prev.endSec = seg.endSec;
      prev.confidenceSum += seg.confidenceSum;
      prev.rmsSum += seg.rmsSum;
      prev.frameCount += seg.frameCount;
    } else {
      mergedSegments.push({ ...seg });
    }
  }

  // Filter out segments shorter than minNoteDurationSec and convert to SourceNote[]
  const sourceNotes: SourceNote[] = [];
  for (let i = 0; i < mergedSegments.length; i++) {
    const seg = mergedSegments[i]!;
    const startSec = Math.max(0, Math.min(decodedDurationSec, seg.startSec));
    const endSec = Math.max(startSec, Math.min(decodedDurationSec, seg.endSec));
    const durationSec = endSec - startSec;
    if (durationSec < cfg.minNoteDurationSec - 1e-9) {
      continue;
    }

    const meanConfidence = Math.max(0, Math.min(1, seg.confidenceSum / seg.frameCount));
    const meanRms = seg.rmsSum / seg.frameCount;
    // Peak-normalized sine has RMS ~0.707; scale by sqrt(2) and clamp to [0.15, 1.0]
    const velocity = Math.max(0.15, Math.min(1, meanRms * Math.SQRT2));

    sourceNotes.push({
      id: `audio-src-${sourceNotes.length + 1}`,
      sourceStartSec: Number(startSec.toFixed(4)),
      sourceDurationSec: Number(durationSec.toFixed(4)),
      midi: seg.midi,
      velocity: Number(velocity.toFixed(3)),
      confidence: Number(meanConfidence.toFixed(3)),
    });
  }

  const warnings: string[] = [
    'Experimental monophonic pitch estimate (YIN): chords, percussion, or background instruments can produce missing or inaccurate notes.',
    'Repeated strikes of the exact same pitch with < 70 ms silence may merge into one longer note; use the Editor tab to shorten and add split notes.',
  ];

  const voicedRatio = totalFrames > 0 ? voicedFrames / totalFrames : 0;
  if (sourceNotes.length === 0) {
    warnings.unshift(
      'No stable single-line melody notes (>= 80 ms, confidence >= 0.80, 160–1400 Hz) were detected in this recording.',
    );
  } else if (voicedRatio < 0.12) {
    warnings.push(
      'Only a small fraction of frames had a confident fundamental pitch; verify detected notes carefully.',
    );
  }

  return {
    sourceNotes: sortSourceNotes(sourceNotes),
    warnings,
    totalFrames,
    voicedFrames,
    decodedDurationSec,
  };
}
