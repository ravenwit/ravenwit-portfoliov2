import React, { useEffect, useMemo, useState } from 'react';
import { hasTabEditsOrManualNotes, summarizeTabMappings } from '../domain/mapping';
import { groupTabNotesIntoChords, MAX_PROJECT_DURATION_SEC, MIN_NOTE_DURATION_SEC } from '../domain/notes';
import { getKalimbaPreset, getTineById, midiToNoteName } from '../domain/tuning';
import { KalimbaLayoutId, MappingOptions, NotePracticeState, TabNote } from '../domain/types';
import { MappingControls } from './MappingControls';

type TabListAndEditorProps = {
  kalimbaLayout: KalimbaLayoutId;
  tabNotes: readonly TabNote[];
  hasSourceNotes: boolean;
  mappingOptions: MappingOptions;
  notePracticeStates: Readonly<Record<string, NotePracticeState>>;
  getSongTimeSec: () => number;
  isPlaying: boolean;
  showFullEditor: boolean;
  undoCount: number;
  redoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onEditNote: (
    noteId: string,
    patch: { startSec: number; durationSec: number; playableMidi: number | null },
  ) => string | null;
  onAddManualNote: (input: {
    startSec: number;
    durationSec: number;
    playableMidi: number;
  }) => string | null;
  onDeleteNote: (noteId: string) => string | null;
  onSplitNote: (noteId: string) => string | null;
  onApplyReconversion: (nextOptions: MappingOptions) => void;
  onSeekToSec: (sec: number) => void;
};

function renderPracticeBadge(state: NotePracticeState): React.ReactNode {
  switch (state) {
    case 'great':
      return <span className="badge badge-great">✓ Great</span>;
    case 'good':
      return <span className="badge badge-good">✓ Good</span>;
    case 'missed':
      return <span className="badge badge-missed">✕ Missed</span>;
    case 'unscored':
      return <span className="badge badge-neutral">◈ Unscored</span>;
    default:
      return null;
  }
}

