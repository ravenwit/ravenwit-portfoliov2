import { describe, expect, it } from 'vitest';
import {
  BackingHandle,
  BackingSegmentSpec,
  TransportAudioBackend,
  TransportController,
} from '../../src/audio/transport';
import { ScheduledVoiceHandle } from '../../src/audio/synth';
import { TabNote } from '../../src/domain/types';

class FakeClockBackend implements TransportAudioBackend {
  public currentTime = 0;
  public state: 'running' | 'suspended' | 'closed' | 'interrupted' = 'running';
  public scheduledEvents: Array<{
    noteId: string;
    whenContextSec: number;
    canceledAt: number | null;
  }> = [];
  public backingSegments: Array<BackingSegmentSpec & { stoppedAt: number | null }> = [];

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public getState(): 'running' | 'suspended' | 'closed' | 'interrupted' {
    return this.state;
  }

  public scheduleSynthNote(params: {
    note: TabNote;
    whenContextSec: number;
    durationSec: number;
  }): ScheduledVoiceHandle {
    const record = {
      noteId: params.note.id,
      whenContextSec: params.whenContextSec,
      canceledAt: null as number | null,
    };
    this.scheduledEvents.push(record);
    return {
      cancel: (nowCtxSec: number) => {
        // Only cancel if it had not yet sounded before nowCtxSec
        if (record.whenContextSec > nowCtxSec + 1e-6) {
          record.canceledAt = nowCtxSec;
        }
      },
    };
  }

  public startBackingSegment(spec: BackingSegmentSpec): BackingHandle | null {
    const entry = { ...spec, stoppedAt: null as number | null };
    this.backingSegments.push(entry);
    return {
      stop: (nowCtxSec: number) => {
        entry.stoppedAt = nowCtxSec;
      },
    };
  }
}

function makeNote(id: string, startSec: number, midi = 60): TabNote {
  return {
    id,
    sourceNoteId: `s-${id}`,
    startSec,
    durationSec: 0.2,
    originalMidi: midi,
    requestedMidi: midi,
    playableMidi: midi,
    tineId: 'C4',
    mappingStatus: 'exact',
    confidence: null,
    velocity: 0.8,
    edited: false,
  };
}

function stepClock(
  clock: FakeClockBackend,
  transport: TransportController,
  totalRealSeconds: number,
  stepSec = 0.025,
): void {
  const steps = Math.round(totalRealSeconds / stepSec);
  for (let i = 0; i < steps; i++) {
    clock.currentTime = Number((clock.currentTime + stepSec).toFixed(6));
    transport.tick();
  }
}

