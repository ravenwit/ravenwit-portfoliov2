import { describe, expect, it } from 'vitest';
import { createDemoProject } from '../../src/domain/demo';
import {
  hasTabEditsOrManualNotes,
  reconvertProjectTabs,
} from '../../src/domain/mapping';
import {
  addManualTabNote,
  createEditorHistory,
  deleteTabNoteById,
  editTabNoteById,
  getChordNoteIds,
  groupTabNotesIntoChords,
  isNoteScoreable,
  pushEditorHistory,
  redoEditorHistory,
  sortTabNotes,
  undoEditorHistory,
} from '../../src/domain/notes';
import { TabNote } from '../../src/domain/types';

function makeTab(overrides: Partial<TabNote> & { id: string }): TabNote {
  return {
    id: overrides.id,
    sourceNoteId: overrides.sourceNoteId ?? `src-${overrides.id}`,
    startSec: overrides.startSec ?? 0,
    durationSec: overrides.durationSec ?? 0.4,
    originalMidi: overrides.originalMidi ?? 60,
    requestedMidi: overrides.requestedMidi ?? 60,
    playableMidi: overrides.playableMidi !== undefined ? overrides.playableMidi : 60,
    tineId: overrides.tineId !== undefined ? overrides.tineId : 'C4',
    mappingStatus: overrides.mappingStatus ?? 'exact',
    confidence: overrides.confidence ?? null,
    velocity: overrides.velocity ?? 0.8,
    edited: overrides.edited ?? false,
  };
}

