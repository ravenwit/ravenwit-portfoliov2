import React, { useRef, useState } from 'react';
import { getKalimbaPreset, KALIMBA_LAYOUT_IDS } from '../domain/tuning';
import { KalimbaLayoutId } from '../domain/types';
import { SavedProjectMeta } from '../storage/db';

type HomeViewProps = {
  selectedLayout: KalimbaLayoutId;
  onSelectLayout: (layout: KalimbaLayoutId) => void;
  savedProjects: SavedProjectMeta[];
  storageAvailable: boolean;
  storageError: string | null;
  onOpenDemo: () => void;
  onStartMidiImport: () => void;
  onStartAudioImport: () => void;
  onImportProjectJsonFile: (file: File) => void;
  onOpenSavedProject: (projectId: string) => void;
  onDeleteSavedProject: (projectId: string) => void;
  onDeleteAllData: () => void;
};

function formatDuration(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const HomeView: React.FC<HomeViewProps> = ({
  selectedLayout,
  onSelectLayout,
  savedProjects,
  storageAvailable,
  storageError,
  onOpenDemo,
  onStartMidiImport,
  onStartAudioImport,
  onImportProjectJsonFile,
  onOpenSavedProject,
  onDeleteSavedProject,
  onDeleteAllData,
}) => {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const preset = getKalimbaPreset(selectedLayout);
  const is21 = selectedLayout === '21-c-major';

  return (
    <main className="home-container">
      {/* Google Music Lab Hero Banner */}
      <section className="hero-bento">
        <div className="hero-bento-copy">
          <div className="hero-badge">
            {preset.badgeLabel} ({preset.rangeSummary}) · Interactive Learning Studio
          </div>
          <h1>KalaLimbo</h1>
          <p className="hero-lead">
            Turn MIDI songs or solo melodies into visual falling-note lessons for{' '}
            <strong>21-key</strong> and <strong>17-key</strong> C-major kalimbas. Practise at your
            own pace on desktop, tablet, or phone.
          </p>

          <div className="hero-instrument-picker" role="group" aria-label="Select your kalimba layout">
            <span className="hero-picker-label">Your kalimba:</span>
            <div className="segmented-pill-group">
              {KALIMBA_LAYOUT_IDS.map((layoutId) => {
                const p = getKalimbaPreset(layoutId);
                const active = selectedLayout === layoutId;
                return (
                  <button
                    key={layoutId}
                    type="button"
                    className={`seg-pill-btn ${active ? 'seg-pill-active' : ''}`}
                    aria-pressed={active}
                    data-testid={`hero-layout-${p.tineCount}`}
                    onClick={() => onSelectLayout(layoutId)}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <span className="hero-picker-hint">
              {is21
                ? 'Center F3 (4.) flanked by B3 (7.), G3 (5.) on left & A3 (6.), C4 (1) on right'
                : 'Center C4 (1) flanked by D4 (2) on left & E4 (3) on right'}
            </span>
          </div>

          <div className="privacy-box" role="note" aria-label="Privacy and local processing notice">
            <strong>Private by design:</strong> Everything runs locally in your browser. Imported
            MIDI files, audio recordings, and microphone signals are <strong>never uploaded</strong>{' '}
            anywhere. Local saves stay in your browser&rsquo;s IndexedDB—export JSON files anytime
            for permanent backups.
          </div>
        </div>

        {/* Decorative Geometric Kalimba Illustration */}
        <div className="hero-bento-art" aria-hidden="true">
          <svg viewBox="0 0 260 190" className="hero-illustration-svg">
            <defs>
              <linearGradient id="heroCardGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--m3-primary)" stopOpacity="0.24" />
                <stop offset="100%" stopColor="var(--m3-tertiary)" stopOpacity="0.18" />
              </linearGradient>
            </defs>
            <rect x="10" y="10" width="240" height="170" rx="28" fill="url(#heroCardGrad)" />
            {(is21
              ? [
                  { x: 26, h: 64, c: 'var(--text-muted)' },
                  { x: 44, h: 78, c: 'var(--text-secondary)' },
                  { x: 62, h: 92, c: 'var(--m3-tertiary)' },
                  { x: 80, h: 106, c: 'var(--m3-secondary)' },
                  { x: 98, h: 118, c: 'var(--m3-secondary)' },
                  { x: 116, h: 134, c: 'var(--m3-primary)' },
                  { x: 134, h: 120, c: 'var(--m3-secondary)' },
                  { x: 152, h: 108, c: 'var(--text-secondary)' },
                  { x: 170, h: 94, c: 'var(--m3-tertiary)' },
                  { x: 188, h: 80, c: 'var(--text-secondary)' },
                  { x: 206, h: 66, c: 'var(--text-muted)' },
                ]
              : [
                  { x: 38, h: 68, c: 'var(--text-muted)' },
                  { x: 58, h: 84, c: 'var(--text-secondary)' },
                  { x: 78, h: 100, c: 'var(--m3-tertiary)' },
                  { x: 98, h: 114, c: 'var(--text-secondary)' },
                  { x: 118, h: 132, c: 'var(--m3-primary)' },
                  { x: 138, h: 118, c: 'var(--text-secondary)' },
                  { x: 158, h: 102, c: 'var(--m3-secondary)' },
                  { x: 178, h: 86, c: 'var(--text-secondary)' },
                  { x: 198, h: 70, c: 'var(--text-muted)' },
                ]
            ).map((bar, i) => (
              <rect
                key={i}
                x={bar.x}
                y={22}
                width={is21 ? 10 : 12}
                height={bar.h}
                rx={5}
                fill={bar.c}
              />
            ))}
            <circle cx={is21 ? 121 : 124} cy="148" r="16" fill="var(--bg-page)" opacity="0.55" />
          </svg>
        </div>
      </section>

      {/* 4 Expressive Google-Style Launcher Cards */}
      <section className="launcher-grid" aria-label="Start a kalimba lesson">
        <button
          type="button"
          className="launcher-card launcher-card-primary"
          onClick={onOpenDemo}
          data-testid="open-demo-btn"
        >
          <span className="launcher-icon-circle launcher-icon-primary" aria-hidden="true">
            ▶
          </span>
          <span className="launcher-card-body">
            <span className="launcher-card-title">Open demo ({preset.shortLabel})</span>
            <span className="launcher-card-desc">
              {is21
                ? 'Jump right into a 12-note 21-key lesson showcasing low F3–B3 (4.–7.) & C-major tines'
                : 'Jump right into an 8-note C-major arpeggio lesson with falling notes & synth tines'}
            </span>
          </span>
          <span className="launcher-chip">Instant</span>
        </button>

        <button
          type="button"
          className="launcher-card launcher-card-blue"
          onClick={onStartMidiImport}
          data-testid="import-midi-btn"
        >
          <span className="launcher-icon-circle launcher-icon-blue" aria-hidden="true">
            ♪
          </span>
          <span className="launcher-card-body">
            <span className="launcher-card-title">Import MIDI</span>
            <span className="launcher-card-desc">
              Convert .mid / .midi tracks with exact tempo maps, key transposition &amp; chord views
            </span>
          </span>
          <span className="launcher-chip">Recommended</span>
        </button>

        <button
          type="button"
          className="launcher-card launcher-card-tertiary"
          onClick={onStartAudioImport}
          data-testid="import-audio-btn"
        >
          <span className="launcher-icon-circle launcher-icon-tertiary" aria-hidden="true">
            ∿
          </span>
          <span className="launcher-card-body">
            <span className="launcher-card-title">Import audio</span>
            <span className="launcher-card-desc">
              Estimate a solo monophonic melody locally in a Web Worker and refine in the Editor
            </span>
          </span>
          <span className="launcher-chip launcher-chip-warn">Experimental</span>
        </button>

        <button
          type="button"
          className="launcher-card launcher-card-neutral"
          onClick={() => jsonInputRef.current?.click()}
          data-testid="import-json-btn"
        >
          <span className="launcher-icon-circle launcher-icon-neutral" aria-hidden="true">
            ⤴
          </span>
          <span className="launcher-card-body">
            <span className="launcher-card-title">Import project JSON</span>
            <span className="launcher-card-desc">
              Load a previously exported KalaLimbo .json tab file from your device
            </span>
          </span>
          <span className="launcher-chip">Portable</span>
        </button>

        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Import KalaLimbo project JSON file"
          data-testid="import-json-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportProjectJsonFile(file);
            }
            e.target.value = '';
          }}
        />
      </section>

      {/* Locally Saved Library Bento Section */}
      <section className="saved-projects-card" aria-labelledby="saved-projects-heading">
        <div className="section-header-row">
          <div>
            <h2 id="saved-projects-heading">Your Practice Library</h2>
            <p className="section-subtitle">
              Projects saved locally in this browser ({savedProjects.length})
            </p>
          </div>
          {storageAvailable && savedProjects.length > 0 && !confirmClearAll && (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => setConfirmClearAll(true)}
              data-testid="delete-all-btn"
            >
              Delete all local data
            </button>
          )}
        </div>

        {confirmClearAll && (
          <div
            className="confirm-banner"
            role="alertdialog"
            aria-label="Confirm deleting all local data"
          >
            <p>
              <strong>Delete all local data?</strong> This permanently removes all saved projects
              and stored audio blobs from this browser. Exported JSON files on disk are unaffected.
            </p>
            <div className="inline-btn-row">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                data-testid="confirm-delete-all-btn"
                onClick={() => {
                  setConfirmClearAll(false);
                  onDeleteAllData();
                }}
              >
                Yes, delete all local data
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmClearAll(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!storageAvailable && (
          <p className="error-banner" role="alert">
            IndexedDB storage is unavailable in this browser session (for example, strict private
            browsing). Local project saving is disabled, but you can still use Open demo, import
            files, and Export / Import Project JSON.
          </p>
        )}

        {storageError && (
          <p className="error-banner" role="alert">
            {storageError}
          </p>
        )}

        {savedProjects.length === 0 ? (
          <div className="empty-library-box">
            <div className="empty-library-icon" aria-hidden="true">
              ♫
            </div>
            <p className="empty-state-text">
              Your local library is empty. Launch the <strong>Built-in Demo</strong> or import a
              MIDI/audio song, then tap <strong>Save</strong> inside the studio to keep it here.
            </p>
          </div>
        ) : (
          <ul className="saved-projects-grid" data-testid="saved-projects-list">
            {savedProjects.map((proj) => (
              <li key={proj.id} className="saved-project-card">
                <div className="saved-project-card-top">
                  <span
                    className={`source-avatar source-avatar-${proj.sourceKind}`}
                    aria-hidden="true"
                  >
                    {proj.sourceKind === 'midi' ? '♪' : proj.sourceKind === 'audio' ? '∿' : '★'}
                  </span>
                  <div className="saved-project-meta">
                    <strong className="saved-project-title">{proj.title}</strong>
                    <div className="saved-project-chips">
                      <span className="badge badge-octave">
                        {proj.kalimbaLayout === '21-c-major' ? '21-KEY' : '17-KEY'}
                      </span>
                      <span className="badge badge-neutral">{proj.sourceKind.toUpperCase()}</span>
                      <span className="badge badge-neutral">{proj.noteCount} notes</span>
                      <span className="badge badge-neutral">
                        {formatDuration(proj.durationSec)}
                      </span>
                      {proj.sourceKind === 'audio' && (
                        <span className="badge badge-octave">
                          {proj.audioStored ? 'Audio stored' : 'Tabs only'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="saved-project-sub">
                  Updated {new Date(proj.updatedAt).toLocaleString()}
                  {proj.fileName ? ` · ${proj.fileName}` : ''}
                </div>

                <div className="saved-project-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onOpenSavedProject(proj.id)}
                    aria-label={`Open project ${proj.title}`}
                  >
                    Open studio
                  </button>
                  {confirmDeleteId === proj.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteSavedProject(proj.id);
                        }}
                        aria-label={`Confirm deleting project ${proj.title}`}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDeleteId(proj.id)}
                      aria-label={`Delete project ${proj.title}`}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
};
