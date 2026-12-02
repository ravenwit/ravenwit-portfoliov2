import React, { useMemo, useState } from 'react';
import {
  DEFAULT_MAPPING_OPTIONS,
  mapSourceNotesToTabs,
  summarizeTabMappings,
} from '../domain/mapping';
import { DEFAULT_KALIMBA_LAYOUT, getKalimbaPreset } from '../domain/tuning';
import { KalimbaLayoutId, MappingOptions, Project } from '../domain/types';
import {
  createProjectFromMidiSelection,
  ParsedMidiFile,
  parseMidiArrayBuffer,
} from '../midi/midiImport';
import { MappingControls } from './MappingControls';

type ImportMidiModalProps = {
  defaultLayout?: KalimbaLayoutId;
  onSelectLayout?: (layout: KalimbaLayoutId) => void;
  onCancel: () => void;
  onComplete: (project: Project) => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function makeProjectId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `midi-${crypto.randomUUID()}`
    : `midi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const ImportMidiModal: React.FC<ImportMidiModalProps> = ({
  defaultLayout = DEFAULT_KALIMBA_LAYOUT,
  onSelectLayout,
  onCancel,
  onComplete,
}) => {
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedMidi, setParsedMidi] = useState<ParsedMidiFile | null>(null);
  const [selectedTrackIndex, setSelectedTrackIndex] = useState<number | null>(null);
  const [mappingOptions, setMappingOptions] = useState<MappingOptions>(() => ({
    ...DEFAULT_MAPPING_OPTIONS,
    kalimbaLayout: defaultLayout,
  }));
  const [projectTitle, setProjectTitle] = useState('');

  const activeLayout = mappingOptions.kalimbaLayout ?? defaultLayout;
  const activePreset = getKalimbaPreset(activeLayout);

  const handleMappingOptionsChange = (next: MappingOptions) => {
    setMappingOptions(next);
    if (next.kalimbaLayout && next.kalimbaLayout !== mappingOptions.kalimbaLayout) {
      onSelectLayout?.(next.kalimbaLayout);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsReading(true);
    setError(null);
    setParsedMidi(null);
    setSelectedTrackIndex(null);

    try {
      if (file.size === 0) {
        setError('Selected MIDI file is empty (0 bytes). Please choose a valid .mid or .midi file.');
        setIsReading(false);
        return;
      }

      const buffer = await file.arrayBuffer();
      const result = parseMidiArrayBuffer(buffer, file.name);
      if (!result.ok) {
        setError(result.error);
        setIsReading(false);
        return;
      }

      setParsedMidi(result.value);
      setSelectedTrackIndex(result.value.summary.defaultTrackIndex);
      setProjectTitle(file.name.replace(/\.(mid|midi)$/i, '') || 'MIDI Lesson');
    } catch (err) {
      setError(
        `Could not read MIDI file (${
          err instanceof Error ? err.message : 'read error'
        }). Check file permissions and try again.`,
      );
    } finally {
      setIsReading(false);
    }
  };

  const trackExtraction = useMemo(() => {
    if (!parsedMidi || selectedTrackIndex === null) return null;
    return parsedMidi.extractTrackNotes(selectedTrackIndex);
  }, [parsedMidi, selectedTrackIndex]);

  const previewSummary = useMemo(() => {
    if (!trackExtraction || !trackExtraction.ok) return null;
    const tabs = mapSourceNotesToTabs(trackExtraction.value.sourceNotes, {
      ...mappingOptions,
      kalimbaLayout: activeLayout,
    });
    return summarizeTabMappings(tabs);
  }, [trackExtraction, mappingOptions, activeLayout]);

  const handleOpenLesson = () => {
    if (!parsedMidi || !trackExtraction) return;
    if (!trackExtraction.ok) {
      setError(trackExtraction.error);
      return;
    }

    const project = createProjectFromMidiSelection({
      id: makeProjectId(),
      title: projectTitle.trim() || `${parsedMidi.summary.fileName} (${trackExtraction.value.track.name})`,
      fileName: parsedMidi.summary.fileName,
      durationSec: trackExtraction.value.durationSec,
      sourceNotes: trackExtraction.value.sourceNotes,
      mappingOptions: {
        ...mappingOptions,
        kalimbaLayout: activeLayout,
      },
    });
    onComplete(project);
  };

  return (
    <section className="import-view-card" aria-labelledby="import-midi-heading">
      <div className="section-header-row">
        <h2 id="import-midi-heading">Import MIDI file</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          ← Back to Home
        </button>
      </div>

      <p className="helper-text">
        Select a local Standard MIDI file (<code>.mid</code> or <code>.midi</code>). Choose a single
        melody or instrument track to map onto your <strong>{activePreset.label}</strong> kalimba.
        Tracks are never mixed silently; limits are 20,000 notes and 10 minutes per track.
      </p>

      <div className="file-picker-box">
        <label htmlFor="midi-file-input" className="btn btn-primary">
          Choose .mid / .midi file
        </label>
        <input
          id="midi-file-input"
          type="file"
          accept=".mid,.midi,audio/midi,audio/x-midi"
          className="sr-only"
          data-testid="midi-file-input"
          onChange={handleFileChange}
        />
        {isReading && <span className="status-inline">Reading MIDI file…</span>}
      </div>

      {error && (
        <div className="error-banner" role="alert" data-testid="midi-import-error">
          {error}
        </div>
      )}

      {parsedMidi && (
        <div className="import-details-stack">
          <div className="file-meta-bar" data-testid="midi-file-meta">
            <span>
              <strong>File:</strong> {parsedMidi.summary.fileName}
            </span>
            <span>
              <strong>Size:</strong> {formatBytes(parsedMidi.summary.fileSizeBytes)}
            </span>
            <span>
              <strong>Duration:</strong> {parsedMidi.summary.durationSec.toFixed(2)} s
            </span>
            <span>
              <strong>PPQ:</strong> {parsedMidi.summary.ppq} ({parsedMidi.summary.tempoCount} tempo
              mark{parsedMidi.summary.tempoCount === 1 ? '' : 's'})
            </span>
          </div>

          <div className="form-field">
            <label htmlFor="midi-project-title">Project title</label>
            <input
              id="midi-project-title"
              type="text"
              value={projectTitle}
              maxLength={200}
              onChange={(e) => setProjectTitle(e.target.value)}
            />
          </div>

          <fieldset className="track-selector-fieldset">
            <legend>Select exactly one nonempty track</legend>
            <div className="track-table-wrap">
              <table className="track-table">
                <thead>
                  <tr>
                    <th scope="col">Select</th>
                    <th scope="col">Track</th>
                    <th scope="col">Channel</th>
                    <th scope="col">Notes</th>
                    <th scope="col">Pitch Range</th>
                    <th scope="col">Duration</th>
                    <th scope="col">Status / Warnings</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedMidi.summary.tracks.map((track) => {
                    const isSelected = selectedTrackIndex === track.index;
                    const radioId = `midi-track-radio-${track.index}`;
                    return (
                      <tr
                        key={track.index}
                        className={!track.selectable ? 'track-row-disabled' : isSelected ? 'track-row-selected' : ''}
                      >
                        <td>
                          <input
                            id={radioId}
                            type="radio"
                            name="midi-track"
                            checked={isSelected}
                            disabled={!track.selectable}
                            onChange={() => setSelectedTrackIndex(track.index)}
                            aria-label={`Select ${track.name}`}
                          />
                        </td>
                        <td>
                          <label htmlFor={radioId}>
                            <strong>{track.name}</strong>
                          </label>
                        </td>
                        <td>
                          {track.channel !== null ? `Ch ${track.channel}` : '—'}
                          {track.isDrum ? ' (Drums)' : ''}
                        </td>
                        <td>{track.noteCount}</td>
                        <td>{track.pitchRangeLabel}</td>
                        <td>{track.durationSec.toFixed(1)} s</td>
                        <td>
                          {!track.selectable && track.disabledReason ? (
                            <span className="badge badge-unplayable">{track.disabledReason}</span>
                          ) : track.hasOverlappingNotes ? (
                            <span className="badge badge-approx">
                              ⚠ Overlapping notes / chords ({track.chordEventCount} chord event
                              {track.chordEventCount === 1 ? '' : 's'})
                            </span>
                          ) : (
                            <span className="badge badge-exact">Monophonic</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>

          {trackExtraction && !trackExtraction.ok && (
            <div className="error-banner" role="alert">
              {trackExtraction.error}
            </div>
          )}

          {trackExtraction && trackExtraction.ok && previewSummary && (
            <>
              {trackExtraction.value.track.hasOverlappingNotes && (
                <div className="warning-banner" role="note" data-testid="midi-overlap-warning">
                  <strong>Overlapping notes detected:</strong> Selected track &ldquo;
                  {trackExtraction.value.track.name}&rdquo; contains overlapping notes or chords.
                  Simultaneous notes within 30 ms are preserved as visual chords and synthesized,
                  and are marked <code>unscored</code> during single-note microphone practice.
                </div>
              )}

              <MappingControls
                options={{ ...mappingOptions, kalimbaLayout: activeLayout }}
                summary={previewSummary}
                onChange={handleMappingOptionsChange}
                idPrefix="midi-import"
              />

              <div className="modal-footer-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={handleOpenLesson}
                  data-testid="open-midi-lesson-btn"
                >
                  Open lesson ({previewSummary.total} events)
                </button>
                <button type="button" className="btn btn-ghost" onClick={onCancel}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
