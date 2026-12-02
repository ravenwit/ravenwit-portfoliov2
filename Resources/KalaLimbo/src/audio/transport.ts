import {
  ALLOWED_PLAYBACK_SPEEDS,
  MIN_LOOP_SPAN_SEC,
  validateLoopBounds,
  ValidationResult,
} from '../domain/notes';
import { TabNote } from '../domain/types';
import { ScheduledVoiceHandle, SharedAudioEngine } from './synth';

export const SCHEDULER_INTERVAL_MS = 25;
export const LOOK_AHEAD_CONTEXT_SEC = 0.1; // 100 ms look-ahead

export type BackingSegmentSpec = {
  whenContextSec: number;
  bufferOffsetSec: number;
  stopAtContextSec: number | null;
  playbackRate: number;
  audible: boolean;
};

export type BackingHandle = {
  stop: (nowContextSec: number) => void;
};

export interface TransportAudioBackend {
  getCurrentTime(): number;
  getState(): 'running' | 'suspended' | 'closed' | 'interrupted';
  scheduleSynthNote(params: {
    note: TabNote;
    whenContextSec: number;
    durationSec: number;
  }): ScheduledVoiceHandle | null;
  startBackingSegment(spec: BackingSegmentSpec): BackingHandle | null;
}

export type TransportSnapshot = {
  isPlaying: boolean;
  songTimeSec: number;
  durationSec: number;
  playbackRate: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  hasBackingBuffer: boolean;
  allowPitchShiftedBacking: boolean;
  isBackingMutedBySpeed: boolean;
  backingStatusLabel: string;
  suspendedStatus: string | null;
};

export type TransportCallbacks = {
  onStateChange?: (snapshot: TransportSnapshot) => void;
  onLoopWrap?: (loopStartSec: number) => void;
  onSeek?: (newSongTimeSec: number) => void;
  onNoteScheduled?: (note: TabNote, whenContextSec: number) => void;
};

export class TransportController {
  private backend: TransportAudioBackend;
  private callbacks: TransportCallbacks;
  private tabNotes: TabNote[] = [];
  private durationSec = 4.0;
  private hasBackingBuffer = false;

  private isPlaying = false;
  private anchorContextTime = 0;
  private sourceOffset = 0;
  private passStartSongSec = 0;
  private playbackRate = 1;

  private loopEnabled = false;
  private loopStartSec = 0;
  private loopEndSec = 4.0;

  private allowPitchShiftedBacking = false;
  private suspendedStatus: string | null = null;

  private generation = 0;
  private scheduledNoteIds = new Set<string>();
  private activeVoices: ScheduledVoiceHandle[] = [];
  private activeBacking: BackingHandle | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private useAutoInterval: boolean;

  constructor(
    backend: TransportAudioBackend,
    callbacks: TransportCallbacks = {},
    options: { useAutoInterval?: boolean } = {},
  ) {
    this.backend = backend;
    this.callbacks = callbacks;
    this.useAutoInterval = options.useAutoInterval ?? true;
  }

  public setProjectTimeline(params: {
    tabNotes: readonly TabNote[];
    durationSec: number;
    hasBackingBuffer: boolean;
    playbackRate?: number;
    loopEnabled?: boolean;
    loopStartSec?: number;
    loopEndSec?: number;
  }): void {
    this.tabNotes = [...params.tabNotes];
    this.durationSec = Math.max(1.0, params.durationSec);
    this.hasBackingBuffer = params.hasBackingBuffer;

    if (params.playbackRate !== undefined) {
      this.playbackRate = this.normalizeRate(params.playbackRate);
    }
    if (params.loopStartSec !== undefined && params.loopEndSec !== undefined) {
      const clampedStart = Math.max(
        0,
        Math.min(params.loopStartSec, this.durationSec - MIN_LOOP_SPAN_SEC),
      );
      const clampedEnd = Math.max(
        clampedStart + MIN_LOOP_SPAN_SEC,
        Math.min(params.loopEndSec, this.durationSec),
      );
      this.loopStartSec = clampedStart;
      this.loopEndSec = clampedEnd;
    } else if (this.loopEndSec > this.durationSec) {
      this.loopEndSec = this.durationSec;
      this.loopStartSec = Math.max(0, Math.min(this.loopStartSec, this.loopEndSec - MIN_LOOP_SPAN_SEC));
    }

    if (params.loopEnabled !== undefined) {
      this.loopEnabled = params.loopEnabled;
    }

    if (this.sourceOffset > this.durationSec) {
      this.sourceOffset = this.durationSec;
    }

    if (this.isPlaying) {
      const currentPos = this.getSongTime();
      this.reanchorPlayingSegment(currentPos, false);
    } else {
      this.emitChange();
    }
  }

