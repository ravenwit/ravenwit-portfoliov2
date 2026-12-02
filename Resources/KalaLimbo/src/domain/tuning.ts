import { KalimbaLayoutId, Tine } from './types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const DEFAULT_KALIMBA_LAYOUT: KalimbaLayoutId = '21-c-major';
export const KALIMBA_LAYOUT_IDS: readonly KalimbaLayoutId[] = ['21-c-major', '17-c-major'] as const;

export function isKalimbaLayoutId(val: unknown): val is KalimbaLayoutId {
  return val === '17-c-major' || val === '21-c-major';
}

export const KEYBOARD_CODES_ASCENDING = [
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'KeyQ',
  'KeyW',
  'KeyE',
  'KeyR',
  'KeyT',
  'KeyY',
  'KeyU',
  'KeyI',
] as const;

export const KEYBOARD_LABELS_ASCENDING = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'Q',
  'W',
  'E',
  'R',
  'T',
  'Y',
  'U',
  'I',
] as const;

export const KEYBOARD_CODES_21_ASCENDING = [
  'KeyZ',
  'KeyX',
  'KeyC',
  'KeyV',
  ...KEYBOARD_CODES_ASCENDING,
] as const;

export const KEYBOARD_LABELS_21_ASCENDING = [
  'Z',
  'X',
  'C',
  'V',
  ...KEYBOARD_LABELS_ASCENDING,
] as const;

export function midiToFrequencyHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyHzToMidiFloat(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const name = NOTE_NAMES[pc] ?? 'C';
  return `${name}${octave}`;
}

function describePhysicalPosition(visualIndex: number, centerIndex: number): string {
  if (visualIndex === centerIndex) return 'center tine';
  if (visualIndex < centerIndex) {
    const stepLeft = centerIndex - visualIndex;
    return stepLeft === centerIndex
      ? `leftmost tine (left ${centerIndex})`
      : `left tine ${stepLeft}`;
  }
  const stepRight = visualIndex - centerIndex;
  return stepRight === centerIndex
    ? `rightmost tine (right ${centerIndex})`
    : `right tine ${stepRight}`;
}

type RawTineSpec = {
  midi: number;
  noteName: string;
  tab: string;
  visualIndex: number;
};

const RAW_TINES_17_ASCENDING: readonly RawTineSpec[] = [
  { midi: 60, noteName: 'C4', tab: '1', visualIndex: 8 },
  { midi: 62, noteName: 'D4', tab: '2', visualIndex: 7 },
  { midi: 64, noteName: 'E4', tab: '3', visualIndex: 9 },
  { midi: 65, noteName: 'F4', tab: '4', visualIndex: 6 },
  { midi: 67, noteName: 'G4', tab: '5', visualIndex: 10 },
  { midi: 69, noteName: 'A4', tab: '6', visualIndex: 5 },
  { midi: 71, noteName: 'B4', tab: '7', visualIndex: 11 },
  { midi: 72, noteName: 'C5', tab: '^1', visualIndex: 4 },
  { midi: 74, noteName: 'D5', tab: '^2', visualIndex: 12 },
  { midi: 76, noteName: 'E5', tab: '^3', visualIndex: 3 },
  { midi: 77, noteName: 'F5', tab: '^4', visualIndex: 13 },
  { midi: 79, noteName: 'G5', tab: '^5', visualIndex: 2 },
  { midi: 81, noteName: 'A5', tab: '^6', visualIndex: 14 },
  { midi: 83, noteName: 'B5', tab: '^7', visualIndex: 1 },
  { midi: 84, noteName: 'C6', tab: '^^1', visualIndex: 15 },
  { midi: 86, noteName: 'D6', tab: '^^2', visualIndex: 0 },
  { midi: 88, noteName: 'E6', tab: '^^3', visualIndex: 16 },
];

