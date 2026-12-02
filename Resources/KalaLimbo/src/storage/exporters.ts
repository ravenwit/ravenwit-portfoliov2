import { groupTabNotesIntoChords, ValidationResult } from '../domain/notes';
import { getKalimbaPreset, getTineById, midiToNoteName } from '../domain/tuning';
import { KalimbaLayoutId, Project, TabNote } from '../domain/types';
import { MAX_JSON_IMPORT_BYTES, validateProjectData } from '../domain/validation';

export function serializeProjectToJson(project: Project): string {
  const portableProject: Project = {
    ...project,
    source: {
      ...project.source,
      // Portable JSON never contains audio blobs
      audioStored: false,
    },
  };
  return JSON.stringify(portableProject, null, 2);
}

export function parseImportedProjectJson(
  jsonText: string,
  byteLength?: number,
  options: { assignNewId?: boolean; newId?: string } = {},
): ValidationResult<Project> {
  const sizeBytes = byteLength ?? new TextEncoder().encode(jsonText).byteLength;
  if (sizeBytes === 0 || jsonText.trim().length === 0) {
    return { ok: false, error: 'The selected JSON file is empty.' };
  }
  if (sizeBytes > MAX_JSON_IMPORT_BYTES) {
    return {
      ok: false,
      error: 'The selected JSON file exceeds the 10 MiB import limit.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax (${err instanceof Error ? err.message : 'parse error'}). Select a valid KalaLimbo project JSON file.`,
    };
  }

  const validated = validateProjectData(parsed);
  if (!validated.ok) return validated;

  const assignNewId = options.assignNewId ?? true;
  const freshId =
    options.newId ??
    (typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `proj-${crypto.randomUUID()}`
      : `proj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const now = new Date().toISOString();
  const imported: Project = {
    ...validated.value,
    id: assignNewId ? freshId : validated.value.id,
    updatedAt: now,
    source: {
      ...validated.value.source,
      audioStored: false,
    },
  };

  return { ok: true, value: imported };
}

function formatNoteTabToken(note: TabNote, layoutId: KalimbaLayoutId): string {
  if (note.mappingStatus === 'unplayable' || !note.tineId) {
    return 'UNPLAYABLE';
  }
  const tine = getTineById(note.tineId, layoutId);
  return tine ? tine.tab : 'UNPLAYABLE';
}

function formatNoteWarning(note: TabNote): string | null {
  const origName = midiToNoteName(note.originalMidi);
  const reqName = midiToNoteName(note.requestedMidi);
  if (note.mappingStatus === 'unplayable') {
    return `unplayable (${origName}${note.requestedMidi !== note.originalMidi ? ` -> ${reqName}` : ''})`;
  }
  if (note.mappingStatus === 'octave' && note.playableMidi !== null) {
    return `octave-folded (${reqName} -> ${midiToNoteName(note.playableMidi)})`;
  }
  if (note.mappingStatus === 'approximate' && note.playableMidi !== null) {
    return `nearest-approx (${reqName} -> ${midiToNoteName(note.playableMidi)})`;
  }
  return null;
}

/**
 * Generates a readable plain-text kalimba tab export with tuning and octave legend (Section 7 & 13).
 */
export function formatProjectAsTabText(project: Project): string {
  const layoutId = project.settings.kalimbaLayout ?? '17-c-major';
  const preset = getKalimbaPreset(layoutId);
  const tuningLine = preset.tinesLeftToRight.map((t) => `${t.tab}(${t.noteName})`).join(' ');
  const lines: string[] = [
    `KalaLimbo Tab Export`,
    `Title: ${project.title}`,
    `Source: ${project.source.kind}${project.source.fileName ? ` (${project.source.fileName})` : ''}`,
    `Tuning: ${preset.exportTuningDescription}`,
    `Physical Left -> Right: ${tuningLine}`,
    `Octave Legend: ${preset.exportOctaveLegend}`,
    `Note: Bracketed groups such as [1 3] indicate simultaneous notes within 30 ms. Simple readable export, not a universal sheet-music standard.`,
    `------------------------------------------------------------------------`,
    `Start(s)  Dur(s)    Tab          Notes / Mapping Warnings`,
  ];

  const groups = groupTabNotesIntoChords(project.tabNotes);
  if (groups.length === 0) {
    lines.push('(No tab events)');
    return lines.join('\n') + '\n';
  }

  for (const group of groups) {
    const startStr = group.startSec.toFixed(2).padEnd(8, ' ');
    const maxDur = Math.max(...group.notes.map((n) => n.durationSec));
    const durStr = maxDur.toFixed(2).padEnd(8, ' ');

    const tokens = group.notes.map((n) => formatNoteTabToken(n, layoutId));
    const tabStr = (group.isChord ? `[${tokens.join(' ')}]` : tokens[0]!).padEnd(12, ' ');

    const pitchLabels = group.notes.map((n) =>
      n.playableMidi !== null ? midiToNoteName(n.playableMidi) : `${midiToNoteName(n.originalMidi)}?`,
    );
    const warnings = group.notes
      .map(formatNoteWarning)
      .filter((w): w is string => w !== null);

    const detail =
      warnings.length > 0
        ? `${pitchLabels.join('+')}  [${warnings.join('; ')}]`
        : pitchLabels.join('+');

    lines.push(`${startStr}  ${durStr}  ${tabStr} ${detail}`);
  }

  return lines.join('\n') + '\n';
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