  public updateTabNotesLive(tabNotes: readonly TabNote[], durationSec: number): void {
    this.tabNotes = [...tabNotes];
    this.durationSec = Math.max(1.0, durationSec);
    if (this.loopEndSec > this.durationSec) {
      this.loopEndSec = this.durationSec;
      this.loopStartSec = Math.max(0, Math.min(this.loopStartSec, this.loopEndSec - MIN_LOOP_SPAN_SEC));
    }
    if (this.isPlaying) {
      const pos = this.getSongTime();
      this.reanchorPlayingSegment(pos, false);
    } else {
      this.sourceOffset = Math.min(this.sourceOffset, this.durationSec);
      this.emitChange();
    }
  }

  private normalizeRate(rate: number): number {
    if ((ALLOWED_PLAYBACK_SPEEDS as readonly number[]).includes(rate)) {
      return rate;
    }
    return 1;
  }

  public getSongTime(): number {
    if (!this.isPlaying) {
      return Math.max(0, Math.min(this.durationSec, this.sourceOffset));
    }
    const now = this.backend.getCurrentTime();
    const raw = this.sourceOffset + (now - this.anchorContextTime) * this.playbackRate;
    if (this.loopEnabled) {
      const span = this.loopEndSec - this.loopStartSec;
      if (span >= MIN_LOOP_SPAN_SEC && raw >= this.loopEndSec) {
        const elapsed = raw - this.loopStartSec;
        return this.loopStartSec + (elapsed % span);
      }
      return Math.max(0, Math.min(this.durationSec, raw));
    }
    return Math.max(0, Math.min(this.durationSec, raw));
  }

  public isCurrentlyPlaying(): boolean {
    return this.isPlaying;
  }

  public play(): void {
    if (this.isPlaying) return;
    this.suspendedStatus = null;

    let startPos = this.sourceOffset;
    if (this.loopEnabled) {
      if (startPos < this.loopStartSec || startPos >= this.loopEndSec) {
        startPos = this.loopStartSec;
      }
    } else if (startPos >= this.durationSec - 1e-4) {
      startPos = 0;
    }

    this.isPlaying = true;
    this.reanchorPlayingSegment(startPos, false);
    this.startTimer();
    this.emitChange();
  }

  public pause(): void {
    if (!this.isPlaying) return;
    const captured = this.getSongTime();
    this.isPlaying = false;
    this.sourceOffset = captured;
    this.stopTimer();
    this.cancelScheduledAudio();
    this.emitChange();
  }

  public stop(): void {
    this.isPlaying = false;
    this.sourceOffset = 0;
    this.passStartSongSec = 0;
    this.suspendedStatus = null;
    this.stopTimer();
    this.cancelScheduledAudio();
    this.emitChange();
  }

  public seek(targetSec: number): void {
    const clamped = Math.max(
      0,
      Math.min(this.durationSec, Number.isFinite(targetSec) ? targetSec : 0),
    );
    if (this.isPlaying) {
      this.reanchorPlayingSegment(clamped, true);
    } else {
      this.sourceOffset = clamped;
      this.passStartSongSec = clamped;
    }
    this.callbacks.onSeek?.(clamped);
    this.emitChange();
  }

  public setPlaybackRate(rate: number): void {
    const nextRate = this.normalizeRate(rate);
    if (nextRate === this.playbackRate) return;

    if (this.isPlaying) {
      const currentPos = this.getSongTime();
      this.playbackRate = nextRate;
      this.reanchorPlayingSegment(currentPos, false);
    } else {
      this.playbackRate = nextRate;
    }
    this.emitChange();
  }

  public setAllowPitchShiftedBacking(allow: boolean): void {
    if (this.allowPitchShiftedBacking === allow) return;
    this.allowPitchShiftedBacking = allow;
    if (this.isPlaying) {
      const pos = this.getSongTime();
      this.reanchorPlayingSegment(pos, false);
    }
    this.emitChange();
  }