describe('Notes, chords, editing, 20-step undo/redo & reconversion (Section 8 & 18.1.3)', () => {
  it('sorts deterministically by startSec, then MIDI, then stable ID', () => {
    const unsorted: TabNote[] = [
      makeTab({ id: 'b', startSec: 1.0, playableMidi: 64, tineId: 'E4' }),
      makeTab({ id: 'a', startSec: 1.0, playableMidi: 64, tineId: 'E4' }),
      makeTab({ id: 'c', startSec: 1.0, playableMidi: 60, tineId: 'C4' }),
      makeTab({ id: 'd', startSec: 0.2, playableMidi: 72, tineId: 'C5' }),
    ];

    const sorted = sortTabNotes(unsorted);
    expect(sorted.map((n) => n.id)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('groups simultaneous events within 30 ms into chords and excludes chords and unplayable notes from scoring', () => {
    const notes: TabNote[] = [
      makeTab({ id: 'c1', startSec: 1.0, playableMidi: 60, tineId: 'C4' }),
      makeTab({ id: 'c2', startSec: 1.028, playableMidi: 64, tineId: 'E4' }), // within 30 ms
      makeTab({ id: 'solo', startSec: 1.065, playableMidi: 67, tineId: 'G4' }), // > 30 ms from 1.0
      makeTab({
        id: 'unp',
        startSec: 2.0,
        originalMidi: 61,
        requestedMidi: 61,
        playableMidi: null,
        tineId: null,
        mappingStatus: 'unplayable',
      }),
    ];

    const groups = groupTabNotesIntoChords(notes);
    expect(groups).toHaveLength(3);
    expect(groups[0]?.isChord).toBe(true);
    expect(groups[0]?.notes.map((n) => n.id)).toEqual(['c1', 'c2']);
    expect(groups[1]?.isChord).toBe(false);
    expect(groups[2]?.isChord).toBe(false);

    const chordIds = getChordNoteIds(notes);
    expect(isNoteScoreable(notes[0]!, chordIds)).toBe(false);
    expect(isNoteScoreable(notes[1]!, chordIds)).toBe(false);
    expect(isNoteScoreable(notes[2]!, chordIds)).toBe(true);
    expect(isNoteScoreable(notes[3]!, chordIds)).toBe(false);
  });

  it('validates add, edit, and delete operations and enforces bounds', () => {
    const initial = [makeTab({ id: 'n1', startSec: 0.5, durationSec: 0.4, playableMidi: 62, tineId: 'D4', mappingStatus: 'octave' })];

    // Reject negative start
    expect(
      editTabNoteById(initial, 'n1', { startSec: -0.1, durationSec: 0.4, playableMidi: 60 }).ok,
    ).toBe(false);

    // Reject duration < 0.05 s
    expect(
      editTabNoteById(initial, 'n1', { startSec: 0.5, durationSec: 0.02, playableMidi: 60 }).ok,
    ).toBe(false);

    // Reject non-kalimba MIDI pitch
    expect(
      editTabNoteById(initial, 'n1', { startSec: 0.5, durationSec: 0.4, playableMidi: 61 }).ok,
    ).toBe(false);

    // Reject end > 600 s (10 minutes)
    expect(
      addManualTabNote(initial, {
        id: 'late',
        startSec: 599.8,
        durationSec: 0.5,
        playableMidi: 60,
      }).ok,
    ).toBe(false);

    // Valid pitch edit marks mappingStatus = exact and edited = true
    const edited = editTabNoteById(initial, 'n1', {
      startSec: 0.75,
      durationSec: 0.5,
      playableMidi: 67,
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value[0]?.tineId).toBe('G4');
    expect(edited.value[0]?.mappingStatus).toBe('exact');
    expect(edited.value[0]?.edited).toBe(true);

    // Add manual note (sourceNoteId: null)
    const added = addManualTabNote(edited.value, {
      id: 'm1',
      startSec: 0.1,
      durationSec: 0.25,
      playableMidi: 60,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.value).toHaveLength(2);
    expect(added.value[0]?.id).toBe('m1');
    expect(added.value[0]?.sourceNoteId).toBeNull();

    // Delete by ID
    const deleted = deleteTabNoteById(added.value, 'n1');
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      expect(deleted.value.map((n) => n.id)).toEqual(['m1']);
    }
  });

  it('supports at least 20 consecutive undo and redo operations', () => {
    let history = createEditorHistory<TabNote[]>([]);

    for (let i = 1; i <= 25; i++) {
      const res = addManualTabNote(history.present, {
        id: `op-${i}`,
        startSec: i * 0.2,
        durationSec: 0.15,
        playableMidi: 60,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        history = pushEditorHistory(history, res.value);
      }
    }

    expect(history.present).toHaveLength(25);
    expect(history.past.length).toBeGreaterThanOrEqual(20);

    // Undo 20 operations
    for (let u = 0; u < 20; u++) {
      history = undoEditorHistory(history);
    }
    expect(history.present).toHaveLength(5);

    // Redo all 20 operations
    for (let r = 0; r < 20; r++) {
      history = redoEditorHistory(history);
    }
    expect(history.present).toHaveLength(25);
  });

  it('enforces Section 8.4 reconversion rules without modifying sourceNotes', () => {
    const demo = createDemoProject();
    const originalSourceSnapshot = JSON.stringify(demo.sourceNotes);

    expect(hasTabEditsOrManualNotes(demo.tabNotes)).toBe(false);

    // Edit one tab note and add one manual note
    const firstId = demo.tabNotes[0]!.id;
    const step1 = editTabNoteById(demo.tabNotes, firstId, {
      startSec: 0.05,
      durationSec: 0.4,
      playableMidi: 72,
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;

    const step2 = addManualTabNote(step1.value, {
      id: 'manual-extra',
      startSec: 3.9,
      durationSec: 0.2,
      playableMidi: 88,
    });
    expect(step2.ok).toBe(true);
    if (!step2.ok) return;

    const editedProject = { ...demo, tabNotes: step2.value };
    expect(hasTabEditsOrManualNotes(editedProject.tabNotes)).toBe(true);
    expect(JSON.stringify(editedProject.sourceNotes)).toBe(originalSourceSnapshot);

    // Confirming reconversion regenerates from unchanged sourceNotes and discards manual/edited tabs
    const reconverted = reconvertProjectTabs(editedProject, {
      transposeSemitones: 2,
      octaveFold: true,
      nearestApproximation: false,
    });

    expect(JSON.stringify(reconverted.sourceNotes)).toBe(originalSourceSnapshot);
    expect(reconverted.tabNotes).toHaveLength(demo.sourceNotes.length);
    expect(hasTabEditsOrManualNotes(reconverted.tabNotes)).toBe(false);
    // First demo source note was C4 (60); +2 semitones -> D4 (62)
    expect(reconverted.tabNotes[0]?.playableMidi).toBe(62);
  });

  it('allows F3..B3 manual and edited notes on 21-c-major while rejecting them on 17-c-major', () => {
    expect(
      addManualTabNote(
        [],
        { id: 'low-f3', startSec: 0, durationSec: 0.4, playableMidi: 53 },
        '17-c-major',
      ).ok,
    ).toBe(false);

    const added21 = addManualTabNote(
      [],
      { id: 'low-f3', startSec: 0, durationSec: 0.4, playableMidi: 53 },
      '21-c-major',
    );
    expect(added21.ok).toBe(true);
    if (!added21.ok) return;
    expect(added21.value[0]).toMatchObject({
      tineId: 'F3',
      playableMidi: 53,
      mappingStatus: 'exact',
    });

    const edited21 = editTabNoteById(
      added21.value,
      'low-f3',
      { startSec: 0.25, durationSec: 0.5, playableMidi: 59 },
      '21-c-major',
    );
    expect(edited21.ok).toBe(true);
    if (edited21.ok) {
      expect(edited21.value[0]).toMatchObject({
        tineId: 'B3',
        playableMidi: 59,
        mappingStatus: 'exact',
      });
    }
  });
});
