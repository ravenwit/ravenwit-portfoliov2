import { describe, expect, it } from 'vitest';
import { TabNote } from '../../src/domain/types';
import { PracticeMatcher } from '../../src/practice/matcher';

function makePracticeNote(
  id: string,
  startSec: number,
  midi: number | null,
  status: TabNote['mappingStatus'] = 'exact',
): TabNote {
  return {
    id,
    sourceNoteId: `src-${id}`,
    startSec,
    durationSec: 0.3,
    originalMidi: midi ?? 61,
    requestedMidi: midi ?? 61,
    playableMidi: midi,
    tineId: midi === 60 ? 'C4' : midi === 64 ? 'E4' : midi === 67 ? 'G4' : null,
    mappingStatus: status,
    confidence: null,
    velocity: 0.8,
    edited: false,
  };
}

describe('PracticeMatcher onset matching & real-time scoring (Section 12.3 & 18.1.7)', () => {
  it('shows — when zero attempts have been made, excludes chords & unplayable notes, and matches at most one note per onset', () => {
    const notes: TabNote[] = [
      makePracticeNote('solo1', 1.0, 60),
      makePracticeNote('solo2', 1.15, 60), // > 30ms later so not a chord, both within ±250ms of 1.08s
      makePracticeNote('chordA', 2.0, 60),
      makePracticeNote('chordB', 2.01, 64), // within 30ms -> chord -> unscored
      makePracticeNote('unplayable1', 3.0, null, 'unplayable'),
    ];

    const matcher = new PracticeMatcher(notes);
    const initial = matcher.getSummary();
    expect(initial.accuracyDisplay).toBe('—');
    expect(initial.scoreableCount).toBe(2);
    expect(initial.unscoredCount).toBe(3);

    // Equidistant onset between 1.00 and 1.15 is at 1.075s (75ms away from both) -> tie-break picks earlier solo1
    const hit1 = matcher.registerUserOnset({
      midi: 60,
      songTimeSec: 1.075,
      playbackRate: 1,
      source: 'virtual',
    });
    expect(hit1?.kind).toBe('hit');
    if (hit1?.kind === 'hit') {
      expect(hit1.noteId).toBe('solo1');
      expect(hit1.grade).toBe('great');
    }

    // Only 1 note matched; solo2 is still pending!
    expect(matcher.getSummary().matchedCount).toBe(1);
    expect(matcher.getSummary().pendingCount).toBe(1);
  });

  it('grades ±100 ms as great, +200 ms as good, beyond ±250 ms as missed, and wrong pitches do not consume expected notes', () => {
    const notes = [
      makePracticeNote('n1', 1.0, 60),
      makePracticeNote('n2', 2.0, 64),
      makePracticeNote('n3', 3.0, 67),
    ];

    const matcher = new PracticeMatcher(notes);

    // Wrong pitch at 0.98s does NOT consume n1
    const wrong = matcher.registerUserOnset({
      midi: 72,
      songTimeSec: 0.98,
      playbackRate: 1,
      source: 'virtual',
    });
    expect(wrong?.kind).toBe('wrong-note');
    expect(matcher.getSummary().noteStates['n1']).toBe('pending');

    // Correct pitch at 1.08s (+80 ms <= 100 ms) -> great
    const g1 = matcher.registerUserOnset({
      midi: 60,
      songTimeSec: 1.08,
      playbackRate: 1,
      source: 'mic',
      confidence: 0.92,
    });
    expect(g1?.kind === 'hit' && g1.grade).toBe('great');

    // Correct pitch at 2.20s (+200 ms <= 250 ms) -> good
    const g2 = matcher.registerUserOnset({
      midi: 64,
      songTimeSec: 2.2,
      playbackRate: 1,
      source: 'mic',
      confidence: 0.9,
    });
    expect(g2?.kind === 'hit' && g2.grade).toBe('good');

    // Advance past +250 ms on n3 (at 3.30s -> +300 ms) -> missed
    matcher.advanceTime(3.3, 1);
    const finalSummary = matcher.getSummary();
    expect(finalSummary.greatCount).toBe(1);
    expect(finalSummary.goodCount).toBe(1);
    expect(finalSummary.matchedCount).toBe(2);
    expect(finalSummary.missedCount).toBe(1);
    expect(finalSummary.accuracyDisplay).toBe('67%');
  });

  it('computes real-time tolerance at slower playback rates (0.5x) and respects calibration offset', () => {
    const notes = [makePracticeNote('slow1', 1.0, 60), makePracticeNote('slow2', 2.0, 64)];
    const matcher = new PracticeMatcher(notes);

    // At 0.5x speed, +0.10 s source-time delta = +200 ms real playback time -> 'good' (NOT 'great'!)
    const hitSlow = matcher.registerUserOnset({
      midi: 60,
      songTimeSec: 1.1,
      playbackRate: 0.5,
      source: 'virtual',
    });
    expect(hitSlow?.kind).toBe('hit');
    if (hitSlow?.kind === 'hit') {
      expect(hitSlow.realDeltaMs).toBe(200);
      expect(hitSlow.grade).toBe('good');
    }

    // With +120 ms input latency calibration offset, playing at +200 ms raw real delta becomes +80 ms -> 'great'
    matcher.setCalibrationOffsetMs(120);
    const calibratedHit = matcher.registerUserOnset({
      midi: 64,
      songTimeSec: 2.1, // +0.10 s / 0.5 = +200 ms raw - 120 ms cal = +80 ms
      playbackRate: 0.5,
      source: 'mic',
      confidence: 0.95,
    });
    expect(calibratedHit?.kind === 'hit' && calibratedHit.grade).toBe('great');
  });
});
