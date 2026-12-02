import React, { useCallback, useEffect, useState } from 'react';
import { decodeAudioBlobForProject } from './audio/audioDecode';
import { sharedAudioEngine } from './audio/synth';
import { HomeView } from './components/HomeView';
import { AudioImportCompletion, ImportAudioModal } from './components/ImportAudioModal';
import { ImportMidiModal } from './components/ImportMidiModal';
import { LessonView } from './components/LessonView';
import { createDemoProject } from './domain/demo';
import {
  DEFAULT_KALIMBA_LAYOUT,
  getKalimbaPreset,
  isKalimbaLayoutId,
  KALIMBA_LAYOUT_IDS,
} from './domain/tuning';
import { KalimbaLayoutId, Project } from './domain/types';
import {
  deleteAllLocalData,
  deleteProjectFromDb,
  isIndexedDbAvailable,
  listSavedProjects,
  loadProjectFromDb,
  SavedProjectMeta,
} from './storage/db';
import { parseImportedProjectJson } from './storage/exporters';

type ThemeMode = 'light' | 'dark';

export const KALIMBA_LAYOUT_STORAGE_KEY = 'kalalimbo-layout';

type ActiveScreen =
  | { kind: 'home' }
  | { kind: 'import-midi' }
  | { kind: 'import-audio' }
  | {
      kind: 'lesson';
      project: Project;
      audioBlob: Blob | null;
      audioBuffer: AudioBuffer | null;
      optInStoreAudio: boolean;
      dirty: boolean;
      missingAudioWarning: string | null;
    };

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('kalalimbo-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage restrictions
  }
  return 'dark';
}

