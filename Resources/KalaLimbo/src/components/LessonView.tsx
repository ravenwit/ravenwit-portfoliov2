import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decodeAudioBlobForProject, validateAudioFileBeforeDecode } from '../audio/audioDecode';
import { MicLiveStatus, MicrophonePitchTracker } from '../audio/microphone';
import { sharedAudioEngine } from '../audio/synth';
import {
  TransportController,
  TransportSnapshot,
  WebAudioTransportBackend,
} from '../audio/transport';
import { hasTabEditsOrManualNotes, reconvertProjectTabs } from '../domain/mapping';
import {
  addManualTabNote,
  computeProjectDurationSec,
  createEditorHistory,
  deleteTabNoteById,
  EditorHistoryState,
  editTabNoteById,
  pushEditorHistory,
  redoEditorHistory,
  sortTabNotes,
  undoEditorHistory,
} from '../domain/notes';
import { getKalimbaPreset, KALIMBA_LAYOUT_IDS } from '../domain/tuning';
import {
  DisplayMode,
  KalimbaLayoutId,
  MappingOptions,
  Project,
  TabNote,
  Tine,
} from '../domain/types';
import { PracticeMatcher, PracticeSummary } from '../practice/matcher';
import { isIndexedDbAvailable, saveProjectToDb } from '../storage/db';
import {
  formatProjectAsTabText,
  serializeProjectToJson,
  triggerTextDownload,
} from '../storage/exporters';
import { KalimbaSvg } from './KalimbaSvg';
import { NoteHighway } from './NoteHighway';
import { PracticePanel } from './PracticePanel';
import { TabListAndEditor } from './TabListAndEditor';
import { TransportBar } from './TransportBar';

type LessonViewProps = {
  initialProject: Project;
  initialAudioBlob: Blob | null;
  initialAudioBuffer: AudioBuffer | null;
  initialOptInStoreAudio: boolean;
  initialDirty: boolean;
  missingAudioBanner: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSelectPreferredLayout?: (layout: KalimbaLayoutId) => void;
  onExitToHome: () => void;
  onSavedProjectUpdate: (saved: Project) => void;
  onAnnounce: (msg: string) => void;
};

function slugifyFilename(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'kalalimbo-project';
}

