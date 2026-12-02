import { getKalimbaPreset, isKalimbaLayoutId } from './tuning';
import {
  KalimbaLayoutId,
  MappingOptions,
  MappingStatus,
  MappingSummary,
  Project,
  SourceNote,
  TabNote,
  Tine,
} from './types';
import { sortTabNotes } from './notes';

export const MIN_TRANSPOSE_SEMITONES = -12;
export const MAX_TRANSPOSE_SEMITONES = 12;

export const DEFAULT_MAPPING_OPTIONS: MappingOptions = {
  transposeSemitones: 0,
  octaveFold: true,
  nearestApproximation: false,
};

export type SinglePitchMapResult = {
  requestedMidi: number;
  playableMidi: number | null;
  tineId: string | null;
  mappingStatus: MappingStatus;
};

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function chooseClosestLowerTie(candidates: readonly Tine[], targetMidi: number): Tine | null {
  let best: Tine | null = null;
  let bestDist = Infinity;

  for (const tine of candidates) {
    const dist = Math.abs(tine.midi - targetMidi);
    if (dist < bestDist || (dist === bestDist && best !== null && tine.midi < best.midi)) {
      best = tine;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Deterministic pitch-to-tine mapping following Section 8.1 across 17-tine and 21-tine presets:
 * 1. requestedMidi = sourceMidi + transposeSemitones; if outside 0..127 -> unplayable.
 * 2. Exact match against active kalimba preset MIDI -> 'exact'.
 * 3. Else if octaveFold: same pitch class, min |semitone diff|, tie-break lower MIDI -> 'octave'.
 * 4. Else if nearestApproximation: min |semitone diff| <= 2 from requestedMidi, tie-break lower MIDI -> 'approximate'.
 *    Never combines octave folding and nearest approximation into a two-step alteration.
 * 5. Otherwise -> 'unplayable'.
 */
export function mapPitchToTine(sourceMidi: number, options: MappingOptions): SinglePitchMapResult {
  const layoutId: KalimbaLayoutId = isKalimbaLayoutId(options.kalimbaLayout)
    ? options.kalimbaLayout
    : '17-c-major';
  const preset = getKalimbaPreset(layoutId);

  const shift = Math.trunc(options.transposeSemitones);
  const requestedMidi = sourceMidi + shift;

  if (!Number.isInteger(requestedMidi) || requestedMidi < 0 || requestedMidi > 127) {
    return {
      requestedMidi,
      playableMidi: null,
      tineId: null,
      mappingStatus: 'unplayable',
    };
  }

  const exactTine = preset.byMidi.get(requestedMidi);
  if (exactTine) {
    return {
      requestedMidi,
      playableMidi: exactTine.midi,
      tineId: exactTine.id,
      mappingStatus: 'exact',
    };
  }

  if (options.octaveFold) {
    const reqPc = pitchClass(requestedMidi);
    const samePcTines = preset.tinesAscending.filter((t) => pitchClass(t.midi) === reqPc);
    const folded = chooseClosestLowerTie(samePcTines, requestedMidi);
    if (folded) {
      return {
        requestedMidi,
        playableMidi: folded.midi,
        tineId: folded.id,
        mappingStatus: 'octave',
      };
    }
  }

  if (options.nearestApproximation) {
    const withinTwo = preset.tinesAscending.filter((t) => Math.abs(t.midi - requestedMidi) <= 2);
    const nearest = chooseClosestLowerTie(withinTwo, requestedMidi);
    if (nearest) {
      return {
        requestedMidi,
        playableMidi: nearest.midi,
        tineId: nearest.id,
        mappingStatus: 'approximate',
      };
    }
  }

  return {
    requestedMidi,
    playableMidi: null,
    tineId: null,
    mappingStatus: 'unplayable',
  };
}

export function mapSourceNoteToTabNote(
  sourceNote: SourceNote,
  options: MappingOptions,
  tabId?: string,
): TabNote {
  const mapped = mapPitchToTine(sourceNote.midi, options);
  return {
    id: tabId ?? `tab-${sourceNote.id}`,
    sourceNoteId: sourceNote.id,
    startSec: sourceNote.sourceStartSec,
    durationSec: sourceNote.sourceDurationSec,
    originalMidi: sourceNote.midi,
    requestedMidi: mapped.requestedMidi,
    playableMidi: mapped.playableMidi,
    tineId: mapped.tineId,
    mappingStatus: mapped.mappingStatus,
    confidence: sourceNote.confidence,
    velocity: sourceNote.velocity,
    edited: false,
  };
}

export function mapSourceNotesToTabs(
  sourceNotes: readonly SourceNote[],
  options: MappingOptions,
): TabNote[] {
  const mapped = sourceNotes.map((sn) => mapSourceNoteToTabNote(sn, options));
  return sortTabNotes(mapped);
}

export function summarizeTabMappings(tabNotes: readonly TabNote[]): MappingSummary {
  const summary: MappingSummary = {
    total: tabNotes.length,
    exact: 0,
    octave: 0,
    approximate: 0,
    unplayable: 0,
    edited: 0,
    manual: 0,
  };

  for (const note of tabNotes) {
    summary[note.mappingStatus] += 1;
    if (note.edited) summary.edited += 1;
    if (note.sourceNoteId === null) summary.manual += 1;
  }

  return summary;
}

export function hasTabEditsOrManualNotes(tabNotes: readonly TabNote[]): boolean {
  return tabNotes.some((n) => n.edited || n.sourceNoteId === null);
}

export function reconvertProjectTabs(project: Project, nextOptions: MappingOptions): Project {
  const nextLayout: KalimbaLayoutId = isKalimbaLayoutId(nextOptions.kalimbaLayout)
    ? nextOptions.kalimbaLayout
    : project.settings.kalimbaLayout;
  const clampedTranspose = Math.max(
    MIN_TRANSPOSE_SEMITONES,
    Math.min(MAX_TRANSPOSE_SEMITONES, Math.trunc(nextOptions.transposeSemitones)),
  );
  const cleanOptions: MappingOptions = {
    kalimbaLayout: nextLayout,
    transposeSemitones: clampedTranspose,
    octaveFold: Boolean(nextOptions.octaveFold),
    nearestApproximation: Boolean(nextOptions.nearestApproximation),
  };

  const tabNotes =
    project.sourceNotes.length > 0
      ? mapSourceNotesToTabs(project.sourceNotes, cleanOptions)
      : sortTabNotes(
          project.tabNotes.map((note) => {
            const mapped = mapPitchToTine(note.originalMidi, cleanOptions);
            return {
              ...note,
              requestedMidi: mapped.requestedMidi,
              playableMidi: mapped.playableMidi,
              tineId: mapped.tineId,
              mappingStatus: mapped.mappingStatus,
            };
          }),
        );

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    tabNotes,
    settings: {
      ...project.settings,
      kalimbaLayout: nextLayout,
      transposeSemitones: clampedTranspose,
      octaveFold: cleanOptions.octaveFold,
      nearestApproximation: cleanOptions.nearestApproximation,
    },
  };
}