  public configureLoop(params: {
    enabled: boolean;
    startSec: number;
    endSec: number;
  }): ValidationResult<true> {
    const check = validateLoopBounds(params.startSec, params.endSec, this.durationSec);
    if (!check.ok) {
      return check;
    }

    const currentPos = this.getSongTime();
    this.loopEnabled = params.enabled;
    this.loopStartSec = check.value.loopStartSec;
    this.loopEndSec = check.value.loopEndSec;

    if (this.isPlaying) {
      let nextPos = currentPos;
      if (this.loopEnabled && (nextPos < this.loopStartSec || nextPos >= this.loopEndSec)) {
        nextPos = this.loopStartSec;
      }
      this.reanchorPlayingSegment(nextPos, false);
    }
    this.emitChange();
    return { ok: true, value: true };
  }

  public handleContextSuspensionOrThrottle(reason: string): void {
    if (!this.isPlaying) return;
    const pos = this.getSongTime();
    this.isPlaying = false;
    this.sourceOffset = pos;
    this.suspendedStatus = reason;
    this.stopTimer();
    this.cancelScheduledAudio();
    this.emitChange();
  }

  /**
   * Advances scheduling window and handles loop wraps / song end.
   * Safe to call on a 25 ms timer or explicitly in deterministic unit tests.
   */
  public tick(): void {
    if (!this.isPlaying) return;

    const backendState = this.backend.getState();
    if (backendState === 'suspended' || backendState === 'interrupted') {
      this.handleContextSuspensionOrThrottle(
        'Playback paused because browser audio was suspended in the background. Press Play to continue.',
      );
      return;
    }

    const nowCtx = this.backend.getCurrentTime();

    if (this.loopEnabled) {
      const span = this.loopEndSec - this.loopStartSec;
      const wrapCtxTime =
        this.anchorContextTime + (this.loopEndSec - this.sourceOffset) / this.playbackRate;

      if (nowCtx >= wrapCtxTime - 1e-9 && span >= MIN_LOOP_SPAN_SEC) {
        const rawElapsedPastLoopStart =
          this.sourceOffset -
          this.loopStartSec +
          (nowCtx - this.anchorContextTime) * this.playbackRate;
        const completedWraps = Math.max(
          1,
          Math.floor((rawElapsedPastLoopStart + 1e-9) / span),
        );
        const exactWrapAnchorCtx =
          this.anchorContextTime +
          (this.loopEndSec - this.sourceOffset + (completedWraps - 1) * span) /
            this.playbackRate;

        this.cancelScheduledAudio();
        this.generation += 1;
        this.scheduledNoteIds.clear();
        this.anchorContextTime = exactWrapAnchorCtx;
        this.sourceOffset = this.loopStartSec;
        this.passStartSongSec = this.loopStartSec;

        const currentWrappedSongPos =
          this.loopStartSec + (nowCtx - exactWrapAnchorCtx) * this.playbackRate;
        const nextWrapCtx = exactWrapAnchorCtx + span / this.playbackRate;
        this.scheduleBackingFrom(nowCtx, currentWrappedSongPos, nextWrapCtx);

        this.callbacks.onLoopWrap?.(this.loopStartSec);
        this.emitChange();
      }

      this.scheduleWindowInLoop(nowCtx);
      return;
    }

    // Non-looping mode
    const endCtxTime =
      this.anchorContextTime + (this.durationSec - this.sourceOffset) / this.playbackRate;

    this.scheduleWindowNonLoop(nowCtx);

    if (nowCtx >= endCtxTime - 1e-9) {
      this.isPlaying = false;
      this.sourceOffset = this.durationSec;
      this.stopTimer();
      this.cancelBackingOnly();
      this.emitChange();
    }
  }

  private reanchorPlayingSegment(songPosSec: number, skipExactPastCheck: boolean): void {
    const nowCtx = this.backend.getCurrentTime();
    this.cancelScheduledAudio();
    this.generation += 1;
    this.scheduledNoteIds.clear();
    this.anchorContextTime = nowCtx;
    this.sourceOffset = songPosSec;
    this.passStartSongSec = skipExactPastCheck ? songPosSec : songPosSec;

    const boundaryStopCtx = this.loopEnabled
      ? nowCtx + (this.loopEndSec - songPosSec) / this.playbackRate
      : nowCtx + (this.durationSec - songPosSec) / this.playbackRate;

    this.scheduleBackingFrom(nowCtx, songPosSec, boundaryStopCtx);
    this.tick();
  }

  private isBackingAudible(): boolean {
    if (!this.hasBackingBuffer) return false;
    if (this.playbackRate === 1) return true;
    return this.allowPitchShiftedBacking;
  }

