export type SourceKind = 'demo' | 'midi' | 'audio';
export type MappingStatus = 'exact' | 'octave' | 'approximate' | 'unplayable';
export type KalimbaLayoutId = '17-c-major' | '21-c-major';

export type Tine = {
  id: string; // e.g. F3, C4
  midi: number;
  noteName: string;
  tab: string; // e.g. 4., 1, ^1, ^^1
  visualIndex: number; // 0 is physical left, tineCount - 1 is right
  keyCode: string; // physical KeyboardEvent.code
  keyLabel: string; // human-readable key label
  frequencyHz: number;
  ariaLabel: string;
};

export type SourceNote = {
  id: string;
  sourceStartSec: number;
  sourceDurationSec: number;
  midi: number; // integer 0..127
  velocity: number; // 0..1
  confidence: number | null; // audio estimate 0..1; MIDI null
  startTick?: number; // optional MIDI provenance
  durationTicks?: number;
};

export type TabNote = {
  id: string;
  sourceNoteId: string | null; // null for manually added notes
  startSec: number;
  durationSec: number;
  originalMidi: number;
  requestedMidi: number; // after global semitone shift
  playableMidi: number | null;
  tineId: string | null;
  mappingStatus: MappingStatus;
  confidence: number | null;
  velocity: number;
  edited: boolean;
};

export type ProjectSettings = {
  kalimbaLayout: KalimbaLayoutId;
  transposeSemitones: number;
  octaveFold: boolean;
  nearestApproximation: boolean;
  playbackRate: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  backingVolume: number;
  tabVolume: number;
};

export type Project = {
  schemaVersion: 1;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  source: {
    kind: SourceKind;
    fileName: string | null;
    durationSec: number;
    audioStored: boolean;
  };
  sourceNotes: SourceNote[];
  tabNotes: TabNote[];
  settings: ProjectSettings;
};

export type MappingOptions = {
  kalimbaLayout?: KalimbaLayoutId;
  transposeSemitones: number;
  octaveFold: boolean;
  nearestApproximation: boolean;
};

export type MappingSummary = {
  total: number;
  exact: number;
  octave: number;
  approximate: number;
  unplayable: number;
  edited: number;
  manual: number;
};

export type ChordGroup = {
  id: string;
  startSec: number;
  endSec: number;
  notes: TabNote[];
  isChord: boolean;
};

export type PlaybackSpeed = 0.5 | 0.75 | 1 | 1.25;
export type DisplayMode = 'highway' | 'tablist' | 'editor';
export type HitGrade = 'great' | 'good';
export type NotePracticeState = 'pending' | 'great' | 'good' | 'missed' | 'unscored';