export const TabListAndEditor: React.FC<TabListAndEditorProps> = ({
  kalimbaLayout,
  tabNotes,
  hasSourceNotes,
  mappingOptions,
  notePracticeStates,
  getSongTimeSec,
  isPlaying,
  showFullEditor,
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  onEditNote,
  onAddManualNote,
  onDeleteNote,
  onSplitNote,
  onApplyReconversion,
  onSeekToSec,
}) => {
  const preset = getKalimbaPreset(kalimbaLayout);

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => tabNotes[0]?.id ?? null,
  );
  const [editStart, setEditStart] = useState('0.00');
  const [editDuration, setEditDuration] = useState('0.40');
  const [editMidi, setEditMidi] = useState<string>('60');
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);

  const [newStart, setNewStart] = useState('0.00');
  const [newDuration, setNewDuration] = useState('0.40');
  const [newMidi, setNewMidi] = useState<number>(60);

  const [pendingReconvert, setPendingReconvert] = useState<MappingOptions | null>(null);
  const [syncedTimeSec, setSyncedTimeSec] = useState<number>(() => getSongTimeSec());

  useEffect(() => {
    setSyncedTimeSec(getSongTimeSec());
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setSyncedTimeSec(getSongTimeSec());
    }, 150);
    return () => window.clearInterval(id);
  }, [isPlaying, getSongTimeSec, tabNotes]);

  const selectedNote = useMemo(
    () => tabNotes.find((n) => n.id === selectedNoteId) ?? null,
    [tabNotes, selectedNoteId],
  );

  useEffect(() => {
    if (!selectedNote && tabNotes.length > 0) {
      setSelectedNoteId(tabNotes[0]!.id);
      return;
    }
    if (selectedNote) {
      setEditStart(selectedNote.startSec.toFixed(3));
      setEditDuration(selectedNote.durationSec.toFixed(3));
      setEditMidi(
        selectedNote.playableMidi !== null ? String(selectedNote.playableMidi) : 'unplayable',
      );
    }
  }, [selectedNote, tabNotes]);

  const chordGroups = useMemo(() => groupTabNotesIntoChords(tabNotes), [tabNotes]);
  const mappingSummary = useMemo(() => summarizeTabMappings(tabNotes), [tabNotes]);
  const hasEdits = useMemo(() => hasTabEditsOrManualNotes(tabNotes), [tabNotes]);

  const handleSelectNote = (note: TabNote) => {
    setSelectedNoteId(note.id);
    setEditorError(null);
    setEditorNotice(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNote) return;
    setEditorError(null);
    setEditorNotice(null);

    const parsedStart = Number.parseFloat(editStart);
    const parsedDur = Number.parseFloat(editDuration);
    const parsedMidi = editMidi === 'unplayable' ? null : Number.parseInt(editMidi, 10);

    const err = onEditNote(selectedNote.id, {
      startSec: parsedStart,
      durationSec: parsedDur,
      playableMidi: parsedMidi,
    });
    if (err) {
      setEditorError(err);
    } else {
      setEditorNotice('Saved note changes.');
    }
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditorError(null);
    setEditorNotice(null);

    const parsedStart = Number.parseFloat(newStart);
    const parsedDur = Number.parseFloat(newDuration);
    const err = onAddManualNote({
      startSec: parsedStart,
      durationSec: parsedDur,
      playableMidi: newMidi,
    });
    if (err) {
      setEditorError(err);
    } else {
      setEditorNotice('Added manual kalimba note.');
    }
  };

  const handleMappingChangeRequest = (nextOptions: MappingOptions) => {
    if (hasEdits) {
      setPendingReconvert(nextOptions);
    } else {
      onApplyReconversion(nextOptions);
    }
  };

  return (
    <div className={`tablist-editor-grid ${showFullEditor ? 'editor-expanded' : ''}`}>
      {/* Synchronized numbered tab list */}
      <section className="tablist-panel" aria-labelledby="tab-events-heading">
        <div className="section-header-row">
          <h3 id="tab-events-heading">
            Tab events ({tabNotes.length} note{tabNotes.length === 1 ? '' : 's'} in{' '}
            {chordGroups.length} step{chordGroups.length === 1 ? '' : 's'})
          </h3>
          <div className="inline-btn-row">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={undoCount === 0}
              onClick={onUndo}
              data-testid="editor-undo-btn"
              aria-label={`Undo (${undoCount} available)`}
            >
              ↶ Undo ({undoCount})
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={redoCount === 0}
              onClick={onRedo}
              data-testid="editor-redo-btn"
              aria-label={`Redo (${redoCount} available)`}
            >
              ↷ Redo ({redoCount})
            </button>
          </div>
        </div>

        {chordGroups.length === 0 ? (
          <p className="empty-state-text">
            No tab events in this project yet. Use the Add Manual Note form to create notes.
          </p>
        ) : (
          <ol className="tab-events-list" data-testid="tab-events-list">
            {chordGroups.map((group, gIdx) => {
              const isCurrent =
                syncedTimeSec >= group.startSec - 0.04 && syncedTimeSec <= group.endSec + 0.05;
              const isPast = syncedTimeSec > group.endSec + 0.05;

              return (
                <li
                  key={group.id}
                  className={[
                    'tab-group-row',
                    isCurrent ? 'tab-group-active' : '',
                    isPast ? 'tab-group-played' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="tab-group-header">
                    <button
                      type="button"
                      className="link-time-btn mono-time"
                      onClick={() => onSeekToSec(group.startSec)}
                      aria-label={`Seek to step ${gIdx + 1} at ${group.startSec.toFixed(2)} seconds`}
                    >
                      #{gIdx + 1} · {group.startSec.toFixed(2)}s
                    </button>
                    {isCurrent && <span className="badge badge-exact">● Active</span>}
                    {!isCurrent && isPast && <span className="badge badge-neutral">Played</span>}
                    {group.isChord && (
                      <span className="badge badge-approx" data-testid="chord-group-badge">
                        Chord [
                        {group.notes
                          .map((n) =>
                            n.tineId ? getTineById(n.tineId, kalimbaLayout)?.tab ?? '?' : '⚠',
                          )
                          .join(' ')}
                        ] · unscored
                      </span>
                    )}
                  </div>

                  <div className="tab-group-notes">
                    {group.notes.map((note) => {
                      const tine = note.tineId ? getTineById(note.tineId, kalimbaLayout) : undefined;
                      const pState = notePracticeStates[note.id] ?? 'pending';
                      const isSelected = note.id === selectedNoteId;
                      const origLabel = midiToNoteName(note.originalMidi);
                      const mappedLabel =
                        note.playableMidi !== null ? midiToNoteName(note.playableMidi) : null;

                      return (
                        <div
                          key={note.id}
                          className={`tab-note-chip ${isSelected ? 'tab-note-selected' : ''}`}
                        >
                          <button
                            type="button"
                            className="tab-note-select-btn"
                            onClick={() => handleSelectNote(note)}
                            data-testid={`select-note-${note.id}`}
                            aria-pressed={isSelected}
                          >
                            {note.mappingStatus === 'unplayable' || !tine ? (
                              <span className="unplayable-token">
                                ⚠ UNPLAYABLE (orig {origLabel})
                              </span>
                            ) : (
                              <span>
                                <strong>{tine.tab}</strong> ({tine.noteName})
                              </span>
                            )}
                            <span className="note-dur-sub">{note.durationSec.toFixed(2)}s</span>
                          </button>

                          {note.mappingStatus === 'octave' && mappedLabel && (
                            <span className="badge badge-octave" title="Octave-folded">
                              ↕ {midiToNoteName(note.requestedMidi)}→{mappedLabel}
                            </span>
                          )}
                          {note.mappingStatus === 'approximate' && mappedLabel && (
                            <span className="badge badge-approx" title="Nearest-note approximation">
                              ≈ {midiToNoteName(note.requestedMidi)}→{mappedLabel}
                            </span>
                          )}
                          {note.edited && <span className="badge badge-edited">✎ Edited</span>}
                          {renderPracticeBadge(pState)}
                        </div>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Form-based Inspector, Manual Note Creator, and Conversion Settings */}
      <section className="inspector-panel" aria-labelledby="note-inspector-heading">
        <h3 id="note-inspector-heading">Note inspector &amp; editor</h3>

        {editorError && (
          <p className="error-banner" role="alert" data-testid="editor-error-banner">
            {editorError}
          </p>
        )}
        {editorNotice && (
          <p className="info-banner" role="status">
            {editorNotice}
          </p>
        )}

        {selectedNote ? (
          <form className="editor-form-box" onSubmit={handleSaveEdit} data-testid="edit-note-form">
            <div className="inspector-meta-line">
              <span>
                <strong>Selected ID:</strong> <code>{selectedNote.id}</code>
              </span>
              <span>
                <strong>Original pitch:</strong> {midiToNoteName(selectedNote.originalMidi)} (MIDI{' '}
                {selectedNote.originalMidi})
              </span>
              <span>
                <strong>Origin:</strong>{' '}
                {selectedNote.sourceNoteId ? `Source (${selectedNote.mappingStatus})` : 'Manual'}
              </span>
              {selectedNote.confidence !== null && (
                <span>
                  <strong>Audio pitch confidence:</strong> {selectedNote.confidence.toFixed(2)}
                </span>
              )}
            </div>

            <div className="form-row-3col">
              <div className="form-field">
                <label htmlFor="edit-note-start">Start (s)</label>
                <input
                  id="edit-note-start"
                  type="number"
                  step={0.01}
                  min={0}
                  max={MAX_PROJECT_DURATION_SEC}
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="edit-note-duration">Duration (s)</label>
                <input
                  id="edit-note-duration"
                  type="number"
                  step={0.01}
                  min={MIN_NOTE_DURATION_SEC}
                  max={MAX_PROJECT_DURATION_SEC}
                  value={editDuration}
                  onChange={(e) => setEditDuration(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="edit-note-pitch">Playable tine</label>
                <select
                  id="edit-note-pitch"
                  value={editMidi}
                  onChange={(e) => setEditMidi(e.target.value)}
                >
                  {selectedNote.sourceNoteId !== null && (
                    <option value="unplayable">⚠ Unplayable (no tine)</option>
                  )}
                  {preset.tinesAscending.map((t) => (
                    <option key={t.id} value={t.midi}>
                      {t.tab} — {t.noteName} (MIDI {t.midi})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="inline-btn-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="save-note-edit-btn"
                onClick={handleSaveEdit}
              >
                Apply note changes
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={selectedNote.playableMidi === null || selectedNote.durationSec < 0.12}
                onClick={() => {
                  setEditorError(null);
                  setEditorNotice(null);
                  const err = onSplitNote(selectedNote.id);
                  if (err) setEditorError(err);
                  else setEditorNotice('Split note into two consecutive events.');
                }}
              >
                ✂ Split note in half
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                data-testid="delete-note-btn"
                onClick={() => {
                  setEditorError(null);
                  setEditorNotice(null);
                  const err = onDeleteNote(selectedNote.id);
                  if (err) setEditorError(err);
                  else setEditorNotice('Deleted note.');
                }}
              >
                Delete note
              </button>
            </div>
          </form>
        ) : (
          <p className="helper-text">Select a note from the list to inspect or edit it.</p>
        )}

        <form className="editor-form-box" onSubmit={handleAddNoteSubmit} data-testid="add-note-form">
          <h4>Add manual note</h4>
          <div className="form-row-3col">
            <div className="form-field">
              <label htmlFor="add-note-start">Start (s)</label>
              <input
                id="add-note-start"
                type="number"
                step={0.05}
                min={0}
                max={MAX_PROJECT_DURATION_SEC}
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="add-note-duration">Duration (s)</label>
              <input
                id="add-note-duration"
                type="number"
                step={0.05}
                min={MIN_NOTE_DURATION_SEC}
                max={MAX_PROJECT_DURATION_SEC}
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="add-note-pitch">Kalimba tine</label>
              <select
                id="add-note-pitch"
                value={newMidi}
                onChange={(e) => setNewMidi(Number.parseInt(e.target.value, 10))}
              >
                {preset.tinesAscending.map((t) => (
                  <option key={t.id} value={t.midi}>
                    {t.tab} — {t.noteName} (MIDI {t.midi})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="inline-btn-row">
            <button
              type="submit"
              className="btn btn-secondary btn-sm"
              data-testid="add-manual-note-btn"
            >
              + Add note
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setNewStart(getSongTimeSec().toFixed(2))}
            >
              Use current playhead time
            </button>
          </div>
        </form>

        {hasSourceNotes && (
          <div className="reconversion-box">
            <h4>Conversion &amp; mapping settings</h4>
            <MappingControls
              options={mappingOptions}
              summary={mappingSummary}
              onChange={handleMappingChangeRequest}
              idPrefix="lesson-reconvert"
            />

            {pendingReconvert && (
              <div
                className="confirm-banner"
                role="alertdialog"
                aria-label="Confirm replacing edited tabs"
                data-testid="reconvert-confirm-dialog"
              >
                <p>
                  <strong>Replace current edited tabs?</strong> Confirming regenerates all tab
                  events from unchanged <code>sourceNotes</code>, discards tab edits and manually
                  added notes, and clears undo/redo history. Cancelling leaves both conversion
                  settings and current tabs unchanged. Editing tabs never modifies{' '}
                  <code>sourceNotes</code>.
                </p>
                <div className="inline-btn-row">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    data-testid="confirm-reconvert-btn"
                    onClick={() => {
                      const opts = pendingReconvert;
                      setPendingReconvert(null);
                      onApplyReconversion(opts);
                    }}
                  >
                    Confirm &amp; regenerate tabs
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    data-testid="cancel-reconvert-btn"
                    onClick={() => setPendingReconvert(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
