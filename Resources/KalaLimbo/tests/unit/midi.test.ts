import { describe, expect, it } from 'vitest';
import { DEFAULT_MAPPING_OPTIONS } from '../../src/domain/mapping';
import {
  createProjectFromMidiSelection,
  parseMidiArrayBuffer,
} from '../../src/midi/midiImport';
import {
  buildAllEmptyTracksMidi,
  buildMultitrackTempoChangeMidi,
} from '../fixtures/midiFixtures';

describe('MIDI import, tempo map & track selection (Section 9 & 18.1.5)', () => {
  it('converts 480 PPQ with 120 BPM -> 60 BPM tempo change accurately (tick 480 = 0.5s, tick 960 = 1.5s)', () => {
    const buffer = buildMultitrackTempoChangeMidi();
    const parsed = parseMidiArrayBuffer(buffer, 'tempo-fixture.mid');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { summary } = parsed.value;
    expect(summary.ppq).toBe(480);
    expect(summary.tracks).toHaveLength(3);

    // Track 0 is empty and disabled; Track 1 is drums; default should select Track 2 (KalimbaLead)
    expect(summary.tracks[0]?.selectable).toBe(false);
    expect(summary.tracks[1]?.isDrum).toBe(true);
    expect(summary.defaultTrackIndex).toBe(2);

    // Selecting empty Track 0 is rejected
    expect(parsed.value.extractTrackNotes(0).ok).toBe(false);

    // Extract Track 2
    const extracted = parsed.value.extractTrackNotes(2);
    expect(extracted.ok).toBe(true);
    if (!extracted.ok) return;

    const { sourceNotes, track } = extracted.value;
    expect(track.hasOverlappingNotes).toBe(true);
    expect(track.chordEventCount).toBeGreaterThanOrEqual(1);
    expect(sourceNotes).toHaveLength(5);

    // Check tick 0 -> 0.0 s
    expect(sourceNotes[0]?.startTick).toBe(0);
    expect(sourceNotes[0]?.sourceStartSec).toBeCloseTo(0.0, 4);

    // Check chord at tick 480 -> 0.5 s (C4=60 and E4=64 preserved separately)
    const tick480Notes = sourceNotes.filter((n) => n.startTick === 480);
    expect(tick480Notes).toHaveLength(2);
    expect(tick480Notes.map((n) => n.midi)).toEqual([60, 64]);
    expect(tick480Notes[0]?.sourceStartSec).toBeCloseTo(0.5, 4);
    expect(tick480Notes[1]?.sourceStartSec).toBeCloseTo(0.5, 4);

    // Check tick 960 -> 1.5 s (after 60 BPM tempo change at tick 480)
    const tick960Note = sourceNotes.find((n) => n.startTick === 960);
    expect(tick960Note).toBeDefined();
    expect(tick960Note?.sourceStartSec).toBeCloseTo(1.5, 4);
    expect(tick960Note?.midi).toBe(61);

    // Create project and verify chord + octave + unplayable preservation
    const project = createProjectFromMidiSelection({
      id: 'test-midi-proj',
      title: 'Tempo Test',
      fileName: 'tempo-fixture.mid',
      durationSec: extracted.value.durationSec,
      sourceNotes,
      mappingOptions: DEFAULT_MAPPING_OPTIONS,
    });
    expect(project.tabNotes).toHaveLength(5);
    expect(project.tabNotes.find((n) => n.originalMidi === 61)?.mappingStatus).toBe('unplayable');
    expect(project.tabNotes.find((n) => n.originalMidi === 48)?.mappingStatus).toBe('octave');
  });

  it('rejects empty buffers, non-MIDI files, and MIDI files with zero playable notes across all tracks', () => {
    expect(parseMidiArrayBuffer(new ArrayBuffer(0), 'empty.mid').ok).toBe(false);

    const garbage = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]).buffer;
    const badRes = parseMidiArrayBuffer(garbage, 'corrupt.mid');
    expect(badRes.ok).toBe(false);

    const emptyMidi = buildAllEmptyTracksMidi();
    const emptyRes = parseMidiArrayBuffer(emptyMidi, 'no-notes.mid');
    expect(emptyRes.ok).toBe(false);
  });
});