  private scheduleBackingFrom(
    whenCtxSec: number,
    bufferOffsetSec: number,
    stopAtContextSec: number | null,
  ): void {
    this.cancelBackingOnly();
    if (!this.hasBackingBuffer) return;
    if (stopAtContextSec !== null && stopAtContextSec <= whenCtxSec + 1e-4) return;

    this.activeBacking = this.backend.startBackingSegment({
      whenContextSec: whenCtxSec,
      bufferOffsetSec: Math.max(0, bufferOffsetSec),
      stopAtContextSec,
      playbackRate: this.playbackRate,
      audible: this.isBackingAudible(),
    });
  }

  private scheduleWindowInLoop(nowCtx: number): void {
    const horizonCtx = nowCtx + LOOK_AHEAD_CONTEXT_SEC;
    const wrapCtxTime =
      this.anchorContextTime + (this.loopEndSec - this.sourceOffset) / this.playbackRate;
    const effectiveMaxCtx = Math.min(horizonCtx, wrapCtxTime);

    for (const note of this.tabNotes) {
      if (this.scheduledNoteIds.has(note.id)) continue;
      if (note.mappingStatus === 'unplayable' || note.playableMidi === null) continue;
      // Half-open loop interval [passStartSongSec, loopEndSec)
      if (note.startSec < this.passStartSongSec - 1e-7) continue;
      if (note.startSec >= this.loopEndSec - 1e-7) continue;

      const noteCtx =
        this.anchorContextTime + (note.startSec - this.sourceOffset) / this.playbackRate;
      if (noteCtx <= effectiveMaxCtx + 1e-9 && nowCtx - noteCtx <= LOOK_AHEAD_CONTEXT_SEC + 0.05) {
        this.scheduledNoteIds.add(note.id);
        const fireAt = Math.max(nowCtx, noteCtx);
        const handle = this.backend.scheduleSynthNote({
          note,
          whenContextSec: fireAt,
          durationSec: note.durationSec / this.playbackRate,
        });
        if (handle) this.activeVoices.push(handle);
        this.callbacks.onNoteScheduled?.(note, fireAt);
      }
    }
  }

  private scheduleWindowNonLoop(nowCtx: number): void {
    const horizonCtx = nowCtx + LOOK_AHEAD_CONTEXT_SEC;

    for (const note of this.tabNotes) {
      if (this.scheduledNoteIds.has(note.id)) continue;
      if (note.mappingStatus === 'unplayable' || note.playableMidi === null) continue;
      if (note.startSec < this.passStartSongSec - 1e-7) continue;
      if (note.startSec > this.durationSec + 1e-7) continue;

      const noteCtx =
        this.anchorContextTime + (note.startSec - this.sourceOffset) / this.playbackRate;
      if (noteCtx <= horizonCtx + 1e-9 && nowCtx - noteCtx <= LOOK_AHEAD_CONTEXT_SEC + 0.05) {
        this.scheduledNoteIds.add(note.id);
        const fireAt = Math.max(nowCtx, noteCtx);
        const handle = this.backend.scheduleSynthNote({
          note,
          whenContextSec: fireAt,
          durationSec: note.durationSec / this.playbackRate,
        });
        if (handle) this.activeVoices.push(handle);
        this.callbacks.onNoteScheduled?.(note, fireAt);
      }
    }
  }

  private cancelBackingOnly(): void {
    if (this.activeBacking) {
      this.activeBacking.stop(this.backend.getCurrentTime());
      this.activeBacking = null;
    }
  }

  private cancelScheduledAudio(): void {
    const nowCtx = this.backend.getCurrentTime();
    this.cancelBackingOnly();
    for (const voice of this.activeVoices) {
      voice.cancel(nowCtx);
    }
    this.activeVoices = [];
    this.scheduledNoteIds.clear();
  }

