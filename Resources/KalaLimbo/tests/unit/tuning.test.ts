import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KALIMBA_LAYOUT,
  getKalimbaPreset,
  getTineById,
  getTineByKeyCode,
  getTineByMidi,
  getTineByVisualIndex,
  KEYBOARD_CODES_21_ASCENDING,
  KEYBOARD_CODES_ASCENDING,
  TINES_21_ASCENDING,
  TINES_21_LEFT_TO_RIGHT,
  TINES_ASCENDING,
  TINES_LEFT_TO_RIGHT,
} from '../../src/domain/tuning';

describe('17-tine C-major tuning (Section 7 & 18.1.1)', () => {
  it('contains exactly 17 tines with unique IDs, MIDIs, and visual positions 0..16', () => {
    expect(TINES_ASCENDING).toHaveLength(17);
    expect(TINES_LEFT_TO_RIGHT).toHaveLength(17);

    const ids = new Set(TINES_ASCENDING.map((t) => t.id));
    const midis = new Set(TINES_ASCENDING.map((t) => t.midi));
    const visualIndices = new Set(TINES_ASCENDING.map((t) => t.visualIndex));
    const tabs = new Set(TINES_ASCENDING.map((t) => t.tab));

    expect(ids.size).toBe(17);
    expect(midis.size).toBe(17);
    expect(visualIndices.size).toBe(17);
    expect(tabs.size).toBe(17);

    for (let v = 0; v <= 16; v++) {
      expect(visualIndices.has(v)).toBe(true);
      expect(getTineByVisualIndex(v)?.visualIndex).toBe(v);
    }
  });

  it('places C4 at visualIndex 8, D4 at 7, E4 at 9, and matches the exact Section 7 table', () => {
    const expectedTable = [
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

    expect(
      TINES_ASCENDING.map(({ midi, noteName, tab, visualIndex }) => ({
        midi,
        noteName,
        tab,
        visualIndex,
      })),
    ).toEqual(expectedTable);

    expect(getTineById('C4')?.visualIndex).toBe(8);
    expect(getTineById('D4')?.visualIndex).toBe(7);
    expect(getTineById('E4')?.visualIndex).toBe(9);
    expect(getTineByVisualIndex(0)?.id).toBe('D6');
    expect(getTineByVisualIndex(16)?.id).toBe('E6');
  });

  it('orders TINES_LEFT_TO_RIGHT strictly by physical visualIndex 0..16, not pitch order', () => {
    expect(TINES_LEFT_TO_RIGHT.map((t) => t.visualIndex)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
    expect(TINES_LEFT_TO_RIGHT.map((t) => t.id)).toEqual([
      'D6',
      'B5',
      'G5',
      'E5',
      'C5',
      'A4',
      'F4',
      'D4',
      'C4',
      'E4',
      'G4',
      'B4',
      'D5',
      'F5',
      'A5',
      'C6',
      'E6',
    ]);
  });

  it('binds Digit1..Digit9 and KeyQ..KeyI in ascending pitch order', () => {
    expect(KEYBOARD_CODES_ASCENDING).toEqual([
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
    ]);

    expect(getTineByKeyCode('Digit1')?.id).toBe('C4');
    expect(getTineByKeyCode('Digit9')?.id).toBe('D5');
    expect(getTineByKeyCode('KeyQ')?.id).toBe('E5');
    expect(getTineByKeyCode('KeyI')?.id).toBe('E6');
    expect(getTineByMidi(60)?.ariaLabel).toContain('C4, tab 1, center tine');
  });
});

describe('21-tine C-major tuning (F3..E6, center F3 = 4.)', () => {
  it('defaults app preset constant to 21-c-major and defines 21 unique tines across visual positions 0..20', () => {
    expect(DEFAULT_KALIMBA_LAYOUT).toBe('21-c-major');
    const preset = getKalimbaPreset('21-c-major');
    expect(preset.tineCount).toBe(21);
    expect(preset.centerVisualIndex).toBe(10);
    expect(TINES_21_ASCENDING).toHaveLength(21);
    expect(TINES_21_LEFT_TO_RIGHT).toHaveLength(21);

    const ids = new Set(TINES_21_ASCENDING.map((t) => t.id));
    const midis = new Set(TINES_21_ASCENDING.map((t) => t.midi));
    const visualIndices = new Set(TINES_21_ASCENDING.map((t) => t.visualIndex));
    const tabs = new Set(TINES_21_ASCENDING.map((t) => t.tab));
    const keyCodes = new Set(TINES_21_ASCENDING.map((t) => t.keyCode));

    expect(ids.size).toBe(21);
    expect(midis.size).toBe(21);
    expect(visualIndices.size).toBe(21);
    expect(tabs.size).toBe(21);
    expect(keyCodes.size).toBe(21);

    for (let v = 0; v <= 20; v++) {
      expect(visualIndices.has(v)).toBe(true);
      expect(getTineByVisualIndex(v, '21-c-major')?.visualIndex).toBe(v);
    }
  });

  it('places B3(7.), G3(5.), F3(4. center), A3(6.), C4(1) at visual indices 8, 9, 10, 11, 12', () => {
    expect(TINES_21_LEFT_TO_RIGHT.map((t) => t.id)).toEqual([
      'D6',
      'B5',
      'G5',
      'E5',
      'C5',
      'A4',
      'F4',
      'D4',
      'B3',
      'G3',
      'F3',
      'A3',
      'C4',
      'E4',
      'G4',
      'B4',
      'D5',
      'F5',
      'A5',
      'C6',
      'E6',
    ]);

    expect(getTineByVisualIndex(8, '21-c-major')).toMatchObject({
      id: 'B3',
      midi: 59,
      tab: '7.',
    });
    expect(getTineByVisualIndex(9, '21-c-major')).toMatchObject({
      id: 'G3',
      midi: 55,
      tab: '5.',
    });
    expect(getTineByVisualIndex(10, '21-c-major')).toMatchObject({
      id: 'F3',
      midi: 53,
      tab: '4.',
    });
    expect(getTineByVisualIndex(11, '21-c-major')).toMatchObject({
      id: 'A3',
      midi: 57,
      tab: '6.',
    });
    expect(getTineByVisualIndex(12, '21-c-major')).toMatchObject({
      id: 'C4',
      midi: 60,
      tab: '1',
    });
    expect(getTineByMidi(53, '21-c-major')?.ariaLabel).toContain('F3, tab 4., center tine, key Z');
  });

  it('binds KeyZ..KeyV to F3..B3 while keeping Digit1..KeyI mapped to C4..E6', () => {
    expect(KEYBOARD_CODES_21_ASCENDING.slice(0, 4)).toEqual(['KeyZ', 'KeyX', 'KeyC', 'KeyV']);
    expect(getTineByKeyCode('KeyZ', '21-c-major')?.id).toBe('F3');
    expect(getTineByKeyCode('KeyX', '21-c-major')?.id).toBe('G3');
    expect(getTineByKeyCode('KeyC', '21-c-major')?.id).toBe('A3');
    expect(getTineByKeyCode('KeyV', '21-c-major')?.id).toBe('B3');
    expect(getTineByKeyCode('Digit1', '21-c-major')?.id).toBe('C4');
    expect(getTineByKeyCode('KeyI', '21-c-major')?.id).toBe('E6');
  });
});
