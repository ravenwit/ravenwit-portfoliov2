import { getKalimbaPreset, getTineById, getTineByMidi, isKalimbaLayoutId } from './tuning';
import { MAX_TRANSPOSE_SEMITONES, MIN_TRANSPOSE_SEMITONES } from './mapping';
import {
  ALLOWED_PLAYBACK_SPEEDS,
  computeProjectDurationSec,
  MAX_PROJECT_DURATION_SEC,
  MIN_LOOP_SPAN_SEC,
  sortSourceNotes,
  sortTabNotes,
  ValidationResult,
} from './notes';
import {
  KalimbaLayoutId,
  MappingStatus,
  Project,
  ProjectSettings,
  SourceKind,
  SourceNote,
  TabNote,
} from './types';

export const MAX_JSON_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_PROJECT_EVENTS = 20_000;

const VALID_SOURCE_KINDS: ReadonlySet<string> = new Set(['demo', 'midi', 'audio']);
const VALID_MAPPING_STATUSES: ReadonlySet<string> = new Set([
  'exact',
  'octave',
  'approximate',
  'unplayable',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isNonEmptyString(val: unknown, maxLen = 512): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

function isFiniteInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function validateSourceNote(raw: unknown, index: number): ValidationResult<SourceNote> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `sourceNotes[${index}] must be an object.` };
  }
  if (!isNonEmptyString(raw.id, 128)) {
    return { ok: false, error: `sourceNotes[${index}].id must be a non-empty string.` };
  }
  if (!isFiniteInRange(raw.sourceStartSec, 0, MAX_PROJECT_DURATION_SEC)) {
    return {
      ok: false,
      error: `sourceNotes[${index}].sourceStartSec must be between 0 and ${MAX_PROJECT_DURATION_SEC}.`,
    };
  }
  if (!isFiniteInRange(raw.sourceDurationSec, 1e-4, MAX_PROJECT_DURATION_SEC)) {
    return {
      ok: false,
      error: `sourceNotes[${index}].sourceDurationSec must be positive and at most ${MAX_PROJECT_DURATION_SEC}.`,
    };
  }
  if (
    typeof raw.midi !== 'number' ||
    !Number.isInteger(raw.midi) ||
    raw.midi < 0 ||
    raw.midi > 127
  ) {
    return { ok: false, error: `sourceNotes[${index}].midi must be an integer 0..127.` };
  }
  if (!isFiniteInRange(raw.velocity, 0, 1)) {
    return { ok: false, error: `sourceNotes[${index}].velocity must be in 0..1.` };
  }
  if (raw.confidence !== null && !isFiniteInRange(raw.confidence, 0, 1)) {
    return { ok: false, error: `sourceNotes[${index}].confidence must be null or in 0..1.` };
  }

  const note: SourceNote = {
    id: raw.id,
    sourceStartSec: raw.sourceStartSec,
    sourceDurationSec: raw.sourceDurationSec,
    midi: raw.midi,
    velocity: raw.velocity,
    confidence: raw.confidence,
  };

  if (raw.startTick !== undefined) {
    if (typeof raw.startTick !== 'number' || !Number.isInteger(raw.startTick) || raw.startTick < 0) {
      return { ok: false, error: `sourceNotes[${index}].startTick must be a non-negative integer.` };
    }
    note.startTick = raw.startTick;
  }

  if (raw.durationTicks !== undefined) {
    if (
      typeof raw.durationTicks !== 'number' ||
      !Number.isInteger(raw.durationTicks) ||
      raw.durationTicks <= 0
    ) {
      return { ok: false, error: `sourceNotes[${index}].durationTicks must be a positive integer.` };
    }
    note.durationTicks = raw.durationTicks;
  }

  return { ok: true, value: note };
}

