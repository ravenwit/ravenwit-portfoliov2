/**
 * Deterministic Standard MIDI File (Format 1) binary generator for unit and E2E tests.
 * Avoids any copyrighted melodies and produces exact byte-level SMF structures.
 */

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function uint32BE(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint24BE(n: number): number[] {
  return [(n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16BE(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function asciiBytes(str: string): number[] {
  return Array.from(str).map((ch) => ch.charCodeAt(0) & 0x7f);
}

type RawMidiEvent = {
  tick: number;
  data: number[];
};

function buildTrackChunk(events: RawMidiEvent[], trackName?: string): number[] {
  const allEvents: RawMidiEvent[] = [];
  if (trackName !== undefined && trackName.length > 0) {
    const nameBytes = asciiBytes(trackName);
    allEvents.push({
      tick: 0,
      data: [0xff, 0x03, ...encodeVlq(nameBytes.length), ...nameBytes],
    });
  }
  allEvents.push(...events);
  allEvents.sort((a, b) => a.tick - b.tick);

  const body: number[] = [];
  let prevTick = 0;
  for (const ev of allEvents) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    body.push(...encodeVlq(delta), ...ev.data);
  }
  // End of track
  body.push(0x00, 0xff, 0x2f, 0x00);

  return [...asciiBytes('MTrk'), ...uint32BE(body.length), ...body];
}

/**
 * Generates the multitrack MIDI fixture required by Section 9 & 18.1.5:
 * - Format 1, 480 PPQ
 * - Tempo map: 120 BPM (500,000 µs/qn) at tick 0 -> 60 BPM (1,000,000 µs/qn) at tick 480
 *   => tick 0 = 0.0 s, tick 480 = 0.5 s, tick 960 = 1.5 s
 * - Track 0: Empty Conductor/Tempo track (0 notes)
 * - Track 1: Drum track on channel 10 (index 9) so default selection skips drums
 * - Track 2: Kalimba Melody & Chord track on channel 1 (index 0):
 *     * tick 0 (0.0 s): C4 (60), dur 240 ticks (0.25 s)
 *     * tick 480 (0.5 s): Chord C4 (60) + E4 (64), dur 240 ticks (0.5 s at 60 BPM)
 *     * tick 960 (1.5 s): C#4 (61, accidental -> unplayable by default), dur 240 ticks (0.5 s)
 *     * tick 1200 (2.0 s): C3 (48, octave-fold -> C4), dur 240 ticks (0.5 s)
 */
export function buildMultitrackTempoChangeMidi(): ArrayBuffer {
  const ppq = 480;

  // SMF Format 1 Conductor Track: Tempo changes (parsed into midi.header.tempos by @tonejs/midi)
  const conductorTrack = buildTrackChunk(
    [
      { tick: 0, data: [0xff, 0x51, 0x03, ...uint24BE(500_000)] }, // 120 BPM
      { tick: 480, data: [0xff, 0x51, 0x03, ...uint24BE(1_000_000)] }, // 60 BPM
    ],
    'TempoConductor',
  );

  // Instrument Track 0 in midi.tracks: Empty track (program change only, 0 notes)
  const emptyInstrumentTrack = buildTrackChunk(
    [{ tick: 0, data: [0xc1, 0x00] }],
    'EmptyPiano',
  );

  // Instrument Track 1 in midi.tracks: Percussion channel 10 (0x99 / 0x89)
  const drumTrack = buildTrackChunk(
    [
      { tick: 0, data: [0x99, 36, 90] },
      { tick: 120, data: [0x89, 36, 0] },
    ],
    'Percussion',
  );

  // Instrument Track 2 in midi.tracks: Melody + chord + accidental + octave note on channel 1
  const melodyTrack = buildTrackChunk(
    [
      // Note 1 at tick 0 -> 0.0 s
      { tick: 0, data: [0x90, 60, 100] },
      { tick: 240, data: [0x80, 60, 0] },
      // Chord at tick 480 -> 0.5 s (C4 + E4)
      { tick: 480, data: [0x90, 60, 96] },
      { tick: 480, data: [0x90, 64, 96] },
      { tick: 720, data: [0x80, 60, 0] },
      { tick: 720, data: [0x80, 64, 0] },
      // Accidental C#4 (61) at tick 960 -> 1.5 s
      { tick: 960, data: [0x90, 61, 90] },
      { tick: 1200, data: [0x80, 61, 0] },
      // Low C3 (48) at tick 1200 -> 2.0 s
      { tick: 1200, data: [0x90, 48, 92] },
      { tick: 1440, data: [0x80, 48, 0] },
    ],
    'KalimbaLead',
  );

  const header = [
    ...asciiBytes('MThd'),
    ...uint32BE(6),
    ...uint16BE(1), // Format 1
    ...uint16BE(4), // 1 conductor + 3 instrument tracks
    ...uint16BE(ppq),
  ];

  const allBytes = new Uint8Array([
    ...header,
    ...conductorTrack,
    ...emptyInstrumentTrack,
    ...drumTrack,
    ...melodyTrack,
  ]);
  return allBytes.buffer;
}

export function buildAllEmptyTracksMidi(): ArrayBuffer {
  const emptyTrack = buildTrackChunk([], 'EmptyOnly');
  const header = [
    ...asciiBytes('MThd'),
    ...uint32BE(6),
    ...uint16BE(1),
    ...uint16BE(1),
    ...uint16BE(480),
  ];
  return new Uint8Array([...header, ...emptyTrack]).buffer;
}