  private startTimer(): void {
    if (!this.useAutoInterval || this.timerId !== null) return;
    this.timerId = setInterval(() => {
      this.tick();
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public dispose(): void {
    this.stopTimer();
    this.isPlaying = false;
    this.cancelScheduledAudio();
  }

  public getSnapshot(): TransportSnapshot {
    const isBackingMutedBySpeed =
      this.hasBackingBuffer && this.playbackRate !== 1 && !this.allowPitchShiftedBacking;

    let backingStatusLabel = 'Synthesized kalimba tabs';
    if (this.hasBackingBuffer) {
      if (this.playbackRate === 1) {
        backingStatusLabel = 'Original backing audio + synthesized kalimba tabs (1x)';
      } else if (this.allowPitchShiftedBacking) {
        backingStatusLabel =
          'Pitch-shifted original backing + unchanged-pitch kalimba tabs (warning: backing pitch does not match physical kalimba)';
      } else {
        backingStatusLabel = 'Original backing muted: speed changes also change its pitch';
      }
    }

    return {
      isPlaying: this.isPlaying,
      songTimeSec: this.getSongTime(),
      durationSec: this.durationSec,
      playbackRate: this.playbackRate,
      loopEnabled: this.loopEnabled,
      loopStartSec: this.loopStartSec,
      loopEndSec: this.loopEndSec,
      hasBackingBuffer: this.hasBackingBuffer,
      allowPitchShiftedBacking: this.allowPitchShiftedBacking,
      isBackingMutedBySpeed,
      backingStatusLabel,
      suspendedStatus: this.suspendedStatus,
    };
  }

  private emitChange(): void {
    this.callbacks.onStateChange?.(this.getSnapshot());
  }
}

export class WebAudioTransportBackend implements TransportAudioBackend {
  private engine: SharedAudioEngine;
  private backingBuffer: AudioBuffer | null = null;
  private userBackingVolume = 0.8;

  constructor(engine: SharedAudioEngine) {
    this.engine = engine;
  }

  public setBackingBuffer(buffer: AudioBuffer | null): void {
    this.backingBuffer = buffer;
  }

  public setUserBackingVolume(vol: number): void {
    this.userBackingVolume = Math.max(0, Math.min(1, vol));
    this.engine.setBackingVolume(this.userBackingVolume, false);
  }

  public getCurrentTime(): number {
    return this.engine.getContextIfCreated()?.currentTime ?? 0;
  }

  public getState(): 'running' | 'suspended' | 'closed' | 'interrupted' {
    return this.engine.getContextIfCreated()?.state ?? 'suspended';
  }

  public scheduleSynthNote(params: {
    note: TabNote;
    whenContextSec: number;
    durationSec: number;
  }): ScheduledVoiceHandle | null {
    if (params.note.playableMidi === null) return null;
    return this.engine.scheduleKalimbaNote({
      midi: params.note.playableMidi,
      whenContextSec: params.whenContextSec,
      durationSec: params.durationSec,
      velocity: params.note.velocity,
    });
  }

  public startBackingSegment(spec: BackingSegmentSpec): BackingHandle | null {
    const ctx = this.engine.getContextIfCreated();
    const backingDest = this.engine.getBackingDestination();
    if (!ctx || !backingDest || !this.backingBuffer) return null;
    if (!spec.audible) return null;
    if (spec.bufferOffsetSec >= this.backingBuffer.duration) return null;

    const src = ctx.createBufferSource();
    src.buffer = this.backingBuffer;
    src.playbackRate.setValueAtTime(spec.playbackRate, spec.whenContextSec);

    const segGain = ctx.createGain();
    const startAt = Math.max(ctx.currentTime, spec.whenContextSec);
    segGain.gain.setValueAtTime(0.0001, startAt);
    segGain.gain.linearRampToValueAtTime(1.0, startAt + 0.008);

    src.connect(segGain);
    segGain.connect(backingDest);

    src.start(startAt, Math.max(0, spec.bufferOffsetSec));
    if (spec.stopAtContextSec !== null && spec.stopAtContextSec > startAt + 0.01) {
      segGain.gain.setValueAtTime(1.0, Math.max(startAt, spec.stopAtContextSec - 0.01));
      segGain.gain.linearRampToValueAtTime(0.0001, spec.stopAtContextSec);
      src.stop(spec.stopAtContextSec + 0.002);
    }

    let stopped = false;
    src.onended = () => {
      stopped = true;
      try {
        src.disconnect();
        segGain.disconnect();
      } catch {
        // Ignore
      }
    };

    return {
      stop: (nowCtxSec: number) => {
        if (stopped) return;
        stopped = true;
        const t = Math.max(ctx.currentTime, nowCtxSec);
        try {
          segGain.gain.cancelScheduledValues(t);
          segGain.gain.setValueAtTime(0.5, t);
          segGain.gain.linearRampToValueAtTime(0.0001, t + 0.008);
          src.stop(t + 0.01);
        } catch {
          try {
            src.disconnect();
            segGain.disconnect();
          } catch {
            // Ignore
          }
        }
      },
    };
  }
}
