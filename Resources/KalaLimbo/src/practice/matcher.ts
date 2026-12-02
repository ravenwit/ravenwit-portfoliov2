import { getChordNoteIds, isNoteScoreable } from '../domain/notes';
import { midiToNoteName } from '../domain/tuning';
import { HitGrade, NotePracticeState, TabNote } from '../domain/types';

export const GREAT_WINDOW_REAL_SEC = 0.1; // ±100 ms
export const GOOD_WINDOW_REAL_SEC = 0.25; // ±250 ms
export const MIN_CALIBRATION_MS = -300;
export const MAX_CALIBRATION_MS = 300;

export type PracticeInputSource = 'mic' | 'virtual';

export type PracticeUserEvent = {
  midi: number;
  songTimeSec: number;
  playbackRate: number;
  source: PracticeInputSource;
  confidence?: number | null;
};

export type PracticeFeedbackEvent =
  | {
      kind: 'hit';
      noteId: string;
      midi: number;
      noteName: string;
      grade: HitGrade;
      realDeltaMs: number;
      songTimeSec: number;
    }
  | {
      kind: 'wrong-note';
      midi: number;
      noteName: string;
      songTimeSec: number;
    };

export type PracticeSummary = {
  passIndex: number;
  scoreableCount: number;
  unscoredCount: number;
  matchedCount: number;
  greatCount: number;
  goodCount: number;
  missedCount: number;
  pendingCount: number;
  accuracyRatio: number | null;
  accuracyDisplay: string; // '—' if denominator is 0, else e.g. '85.0%'
  noteStates: Record<string, NotePracticeState>;
  lastFeedback: PracticeFeedbackEvent | null;
};

export function clampCalibrationMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(MIN_CALIBRATION_MS, Math.min(MAX_CALIBRATION_MS, Math.round(ms)));
}

export class PracticeMatcher {
  private tabNotes: TabNote[] = [];
  private chordIds: Set<string> = new Set();
  private states: Map<string, NotePracticeState> = new Map();
  private eligibleInPass: Set<string> = new Set();
  private calibrationOffsetMs = 0;
  private passIndex = 0;
  private lastFeedback: PracticeFeedbackEvent | null = null;

  constructor(tabNotes: readonly TabNote[] = [], calibrationOffsetMs = 0) {
    this.calibrationOffsetMs = clampCalibrationMs(calibrationOffsetMs);
    this.setTabNotes(tabNotes);
  }

  public setCalibrationOffsetMs(offsetMs: number): void {
    this.calibrationOffsetMs = clampCalibrationMs(offsetMs);
  }

  public getCalibrationOffsetMs(): number {
    return this.calibrationOffsetMs;
  }

  public setTabNotes(tabNotes: readonly TabNote[]): void {
    this.tabNotes = [...tabNotes];
    this.chordIds = getChordNoteIds(this.tabNotes);
    this.resetAttempt(0, null);
  }

  /**
   * Resets the entire attempt (e.g. on Play from Stopped or Stop).
   */
  public resetAttempt(startSongSec = 0, loopEndSec: number | null = null): void {
    this.passIndex = 1;
    this.lastFeedback = null;
    this.states.clear();
    this.eligibleInPass.clear();

    const endBound = loopEndSec ?? Infinity;
    for (const note of this.tabNotes) {
      if (!isNoteScoreable(note, this.chordIds)) {
        this.states.set(note.id, 'unscored');
      } else {
        this.states.set(note.id, 'pending');
        if (note.startSec >= startSongSec - 1e-6 && note.startSec < endBound) {
          this.eligibleInPass.add(note.id);
        }
      }
    }
  }

  /**
   * Starts a new scoring pass on seek or loop wrap for events in [passStartSec, loopEndSec).
   */
  public startNewPass(passStartSec: number, loopEndSec: number | null = null): void {
    this.passIndex += 1;
    this.eligibleInPass.clear();
    const endBound = loopEndSec ?? Infinity;

    for (const note of this.tabNotes) {
      if (!isNoteScoreable(note, this.chordIds)) {
        this.states.set(note.id, 'unscored');
        continue;
      }
      if (note.startSec >= passStartSec - 1e-6 && note.startSec < endBound) {
        this.states.set(note.id, 'pending');
        this.eligibleInPass.add(note.id);
      }
    }
  }