function readInitialKalimbaLayout(): KalimbaLayoutId {
  try {
    const saved = window.localStorage.getItem(KALIMBA_LAYOUT_STORAGE_KEY);
    if (isKalimbaLayoutId(saved)) return saved;
  } catch {
    // Ignore storage restrictions
  }
  return DEFAULT_KALIMBA_LAYOUT;
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [preferredLayout, setPreferredLayout] =
    useState<KalimbaLayoutId>(readInitialKalimbaLayout);
  const [screen, setScreen] = useState<ActiveScreen>({ kind: 'home' });
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const storageAvailable = isIndexedDbAvailable();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('kalalimbo-theme', theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KALIMBA_LAYOUT_STORAGE_KEY, preferredLayout);
    } catch {
      // Ignore storage restrictions
    }
  }, [preferredLayout]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const refreshSavedProjects = useCallback(async () => {
    if (!storageAvailable) return;
    const res = await listSavedProjects();
    if (res.ok) {
      setSavedProjects(res.value.projects);
      if (res.value.skippedCorruptCount > 0) {
        setStorageError(
          `Skipped ${res.value.skippedCorruptCount} corrupted local project record(s).`,
        );
      }
    } else {
      setStorageError(res.error);
    }
  }, [storageAvailable]);

  useEffect(() => {
    void refreshSavedProjects();
  }, [refreshSavedProjects]);

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement(msg);
  }, []);

  const handleSelectPreferredLayout = useCallback(
    (nextLayout: KalimbaLayoutId) => {
      setPreferredLayout(nextLayout);
      const preset = getKalimbaPreset(nextLayout);
      announce(`Selected ${preset.label} as default instrument.`);
    },
    [announce],
  );

  const handleOpenDemo = () => {
    setStorageError(null);
    const demo = createDemoProject(undefined, preferredLayout);
    const preset = getKalimbaPreset(preferredLayout);
    setScreen({
      kind: 'lesson',
      project: demo,
      audioBlob: null,
      audioBuffer: null,
      optInStoreAudio: false,
      dirty: false,
      missingAudioWarning: null,
    });
    announce(`Opened built-in ${preset.tineCount}-tine kalimba demo lesson.`);
  };

  const handleCompleteMidiImport = (project: Project) => {
    setScreen({
      kind: 'lesson',
      project,
      audioBlob: null,
      audioBuffer: null,
      optInStoreAudio: false,
      dirty: true,
      missingAudioWarning: null,
    });
    announce(`Opened MIDI lesson ${project.title}.`);
  };

  const handleCompleteAudioImport = (payload: AudioImportCompletion) => {
    setScreen({
      kind: 'lesson',
      project: payload.project,
      audioBlob: payload.audioBlob,
      audioBuffer: payload.audioBuffer,
      optInStoreAudio: payload.optInStoreAudio,
      dirty: true,
      missingAudioWarning: null,
    });
    announce(`Opened audio lesson ${payload.project.title}.`);
  };

  const handleImportProjectJsonFile = async (file: File) => {
    setStorageError(null);
    if (file.size === 0) {
      setStorageError('Selected JSON file is empty (0 bytes).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setStorageError('Selected JSON file exceeds the 10 MiB import limit.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseImportedProjectJson(text, file.size, { assignNewId: true });
      if (!parsed.ok) {
        setStorageError(parsed.error);
        announce(parsed.error);
        return;
      }

      const missingWarning =
        parsed.value.source.kind === 'audio'
          ? 'Backing audio not stored — reattach the original file to play backing audio.'
          : null;

      setScreen({
        kind: 'lesson',
        project: parsed.value,
        audioBlob: null,
        audioBuffer: null,
        optInStoreAudio: false,
        dirty: true,
        missingAudioWarning: missingWarning,
      });
      announce(`Imported project ${parsed.value.title} from JSON.`);
    } catch (err) {
      const msg = `Could not read JSON file (${err instanceof Error ? err.message : 'read error'}).`;
      setStorageError(msg);
      announce(msg);
    }
  };

  const handleOpenSavedProject = async (projectId: string) => {
    setStorageError(null);
    const loaded = await loadProjectFromDb(projectId);
    if (!loaded.ok) {
      setStorageError(loaded.error);
      announce(loaded.error);
      return;
    }

    let decodedBuffer: AudioBuffer | null = null;
    let warning = loaded.value.missingAudioWarning;

    if (loaded.value.audioBlob) {
      try {
        const ctx = await sharedAudioEngine.ensureRunningContext();
        const dec = await decodeAudioBlobForProject(loaded.value.audioBlob, ctx);
        if (dec.ok) {
          decodedBuffer = dec.value.audioBuffer;
        } else {
          warning = `Stored backing audio could not be decoded (${dec.error}). Tabs remain playable.`;
        }
      } catch {
        warning =
          'Stored backing audio is ready, or click Reattach if your browser blocked decoding.';
      }
    }

    setScreen({
      kind: 'lesson',
      project: loaded.value.project,
      audioBlob: loaded.value.audioBlob,
      audioBuffer: decodedBuffer,
      optInStoreAudio: loaded.value.project.source.audioStored,
      dirty: false,
      missingAudioWarning: warning,
    });
    announce(`Opened saved project ${loaded.value.project.title}.`);
  };

  const handleDeleteSavedProject = async (projectId: string) => {
    const res = await deleteProjectFromDb(projectId);
    if (!res.ok) {
      setStorageError(res.error);
      return;
    }
    await refreshSavedProjects();
    announce('Deleted local project.');
  };

  const handleDeleteAllData = async () => {
    const res = await deleteAllLocalData();
    if (!res.ok) {
      setStorageError(res.error);
      return;
    }
    setSavedProjects([]);
    announce('Deleted all locally saved projects and audio blobs.');
  };

  return (
    <div className="app-shell">
      {/* Polite ARIA live region for key status announcements */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Google Material 3 Top App Bar (shown on Home and Import screens; Lesson has its own compact studio bar) */}
      {screen.kind !== 'lesson' && (
        <header className="m3-topbar">
          <div className="m3-topbar-brand">
            <span className="m3-brand-logo" aria-hidden="true">
              <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
                <rect x="2" y="2" width="28" height="28" rx="8" fill="currentColor" opacity="0.16" />
                <rect x="8" y="6" width="2.5" height="12" rx="1.25" fill="currentColor" />
                <rect x="12" y="6" width="2.5" height="16" rx="1.25" fill="currentColor" />
                <rect x="15.75" y="6" width="2.5" height="20" rx="1.25" fill="var(--m3-primary)" />
                <rect x="19.5" y="6" width="2.5" height="15" rx="1.25" fill="currentColor" />
                <rect x="23" y="6" width="2.5" height="11" rx="1.25" fill="currentColor" />
              </svg>
            </span>
            <span className="m3-brand-name">KalaLimbo</span>
            <span className="m3-brand-pill">Music Studio</span>
          </div>

          <div className="m3-topbar-right">
            <div className="segmented-pill-group" role="group" aria-label="Preferred kalimba layout">
              {KALIMBA_LAYOUT_IDS.map((layoutId) => {
                const p = getKalimbaPreset(layoutId);
                const selected = preferredLayout === layoutId;
                return (
                  <button
                    key={layoutId}
                    type="button"
                    className={`seg-pill-btn seg-pill-compact ${selected ? 'seg-pill-active' : ''}`}
                    aria-pressed={selected}
                    data-testid={`topbar-layout-${p.tineCount}`}
                    onClick={() => handleSelectPreferredLayout(layoutId)}
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>
            <span className="m3-privacy-chip" title="Zero uploads — 100% local in your browser">
              <span className="status-dot-green" aria-hidden="true" />
              On-Device Only
            </span>
            <button
              type="button"
              className="btn btn-tonal btn-sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? '☀ Light' : '🌙 Dark'}
            </button>
          </div>
        </header>
      )}

      {screen.kind === 'home' && (
        <HomeView
          selectedLayout={preferredLayout}
          onSelectLayout={handleSelectPreferredLayout}
          savedProjects={savedProjects}
          storageAvailable={storageAvailable}
          storageError={storageError}
          onOpenDemo={handleOpenDemo}
          onStartMidiImport={() => {
            setStorageError(null);
            setScreen({ kind: 'import-midi' });
          }}
          onStartAudioImport={() => {
            setStorageError(null);
            setScreen({ kind: 'import-audio' });
          }}
          onImportProjectJsonFile={handleImportProjectJsonFile}
          onOpenSavedProject={handleOpenSavedProject}
          onDeleteSavedProject={handleDeleteSavedProject}
          onDeleteAllData={handleDeleteAllData}
        />
      )}

      {screen.kind === 'import-midi' && (
        <main className="modal-page-wrap">
          <ImportMidiModal
            defaultLayout={preferredLayout}
            onSelectLayout={handleSelectPreferredLayout}
            onCancel={() => setScreen({ kind: 'home' })}
            onComplete={handleCompleteMidiImport}
          />
        </main>
      )}

      {screen.kind === 'import-audio' && (
        <main className="modal-page-wrap">
          <ImportAudioModal
            defaultLayout={preferredLayout}
            onSelectLayout={handleSelectPreferredLayout}
            onCancel={() => setScreen({ kind: 'home' })}
            onComplete={handleCompleteAudioImport}
          />
        </main>
      )}

      {screen.kind === 'lesson' && (
        <LessonView
          key={screen.project.id}
          initialProject={screen.project}
          initialAudioBlob={screen.audioBlob}
          initialAudioBuffer={screen.audioBuffer}
          initialOptInStoreAudio={screen.optInStoreAudio}
          initialDirty={screen.dirty}
          missingAudioBanner={screen.missingAudioWarning}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSelectPreferredLayout={handleSelectPreferredLayout}
          onExitToHome={() => {
            void refreshSavedProjects();
            setScreen({ kind: 'home' });
          }}
          onSavedProjectUpdate={() => {
            void refreshSavedProjects();
          }}
          onAnnounce={announce}
        />
      )}
    </div>
  );
};

export default App;
