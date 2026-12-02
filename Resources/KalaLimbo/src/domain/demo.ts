import { DEFAULT_MAPPING_OPTIONS, mapSourceNotesToTabs } from './mapping';
import { KalimbaLayoutId, Project, SourceNote } from './types';

export const DEMO_PROJECT_ID = 'builtin-demo-kalalimbo';

const DEMO_SEQUENCE_17: ReadonlyArray<{ startSec: number; midi: number }> = [
  { startSec: 0.0, midi: 60 }, // C4 (1)
  { startSec: 0.5, midi: 64 }, // E4 (3)
  { startSec: 1.0, midi: 67 }, // G4 (5)
  { startSec: 1.5, midi: 72 }, // C5 (^1)
  { startSec: 2.0, midi: 67 }, // G4 (5)
  { startSec: 2.5, midi: 64 }, // E4 (3)
  { startSec: 3.0, midi: 62 }, // D4 (2)
  { startSec: 3.5, midi: 60 }, // C4 (1)
];

const DEMO_SEQUENCE_21: ReadonlyArray<{ startSec: number; midi: number }> = [
  { startSec: 0.0, midi: 53 }, // F3 (4. — center)
  { startSec: 0.5, midi: 55 }, // G3 (5. — left 1)
  { startSec: 1.0, midi: 57 }, // A3 (6. — right 1)
  { startSec: 1.5, midi: 59 }, // B3 (7. — left 2)
  { startSec: 2.0, midi: 60 }, // C4 (1 — right 2)
  { startSec: 2.5, midi: 64 }, // E4 (3)
  { startSec: 3.0, midi: 67 }, // G4 (5)
  { startSec: 3.5, midi: 72 }, // C5 (^1)
  { startSec: 4.0, midi: 67 }, // G4 (5)
  { startSec: 4.5, midi: 64 }, // E4 (3)
  { startSec: 5.0, midi: 55 }, // G3 (5.)
  { startSec: 5.5, midi: 60 }, // C4 (1)
];

/**
 * Generates the built-in demo fixture for 17-key (4.0 s, 8 notes) or 21-key (6.0 s, 12 notes showcasing F3..B3).
 */
export function createDemoProject(
  nowIso: string = new Date().toISOString(),
  layoutId: KalimbaLayoutId = '17-c-major',
): Project {
  const is21 = layoutId === '21-c-major';
  const seq = is21 ? DEMO_SEQUENCE_21 : DEMO_SEQUENCE_17;
  const durationSec = is21 ? 6.0 : 4.0;

  const sourceNotes: SourceNote[] = seq.map((item, idx) => ({
    id: `demo-src-${idx + 1}`,
    sourceStartSec: item.startSec,
    sourceDurationSec: 0.4,
    midi: item.midi,
    velocity: 0.8,
    confidence: null,
  }));

  const tabNotes = mapSourceNotesToTabs(sourceNotes, {
    ...DEFAULT_MAPPING_OPTIONS,
    kalimbaLayout: layoutId,
  });

  return {
    schemaVersion: 1,
    id: DEMO_PROJECT_ID,
    title: is21
      ? 'Built-in Demo — 21-Key Bass & C Major Arpeggio'
      : 'Built-in Demo — C Major Arpeggio',
    createdAt: nowIso,
    updatedAt: nowIso,
    source: {
      kind: 'demo',
      fileName: null,
      durationSec,
      audioStored: false,
    },
    sourceNotes,
    tabNotes,
    settings: {
      kalimbaLayout: layoutId,
      transposeSemitones: 0,
      octaveFold: true,
      nearestApproximation: false,
      playbackRate: 1,
      loopEnabled: false,
      loopStartSec: 0,
      loopEndSec: durationSec,
      backingVolume: 0.8,
      tabVolume: 0.85,
    },
  };
}
