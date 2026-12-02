import React, { useState } from 'react';
import { checkMicrophoneSupport, MicLiveStatus } from '../audio/microphone';
import { getKalimbaPreset } from '../domain/tuning';
import { KalimbaLayoutId } from '../domain/types';
import {
  MAX_CALIBRATION_MS,
  MIN_CALIBRATION_MS,
  PracticeSummary,
} from '../practice/matcher';

type PracticePanelProps = {
  kalimbaLayout?: KalimbaLayoutId;
  micStatus: MicLiveStatus;
  practiceSummary: PracticeSummary;
  calibrationOffsetMs: number;
  onEnableMic: () => void;
  onStopMic: () => void;
  onChangeCalibrationMs: (ms: number) => void;
  onResetScore: () => void;
};

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const PracticePanel: React.FC<PracticePanelProps> = ({
  kalimbaLayout = '17-c-major',
  micStatus,
  practiceSummary,
  calibrationOffsetMs,
  onEnableMic,
  onStopMic,
  onChangeCalibrationMs,
  onResetScore,
}) => {
  const [expanded, setExpanded] = useState(true);
  const micEnv = checkMicrophoneSupport();
  const preset = getKalimbaPreset(kalimbaLayout);

  const ratio = practiceSummary.accuracyRatio;
  const dashOffset =
    ratio !== null ? RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ratio))) : RING_CIRCUMFERENCE;

  return (
    <section className="practice-card" aria-labelledby="practice-panel-heading">
      <div className="section-header-row">
        <div className="practice-title-group">
          <h3 id="practice-panel-heading">Live Practice Coach</h3>
          <span
            className={`badge ${micStatus.active ? 'badge-mic-on' : 'badge-neutral'}`}
            data-testid="mic-status-badge"
          >
            {micStatus.active ? '● Microphone ON' : '○ Microphone OFF'}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? 'Hide ▲' : 'Show ▼'}
        </button>
      </div>

      {expanded && (
        <div className="practice-body">
          {/* Google Fitness-Style Accuracy Ring + Mic Control Row */}
          <div className="coach-hero-row">
            <div className="accuracy-ring-card">
              <svg
                className="accuracy-ring-svg"
                viewBox="0 0 64 64"
                width="64"
                height="64"
                aria-hidden="true"
              >
                <circle
                  cx="32"
                  cy="32"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--border-muted)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--m3-primary)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 32 32)"
                />
              </svg>
              <div className="accuracy-ring-meta">
                <span className="score-stat-label">Pass Accuracy</span>
                <strong className="accuracy-ring-value" data-testid="practice-accuracy">
                  {practiceSummary.accuracyDisplay}
                </strong>
              </div>
            </div>

            <div className="mic-tuner-card">
              <div className="mic-btn-row">
                {micStatus.active ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={onStopMic}
                    data-testid="stop-mic-btn"
                  >
                    ⏹ Stop microphone
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-tonal btn-sm"
                    disabled={!micEnv.supported}
                    onClick={onEnableMic}
                    data-testid="enable-mic-btn"
                  >
                    🎤 Enable microphone
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onResetScore}
                  data-testid="reset-practice-btn"
                >
                  Reset score
                </button>
              </div>

              <div className="live-pitch-box" data-testid="mic-live-pitch">
                {micStatus.active ? (
                  micStatus.detectedNoteName ? (
                    <span className="tuner-active-readout">
                      Pitch: <strong>{micStatus.detectedNoteName}</strong> · {micStatus.detectedHz} Hz
                      · conf {micStatus.confidence?.toFixed(2)}
                    </span>
                  ) : (
                    <span>Listening for single kalimba note (200–1400 Hz)…</span>
                  )
                ) : (
                  <span>
                    Tap tines or press <code>{preset.keyboardSummary}</code> during playback to
                    score!
                  </span>
                )}
              </div>
            </div>
          </div>

          {!micEnv.supported && (
            <p className="warning-banner" role="note" data-testid="mic-unsupported-reason">
              {micEnv.reason}
            </p>
          )}

          {micStatus.error && (
            <p className="error-banner" role="alert" data-testid="mic-error-banner">
              {micStatus.error}
            </p>
          )}

          {/* Scoreboard Bento Tiles */}
          <div className="scoreboard-grid" role="group" aria-label="Current pass practice score">
            <div className="score-stat-box">
              <span className="score-stat-label">Scoreable</span>
              <strong className="score-stat-value" data-testid="practice-scoreable">
                {practiceSummary.scoreableCount}
              </strong>
            </div>
            <div className="score-stat-box score-stat-matched">
              <span className="score-stat-label">Matched (Great / Good)</span>
              <strong className="score-stat-value" data-testid="practice-matched">
                {practiceSummary.matchedCount}{' '}
                <small>
                  ({practiceSummary.greatCount}/{practiceSummary.goodCount})
                </small>
              </strong>
            </div>
            <div className="score-stat-box score-stat-missed">
              <span className="score-stat-label">Missed</span>
              <strong className="score-stat-value" data-testid="practice-missed">
                {practiceSummary.missedCount}
              </strong>
            </div>
            <div className="score-stat-box">
              <span className="score-stat-label">Unscored</span>
              <strong className="score-stat-value" data-testid="practice-unscored">
                {practiceSummary.unscoredCount}
              </strong>
            </div>
          </div>

          {practiceSummary.lastFeedback && (
            <div className="last-feedback-bar" data-testid="practice-last-feedback">
              {practiceSummary.lastFeedback.kind === 'hit' ? (
                <span
                  className={`badge ${
                    practiceSummary.lastFeedback.grade === 'great' ? 'badge-great' : 'badge-good'
                  }`}
                >
                  ✓ {practiceSummary.lastFeedback.grade.toUpperCase()} ·{' '}
                  {practiceSummary.lastFeedback.noteName} (
                  {practiceSummary.lastFeedback.realDeltaMs >= 0
                    ? `+${practiceSummary.lastFeedback.realDeltaMs}`
                    : practiceSummary.lastFeedback.realDeltaMs}{' '}
                  ms)
                </span>
              ) : (
                <span className="badge badge-approx">
                  ℹ Wrong note: {practiceSummary.lastFeedback.noteName} (expected notes unchanged)
                </span>
              )}
              <span className="feedback-disclaimer">
                ±100 ms great · ±250 ms good · single-note timing only
              </span>
            </div>
          )}

          {/* Calibration & Headphone Tip */}
          <div className="calibration-footer">
            <label htmlFor="calibration-offset-input" className="calibration-label">
              <span>Mic latency offset: <strong>{calibrationOffsetMs} ms</strong></span>
              <input
                id="calibration-offset-input"
                type="range"
                className="m3-slider compact-slider"
                min={MIN_CALIBRATION_MS}
                max={MAX_CALIBRATION_MS}
                step={10}
                value={calibrationOffsetMs}
                onChange={(e) => onChangeCalibrationMs(Number.parseInt(e.target.value, 10) || 0)}
              />
            </label>
            <span className="headphone-tip">🎧 Use headphones with mic practice to avoid speaker bleed.</span>
          </div>
        </div>
      )}
    </section>
  );
};