function validateTabNote(
  raw: unknown,
  index: number,
  kalimbaLayout: KalimbaLayoutId,
): ValidationResult<TabNote> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `tabNotes[${index}] must be an object.` };
  }
  if (!isNonEmptyString(raw.id, 128)) {
    return { ok: false, error: `tabNotes[${index}].id must be a non-empty string.` };
  }
  if (raw.sourceNoteId !== null && !isNonEmptyString(raw.sourceNoteId, 128)) {
    return { ok: false, error: `tabNotes[${index}].sourceNoteId must be null or a non-empty string.` };
  }
  if (!isFiniteInRange(raw.startSec, 0, MAX_PROJECT_DURATION_SEC)) {
    return {
      ok: false,
      error: `tabNotes[${index}].startSec must be between 0 and ${MAX_PROJECT_DURATION_SEC}.`,
    };
  }
  if (!isFiniteInRange(raw.durationSec, 1e-4, MAX_PROJECT_DURATION_SEC)) {
    return {
      ok: false,
      error: `tabNotes[${index}].durationSec must be positive and at most ${MAX_PROJECT_DURATION_SEC}.`,
    };
  }
  if (raw.startSec + raw.durationSec > MAX_PROJECT_DURATION_SEC + 1e-6) {
    return {
      ok: false,
      error: `tabNotes[${index}] extends past maximum duration (${MAX_PROJECT_DURATION_SEC} s).`,
    };
  }
  if (
    typeof raw.originalMidi !== 'number' ||
    !Number.isInteger(raw.originalMidi) ||
    raw.originalMidi < 0 ||
    raw.originalMidi > 127
  ) {
    return { ok: false, error: `tabNotes[${index}].originalMidi must be an integer 0..127.` };
  }
  if (
    typeof raw.requestedMidi !== 'number' ||
    !Number.isInteger(raw.requestedMidi) ||
    raw.requestedMidi < -24 ||
    raw.requestedMidi > 151
  ) {
    return { ok: false, error: `tabNotes[${index}].requestedMidi is out of valid range.` };
  }
  if (
    typeof raw.mappingStatus !== 'string' ||
    !VALID_MAPPING_STATUSES.has(raw.mappingStatus)
  ) {
    return { ok: false, error: `tabNotes[${index}].mappingStatus is invalid.` };
  }
  const mappingStatus = raw.mappingStatus as MappingStatus;

  if (mappingStatus === 'unplayable') {
    if (raw.playableMidi !== null || raw.tineId !== null) {
      return {
        ok: false,
        error: `tabNotes[${index}] is unplayable so playableMidi and tineId must be null.`,
      };
    }
  } else {
    if (typeof raw.playableMidi !== 'number' || !Number.isInteger(raw.playableMidi)) {
      return { ok: false, error: `tabNotes[${index}].playableMidi must be a tine MIDI integer.` };
    }
    const tineByMidi = getTineByMidi(raw.playableMidi, kalimbaLayout);
    if (!tineByMidi) {
      return {
        ok: false,
        error: `tabNotes[${index}].playableMidi (${raw.playableMidi}) is not a valid ${getKalimbaPreset(kalimbaLayout).tineCount}-tine MIDI value.`,
      };
    }
    if (
      typeof raw.tineId !== 'string' ||
      getTineById(raw.tineId, kalimbaLayout)?.midi !== tineByMidi.midi
    ) {
      return {
        ok: false,
        error: `tabNotes[${index}].tineId does not match playableMidi ${raw.playableMidi}.`,
      };
    }
  }

  if (raw.confidence !== null && !isFiniteInRange(raw.confidence, 0, 1)) {
    return { ok: false, error: `tabNotes[${index}].confidence must be null or in 0..1.` };
  }
  if (!isFiniteInRange(raw.velocity, 0, 1)) {
    return { ok: false, error: `tabNotes[${index}].velocity must be in 0..1.` };
  }
  if (typeof raw.edited !== 'boolean') {
    return { ok: false, error: `tabNotes[${index}].edited must be a boolean.` };
  }

  return {
    ok: true,
    value: {
      id: raw.id,
      sourceNoteId: raw.sourceNoteId,
      startSec: raw.startSec,
      durationSec: raw.durationSec,
      originalMidi: raw.originalMidi,
      requestedMidi: raw.requestedMidi,
      playableMidi: raw.playableMidi as number | null,
      tineId: raw.tineId as string | null,
      mappingStatus,
      confidence: raw.confidence,
      velocity: raw.velocity,
      edited: raw.edited,
    },
  };
}

