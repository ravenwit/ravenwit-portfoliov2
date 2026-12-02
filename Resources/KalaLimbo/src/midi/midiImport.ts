import { Midi } from '@tonejs/midi';
import { mapSourceNotesToTabs } from '../domain/mapping';
import { MAX_PROJECT_DURATION_SEC, sortSourceNotes, ValidationResult } from '../domain/notes';
import { isKalimbaLayoutId, midiToNoteName } from '../domain/tuning';
import { KalimbaLayoutId, MappingOptions, Project, SourceNote } from '../domain/types';
import { MAX_PROJECT_EVENTS } from '../domain/validation';

export const MAX_MIDI_FILE_BYTES = 20 * 1024 * 1024; // 20 MiB guard

export type MidiTrackSummary = {
  index: number;
  name: string;
  channel: number | null; // 1..16 display channel if present
  isDrum: boolean;
  noteCount: number;
  minMidi: number | null;
  maxMidi: number | null;
  pitchRangeLabel: string;
  durationSec: number;
  hasOverlappingNotes: boolean;
  chordEventCount: number;
  selectable: boolean;
  disabledReason: string | null;
};

export type ParsedMidiSummary = {
  fileName: string;
  fileSizeBytes: number;
  durationSec: number;
  ppq: number;
  tempoCount: number;
  tracks: MidiTrackSummary[];
  defaultTrackIndex: number | null;
};

export type ParsedMidiFile = {
  summary: ParsedMidiSummary;
  extractTrackNotes: (trackIndex: number) => ValidationResult<{
    track: MidiTrackSummary;
    sourceNotes: SourceNote[];
    durationSec: number;
  }>;
};

function hasValidMidiHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 14) return false;
  // ASCII 'MThd'
  return (
    bytes[0] === 0x4d &&
    bytes[1] === 0x54 &&
    bytes[2] === 0x68 &&
    bytes[3] === 0x64
  );
}