  /**
   * Marks any still-pending eligible expectation as 'missed' once its +250 ms real-time window has elapsed.
   */
  public advanceTime(currentSongSec: number, playbackRate: number): boolean {
    const rate = playbackRate > 0 ? playbackRate : 1;
    const calSec = this.calibrationOffsetMs / 1000;
    let changed = false;

    for (const note of this.tabNotes) {
      if (!this.eligibleInPass.has(note.id)) continue;
      if (this.states.get(note.id) !== 'pending') continue;

      const realDeltaSec = (currentSongSec - note.startSec) / rate - calSec;
      if (realDeltaSec > GOOD_WINDOW_REAL_SEC + 1e-9) {
        this.states.set(note.id, 'missed');
        changed = true;
      }
    }

    return changed;
  }

  /**
   * Processes a single detected pitch or virtual-tine onset.
   * Matches at most one scoreable, pending expected note with the same playableMidi within ±250 ms real time.
   */
  public registerUserOnset(event: PracticeUserEvent): PracticeFeedbackEvent | null {
    const rate = event.playbackRate > 0 ? event.playbackRate : 1;
    const calSec = this.calibrationOffsetMs / 1000;

    // First expire any notes already past +250 ms at this moment
    this.advanceTime(event.songTimeSec, rate);

    let bestNote: TabNote | null = null;
    let bestAbsDelta = Infinity;
    let bestSignedDelta = 0;

    for (const note of this.tabNotes) {
      if (!this.eligibleInPass.has(note.id)) continue;
      if (this.states.get(note.id) !== 'pending') continue;
      if (note.playableMidi !== event.midi) continue;

      const signedRealDelta = (event.songTimeSec - note.startSec) / rate - calSec;
      const absDelta = Math.abs(signedRealDelta);

      if (absDelta <= GOOD_WINDOW_REAL_SEC + 1e-9) {
        if (
          absDelta < bestAbsDelta - 1e-9 ||
          (Math.abs(absDelta - bestAbsDelta) <= 1e-9 &&
            bestNote !== null &&
            note.startSec < bestNote.startSec)
        ) {
          bestNote = note;
          bestAbsDelta = absDelta;
          bestSignedDelta = signedRealDelta;
        }
      }
    }

    if (bestNote) {
      const grade: HitGrade =
        bestAbsDelta <= GREAT_WINDOW_REAL_SEC + 1e-9 ? 'great' : 'good';
      this.states.set(bestNote.id, grade);

      const feedback: PracticeFeedbackEvent = {
        kind: 'hit',
        noteId: bestNote.id,
        midi: event.midi,
        noteName: midiToNoteName(event.midi),
        grade,
        realDeltaMs: Math.round(bestSignedDelta * 1000),
        songTimeSec: event.songTimeSec,
      };
      this.lastFeedback = feedback;
      return feedback;
    }

    // Do not count low-confidence microphone uncertainty as a definitive wrong note
    if (event.source === 'mic' && (event.confidence ?? 0) < 0.85) {
      return null;
    }

    const wrongFeedback: PracticeFeedbackEvent = {
      kind: 'wrong-note',
      midi: event.midi,
      noteName: midiToNoteName(event.midi),
      songTimeSec: event.songTimeSec,
    };
    this.lastFeedback = wrongFeedback;
    return wrongFeedback;
  }

  public getSummary(): PracticeSummary {
    let scoreableCount = 0;
    let unscoredCount = 0;
    let greatCount = 0;
    let goodCount = 0;
    let missedCount = 0;
    let pendingCount = 0;
    const noteStates: Record<string, NotePracticeState> = {};

    for (const note of this.tabNotes) {
      const st = this.states.get(note.id) ?? 'pending';
      noteStates[note.id] = st;
      if (st === 'unscored') {
        unscoredCount += 1;
      } else {
        scoreableCount += 1;
        if (st === 'great') greatCount += 1;
        else if (st === 'good') goodCount += 1;
        else if (st === 'missed') missedCount += 1;
        else pendingCount += 1;
      }
    }

    const matchedCount = greatCount + goodCount;
    const denom = matchedCount + missedCount;
    const accuracyRatio = denom > 0 ? matchedCount / denom : null;
    const accuracyDisplay =
      accuracyRatio !== null ? `${Math.round(accuracyRatio * 100)}%` : '—';

    return {
      passIndex: this.passIndex,
      scoreableCount,
      unscoredCount,
      matchedCount,
      greatCount,
      goodCount,
      missedCount,
      pendingCount,
      accuracyRatio,
      accuracyDisplay,
      noteStates,
      lastFeedback: this.lastFeedback,
    };
  }
}