export function validateProjectData(raw: unknown): ValidationResult<Project> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Project data must be a JSON object.' };
  }
  if (raw.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Unsupported project schemaVersion "${String(raw.schemaVersion)}". Expected version 1.`,
    };
  }
  if (!isNonEmptyString(raw.id, 128)) {
    return { ok: false, error: 'Project id must be a non-empty string.' };
  }
  if (!isNonEmptyString(raw.title, 200)) {
    return { ok: false, error: 'Project title must be a non-empty string (up to 200 characters).' };
  }
  if (!isNonEmptyString(raw.createdAt, 64) || Number.isNaN(Date.parse(raw.createdAt))) {
    return { ok: false, error: 'Project createdAt must be a valid ISO timestamp string.' };
  }
  if (!isNonEmptyString(raw.updatedAt, 64) || Number.isNaN(Date.parse(raw.updatedAt))) {
    return { ok: false, error: 'Project updatedAt must be a valid ISO timestamp string.' };
  }

  // Reject accidental embedded audio blobs/buffers in JSON
  if ('audioBlob' in raw || 'audioData' in raw || 'audioBase64' in raw) {
    return { ok: false, error: 'Project JSON must not embed raw audio data.' };
  }

  if (!isPlainObject(raw.source)) {
    return { ok: false, error: 'Project source metadata is missing or invalid.' };
  }
  if (typeof raw.source.kind !== 'string' || !VALID_SOURCE_KINDS.has(raw.source.kind)) {
    return { ok: false, error: 'Project source.kind must be demo, midi, or audio.' };
  }
  if (raw.source.fileName !== null && !isNonEmptyString(raw.source.fileName, 260)) {
    return { ok: false, error: 'Project source.fileName must be null or a valid file name.' };
  }
  if (!isFiniteInRange(raw.source.durationSec, 0, MAX_PROJECT_DURATION_SEC)) {
    return {
      ok: false,
      error: `Project source.durationSec must be between 0 and ${MAX_PROJECT_DURATION_SEC}.`,
    };
  }
  if (typeof raw.source.audioStored !== 'boolean') {
    return { ok: false, error: 'Project source.audioStored must be a boolean.' };
  }

  if (!Array.isArray(raw.sourceNotes) || !Array.isArray(raw.tabNotes)) {
    return { ok: false, error: 'Project sourceNotes and tabNotes must be arrays.' };
  }
  if (raw.sourceNotes.length > MAX_PROJECT_EVENTS || raw.tabNotes.length > MAX_PROJECT_EVENTS) {
    return {
      ok: false,
      error: `Project exceeds maximum allowed event count (${MAX_PROJECT_EVENTS}).`,
    };
  }

  if (!isPlainObject(raw.settings)) {
    return { ok: false, error: 'Project settings must be an object.' };
  }
  const s = raw.settings;

  let kalimbaLayout: KalimbaLayoutId = '17-c-major';
  if (s.kalimbaLayout !== undefined) {
    if (!isKalimbaLayoutId(s.kalimbaLayout)) {
      return {
        ok: false,
        error: 'settings.kalimbaLayout must be "17-c-major" or "21-c-major".',
      };
    }
    kalimbaLayout = s.kalimbaLayout;
  }

  const seenSourceIds = new Set<string>();
  const sourceNotes: SourceNote[] = [];
  for (let i = 0; i < raw.sourceNotes.length; i++) {
    const res = validateSourceNote(raw.sourceNotes[i], i);
    if (!res.ok) return res;
    if (seenSourceIds.has(res.value.id)) {
      return { ok: false, error: `Duplicate sourceNote ID "${res.value.id}".` };
    }
    seenSourceIds.add(res.value.id);
    sourceNotes.push(res.value);
  }

  const seenTabIds = new Set<string>();
  const tabNotes: TabNote[] = [];
  for (let i = 0; i < raw.tabNotes.length; i++) {
    const res = validateTabNote(raw.tabNotes[i], i, kalimbaLayout);
    if (!res.ok) return res;
    if (seenTabIds.has(res.value.id)) {
      return { ok: false, error: `Duplicate tabNote ID "${res.value.id}".` };
    }
    seenTabIds.add(res.value.id);
    tabNotes.push(res.value);
  }

  if (
    typeof s.transposeSemitones !== 'number' ||
    !Number.isInteger(s.transposeSemitones) ||
    s.transposeSemitones < MIN_TRANSPOSE_SEMITONES ||
    s.transposeSemitones > MAX_TRANSPOSE_SEMITONES
  ) {
    return {
      ok: false,
      error: `settings.transposeSemitones must be an integer between ${MIN_TRANSPOSE_SEMITONES} and ${MAX_TRANSPOSE_SEMITONES}.`,
    };
  }
  if (typeof s.octaveFold !== 'boolean' || typeof s.nearestApproximation !== 'boolean') {
    return { ok: false, error: 'settings.octaveFold and nearestApproximation must be booleans.' };
  }
  if (
    typeof s.playbackRate !== 'number' ||
    !(ALLOWED_PLAYBACK_SPEEDS as readonly number[]).includes(s.playbackRate)
  ) {
    return {
      ok: false,
      error: `settings.playbackRate must be one of ${ALLOWED_PLAYBACK_SPEEDS.join(', ')}.`,
    };
  }
  if (typeof s.loopEnabled !== 'boolean') {
    return { ok: false, error: 'settings.loopEnabled must be a boolean.' };
  }

  const effectiveDuration = computeProjectDurationSec(raw.source.durationSec, tabNotes);
  if (
    !isFiniteInRange(s.loopStartSec, 0, effectiveDuration) ||
    !isFiniteInRange(s.loopEndSec, 0, Math.max(effectiveDuration, MAX_PROJECT_DURATION_SEC))
  ) {
    return { ok: false, error: 'settings.loopStartSec or loopEndSec is out of bounds.' };
  }

  const clampedLoopEnd = Math.min(
    Math.max(s.loopStartSec + MIN_LOOP_SPAN_SEC, s.loopEndSec),
    effectiveDuration,
  );
  const clampedLoopStart = Math.max(0, Math.min(s.loopStartSec, clampedLoopEnd - MIN_LOOP_SPAN_SEC));

  if (!isFiniteInRange(s.backingVolume, 0, 1) || !isFiniteInRange(s.tabVolume, 0, 1)) {
    return { ok: false, error: 'settings.backingVolume and tabVolume must be between 0 and 1.' };
  }

  const settings: ProjectSettings = {
    kalimbaLayout,
    transposeSemitones: s.transposeSemitones,
    octaveFold: s.octaveFold,
    nearestApproximation: s.nearestApproximation,
    playbackRate: s.playbackRate,
    loopEnabled: s.loopEnabled,
    loopStartSec: clampedLoopStart,
    loopEndSec: Math.max(clampedLoopStart + MIN_LOOP_SPAN_SEC, clampedLoopEnd),
    backingVolume: s.backingVolume,
    tabVolume: s.tabVolume,
  };

  return {
    ok: true,
    value: {
      schemaVersion: 1,
      id: raw.id.trim(),
      title: raw.title.trim(),
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      source: {
        kind: raw.source.kind as SourceKind,
        fileName: raw.source.fileName ? raw.source.fileName.trim() : null,
        durationSec: raw.source.durationSec,
        audioStored: raw.source.audioStored,
      },
      sourceNotes: sortSourceNotes(sourceNotes),
      tabNotes: sortTabNotes(tabNotes),
      settings,
    },
  };
}
