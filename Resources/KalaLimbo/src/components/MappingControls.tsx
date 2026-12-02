import React from 'react';
import { MAX_TRANSPOSE_SEMITONES, MIN_TRANSPOSE_SEMITONES } from '../domain/mapping';
import { getKalimbaPreset, KALIMBA_LAYOUT_IDS } from '../domain/tuning';
import { KalimbaLayoutId, MappingOptions, MappingSummary } from '../domain/types';

type MappingControlsProps = {
  options: MappingOptions;
  summary: MappingSummary;
  onChange: (next: MappingOptions) => void;
  idPrefix?: string;
  disabled?: boolean;
};

export const MappingControls: React.FC<MappingControlsProps> = ({
  options,
  summary,
  onChange,
  idPrefix = 'map',
  disabled = false,
}) => {
  const transposeId = `${idPrefix}-transpose`;
  const foldId = `${idPrefix}-fold`;
  const approxId = `${idPrefix}-approx`;
  const activeLayout: KalimbaLayoutId = options.kalimbaLayout ?? '17-c-major';
  const activePreset = getKalimbaPreset(activeLayout);

  return (
    <div className="mapping-panel" aria-label="Kalimba pitch mapping options">
      <div className="mapping-layout-row">
        <span className="mapping-layout-label">
          Target instrument: <strong>{activePreset.label}</strong> (center{' '}
          <code>
            {activePreset.centerNoteName} / {activePreset.centerTab}
          </code>
          )
        </span>
        <div className="segmented-pill-group" role="group" aria-label="Kalimba key layout">
          {KALIMBA_LAYOUT_IDS.map((layoutId) => {
            const p = getKalimbaPreset(layoutId);
            const selected = activeLayout === layoutId;
            return (
              <button
                key={layoutId}
                type="button"
                className={`seg-pill-btn ${selected ? 'seg-pill-active' : ''}`}
                aria-pressed={selected}
                disabled={disabled}
                data-testid={`${idPrefix}-layout-${p.tineCount}`}
                onClick={() => {
                  if (!selected) {
                    onChange({ ...options, kalimbaLayout: layoutId });
                  }
                }}
              >
                {p.shortLabel} ({p.rangeSummary})
              </button>
            );
          })}
        </div>
      </div>

      <div className="mapping-controls-grid">
        <div className="form-field">
          <label htmlFor={transposeId}>
            Global transposition (semitones):{' '}
            <strong>
              {options.transposeSemitones > 0
                ? `+${options.transposeSemitones}`
                : options.transposeSemitones}
            </strong>
          </label>
          <div className="inline-range-row">
            <input
              id={transposeId}
              type="range"
              min={MIN_TRANSPOSE_SEMITONES}
              max={MAX_TRANSPOSE_SEMITONES}
              step={1}
              value={options.transposeSemitones}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...options,
                  transposeSemitones: Number.parseInt(e.target.value, 10) || 0,
                })
              }
            />
            <input
              type="number"
              aria-label="Global transposition semitones number"
              min={MIN_TRANSPOSE_SEMITONES}
              max={MAX_TRANSPOSE_SEMITONES}
              step={1}
              value={options.transposeSemitones}
              disabled={disabled}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                if (!Number.isNaN(parsed)) {
                  const clamped = Math.max(
                    MIN_TRANSPOSE_SEMITONES,
                    Math.min(MAX_TRANSPOSE_SEMITONES, parsed),
                  );
                  onChange({ ...options, transposeSemitones: clamped });
                }
              }}
              className="compact-num-input"
            />
          </div>
        </div>

        <div className="form-checkbox-group">
          <label htmlFor={foldId} className="checkbox-label">
            <input
              id={foldId}
              type="checkbox"
              checked={options.octaveFold}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...options,
                  octaveFold: e.target.checked,
                })
              }
            />
            <span>
              <strong>Same-pitch octave folding</strong> — fold out-of-range C-major notes into the
              nearest {activePreset.tineCount}-key octave ({activePreset.rangeSummary})
            </span>
          </label>

          <label htmlFor={approxId} className="checkbox-label">
            <input
              id={approxId}
              type="checkbox"
              checked={options.nearestApproximation}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...options,
                  nearestApproximation: e.target.checked,
                })
              }
            />
            <span>
              <strong>Nearest-note approximation (≤ 2 semitones)</strong> — map accidentals directly
              to the closest tine (lower pitch wins ties; never chained after octave folding)
            </span>
          </label>
        </div>
      </div>

      <div className="mapping-summary-strip" role="group" aria-label="Mapping event counts">
        <span className="badge badge-neutral">Total: {summary.total}</span>
        <span className="badge badge-exact">= Exact: {summary.exact}</span>
        <span className="badge badge-octave">↕ Octave-folded: {summary.octave}</span>
        <span className="badge badge-approx">≈ Approximated: {summary.approximate}</span>
        <span className="badge badge-unplayable">⚠ Unplayable: {summary.unplayable}</span>
        {summary.edited > 0 && (
          <span className="badge badge-edited">✎ Edited: {summary.edited}</span>
        )}
      </div>

      {summary.unplayable > 0 && (
        <p className="warning-banner" role="note">
          ⚠ <strong>{summary.unplayable}</strong> event{summary.unplayable === 1 ? '' : 's'} cannot
          be played with current settings. Unplayable events are kept visible as timeline warnings
          and are neither synthesized nor counted as misses.
        </p>
      )}
    </div>
  );
};