export const LessonView: React.FC<LessonViewProps> = ({
  initialProject,
  initialAudioBlob,
  initialAudioBuffer,
  initialOptInStoreAudio,
  initialDirty,
  missingAudioBanner,
  theme,
  onToggleTheme,
  onSelectPreferredLayout,
  onExitToHome,
  onSavedProjectUpdate,
  onAnnounce,
}) => {
  const [project, setProject] = useState<Project>(initialProject);
  const [history, setHistory] = useState<EditorHistoryState<TabNote[]>>(() =>
    createEditorHistory(initialProject.tabNotes),
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>('highway');
  const [isDirty, setIsDirty] = useState<boolean>(initialDirty);
  const [confirmExitDirty, setConfirmExitDirty] = useState(false);
  const [pendingTopbarLayout, setPendingTopbarLayout] = useState<KalimbaLayoutId | null>(null);

  const activeLayout = project.settings.kalimbaLayout;

  const [audioBlob, setAudioBlob] = useState<Blob | null>(initialAudioBlob);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(initialAudioBuffer);
  const [optInStoreAudio, setOptInStoreAudio] = useState<boolean>(initialOptInStoreAudio);
  const [reattachInfo, setReattachInfo] = useState<string | null>(missingAudioBanner);

  const [statusBanner, setStatusBanner] = useState<{
    kind: 'info' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [activeSongTines, setActiveSongTines] = useState<ReadonlySet<string>>(() => new Set());
  const [calibrationMs, setCalibrationMs] = useState(0);
  const [micStatus, setMicStatus] = useState<MicLiveStatus>({
    active: false,
    detectedMidi: null,
    detectedNoteName: null,
    detectedHz: null,
    confidence: null,
    error: null,
  });

  const projectDurationSec = useMemo(
    () => computeProjectDurationSec(project.source.durationSec, history.present),
    [project.source.durationSec, history.present],
  );

  const currentProjectWithTabs: Project = useMemo(
    () => ({
      ...project,
      tabNotes: history.present,
    }),
    [project, history.present],
  );

  const matcherRef = useRef<PracticeMatcher | null>(null);
  if (!matcherRef.current) {
    matcherRef.current = new PracticeMatcher(initialProject.tabNotes, 0);
  }
  const [practiceSummary, setPracticeSummary] = useState<PracticeSummary>(() =>
    matcherRef.current!.getSummary(),
  );

  const backendRef = useRef<WebAudioTransportBackend | null>(null);
  if (!backendRef.current) {
    backendRef.current = new WebAudioTransportBackend(sharedAudioEngine);
  }

  const transportRef = useRef<TransportController | null>(null);
  const [transportSnapshot, setTransportSnapshot] = useState<TransportSnapshot | null>(null);

  if (!transportRef.current) {
    backendRef.current.setBackingBuffer(initialAudioBuffer);
    const initialDur = computeProjectDurationSec(
      initialProject.source.durationSec,
      initialProject.tabNotes,
    );
    const tc = new TransportController(backendRef.current, {
      onStateChange: (snap) => {
        setTransportSnapshot(snap);
      },
      onLoopWrap: (loopStart) => {
        const m = matcherRef.current;
        if (m) {
          const snap = tc.getSnapshot();
          m.startNewPass(loopStart, snap.loopEnabled ? snap.loopEndSec : null);
          setPracticeSummary(m.getSummary());
        }
      },
      onSeek: (targetSec) => {
        const m = matcherRef.current;
        if (m) {
          const snap = tc.getSnapshot();
          m.startNewPass(targetSec, snap.loopEnabled ? snap.loopEndSec : null);
          setPracticeSummary(m.getSummary());
        }
      },
    });
    tc.setProjectTimeline({
      tabNotes: initialProject.tabNotes,
      durationSec: initialDur,
      hasBackingBuffer: Boolean(initialAudioBuffer),
      playbackRate: initialProject.settings.playbackRate,
      loopEnabled: initialProject.settings.loopEnabled,
      loopStartSec: initialProject.settings.loopStartSec,
      loopEndSec: Math.min(initialDur, Math.max(0.25, initialProject.settings.loopEndSec)),
    });
    transportRef.current = tc;
  }

  const activeSnapshot = transportSnapshot ?? transportRef.current.getSnapshot();

  const micTrackerRef = useRef<MicrophonePitchTracker | null>(null);
  if (!micTrackerRef.current) {
    micTrackerRef.current = new MicrophonePitchTracker({
      engine: sharedAudioEngine,
      onStatusChange: (st) => setMicStatus(st),
      onOnset: (onset) => {
        const tc = transportRef.current;
        const m = matcherRef.current;
        if (!tc || !m || !tc.isCurrentlyPlaying()) return;
        const snap = tc.getSnapshot();
        m.registerUserOnset({
          midi: onset.midi,
          songTimeSec: tc.getSongTime(),
          playbackRate: snap.playbackRate,
          source: 'mic',
          confidence: onset.confidence,
        });
        setPracticeSummary(m.getSummary());
      },
    });
  }

  useEffect(() => {
    sharedAudioEngine.setTabVolume(initialProject.settings.tabVolume);
    sharedAudioEngine.setBackingVolume(initialProject.settings.backingVolume, false);

    const onVisibility = () => {
      if (document.hidden && transportRef.current?.isCurrentlyPlaying()) {
        const ctxState = sharedAudioEngine.getContextIfCreated()?.state;
        if (ctxState === 'suspended') {
          transportRef.current.handleContextSuspensionOrThrottle(
            'Playback paused while browser tab was backgrounded. Press Play to continue.',
          );
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      transportRef.current?.dispose();
      micTrackerRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  useEffect(() => {
    backendRef.current?.setBackingBuffer(audioBuffer);
    transportRef.current?.setProjectTimeline({
      tabNotes: history.present,
      durationSec: projectDurationSec,
      hasBackingBuffer: Boolean(audioBuffer),
    });
    matcherRef.current?.setTabNotes(history.present);
    const snap = transportRef.current?.getSnapshot();
    if (snap && matcherRef.current) {
      matcherRef.current.resetAttempt(
        snap.songTimeSec,
        snap.loopEnabled ? snap.loopEndSec : null,
      );
      setPracticeSummary(matcherRef.current.getSummary());
    }
  }, [history.present, projectDurationSec, audioBuffer]);

  useEffect(() => {
    if (!activeSnapshot.isPlaying) return;
    const id = window.setInterval(() => {
      const tc = transportRef.current;
      const m = matcherRef.current;
      if (!tc || !m || !tc.isCurrentlyPlaying()) return;
      const snap = tc.getSnapshot();
      const changed = m.advanceTime(tc.getSongTime(), snap.playbackRate);
      if (changed) {
        setPracticeSummary(m.getSummary());
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [activeSnapshot.isPlaying]);

  const getLiveSongTimeSec = useCallback(() => {
    return transportRef.current?.getSongTime() ?? 0;
  }, []);

  const handlePlayPause = async () => {
    const tc = transportRef.current;
    if (!tc) return;

    if (tc.isCurrentlyPlaying()) {
      tc.pause();
      setActiveSongTines(new Set());
      return;
    }

    try {
      await sharedAudioEngine.ensureRunningContext();
      const snap = tc.getSnapshot();
      if (snap.songTimeSec === 0 || snap.songTimeSec >= snap.durationSec - 1e-3) {
        matcherRef.current?.resetAttempt(
          snap.loopEnabled ? snap.loopStartSec : 0,
          snap.loopEnabled ? snap.loopEndSec : null,
        );
        if (matcherRef.current) setPracticeSummary(matcherRef.current.getSummary());
      }
      tc.play();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start browser audio playback.';
      setStatusBanner({ kind: 'error', text: msg });
      onAnnounce(msg);
    }
  };

  const handleStop = () => {
    const tc = transportRef.current;
    if (!tc) return;
    tc.stop();
    setActiveSongTines(new Set());
    const snap = tc.getSnapshot();
    matcherRef.current?.resetAttempt(0, snap.loopEnabled ? snap.loopEndSec : null);
    if (matcherRef.current) setPracticeSummary(matcherRef.current.getSummary());
  };

  const handleSeek = (targetSec: number) => {
    transportRef.current?.seek(targetSec);
  };

  const handleChangeRate = (rate: number) => {
    transportRef.current?.setPlaybackRate(rate);
    setProject((prev) => ({
      ...prev,
      settings: { ...prev.settings, playbackRate: rate },
    }));
  };

  const handleConfigureLoop = (
    enabled: boolean,
    startSec: number,
    endSec: number,
  ): string | null => {
    const tc = transportRef.current;
    if (!tc) return null;
    const res = tc.configureLoop({ enabled, startSec, endSec });
    if (!res.ok) return res.error;
    setProject((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        loopEnabled: enabled,
        loopStartSec: startSec,
        loopEndSec: endSec,
      },
    }));
    return null;
  };

  const handleTabVolume = (vol: number) => {
    sharedAudioEngine.setTabVolume(vol);
    setProject((prev) => ({
      ...prev,
      settings: { ...prev.settings, tabVolume: vol },
    }));
  };

  const handleBackingVolume = (vol: number) => {
    backendRef.current?.setUserBackingVolume(vol);
    setProject((prev) => ({
      ...prev,
      settings: { ...prev.settings, backingVolume: vol },
    }));
  };

  const handleUserTriggerTine = useCallback(async (tine: Tine) => {
    try {
      await sharedAudioEngine.playImmediateTine(tine.midi, 0.85);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio playback blocked.';
      setStatusBanner({ kind: 'error', text: msg });
    }

    const tc = transportRef.current;
    const m = matcherRef.current;
    if (tc && m && tc.isCurrentlyPlaying()) {
      const snap = tc.getSnapshot();
      m.registerUserOnset({
        midi: tine.midi,
        songTimeSec: tc.getSongTime(),
        playbackRate: snap.playbackRate,
        source: 'virtual',
        confidence: 1,
      });
      setPracticeSummary(m.getSummary());
    }
  }, []);

  const handleEditNote = (
    noteId: string,
    patch: { startSec: number; durationSec: number; playableMidi: number | null },
  ): string | null => {
    const res = editTabNoteById(history.present, noteId, patch, activeLayout);
    if (!res.ok) return res.error;
    setHistory((prev) => pushEditorHistory(prev, res.value));
    setIsDirty(true);
    return null;
  };

  const handleAddManualNote = (input: {
    startSec: number;
    durationSec: number;
    playableMidi: number;
  }): string | null => {
    const newId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `manual-${crypto.randomUUID().slice(0, 8)}`
        : `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const res = addManualTabNote(
      history.present,
      {
        id: newId,
        startSec: input.startSec,
        durationSec: input.durationSec,
        playableMidi: input.playableMidi,
      },
      activeLayout,
    );
    if (!res.ok) return res.error;
    setHistory((prev) => pushEditorHistory(prev, res.value));
    setIsDirty(true);
    return null;
  };

  const handleDeleteNote = (noteId: string): string | null => {
    const res = deleteTabNoteById(history.present, noteId);
    if (!res.ok) return res.error;
    setHistory((prev) => pushEditorHistory(prev, res.value));
    setIsDirty(true);
    return null;
  };

  const handleSplitNote = (noteId: string): string | null => {
    const target = history.present.find((n) => n.id === noteId);
    if (!target || target.playableMidi === null) {
      return 'Only playable notes can be split.';
    }
    const halfDur = Number((target.durationSec / 2).toFixed(4));
    if (halfDur < 0.05) {
      return 'Note is too short to split (each half must be at least 0.05 seconds).';
    }

    const firstEdit = editTabNoteById(
      history.present,
      noteId,
      {
        startSec: target.startSec,
        durationSec: halfDur,
        playableMidi: target.playableMidi,
      },
      activeLayout,
    );
    if (!firstEdit.ok) return firstEdit.error;

    const secondId = `${noteId}-split-${Date.now().toString(36)}`;
    const secondAdd = addManualTabNote(
      firstEdit.value,
      {
        id: secondId,
        startSec: Number((target.startSec + halfDur).toFixed(4)),
        durationSec: halfDur,
        playableMidi: target.playableMidi,
        velocity: target.velocity,
      },
      activeLayout,
    );
    if (!secondAdd.ok) return secondAdd.error;

    setHistory((prev) => pushEditorHistory(prev, sortTabNotes(secondAdd.value)));
    setIsDirty(true);
    return null;
  };

  const handleUndo = () => {
    setHistory((prev) => undoEditorHistory(prev));
    setIsDirty(true);
  };

  const handleRedo = () => {
    setHistory((prev) => redoEditorHistory(prev));
    setIsDirty(true);
  };

  const handleApplyReconversion = (nextOptions: MappingOptions) => {
    const reconverted = reconvertProjectTabs(currentProjectWithTabs, nextOptions);
    setProject(reconverted);
    setHistory(createEditorHistory(reconverted.tabNotes));
    setIsDirty(true);
    setPendingTopbarLayout(null);
    if (nextOptions.kalimbaLayout) {
      onSelectPreferredLayout?.(nextOptions.kalimbaLayout);
    }
    const preset = getKalimbaPreset(reconverted.settings.kalimbaLayout);
    onAnnounce(`Regenerated ${preset.tineCount}-tine kalimba tabs.`);
  };

  const handleRequestLayoutSwitch = (nextLayout: KalimbaLayoutId) => {
    if (nextLayout === activeLayout) return;
    if (hasTabEditsOrManualNotes(history.present) && project.sourceNotes.length > 0) {
      setPendingTopbarLayout(nextLayout);
      return;
    }
    handleApplyReconversion({
      kalimbaLayout: nextLayout,
      transposeSemitones: project.settings.transposeSemitones,
      octaveFold: project.settings.octaveFold,
      nearestApproximation: project.settings.nearestApproximation,
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setStatusBanner(null);

    const res = await saveProjectToDb({
      project: currentProjectWithTabs,
      storeAudioBlob: currentProjectWithTabs.source.kind === 'audio' && optInStoreAudio,
      audioBlob,
    });
    setIsSaving(false);

    if (!res.ok) {
      setStatusBanner({ kind: 'error', text: res.error });
      onAnnounce(res.error);
      return;
    }

    setProject(res.value);
    setIsDirty(false);
    onSavedProjectUpdate(res.value);
    const savedMsg = `Saved "${res.value.title}" locally in browser storage${
      res.value.source.kind === 'audio'
        ? res.value.source.audioStored
          ? ' (including backing audio file).'
          : ' (tabs only; backing audio not stored).'
        : '.'
    }`;
    setStatusBanner({ kind: 'info', text: savedMsg });
    onAnnounce(savedMsg);
  };

  const handleExportJson = () => {
    const json = serializeProjectToJson(currentProjectWithTabs);
    const filename = `${slugifyFilename(currentProjectWithTabs.title)}.kalalimbo.json`;
    triggerTextDownload(filename, json, 'application/json');
    const note =
      currentProjectWithTabs.source.kind === 'audio'
        ? 'Exported project JSON. Backing audio is never embedded in JSON and must be reattached locally when reopened.'
        : 'Exported project JSON.';
    setStatusBanner({ kind: 'info', text: note });
    onAnnounce(note);
  };

  const handleExportText = () => {
    const text = formatProjectAsTabText(currentProjectWithTabs);
    const filename = `${slugifyFilename(currentProjectWithTabs.title)}.tabs.txt`;
    triggerTextDownload(filename, text, 'text/plain;charset=utf-8');
    setStatusBanner({
      kind: 'info',
      text: 'Exported readable tab text file with tuning and octave legend.',
    });
    onAnnounce('Exported tab text file.');
  };

  const handleReattachAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const preCheck = validateAudioFileBeforeDecode(file);
    if (!preCheck.ok) {
      setStatusBanner({ kind: 'error', text: preCheck.error });
      return;
    }

    try {
      const ctx = await sharedAudioEngine.ensureRunningContext();
      const decoded = await decodeAudioBlobForProject(file, ctx);
      if (!decoded.ok) {
        setStatusBanner({ kind: 'error', text: decoded.error });
        return;
      }

      setAudioBlob(file);
      setAudioBuffer(decoded.value.audioBuffer);

      const expectedDur = project.source.durationSec;
      const diff = Math.abs(decoded.value.durationSec - expectedDur);
      const mismatchNote =
        diff > 0.25
          ? ` Warning: attached duration (${decoded.value.durationSec.toFixed(
              2,
            )} s) differs from original project duration (${expectedDur.toFixed(
              2,
            )} s); tab synchronization assumes the exact same recording.`
          : ' Synchronization assumes this is the exact same recording.';

      const msg = `Attached "${file.name}" (${decoded.value.durationSec.toFixed(2)} s).${mismatchNote}`;
      setReattachInfo(msg);
      setStatusBanner({ kind: diff > 0.25 ? 'warning' : 'info', text: msg });
      onAnnounce(msg);
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to reattach audio file.',
      });
    }
  };

  const requestBackToHome = () => {
    if (isDirty) {
      setConfirmExitDirty(true);
    } else {
      transportRef.current?.stop();
      micTrackerRef.current?.stop();
      onExitToHome();
    }
  };

  const storageSupported = isIndexedDbAvailable();

  return (
    <main className="lesson-studio-shell">
      {/* Sticky Google Material 3 Studio Top Bar */}
      <header className="lesson-topbar">
        <div className="lesson-header-left">
          <button
            type="button"
            className="btn btn-tonal btn-sm"
            onClick={requestBackToHome}
            data-testid="back-to-home-btn"
          >
            ← Library
          </button>

          <label htmlFor="lesson-project-title-input" className="sr-only">
            Project title
          </label>
          <input
            id="lesson-project-title-input"
            type="text"
            className="lesson-title-input"
            value={project.title}
            maxLength={200}
            data-testid="lesson-title-input"
            onChange={(e) => {
              setProject((prev) => ({ ...prev, title: e.target.value }));
              setIsDirty(true);
            }}
          />

          <span className="badge badge-neutral">{project.source.kind.toUpperCase()}</span>
          {isDirty && <span className="badge badge-edited">● Unsaved</span>}
        </div>

        {/* Centered Segmented Display Mode Switcher */}
        <nav className="segmented-pill-group studio-mode-bar" aria-label="Lesson display modes">
          <button
            type="button"
            className={`seg-pill-btn ${displayMode === 'highway' ? 'seg-pill-active' : ''}`}
            aria-pressed={displayMode === 'highway'}
            data-testid="mode-highway-btn"
            onClick={() => setDisplayMode('highway')}
          >
            Highway + Tines
          </button>
          <button
            type="button"
            className={`seg-pill-btn ${displayMode === 'tablist' ? 'seg-pill-active' : ''}`}
            aria-pressed={displayMode === 'tablist'}
            data-testid="mode-tablist-btn"
            onClick={() => setDisplayMode('tablist')}
          >
            Tab Sheet + Tines
          </button>
          <button
            type="button"
            className={`seg-pill-btn ${displayMode === 'editor' ? 'seg-pill-active' : ''}`}
            aria-pressed={displayMode === 'editor'}
            data-testid="mode-editor-btn"
            onClick={() => setDisplayMode('editor')}
          >
            Note Studio
          </button>
        </nav>

        <div className="lesson-header-actions">
          <div className="segmented-pill-group" role="group" aria-label="Kalimba key layout">
            {KALIMBA_LAYOUT_IDS.map((layoutId) => {
              const p = getKalimbaPreset(layoutId);
              const selected = activeLayout === layoutId;
              return (
                <button
                  key={layoutId}
                  type="button"
                  className={`seg-pill-btn seg-pill-compact ${selected ? 'seg-pill-active' : ''}`}
                  aria-pressed={selected}
                  data-testid={`studio-layout-${p.tineCount}`}
                  onClick={() => handleRequestLayoutSwitch(layoutId)}
                >
                  {p.shortLabel}
                </button>
              );
            })}
          </div>

          {project.source.kind === 'audio' && audioBlob && storageSupported && (
            <label htmlFor="lesson-store-audio-optin" className="m3-chip-toggle">
              <input
                id="lesson-store-audio-optin"
                type="checkbox"
                checked={optInStoreAudio}
                onChange={(e) => {
                  setOptInStoreAudio(e.target.checked);
                  setIsDirty(true);
                }}
              />
              <span>Store audio</span>
            </label>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!storageSupported || isSaving}
            onClick={handleSave}
            data-testid="save-project-btn"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>

          <button
            type="button"
            className="btn btn-tonal btn-sm"
            onClick={handleExportJson}
            data-testid="export-json-btn"
          >
            JSON
          </button>

          <button
            type="button"
            className="btn btn-tonal btn-sm"
            onClick={handleExportText}
            data-testid="export-text-btn"
          >
            Tab TXT
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? '☀' : '🌙'}
          </button>
        </div>
      </header>

      {/* Banners & Alerts */}
      {pendingTopbarLayout && (
        <div
          className="confirm-banner"
          role="alertdialog"
          aria-label="Confirm switching kalimba layout"
          data-testid="topbar-layout-confirm-dialog"
        >
          <p>
            <strong>
              Switch to {getKalimbaPreset(pendingTopbarLayout).label} and regenerate edited tabs?
            </strong>{' '}
            Confirming remaps all tab events from unchanged <code>sourceNotes</code> onto the{' '}
            {getKalimbaPreset(pendingTopbarLayout).tineCount}-key layout, discarding manual tab
            edits and clearing undo/redo history.
          </p>
          <div className="inline-btn-row">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              data-testid="confirm-topbar-layout-btn"
              onClick={() => {
                const target = pendingTopbarLayout;
                setPendingTopbarLayout(null);
                handleApplyReconversion({
                  kalimbaLayout: target,
                  transposeSemitones: project.settings.transposeSemitones,
                  octaveFold: project.settings.octaveFold,
                  nearestApproximation: project.settings.nearestApproximation,
                });
              }}
            >
              Confirm &amp; switch layout
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPendingTopbarLayout(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {confirmExitDirty && (
        <div
          className="confirm-banner"
          role="alertdialog"
          aria-label="Unsaved changes confirmation"
        >
          <p>
            <strong>Leave studio with unsaved changes?</strong> Unsaved tab edits will be lost.
          </p>
          <div className="inline-btn-row">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              data-testid="confirm-discard-exit-btn"
              onClick={() => {
                setConfirmExitDirty(false);
                transportRef.current?.stop();
                micTrackerRef.current?.stop();
                onExitToHome();
              }}
            >
              Discard &amp; leave
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirmExitDirty(false)}
            >
              Stay in studio
            </button>
          </div>
        </div>
      )}

      {project.source.kind === 'audio' && !audioBuffer && (
        <div
          className="warning-banner reattach-banner"
          role="note"
          data-testid="missing-audio-banner"
        >
          <div>
            <strong>Backing audio not stored — reattach the original file.</strong> Your tabs remain
            fully playable using synthesized kalimba tones. Synchronization assumes the exact same
            recording{project.source.fileName ? ` (${project.source.fileName})` : ''}.
          </div>
          <div>
            <label htmlFor="reattach-audio-input" className="btn btn-tonal btn-sm">
              Reattach audio file
            </label>
            <input
              id="reattach-audio-input"
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.webm"
              className="sr-only"
              data-testid="reattach-audio-input"
              onChange={handleReattachAudioFile}
            />
          </div>
        </div>
      )}

      {project.source.kind === 'audio' && audioBuffer && reattachInfo && (
        <p className="info-banner" role="status">
          {reattachInfo}
        </p>
      )}

      {statusBanner && (
        <div
          className={
            statusBanner.kind === 'error'
              ? 'error-banner'
              : statusBanner.kind === 'warning'
                ? 'warning-banner'
                : 'info-banner'
          }
          role={statusBanner.kind === 'error' ? 'alert' : 'status'}
          data-testid="lesson-status-banner"
        >
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Adaptive Widescreen Split / Tablet Stage / Mobile Stack */}
      <div
        className={`studio-workspace-grid ${
          displayMode === 'editor' ? 'studio-workspace-editor-mode' : ''
        }`}
      >
        {/* Main Stage Column: Fused Highway + Kalimba + Media Player Dock */}
        <div className="studio-stage-col">
          <div className={`instrument-stage-card ${displayMode === 'highway' ? 'stage-fused' : ''}`}>
            {displayMode === 'highway' && (
              <NoteHighway
                kalimbaLayout={activeLayout}
                tabNotes={history.present}
                notePracticeStates={practiceSummary.noteStates}
                getSongTimeSec={getLiveSongTimeSec}
                isPlaying={activeSnapshot.isPlaying}
                onActiveTinesChange={setActiveSongTines}
              />
            )}

            <KalimbaSvg
              kalimbaLayout={activeLayout}
              activeSongTineIds={activeSongTines}
              onUserTriggerTine={handleUserTriggerTine}
            />
          </div>

          <TransportBar
            snapshot={activeSnapshot}
            sourceKind={project.source.kind}
            getLiveSongTimeSec={getLiveSongTimeSec}
            tabVolume={project.settings.tabVolume}
            backingVolume={project.settings.backingVolume}
            onPlayPause={handlePlayPause}
            onStop={handleStop}
            onSeek={handleSeek}
            onChangeRate={handleChangeRate}
            onConfigureLoop={handleConfigureLoop}
            onChangeTabVolume={handleTabVolume}
            onChangeBackingVolume={handleBackingVolume}
            onToggleAllowPitchShiftedBacking={(allow) =>
              transportRef.current?.setAllowPitchShiftedBacking(allow)
            }
          />
        </div>

        {/* Right / Secondary Coach & Tab Sheet Column */}
        <div className="studio-side-col">
          <PracticePanel
            kalimbaLayout={activeLayout}
            micStatus={micStatus}
            practiceSummary={practiceSummary}
            calibrationOffsetMs={calibrationMs}
            onEnableMic={() => {
              void micTrackerRef.current?.enable();
            }}
            onStopMic={() => {
              micTrackerRef.current?.stop();
            }}
            onChangeCalibrationMs={(ms) => {
              setCalibrationMs(ms);
              matcherRef.current?.setCalibrationOffsetMs(ms);
            }}
            onResetScore={() => {
              const snap = transportRef.current?.getSnapshot();
              matcherRef.current?.resetAttempt(
                snap?.songTimeSec ?? 0,
                snap?.loopEnabled ? snap.loopEndSec : null,
              );
              if (matcherRef.current) setPracticeSummary(matcherRef.current.getSummary());
            }}
          />

          <TabListAndEditor
            kalimbaLayout={activeLayout}
            tabNotes={history.present}
            hasSourceNotes={project.sourceNotes.length > 0}
            mappingOptions={{
              kalimbaLayout: activeLayout,
              transposeSemitones: project.settings.transposeSemitones,
              octaveFold: project.settings.octaveFold,
              nearestApproximation: project.settings.nearestApproximation,
            }}
            notePracticeStates={practiceSummary.noteStates}
            getSongTimeSec={getLiveSongTimeSec}
            isPlaying={activeSnapshot.isPlaying}
            showFullEditor={displayMode === 'editor'}
            undoCount={history.past.length}
            redoCount={history.future.length}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onEditNote={handleEditNote}
            onAddManualNote={handleAddManualNote}
            onDeleteNote={handleDeleteNote}
            onSplitNote={handleSplitNote}
            onApplyReconversion={handleApplyReconversion}
            onSeekToSec={handleSeek}
          />
        </div>
      </div>
    </main>
  );
};
