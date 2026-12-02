import React, { useEffect, useState } from 'react';
import { TransportSnapshot } from '../audio/transport';
import { ALLOWED_PLAYBACK_SPEEDS } from '../domain/notes';
import { SourceKind } from '../domain/types';

type TransportBarProps = {
  snapshot: TransportSnapshot;
  sourceKind: SourceKind;
  getLiveSongTimeSec: () => number;
  tabVolume: number;
  backingVolume: number;
  onPlayPause: () => void;
  onStop: () => void;
  onSeek: (targetSec: number) => void;
  onChangeRate: (rate: number) => void;
  onConfigureLoop: (enabled: boolean, startSec: number, endSec: number) => string | null;
  onChangeTabVolume: (vol: number) => void;
  onChangeBackingVolume: (vol: number) => void;
  onToggleAllowPitchShiftedBacking: (allow: boolean) => void;
};

function formatClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(2).padStart(5, '0')}`;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  snapshot,
  sourceKind,
  getLiveSongTimeSec,
  tabVolume,
  backingVolume,
  onPlayPause,
  onStop,
  onSeek,
  onChangeRate,
  onConfigureLoop,
  onChangeTabVolume,
  onChangeBackingVolume,
  onToggleAllowPitchShiftedBacking,
}) => {
  const [displayTimeSec, setDisplayTimeSec] = useState<number>(snapshot.songTimeSec);
  const [loopStartInput, setLoopStartInput] = useState<string>(snapshot.loopStartSec.toFixed(2));
  const [loopEndInput, setLoopEndInput] = useState<string>(snapshot.loopEndSec.toFixed(2));
  const [loopError, setLoopError] = useState<string | null>(null);

  useEffect(() => {
    setLoopStartInput(snapshot.loopStartSec.toFixed(2));
    setLoopEndInput(snapshot.loopEndSec.toFixed(2));
  }, [snapshot.loopStartSec, snapshot.loopEndSec]);

  useEffect(() => {
    setDisplayTimeSec(getLiveSongTimeSec());
    if (!snapshot.isPlaying) return;
    const id = window.setInterval(() => {
      setDisplayTimeSec(getLiveSongTimeSec());
    }, 80);
    return () => window.clearInterval(id);
  }, [snapshot.isPlaying, snapshot.songTimeSec, getLiveSongTimeSec]);

  const applyLoopInputs = (nextEnabled: boolean, startRaw: string, endRaw: string) => {
    const parsedStart = Number.parseFloat(startRaw);
    const parsedEnd = Number.parseFloat(endRaw);
    const err = onConfigureLoop(nextEnabled, parsedStart, parsedEnd);
    setLoopError(err);
  };

  return (
    <section className="transport-card" aria-label="Playback transport controls">
      <div className="transport-primary-row">
        {/* Google Media Player Play FAB + Transport Cluster */}
        <div className="transport-buttons">
          <button
            type="button"
            className="btn-fab-play"
            onClick={onPlayPause}
            aria-label={snapshot.isPlaying ? 'Pause playback' : 'Start playback'}
            data-testid="transport-play-pause-btn"
          >
            {snapshot.isPlaying ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            className="btn btn-tonal btn-icon-pill"
            onClick={onStop}
            aria-label="Stop playback and return to start"
            data-testid="transport-stop-btn"
          >
            ⏹ Stop
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onSeek(Math.max(0, getLiveSongTimeSec() - 1))}
            aria-label="Seek backward 1 second"
          >
            −1s
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onSeek(Math.min(snapshot.durationSec, getLiveSongTimeSec() + 1))}
            aria-label="Seek forward 1 second"
          >
            +1s
          </button>
        </div>

        {/* Scrubber */}
        <div className="transport-seek-wrap">
          <div className="seek-time-top">
            <label
              htmlFor="transport-seek-slider"
              className="mono-time"
              data-testid="transport-time-readout"
            >
              {formatClock(displayTimeSec)} / {formatClock(snapshot.durationSec)}
            </label>
            <span className="transport-output-pill">{snapshot.backingStatusLabel}</span>
          </div>
          <input
            id="transport-seek-slider"
            type="range"
            className="m3-slider"
            min={0}
            max={snapshot.durationSec}
            step={0.01}
            value={Math.min(displayTimeSec, snapshot.durationSec)}
            aria-label="Seek timeline position in seconds"
            data-testid="transport-seek-slider"
            onChange={(e) => {
              const target = Number.parseFloat(e.target.value);
              setDisplayTimeSec(target);
              onSeek(target);
            }}
          />
        </div>

        {/* Segmented Speed Selector */}
        <div className="segmented-pill-group" role="group" aria-label="Playback speed">
          {ALLOWED_PLAYBACK_SPEEDS.map((rate) => (
            <button
              key={rate}
              type="button"
              className={`seg-pill-btn ${snapshot.playbackRate === rate ? 'seg-pill-active' : ''}`}
              aria-pressed={snapshot.playbackRate === rate}
              data-testid={`speed-btn-${rate}x`}
              onClick={() => onChangeRate(rate)}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>

      {/* Loop Range & Audio Mixer Tray */}
      <div className="transport-secondary-row">
        <div className="loop-controls-group">
          <label htmlFor="loop-enable-checkbox" className="m3-chip-toggle">
            <input
              id="loop-enable-checkbox"
              type="checkbox"
              checked={snapshot.loopEnabled}
              data-testid="loop-enable-checkbox"
              onChange={(e) => applyLoopInputs(e.target.checked, loopStartInput, loopEndInput)}
            />
            <span>🔁 Loop A–B</span>
          </label>

          <label htmlFor="loop-start-input" className="inline-num-label">
            Start
            <input
              id="loop-start-input"
              type="number"
              step={0.1}
              min={0}
              max={snapshot.durationSec}
              value={loopStartInput}
              className="compact-num-input"
              data-testid="loop-start-input"
              onChange={(e) => setLoopStartInput(e.target.value)}
              onBlur={() => applyLoopInputs(snapshot.loopEnabled, loopStartInput, loopEndInput)}
            />
          </label>

          <label htmlFor="loop-end-input" className="inline-num-label">
            End
            <input
              id="loop-end-input"
              type="number"
              step={0.1}
              min={0.25}
              max={snapshot.durationSec}
              value={loopEndInput}
              className="compact-num-input"
              data-testid="loop-end-input"
              onChange={(e) => setLoopEndInput(e.target.value)}
              onBlur={() => applyLoopInputs(snapshot.loopEnabled, loopStartInput, loopEndInput)}
            />
          </label>

          <button
            type="button"
            className="btn btn-tonal btn-sm"
            onClick={() => applyLoopInputs(snapshot.loopEnabled, loopStartInput, loopEndInput)}
          >
            Set
          </button>
        </div>

        <div className="volume-controls-group">
          <label htmlFor="tab-volume-slider" className="inline-slider-label">
            <span>🔔 Kalimba {Math.round(tabVolume * 100)}%</span>
            <input
              id="tab-volume-slider"
              type="range"
              className="m3-slider compact-slider"
              min={0}
              max={1}
              step={0.05}
              value={tabVolume}
              onChange={(e) => onChangeTabVolume(Number.parseFloat(e.target.value))}
            />
          </label>

          {sourceKind === 'audio' && (
            <label htmlFor="backing-volume-slider" className="inline-slider-label">
              <span>🎵 Backing {Math.round(backingVolume * 100)}%</span>
              <input
                id="backing-volume-slider"
                type="range"
                className="m3-slider compact-slider"
                min={0}
                max={1}
                step={0.05}
                value={backingVolume}
                disabled={!snapshot.hasBackingBuffer || snapshot.isBackingMutedBySpeed}
                onChange={(e) => onChangeBackingVolume(Number.parseFloat(e.target.value))}
              />
            </label>
          )}
        </div>
      </div>

      {sourceKind === 'audio' && snapshot.hasBackingBuffer && snapshot.playbackRate !== 1 && (
        <div className="transport-status-strip">
          <label htmlFor="pitch-shifted-backing-toggle" className="checkbox-label">
            <input
              id="pitch-shifted-backing-toggle"
              type="checkbox"
              checked={snapshot.allowPitchShiftedBacking}
              onChange={(e) => onToggleAllowPitchShiftedBacking(e.target.checked)}
            />
            <span>
              Play pitch-shifted original anyway (warning: backing pitch shifts at{' '}
              {snapshot.playbackRate}x and will not match your physical kalimba)
            </span>
          </label>
        </div>
      )}

      {loopError && (
        <p className="error-banner" role="alert" data-testid="loop-error-banner">
          {loopError}
        </p>
      )}

      {snapshot.suspendedStatus && (
        <p className="warning-banner" role="status">
          {snapshot.suspendedStatus}
        </p>
      )}
    </section>
  );
};