const RAW_TINES_21_ASCENDING: readonly RawTineSpec[] = [
  { midi: 53, noteName: 'F3', tab: '4.', visualIndex: 10 },
  { midi: 55, noteName: 'G3', tab: '5.', visualIndex: 9 },
  { midi: 57, noteName: 'A3', tab: '6.', visualIndex: 11 },
  { midi: 59, noteName: 'B3', tab: '7.', visualIndex: 8 },
  { midi: 60, noteName: 'C4', tab: '1', visualIndex: 12 },
  { midi: 62, noteName: 'D4', tab: '2', visualIndex: 7 },
  { midi: 64, noteName: 'E4', tab: '3', visualIndex: 13 },
  { midi: 65, noteName: 'F4', tab: '4', visualIndex: 6 },
  { midi: 67, noteName: 'G4', tab: '5', visualIndex: 14 },
  { midi: 69, noteName: 'A4', tab: '6', visualIndex: 5 },
  { midi: 71, noteName: 'B4', tab: '7', visualIndex: 15 },
  { midi: 72, noteName: 'C5', tab: '^1', visualIndex: 4 },
  { midi: 74, noteName: 'D5', tab: '^2', visualIndex: 16 },
  { midi: 76, noteName: 'E5', tab: '^3', visualIndex: 3 },
  { midi: 77, noteName: 'F5', tab: '^4', visualIndex: 17 },
  { midi: 79, noteName: 'G5', tab: '^5', visualIndex: 2 },
  { midi: 81, noteName: 'A5', tab: '^6', visualIndex: 18 },
  { midi: 83, noteName: 'B5', tab: '^7', visualIndex: 1 },
  { midi: 84, noteName: 'C6', tab: '^^1', visualIndex: 19 },
  { midi: 86, noteName: 'D6', tab: '^^2', visualIndex: 0 },
  { midi: 88, noteName: 'E6', tab: '^^3', visualIndex: 20 },
];

function buildTines(
  rawAscending: readonly RawTineSpec[],
  keyCodes: readonly string[],
  keyLabels: readonly string[],
  centerIndex: number,
): { ascending: readonly Tine[]; leftToRight: readonly Tine[] } {
  const ascending: readonly Tine[] = rawAscending.map((raw, idx) => {
    const keyCode = keyCodes[idx]!;
    const keyLabel = keyLabels[idx]!;
    const posDesc = describePhysicalPosition(raw.visualIndex, centerIndex);
    return {
      id: raw.noteName,
      midi: raw.midi,
      noteName: raw.noteName,
      tab: raw.tab,
      visualIndex: raw.visualIndex,
      keyCode,
      keyLabel,
      frequencyHz: midiToFrequencyHz(raw.midi),
      ariaLabel: `${raw.noteName}, tab ${raw.tab}, ${posDesc}, key ${keyLabel}`,
    };
  });
  const leftToRight: readonly Tine[] = [...ascending].sort((a, b) => a.visualIndex - b.visualIndex);
  return { ascending, leftToRight };
}

const BUILT_17 = buildTines(
  RAW_TINES_17_ASCENDING,
  KEYBOARD_CODES_ASCENDING,
  KEYBOARD_LABELS_ASCENDING,
  8,
);

const BUILT_21 = buildTines(
  RAW_TINES_21_ASCENDING,
  KEYBOARD_CODES_21_ASCENDING,
  KEYBOARD_LABELS_21_ASCENDING,
  10,
);

export const TINES_ASCENDING: readonly Tine[] = BUILT_17.ascending;
export const TINES_LEFT_TO_RIGHT: readonly Tine[] = BUILT_17.leftToRight;

export const TINES_21_ASCENDING: readonly Tine[] = BUILT_21.ascending;
export const TINES_21_LEFT_TO_RIGHT: readonly Tine[] = BUILT_21.leftToRight;

export type KalimbaPreset = {
  id: KalimbaLayoutId;
  tineCount: 17 | 21;
  centerVisualIndex: number;
  label: string;
  shortLabel: string;
  badgeLabel: string;
  centerNoteName: string;
  centerTab: string;
  rangeSummary: string;
  keyboardSummary: string;
  exportTuningDescription: string;
  exportOctaveLegend: string;
  tinesAscending: readonly Tine[];
  tinesLeftToRight: readonly Tine[];
  byMidi: ReadonlyMap<number, Tine>;
  byId: ReadonlyMap<string, Tine>;
  byVisualIndex: ReadonlyMap<number, Tine>;
  byKeyCode: ReadonlyMap<string, Tine>;
};