export function parseMidiArrayBuffer(
  arrayBuffer: ArrayBuffer,
  fileName: string,
): ValidationResult<ParsedMidiFile> {
  if (arrayBuffer.byteLength === 0) {
    return {
      ok: false,
      error: 'The selected MIDI file is empty (0 bytes). Choose a non-empty .mid or .midi file.',
    };
  }
  if (arrayBuffer.byteLength > MAX_MIDI_FILE_BYTES) {
    return {
      ok: false,
      error: 'The selected MIDI file exceeds the 20 MiB size limit. Choose a smaller MIDI file.',
    };
  }

  const bytes = new Uint8Array(arrayBuffer);
  if (!hasValidMidiHeader(bytes)) {
    return {
      ok: false,
      error:
        'Invalid MIDI file: missing standard MThd header. Verify that the file is a valid Standard MIDI (.mid/.midi) file.',
    };
  }

  let midi: Midi;
  try {
    midi = new Midi(arrayBuffer);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown parser error';
    return {
      ok: false,
      error: `Could not parse MIDI file (${detail}). Try exporting a Standard MIDI File (Format 0 or 1).`,
    };
  }

  const normalizedPerTrack: SourceNote[][] = [];
  const trackSummaries: MidiTrackSummary[] = midi.tracks.map((track, index) => {
    const rawName = track.name?.trim();
    const displayName = rawName && rawName.length > 0 ? rawName : `Track ${index + 1}`;
    const channel =
      typeof track.channel === 'number' && track.channel >= 0 && track.channel <= 15
        ? track.channel + 1
        : null;
    const isDrum = Boolean(track.instrument?.percussion) || track.channel === 9;

    const validNotes: SourceNote[] = [];
    let minMidi: number | null = null;
    let maxMidi: number | null = null;
    let trackEndSec = 0;

    for (let nIdx = 0; nIdx < track.notes.length; nIdx++) {
      const n = track.notes[nIdx]!;
      if (
        !Number.isFinite(n.time) ||
        n.time < 0 ||
        !Number.isFinite(n.duration) ||
        n.duration <= 0 ||
        !Number.isInteger(n.midi) ||
        n.midi < 0 ||
        n.midi > 127
      ) {
        continue;
      }

      const velocity = Number.isFinite(n.velocity)
        ? Math.max(0.05, Math.min(1, n.velocity))
        : 0.8;

      const srcNote: SourceNote = {
        id: `midi-t${index}-n${nIdx + 1}`,
        sourceStartSec: n.time,
        sourceDurationSec: n.duration,
        midi: n.midi,
        velocity,
        confidence: null,
      };

      if (typeof n.ticks === 'number' && Number.isInteger(n.ticks) && n.ticks >= 0) {
        srcNote.startTick = n.ticks;
      }
      if (
        typeof n.durationTicks === 'number' &&
        Number.isInteger(n.durationTicks) &&
        n.durationTicks > 0
      ) {
        srcNote.durationTicks = n.durationTicks;
      }

      validNotes.push(srcNote);
      if (minMidi === null || n.midi < minMidi) minMidi = n.midi;
      if (maxMidi === null || n.midi > maxMidi) maxMidi = n.midi;
      const endSec = n.time + n.duration;
      if (endSec > trackEndSec) trackEndSec = endSec;
    }

    const sorted = sortSourceNotes(validNotes);
    normalizedPerTrack.push(sorted);

    let hasOverlappingNotes = false;
    let chordEventCount = 0;
    let maxActiveEnd = -1;
    let prevStart = -1;
    for (const note of sorted) {
      if (prevStart >= 0 && note.sourceStartSec - prevStart <= 0.03 + 1e-9) {
        chordEventCount += 1;
      }
      if (note.sourceStartSec < maxActiveEnd - 1e-3) {
        hasOverlappingNotes = true;
      }
      const end = note.sourceStartSec + note.sourceDurationSec;
      if (end > maxActiveEnd) maxActiveEnd = end;
      prevStart = note.sourceStartSec;
    }

    let selectable = true;
    let disabledReason: string | null = null;
    if (sorted.length === 0) {
      selectable = false;
      disabledReason = 'Empty track (0 valid notes)';
    } else if (sorted.length > MAX_PROJECT_EVENTS) {
      selectable = false;
      disabledReason = `Exceeds ${MAX_PROJECT_EVENTS.toLocaleString()} note limit (${sorted.length.toLocaleString()} notes)`;
    } else if (trackEndSec > MAX_PROJECT_DURATION_SEC) {
      selectable = false;
      disabledReason = `Exceeds 10-minute track limit (${trackEndSec.toFixed(1)} s)`;
    }

    const pitchRangeLabel =
      minMidi !== null && maxMidi !== null
        ? `${midiToNoteName(minMidi)} (${minMidi}) – ${midiToNoteName(maxMidi)} (${maxMidi})`
        : '—';

    return {
      index,
      name: displayName,
      channel,
      isDrum,
      noteCount: sorted.length,
      minMidi,
      maxMidi,
      pitchRangeLabel,
      durationSec: trackEndSec,
      hasOverlappingNotes,
      chordEventCount,
      selectable,
      disabledReason,
    };
  });

  const nonEmptyTracks = trackSummaries.filter((t) => t.noteCount > 0);
  if (nonEmptyTracks.length === 0) {
    return {
      ok: false,
      error:
        'This MIDI file contains no playable note events in any track. Choose a MIDI file with at least one melody or instrument track.',
    };
  }

  const firstSelectableNonDrum = trackSummaries.find((t) => t.selectable && !t.isDrum);
  const firstSelectableAny = trackSummaries.find((t) => t.selectable);
  const defaultTrackIndex =
    firstSelectableNonDrum?.index ?? firstSelectableAny?.index ?? null;

  const overallDuration = Math.max(
    Number.isFinite(midi.duration) ? midi.duration : 0,
    ...trackSummaries.map((t) => t.durationSec),
  );

  const summary: ParsedMidiSummary = {
    fileName,
    fileSizeBytes: arrayBuffer.byteLength,
    durationSec: overallDuration,
    ppq: midi.header.ppq,
    tempoCount: midi.header.tempos.length,
    tracks: trackSummaries,
    defaultTrackIndex,
  };

  return {
    ok: true,
    value: {
      summary,
      extractTrackNotes(trackIndex: number) {
        const track = trackSummaries[trackIndex];
        const notes = normalizedPerTrack[trackIndex];
        if (!track || !notes) {
          return { ok: false, error: 'Selected MIDI track does not exist.' };
        }
        if (track.noteCount === 0) {
          return {
            ok: false,
            error: 'Empty MIDI tracks cannot be imported. Select a track with notes.',
          };
        }
        if (track.noteCount > MAX_PROJECT_EVENTS) {
          return {
            ok: false,
            error: `Selected track "${track.name}" has ${track.noteCount.toLocaleString()} notes, exceeding the ${MAX_PROJECT_EVENTS.toLocaleString()}-note limit. Trim or split the MIDI file first.`,
          };
        }
        if (track.durationSec > MAX_PROJECT_DURATION_SEC) {
          return {
            ok: false,
            error: `Selected track "${track.name}" lasts ${(track.durationSec / 60).toFixed(1)} minutes, exceeding the 10-minute maximum. Trim the MIDI file first.`,
          };
        }
        return {
          ok: true,
          value: {
            track,
            sourceNotes: notes,
            durationSec: Math.max(1.0, track.durationSec),
          },
        };
      },
    },
  };
}

export function createProjectFromMidiSelection(params: {
  id: string;
  title: string;
  fileName: string;
  durationSec: number;
  sourceNotes: SourceNote[];
  mappingOptions: MappingOptions;
  nowIso?: string;
}): Project {
  const now = params.nowIso ?? new Date().toISOString();
  const kalimbaLayout: KalimbaLayoutId = isKalimbaLayoutId(params.mappingOptions.kalimbaLayout)
    ? params.mappingOptions.kalimbaLayout
    : '17-c-major';
  const sortedSource = sortSourceNotes(params.sourceNotes);
  const tabNotes = mapSourceNotesToTabs(sortedSource, {
    ...params.mappingOptions,
    kalimbaLayout,
  });
  const durationSec = Math.max(1.0, params.durationSec);

  return {
    schemaVersion: 1,
    id: params.id,
    title: params.title.trim() || params.fileName.replace(/\.(mid|midi)$/i, '') || 'MIDI Lesson',
    createdAt: now,
    updatedAt: now,
    source: {
      kind: 'midi',
      fileName: params.fileName,
      durationSec,
      audioStored: false,
    },
    sourceNotes: sortedSource,
    tabNotes,
    settings: {
      kalimbaLayout,
      transposeSemitones: params.mappingOptions.transposeSemitones,
      octaveFold: params.mappingOptions.octaveFold,
      nearestApproximation: params.mappingOptions.nearestApproximation,
      playbackRate: 1,
      loopEnabled: false,
      loopStartSec: 0,
      loopEndSec: durationSec,
      backingVolume: 0.8,
      tabVolume: 0.85,
    },
  };
}
