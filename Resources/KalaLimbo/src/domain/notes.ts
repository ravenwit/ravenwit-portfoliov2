import { getKalimbaPreset, getTineByMidi } from './tuning';
import { ChordGroup, KalimbaLayoutId, PlaybackSpeed, SourceNote, TabNote } from './types';

export const CHORD_WINDOW_SEC = 0.03;
export const MIN_NOTE_DURATION_SEC = 0.05;
export const MAX_PROJECT_DURATION_SEC = 600; // 10 minutes
export const MIN_PROJECT_DURATION_SEC = 1.0;
export const MIN_LOOP_SPAN_SEC = 0.25;
export const MAX_EDITOR_HISTORY = 50; // >= 20 required by spec
export const ALLOWED_PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.5, 0.75, 1, 1.25];

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function sortSourceNotes(notes: readonly SourceNote[]): SourceNote[] {
  return [...notes].sort((a, b) => {
    if (a.sourceStartSec !== b.sourceStartSec) return a.sourceStartSec - b.sourceStartSec;
    if (a.midi !== b.midi) return a.midi - b.midi;
    return compareStrings(a.id, b.id);
  });
}

export function sortTabNotes(notes: readonly TabNote[]): TabNote[] {
  return [...notes].sort((a, b) => {
    if (a.startSec !== b.startSec) return a.startSec - b.startSec;
    const midiA = a.playableMidi ?? a.requestedMidi;
    const midiB = b.playableMidi ?? b.requestedMidi;
    if (midiA !== midiB) return midiA - midiB;
    if (a.originalMidi !== b.originalMidi) return a.originalMidi - b.originalMidi;
    return compareStrings(a.id, b.id);
  });
}

/**
 * Groups events whose startSec falls within 30 ms of the group's earliest event.
 * Groups with 2+ events are marked isChord: true.
 */
export function groupTabNotesIntoChords(notes: readonly TabNote[]): ChordGroup[] {
  const sorted = sortTabNotes(notes);
  const groups: ChordGroup[] = [];

  for (const note of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && note.startSec - lastGroup.startSec <= CHORD_WINDOW_SEC + 1e-9) {
      lastGroup.notes.push(note);
      lastGroup.endSec = Math.max(lastGroup.endSec, note.startSec + note.durationSec);
      lastGroup.isChord = lastGroup.notes.length >= 2;
      lastGroup.id = lastGroup.notes.map((n) => n.id).join('+');
    } else {
      groups.push({
        id: note.id,
        startSec: note.startSec,
        endSec: note.startSec + note.durationSec,
        notes: [note],
        isChord: false,
      });
    }
  }

  return groups;
}

/**
 * Returns the set of TabNote IDs belonging to any chord group (2+ simultaneous events within 30 ms).
 */
export function getChordNoteIds(notes: readonly TabNote[]): Set<string> {
  const chordIds = new Set<string>();
  const groups = groupTabNotesIntoChords(notes);
  for (const group of groups) {
    if (group.isChord) {
      for (const note of group.notes) {
        chordIds.add(note.id);
      }
    }
  }
  return chordIds;
}

export function isNoteScoreable(note: TabNote, chordNoteIds: ReadonlySet<string>): boolean {
  return (
    note.mappingStatus !== 'unplayable' &&
    note.playableMidi !== null &&
    note.tineId !== null &&
    !chordNoteIds.has(note.id)
  );
}