function createPreset(params: Omit<KalimbaPreset, 'byMidi' | 'byId' | 'byVisualIndex' | 'byKeyCode'>): KalimbaPreset {
  return {
    ...params,
    byMidi: new Map(params.tinesAscending.map((t) => [t.midi, t])),
    byId: new Map(params.tinesAscending.map((t) => [t.id, t])),
    byVisualIndex: new Map(params.tinesAscending.map((t) => [t.visualIndex, t])),
    byKeyCode: new Map(params.tinesAscending.map((t) => [t.keyCode, t])),
  };
}

export const KALIMBA_PRESETS: Readonly<Record<KalimbaLayoutId, KalimbaPreset>> = {
  '17-c-major': createPreset({
    id: '17-c-major',
    tineCount: 17,
    centerVisualIndex: 8,
    label: '17-Key C Major (C4–E6)',
    shortLabel: '17-Key',
    badgeLabel: '17-Tine C Major',
    centerNoteName: 'C4',
    centerTab: '1',
    rangeSummary: 'C4–E6',
    keyboardSummary: '1–9, Q–I',
    exportTuningDescription: '17-tine C major (one common physical layout; check your instrument)',
    exportOctaveLegend:
      '1..7 = C4..B4 | ^1..^7 = C5..B5 (one octave up) | ^^1..^^3 = C6..E6 (two octaves up)',
    tinesAscending: BUILT_17.ascending,
    tinesLeftToRight: BUILT_17.leftToRight,
  }),
  '21-c-major': createPreset({
    id: '21-c-major',
    tineCount: 21,
    centerVisualIndex: 10,
    label: '21-Key C Major (F3–E6)',
    shortLabel: '21-Key',
    badgeLabel: '21-Tine C Major',
    centerNoteName: 'F3',
    centerTab: '4.',
    rangeSummary: 'F3–E6',
    keyboardSummary: 'Z–V, 1–9, Q–I',
    exportTuningDescription:
      '21-tine C major (F3..E6, center F3 = 4. flanked by G3 = 5., A3 = 6., B3 = 7.; check your instrument)',
    exportOctaveLegend:
      '4., 5., 6., 7. = F3..B3 (one octave down) | 1..7 = C4..B4 | ^1..^7 = C5..B5 (one octave up) | ^^1..^^3 = C6..E6 (two octaves up)',
    tinesAscending: BUILT_21.ascending,
    tinesLeftToRight: BUILT_21.leftToRight,
  }),
};

export function getKalimbaPreset(layoutId: KalimbaLayoutId = '17-c-major'): KalimbaPreset {
  return KALIMBA_PRESETS[layoutId] ?? KALIMBA_PRESETS['17-c-major'];
}

export function getTineByMidi(midi: number, layoutId: KalimbaLayoutId = '17-c-major'): Tine | undefined {
  return getKalimbaPreset(layoutId).byMidi.get(midi);
}

export function getTineById(id: string, layoutId: KalimbaLayoutId = '17-c-major'): Tine | undefined {
  return getKalimbaPreset(layoutId).byId.get(id);
}

export function getTineByVisualIndex(
  visualIndex: number,
  layoutId: KalimbaLayoutId = '17-c-major',
): Tine | undefined {
  return getKalimbaPreset(layoutId).byVisualIndex.get(visualIndex);
}

export function getTineByKeyCode(
  code: string,
  layoutId: KalimbaLayoutId = '17-c-major',
): Tine | undefined {
  return getKalimbaPreset(layoutId).byKeyCode.get(code);
}

export function isValidTineMidi(midi: number, layoutId: KalimbaLayoutId = '17-c-major'): boolean {
  return getKalimbaPreset(layoutId).byMidi.has(midi);
}
