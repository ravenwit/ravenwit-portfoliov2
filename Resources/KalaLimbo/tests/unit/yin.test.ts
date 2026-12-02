import { describe, expect, it } from 'vitest';
import {
  analyzeMonoAudioSamples,
  detectPitchYinFrame,
} from '../../src/analysis/yin';

function generateSineTone(
  frequencyHz: number,
  durationSec: number,
  sampleRate: number,
  amplitude = 0.8,
): Float32Array {
  const numSamples = Math.round(durationSec * sampleRate);
  const out = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate);
  }
  return out;
}

function concatBuffers(parts: readonly Float32Array[]): Float32Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

describe('YIN monophonic pitch detector & audio segmentation (Section 10 & 18.1.4)', () => {
  it('detects A4 (440 Hz -> MIDI 69) and C4 (~261.63 Hz -> MIDI 60) accurately', () => {
    const sr = 44100;
    const a4 = generateSineTone(440, 0.12, sr);
    const estA4 = detectPitchYinFrame(a4, sr);
    expect(estA4).not.toBeNull();
    expect(estA4?.midi).toBe(69);
    expect(estA4!.frequencyHz).toBeCloseTo(440, 0);
    expect(estA4!.confidence).toBeGreaterThanOrEqual(0.8);

    const c4 = generateSineTone(261.63, 0.12, sr);
    const estC4 = detectPitchYinFrame(c4, sr);
    expect(estC4).not.toBeNull();
    expect(estC4?.midi).toBe(60);
    expect(estC4!.frequencyHz).toBeCloseTo(261.63, 0);
  });

  it('produces zero notes on silent input and rejects out-of-range or invalid frequencies', () => {
    const silent = new Float32Array(22050);
    const silentRes = analyzeMonoAudioSamples(silent, 22050);
    expect(silentRes.sourceNotes).toHaveLength(0);

    // Below 200 Hz (e.g. 90 Hz bass tone)
    const tooLow = generateSineTone(90, 0.2, 22050);
    expect(detectPitchYinFrame(tooLow, 22050)).toBeNull();

    // Above 1400 Hz (e.g. 2400 Hz)
    const tooHigh = generateSineTone(2400, 0.2, 22050);
    expect(detectPitchYinFrame(tooHigh, 22050)).toBeNull();

    // Invalid sample rates
    expect(detectPitchYinFrame(tooLow, 0)).toBeNull();
    expect(detectPitchYinFrame(tooLow, Number.NaN)).toBeNull();
  });

  it('extracts synthetic melody notes accurately across actual sample rates (22050, 44100, 48000 Hz)', () => {
    for (const sampleRate of [22050, 44100, 48000]) {
      const silenceGap = new Float32Array(Math.round(0.12 * sampleRate)); // > 70 ms gap
      const sequence = concatBuffers([
        generateSineTone(261.63, 0.35, sampleRate), // C4 (60)
        silenceGap,
        generateSineTone(329.63, 0.35, sampleRate), // E4 (64)
        silenceGap,
        generateSineTone(392.0, 0.35, sampleRate), // G4 (67)
        silenceGap,
        generateSineTone(523.25, 0.35, sampleRate), // C5 (72)
      ]);

      const analyzed = analyzeMonoAudioSamples(sequence, sampleRate);
      expect(analyzed.sourceNotes.map((n) => n.midi)).toEqual([60, 64, 67, 72]);
      for (const note of analyzed.sourceNotes) {
        expect(note.confidence).not.toBeNull();
        expect(note.confidence!).toBeGreaterThanOrEqual(0.8);
        expect(note.sourceDurationSec).toBeGreaterThanOrEqual(0.08);
      }
    }
  });

  it('merges same-MIDI gaps <= 70 ms and discards blips shorter than 80 ms', () => {
    const sr = 22050;
    const tinyGap = new Float32Array(Math.round(0.03 * sr)); // 30 ms gap -> should merge
    const shortBlip = generateSineTone(440, 0.04, sr); // 40 ms (< 80 ms) -> should discard
    const longSilence = new Float32Array(Math.round(0.15 * sr));

    const audio = concatBuffers([
      generateSineTone(392.0, 0.25, sr),
      tinyGap,
      generateSineTone(392.0, 0.25, sr),
      longSilence,
      shortBlip,
      longSilence,
    ]);

    const res = analyzeMonoAudioSamples(audio, sr);
    expect(res.sourceNotes).toHaveLength(1);
    expect(res.sourceNotes[0]?.midi).toBe(67);
    expect(res.sourceNotes[0]!.sourceDurationSec).toBeGreaterThan(0.4);
  });

  it('detects 21-key low bass tines F3 (~174.61 Hz -> MIDI 53) and G3 (~196.00 Hz -> MIDI 55) across sample rates', () => {
    for (const sampleRate of [22050, 44100, 48000]) {
      const gap = new Float32Array(Math.round(0.12 * sampleRate));
      const bassPhrase = concatBuffers([
        generateSineTone(174.614, 0.35, sampleRate), // F3 (53)
        gap,
        generateSineTone(195.998, 0.35, sampleRate), // G3 (55)
        gap,
        generateSineTone(220.0, 0.35, sampleRate), // A3 (57)
        gap,
        generateSineTone(246.942, 0.35, sampleRate), // B3 (59)
      ]);

      const analyzed = analyzeMonoAudioSamples(bassPhrase, sampleRate);
      expect(analyzed.sourceNotes.map((n) => n.midi)).toEqual([53, 55, 57, 59]);
    }
  });
});