export function computeProjectDurationSec(
  sourceDurationSec: number,
  tabNotes: readonly TabNote[],
): number {
  let maxEnd = Number.isFinite(sourceDurationSec) ? sourceDurationSec : 0;
  for (const note of tabNotes) {
    const end = note.startSec + note.durationSec;
    if (Number.isFinite(end) && end > maxEnd) {
      maxEnd = end;
    }
  }
  return Math.max(MIN_PROJECT_DURATION_SEC, maxEnd);
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function validateLoopBounds(
  loopStartSec: number,
  loopEndSec: number,
  projectDurationSec: number,
): ValidationResult<{ loopStartSec: number; loopEndSec: number }> {
  if (!Number.isFinite(loopStartSec) || !Number.isFinite(loopEndSec)) {
    return { ok: false, error: 'Loop start and end must be valid numbers in seconds.' };
  }
  if (loopStartSec < 0) {
    return { ok: false, error: 'Loop start cannot be negative. Enter a value >= 0 s.' };
  }
  if (loopEndSec > projectDurationSec + 1e-6) {
    return {
      ok: false,
      error: `Loop end (${loopEndSec.toFixed(2)} s) cannot exceed project duration (${projectDurationSec.toFixed(2)} s).`,
    };
  }
  if (loopStartSec >= loopEndSec) {
    return { ok: false, error: 'Loop start must be strictly less than loop end.' };
  }
  if (loopEndSec - loopStartSec < MIN_LOOP_SPAN_SEC - 1e-9) {
    return {
      ok: false,
      error: `Loop span must be at least ${MIN_LOOP_SPAN_SEC.toFixed(2)} seconds.`,
    };
  }
  return {
    ok: true,
    value: {
      loopStartSec,
      loopEndSec: Math.min(loopEndSec, projectDurationSec),
    },
  };
}

export type NoteEditInput = {
  startSec: number;
  durationSec: number;
  playableMidi: number | null;
  maxDurationLimitSec?: number;
};

export function validateNoteEdit(
  input: NoteEditInput,
  requirePlayableTine: boolean,
  layoutId: KalimbaLayoutId = '17-c-major',
): ValidationResult<{ startSec: number; durationSec: number; playableMidi: number | null }> {
  const maxLimit = input.maxDurationLimitSec ?? MAX_PROJECT_DURATION_SEC;
  const preset = getKalimbaPreset(layoutId);

  if (!Number.isFinite(input.startSec)) {
    return { ok: false, error: 'Start time must be a finite number in seconds.' };
  }
  if (input.startSec < 0) {
    return { ok: false, error: 'Start time must be at least 0.00 seconds.' };
  }
  if (!Number.isFinite(input.durationSec)) {
    return { ok: false, error: 'Duration must be a finite number in seconds.' };
  }
  if (input.durationSec < MIN_NOTE_DURATION_SEC - 1e-9) {
    return {
      ok: false,
      error: `Duration must be at least ${MIN_NOTE_DURATION_SEC.toFixed(2)} seconds.`,
    };
  }
  if (input.startSec + input.durationSec > maxLimit + 1e-9) {
    return {
      ok: false,
      error: `Note end (${(input.startSec + input.durationSec).toFixed(2)} s) cannot exceed the project limit of ${maxLimit} seconds.`,
    };
  }

  if (input.playableMidi === null) {
    if (requirePlayableTine) {
      return {
        ok: false,
        error: `Select one of the ${preset.tineCount} kalimba tines for a manual note.`,
      };
    }
    return {
      ok: true,
      value: {
        startSec: Number(input.startSec.toFixed(4)),
        durationSec: Number(Math.max(MIN_NOTE_DURATION_SEC, input.durationSec).toFixed(4)),
        playableMidi: null,
      },
    };
  }

  const tine = getTineByMidi(input.playableMidi, layoutId);
  if (!tine) {
    return {
      ok: false,
      error: `MIDI ${input.playableMidi} is not one of the ${preset.tineCount} supported C-major kalimba tines.`,
    };
  }

  return {
    ok: true,
    value: {
      startSec: Number(input.startSec.toFixed(4)),
      durationSec: Number(Math.max(MIN_NOTE_DURATION_SEC, input.durationSec).toFixed(4)),
      playableMidi: tine.midi,
    },
  };
}

export function editTabNoteById(
  tabNotes: readonly TabNote[],
  noteId: string,
  edit: NoteEditInput,
  layoutId: KalimbaLayoutId = '17-c-major',
): ValidationResult<TabNote[]> {
  const existing = tabNotes.find((n) => n.id === noteId);
  if (!existing) {
    return { ok: false, error: 'Selected note was not found in the current project.' };
  }

  const requirePlayable = existing.sourceNoteId === null && edit.playableMidi === null;
  const validated = validateNoteEdit(edit, requirePlayable, layoutId);
  if (!validated.ok) return validated;

  const { startSec, durationSec, playableMidi } = validated.value;
  const pitchChanged = playableMidi !== existing.playableMidi;

  let updatedNote: TabNote;
  if (playableMidi !== null) {
    const tine = getTineByMidi(playableMidi, layoutId)!;
    updatedNote = {
      ...existing,
      startSec,
      durationSec,
      playableMidi: tine.midi,
      tineId: tine.id,
      requestedMidi: pitchChanged ? tine.midi : existing.requestedMidi,
      mappingStatus: pitchChanged ? 'exact' : existing.mappingStatus,
      edited: true,
    };
  } else {
    updatedNote = {
      ...existing,
      startSec,
      durationSec,
      playableMidi: null,
      tineId: null,
      mappingStatus: 'unplayable',
      edited: true,
    };
  }

  const next = tabNotes.map((n) => (n.id === noteId ? updatedNote : n));
  return { ok: true, value: sortTabNotes(next) };
}

export function addManualTabNote(
  tabNotes: readonly TabNote[],
  input: {
    id: string;
    startSec: number;
    durationSec: number;
    playableMidi: number;
    velocity?: number;
    maxDurationLimitSec?: number;
  },
  layoutId: KalimbaLayoutId = '17-c-major',
): ValidationResult<TabNote[]> {
  if (tabNotes.some((n) => n.id === input.id)) {
    return { ok: false, error: `A note with ID "${input.id}" already exists.` };
  }

  const validated = validateNoteEdit(
    {
      startSec: input.startSec,
      durationSec: input.durationSec,
      playableMidi: input.playableMidi,
      maxDurationLimitSec: input.maxDurationLimitSec,
    },
    true,
    layoutId,
  );
  if (!validated.ok) return validated;

  const tine = getTineByMidi(validated.value.playableMidi!, layoutId)!;
  const velocity =
    input.velocity !== undefined && Number.isFinite(input.velocity)
      ? Math.max(0.05, Math.min(1, input.velocity))
      : 0.8;

  const manualNote: TabNote = {
    id: input.id,
    sourceNoteId: null,
    startSec: validated.value.startSec,
    durationSec: validated.value.durationSec,
    originalMidi: tine.midi,
    requestedMidi: tine.midi,
    playableMidi: tine.midi,
    tineId: tine.id,
    mappingStatus: 'exact',
    confidence: null,
    velocity,
    edited: true,
  };

  return { ok: true, value: sortTabNotes([...tabNotes, manualNote]) };
}

export function deleteTabNoteById(
  tabNotes: readonly TabNote[],
  noteId: string,
): ValidationResult<TabNote[]> {
  const exists = tabNotes.some((n) => n.id === noteId);
  if (!exists) {
    return { ok: false, error: 'Cannot delete: note ID not found.' };
  }
  return { ok: true, value: tabNotes.filter((n) => n.id !== noteId) };
}

export type EditorHistoryState<T> = {
  past: T[];
  present: T;
  future: T[];
  maxOperations: number;
};

export function createEditorHistory<T>(
  initial: T,
  maxOperations: number = MAX_EDITOR_HISTORY,
): EditorHistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxOperations: Math.max(20, maxOperations),
  };
}

export function pushEditorHistory<T>(
  history: EditorHistoryState<T>,
  nextPresent: T,
): EditorHistoryState<T> {
  const nextPast = [...history.past, history.present];
  const trimmedPast =
    nextPast.length > history.maxOperations
      ? nextPast.slice(nextPast.length - history.maxOperations)
      : nextPast;

  return {
    ...history,
    past: trimmedPast,
    present: nextPresent,
    future: [],
  };
}

export function undoEditorHistory<T>(history: EditorHistoryState<T>): EditorHistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1]!;
  const nextPast = history.past.slice(0, -1);
  return {
    ...history,
    past: nextPast,
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoEditorHistory<T>(history: EditorHistoryState<T>): EditorHistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0]!;
  const nextFuture = history.future.slice(1);
  return {
    ...history,
    past: [...history.past, history.present].slice(-history.maxOperations),
    present: next,
    future: nextFuture,
  };
}