describe('TransportController with fake audio clock (Section 11 & 18.1.6)', () => {
  it('advances 1.0 source second over 2.0 real seconds at 0.5x and preserves position on pause/rate change/seek', () => {
    const clock = new FakeClockBackend();
    const transport = new TransportController(clock, {}, { useAutoInterval: false });
    transport.setProjectTimeline({
      tabNotes: [makeNote('n0', 0.0), makeNote('n1', 0.5), makeNote('n2', 1.0)],
      durationSec: 4.0,
      hasBackingBuffer: false,
      playbackRate: 0.5,
    });

    transport.play();
    stepClock(clock, transport, 2.0);
    expect(transport.getSongTime()).toBeCloseTo(1.0, 4);

    // Pause preserves song position
    transport.pause();
    clock.currentTime += 5.0;
    expect(transport.getSongTime()).toBeCloseTo(1.0, 4);

    // Changing rate while paused preserves position
    transport.setPlaybackRate(1.25);
    expect(transport.getSongTime()).toBeCloseTo(1.0, 4);

    // Stop resets to 0
    transport.stop();
    expect(transport.getSongTime()).toBe(0);
  });

  it('fires each scheduled note once per pass, cancels future scheduled events on seek, and clamps at duration', () => {
    const clock = new FakeClockBackend();
    const transport = new TransportController(clock, {}, { useAutoInterval: false });
    const notes = [makeNote('n1', 0.05), makeNote('n2', 0.5), makeNote('n3', 1.5)];

    transport.setProjectTimeline({
      tabNotes: notes,
      durationSec: 2.0,
      hasBackingBuffer: false,
      playbackRate: 1,
    });

    transport.play();
    // At t=0, n1 (0.05s <= 0.10s look-ahead) is already scheduled
    expect(clock.scheduledEvents.filter((e) => e.noteId === 'n1')).toHaveLength(1);

    // Seek immediately at t=0.01 (before n1 sounded at 0.05) to 1.0s -> n1 must be canceled and n2 skipped
    clock.currentTime = 0.01;
    transport.seek(1.0);
    expect(clock.scheduledEvents[0]?.canceledAt).toBeCloseTo(0.01, 4);

    // Play through to end (another 1.2s reaches duration 2.0s and pauses at 2.0s)
    stepClock(clock, transport, 1.2);
    expect(transport.isCurrentlyPlaying()).toBe(false);
    expect(transport.getSongTime()).toBeCloseTo(2.0, 4);

    const activeUnCanceled = clock.scheduledEvents.filter((e) => e.canceledAt === null);
    expect(activeUnCanceled.map((e) => e.noteId)).toEqual(['n3']);
  });

  it('wraps half-open loop [1.0, 2.0) to start and never triggers a boundary note at loopEnd (2.0s)', () => {
    const clock = new FakeClockBackend();
    const wraps: number[] = [];
    const transport = new TransportController(
      clock,
      { onLoopWrap: (s) => wraps.push(s) },
      { useAutoInterval: false },
    );

    const notes = [
      makeNote('before', 0.5),
      makeNote('loopStart', 1.0),
      makeNote('loopMid', 1.5),
      makeNote('loopEndBoundary', 2.0),
    ];

    transport.setProjectTimeline({
      tabNotes: notes,
      durationSec: 4.0,
      hasBackingBuffer: false,
      playbackRate: 1,
      loopEnabled: true,
      loopStartSec: 1.0,
      loopEndSec: 2.0,
    });

    // Starting outside loop [1.0, 2.0) seeks to loopStart (1.0) on Play
    transport.play();
    expect(transport.getSongTime()).toBeCloseTo(1.0, 4);

    // Advance 2.3 seconds -> covers Pass 1 [1.0, 2.0), Pass 2 [1.0, 2.0), and 0.3s into Pass 3
    stepClock(clock, transport, 2.3);

    expect(wraps.length).toBe(2);
    expect(transport.getSongTime()).toBeCloseTo(1.3, 3);

    const soundedIds = clock.scheduledEvents
      .filter((e) => e.canceledAt === null)
      .map((e) => e.noteId);

    // loopEndBoundary (2.0s) and before (0.5s) must NEVER trigger inside [1.0, 2.0)
    expect(soundedIds).not.toContain('loopEndBoundary');
    expect(soundedIds).not.toContain('before');

    // loopStart fired in Pass 1, Pass 2, and Pass 3 (3 times); loopMid fired in Pass 1 and Pass 2 (2 times)
    expect(soundedIds.filter((id) => id === 'loopStart')).toHaveLength(3);
    expect(soundedIds.filter((id) => id === 'loopMid')).toHaveLength(2);
  });

  it('automatically mutes audio backing at speeds != 1x unless pitch-shifted override is explicitly enabled', () => {
    const clock = new FakeClockBackend();
    const transport = new TransportController(clock, {}, { useAutoInterval: false });
    transport.setProjectTimeline({
      tabNotes: [makeNote('n1', 0.2)],
      durationSec: 3.0,
      hasBackingBuffer: true,
      playbackRate: 1,
    });

    transport.play();
    expect(transport.getSnapshot().isBackingMutedBySpeed).toBe(false);
    expect(clock.backingSegments[clock.backingSegments.length - 1]?.audible).toBe(true);

    // Switch to 0.75x -> muted by default with explicit message
    transport.setPlaybackRate(0.75);
    const snapSlow = transport.getSnapshot();
    expect(snapSlow.isBackingMutedBySpeed).toBe(true);
    expect(snapSlow.backingStatusLabel).toContain(
      'Original backing muted: speed changes also change its pitch',
    );
    expect(clock.backingSegments[clock.backingSegments.length - 1]?.audible).toBe(false);

    // Opt in to pitch-shifted backing -> audible again
    transport.setAllowPitchShiftedBacking(true);
    expect(clock.backingSegments[clock.backingSegments.length - 1]?.audible).toBe(true);
  });
});
