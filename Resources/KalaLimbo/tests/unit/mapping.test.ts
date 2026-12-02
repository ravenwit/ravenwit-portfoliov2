import { describe, expect, it } from 'vitest';
import { createDemoProject } from '../../src/domain/demo';
import {
  DEFAULT_MAPPING_OPTIONS,
  mapPitchToTine,
  mapSourceNotesToTabs,
  reconvertProjectTabs,
  summarizeTabMappings,
} from '../../src/domain/mapping';
import { SourceNote } from '../../src/domain/types';

describe('Deterministic pitch mapping (Section 8.1 & 18.1.2)', () => {
  it('maps exact 60 -> C4, octave 48 -> C4, and default 61 -> unplayable', () => {
    const exact60 = mapPitchToTine(60, DEFAULT_MAPPING_OPTIONS);
    expect(exact60).toEqual({
      requestedMidi: 60,
      playableMidi: 60,
      tineId: 'C4',
      mappingStatus: 'exact',
    });

    const octave48 = mapPitchToTine(48, DEFAULT_MAPPING_OPTIONS);
    expect(octave48).toEqual({
      requestedMidi: 48,
      playableMidi: 60,
      tineId: 'C4',
      mappingStatus: 'octave',
    });

    const unplayable61 = mapPitchToTine(61, DEFAULT_MAPPING_OPTIONS);
    expect(unplayable61).toEqual({
      requestedMidi: 61,
      playableMidi: null,
      tineId: null,
      mappingStatus: 'unplayable',
    });
  });

  it('approximates within <= 2 semitones when enabled and breaks equidistant ties by lower MIDI', () => {
    const approxOpts = {
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: true,
    };

    // 61 (C#4) is 1 semitone from C4 (60) and 1 semitone from D4 (62) -> lower tie C4 (60)
    const m61 = mapPitchToTine(61, approxOpts);
    expect(m61).toEqual({
      requestedMidi: 61,
      playableMidi: 60,
      tineId: 'C4',
      mappingStatus: 'approximate',
    });

    // Spec example: 73 (C#5) -> unplayable even with folding unless nearest enabled -> lower tie C5 (72)
    expect(mapPitchToTine(73, DEFAULT_MAPPING_OPTIONS).mappingStatus).toBe('unplayable');
    const m73 = mapPitchToTine(73, approxOpts);
    expect(m73).toEqual({
      requestedMidi: 73,
      playableMidi: 72,
      tineId: 'C5',
      mappingStatus: 'approximate',
    });

    // 58 (A#3) is 2 semitones below C4 (60) -> approximate C4 on 17-key
    const m58 = mapPitchToTine(58, {
      transposeSemitones: 0,
      octaveFold: false,
      nearestApproximation: true,
    });
    expect(m58).toEqual({
      requestedMidi: 58,
      playableMidi: 60,
      tineId: 'C4',
      mappingStatus: 'approximate',
    });
  });

  it('never chains octave folding and nearest approximation into an undocumented two-step pitch alteration', () => {
    // 49 (C#3): octave folding finds no C# tine; nearest checks distance from 49 directly (|60 - 49| = 11 > 2) -> unplayable
    const m49 = mapPitchToTine(49, {
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: true,
    });
    expect(m49.mappingStatus).toBe('unplayable');
    expect(m49.playableMidi).toBeNull();
  });

  it('marks out-of-range requested pitches (< 0 or > 127 or > 2 semitones without folding) as unplayable', () => {
    expect(
      mapPitchToTine(4, {
        transposeSemitones: -10,
        octaveFold: true,
        nearestApproximation: true,
      }),
    ).toEqual({
      requestedMidi: -6,
      playableMidi: null,
      tineId: null,
      mappingStatus: 'unplayable',
    });

    expect(
      mapPitchToTine(122, {
        transposeSemitones: 10,
        octaveFold: true,
        nearestApproximation: true,
      }),
    ).toEqual({
      requestedMidi: 132,
      playableMidi: null,
      tineId: null,
      mappingStatus: 'unplayable',
    });

    expect(
      mapPitchToTine(48, {
        transposeSemitones: 0,
        octaveFold: false,
        nearestApproximation: true,
      }).mappingStatus,
    ).toBe('unplayable');
  });

  it('produces accurate mapping summary counts without discarding unplayable notes', () => {
    const src: SourceNote[] = [
      { id: 's1', sourceStartSec: 0, sourceDurationSec: 0.4, midi: 60, velocity: 0.8, confidence: null },
      { id: 's2', sourceStartSec: 0.5, sourceDurationSec: 0.4, midi: 48, velocity: 0.8, confidence: null },
      { id: 's3', sourceStartSec: 1.0, sourceDurationSec: 0.4, midi: 61, velocity: 0.8, confidence: null },
      { id: 's4', sourceStartSec: 1.5, sourceDurationSec: 0.4, midi: 49, velocity: 0.8, confidence: null },
    ];

    const tabs = mapSourceNotesToTabs(src, {
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: true,
    });
    expect(tabs).toHaveLength(4);

    const summary = summarizeTabMappings(tabs);
    expect(summary).toEqual({
      total: 4,
      exact: 1,
      octave: 1,
      approximate: 1,
      unplayable: 1,
      edited: 0,
      manual: 0,
    });
  });

  it('maps F3, G3, A3, B3 as exact on 21-c-major, folds F2 -> F3, and reconverts cleanly between 21-key and 17-key', () => {
    const opts21 = {
      ...DEFAULT_MAPPING_OPTIONS,
      kalimbaLayout: '21-c-major' as const,
    };

    expect(mapPitchToTine(53, opts21)).toEqual({
      requestedMidi: 53,
      playableMidi: 53,
      tineId: 'F3',
      mappingStatus: 'exact',
    });
    expect(mapPitchToTine(55, opts21)).toEqual({
      requestedMidi: 55,
      playableMidi: 55,
      tineId: 'G3',
      mappingStatus: 'exact',
    });
    expect(mapPitchToTine(57, opts21)).toEqual({
      requestedMidi: 57,
      playableMidi: 57,
      tineId: 'A3',
      mappingStatus: 'exact',
    });
    expect(mapPitchToTine(59, opts21)).toEqual({
      requestedMidi: 59,
      playableMidi: 59,
      tineId: 'B3',
      mappingStatus: 'exact',
    });

    // F2 (41) folds to F3 (53) on 21-key, whereas F3 (53) folds to F4 (65) on 17-key
    expect(mapPitchToTine(41, opts21)).toMatchObject({
      playableMidi: 53,
      tineId: 'F3',
      mappingStatus: 'octave',
    });
    expect(mapPitchToTine(53, DEFAULT_MAPPING_OPTIONS)).toMatchObject({
      playableMidi: 65,
      tineId: 'F4',
      mappingStatus: 'octave',
    });

    // Nearest tie-break on 21-key: F#3 (54) -> F3 (53), A#3 (58) -> A3 (57)
    expect(
      mapPitchToTine(54, { ...opts21, nearestApproximation: true }),
    ).toMatchObject({
      playableMidi: 53,
      tineId: 'F3',
      mappingStatus: 'approximate',
    });
    expect(
      mapPitchToTine(58, { ...opts21, nearestApproximation: true }),
    ).toMatchObject({
      playableMidi: 57,
      tineId: 'A3',
      mappingStatus: 'approximate',
    });

    // Switching 21-key demo project to 17-key folds F3..B3 to F4..B4; switching back restores exact F3..B3
    const demo21 = createDemoProject('2026-01-01T00:00:00.000Z', '21-c-major');
    expect(demo21.tabNotes[0]).toMatchObject({ tineId: 'F3', mappingStatus: 'exact' });

    const as17 = reconvertProjectTabs(demo21, {
      kalimbaLayout: '17-c-major',
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: false,
    });
    expect(as17.settings.kalimbaLayout).toBe('17-c-major');
    expect(as17.tabNotes[0]).toMatchObject({ tineId: 'F4', mappingStatus: 'octave' });

    const backTo21 = reconvertProjectTabs(as17, {
      kalimbaLayout: '21-c-major',
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: false,
    });
    expect(backTo21.settings.kalimbaLayout).toBe('21-c-major');
    expect(backTo21.tabNotes[0]).toMatchObject({ tineId: 'F3', mappingStatus: 'exact' });
  });
});
