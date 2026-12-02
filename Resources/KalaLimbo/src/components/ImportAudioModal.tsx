import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnalysisJobHandle, startWorkerAudioAnalysis } from '../analysis/audioAnalyzerClient';
import { AudioAnalysisResult } from '../analysis/yin';
import {
  DecodedAudioAsset,
  decodeAudioBlobForProject,
  validateAudioFileBeforeDecode,
} from '../audio/audioDecode';
import { sharedAudioEngine } from '../audio/synth';
import {
  DEFAULT_MAPPING_OPTIONS,
  mapSourceNotesToTabs,
  summarizeTabMappings,
} from '../domain/mapping';
import { DEFAULT_KALIMBA_LAYOUT } from '../domain/tuning';
import { KalimbaLayoutId, MappingOptions, Project } from '../domain/types';
import { MappingControls } from './MappingControls';

export type AudioImportCompletion = {
  project: Project;
  audioBlob: Blob;
  audioBuffer: AudioBuffer;
  optInStoreAudio: boolean;
};

type ImportAudioModalProps = {
  defaultLayout?: KalimbaLayoutId;
  onSelectLayout?: (layout: KalimbaLayoutId) => void;
  onCancel: () => void;
  onComplete: (payload: AudioImportCompletion) => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function makeAudioProjectId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `audio-${crypto.randomUUID()}`
    : `audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const ImportAudioModal: React.FC<ImportAudioModalProps> = ({
  defaultLayout = DEFAULT_KALIMBA_LAYOUT,
  onSelectLayout,
  onCancel,
  onComplete,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [projectTitle, setProjectTitle] = useState('');
  const [phase, setPhase] = useState<'idle' | 'decoding' | 'analyzing' | 'done' | 'empty-result'>(
    'idle',
  );
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);

  const [decodedAsset, setDecodedAsset] = useState<DecodedAudioAsset | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AudioAnalysisResult | null>(null);
  const [mappingOptions, setMappingOptions] = useState<MappingOptions>(() => ({
    ...DEFAULT_MAPPING_OPTIONS,
    kalimbaLayout: defaultLayout,
  }));
  const [optInStoreAudio, setOptInStoreAudio] = useState(false);

  const activeLayout = mappingOptions.kalimbaLayout ?? defaultLayout;

  const handleMappingOptionsChange = (next: MappingOptions) => {
    setMappingOptions(next);
    if (next.kalimbaLayout && next.kalimbaLayout !== mappingOptions.kalimbaLayout) {
      onSelectLayout?.(next.kalimbaLayout);
    }
  };

  const activeJobRef = useRef<AnalysisJobHandle | null>(null);
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      activeJobRef.current?.cancel();
      activeJobRef.current = null;
    };
  }, []);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    activeJobRef.current?.cancel();
    activeJobRef.current = null;

    setDecodedAsset(null);
    setAnalysisResult(null);
    setProgress(null);
    setStatusMessage(null);
    setPhase('idle');

    const check = validateAudioFileBeforeDecode(file);
    if (!check.ok) {
      setSelectedFile(null);
      setError(check.error);
      return;
    }

    setError(null);
    setSelectedFile(file);
    setProjectTitle(file.name.replace(/\.[^.]+$/, '') || 'Audio Lesson');
  };

  const handleAnalyzeMelody = async () => {
    if (!selectedFile) return;

    setError(null);
    setStatusMessage(null);
    setAnalysisResult(null);
    setProgress(null);
    setPhase('decoding');

    let ctx: AudioContext;
    try {
      ctx = await sharedAudioEngine.ensureRunningContext();
    } catch (err) {
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Could not initialize Web Audio decoder.');
      return;
    }

    const decoded = await decodeAudioBlobForProject(selectedFile, ctx);
    if (unmountedRef.current) return;

    if (!decoded.ok) {
      setPhase('idle');
      setDecodedAsset(null);
      setError(decoded.error);
      return;
    }

    setDecodedAsset(decoded.value);
    setPhase('analyzing');

    const job = startWorkerAudioAnalysis({
      monoSamples: decoded.value.monoSamples,
      sampleRate: decoded.value.sampleRate,
      onProgress: (completed, total) => {
        if (!unmountedRef.current) {
          setProgress({ completed, total });
        }
      },
    });
    activeJobRef.current = job;

    try {
      const result = await job.promise;
      if (unmountedRef.current) return;
      activeJobRef.current = null;
      setAnalysisResult(result);

      if (result.sourceNotes.length === 0) {
        setPhase('empty-result');
        setError(
          'No stable monophonic melody notes were detected (requires fundamental 160–1400 Hz, confidence >= 0.80, duration >= 80 ms). Try a cleaner solo recording, or open an empty manual editor.',
        );
      } else {
        setPhase('done');
      }
    } catch (err) {
      if (unmountedRef.current) return;
      activeJobRef.current = null;
      setPhase('idle');
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Melody analysis was canceled. You can select another file or retry.');
      } else {
        setError(err instanceof Error ? err.message : 'Audio melody analysis failed.');
      }
    }
  };

  const handleCancelAnalysis = () => {
    activeJobRef.current?.cancel();
    activeJobRef.current = null;
    setPhase('idle');
    setProgress(null);
    setAnalysisResult(null);
    setStatusMessage('Analysis canceled and partial results discarded.');
  };

  const previewSummary = useMemo(() => {
    if (!analysisResult) return null;
    const tabs = mapSourceNotesToTabs(analysisResult.sourceNotes, {
      ...mappingOptions,
      kalimbaLayout: activeLayout,
    });
    return summarizeTabMappings(tabs);
  }, [analysisResult, mappingOptions, activeLayout]);

  const buildAndComplete = (allowEmptyManual: boolean) => {
    if (!selectedFile || !decodedAsset) return;
    const srcNotes = allowEmptyManual ? [] : (analysisResult?.sourceNotes ?? []);
    if (!allowEmptyManual && srcNotes.length === 0) return;

    const now = new Date().toISOString();
    const durationSec = Math.max(1.0, decodedAsset.durationSec);
    const tabNotes = mapSourceNotesToTabs(srcNotes, {
      ...mappingOptions,
      kalimbaLayout: activeLayout,
    });

    const project: Project = {
      schemaVersion: 1,
      id: makeAudioProjectId(),
      title: projectTitle.trim() || selectedFile.name.replace(/\.[^.]+$/, '') || 'Audio Lesson',
      createdAt: now,
      updatedAt: now,
      source: {
        kind: 'audio',
        fileName: selectedFile.name,
        durationSec,
        audioStored: optInStoreAudio,
      },
      sourceNotes: srcNotes,
      tabNotes,
      settings: {
        kalimbaLayout: activeLayout,
        transposeSemitones: mappingOptions.transposeSemitones,
        octaveFold: mappingOptions.octaveFold,
        nearestApproximation: mappingOptions.nearestApproximation,
        playbackRate: 1,
        loopEnabled: false,
        loopStartSec: 0,
        loopEndSec: durationSec,
        backingVolume: 0.8,
        tabVolume: 0.85,
      },
    };

    onComplete({
      project,
      audioBlob: selectedFile,
      audioBuffer: decodedAsset.audioBuffer,
      optInStoreAudio,
    });
  };

  const isBusy = phase === 'decoding' || phase === 'analyzing';

  return (
    <section className="import-view-card" aria-labelledby="import-audio-heading">
      <div className="section-header-row">
        <h2 id="import-audio-heading">Import audio recording (Experimental)</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            activeJobRef.current?.cancel();
            onCancel();
          }}
        >
          ← Back to Home
        </button>
      </div>

      <div className="warning-banner" role="note">
        <strong>Experimental single-line melody analysis:</strong> Client-side YIN pitch detection
        can estimate a <strong>single clear monophonic melody</strong> (solo voice, flute, kalimba,
        whistle). It is <strong>not</strong> a highest-voice extractor or source separator, and may
        produce wrong or missing notes on chords, drums, or full commercial mixes. Always review and
        refine detected notes in the Editor.
      </div>

      <p className="helper-text">
        <strong>Limits (v1):</strong> Maximum file size <strong>50 MiB</strong> and maximum decoded
        duration <strong>5 minutes (300 s)</strong>. Actual audio format support (WAV, MP3, M4A,
        OGG, FLAC) depends on your browser&rsquo;s built-in decoder. Decoding may use significant
        browser memory and cannot be interrupted mid-decode.
      </p>

      <div className="file-picker-box">
        <label
          htmlFor="audio-file-input"
          className={`btn btn-primary ${isBusy ? 'btn-disabled' : ''}`}
        >
          Choose local audio file
        </label>
        <input
          id="audio-file-input"
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.webm"
          disabled={isBusy}
          className="sr-only"
          data-testid="audio-file-input"
          onChange={handleSelectFile}
        />
      </div>

      {selectedFile && (
        <div className="file-meta-bar" data-testid="audio-file-meta">
          <span>
            <strong>File:</strong> {selectedFile.name}
          </span>
          <span>
            <strong>Size:</strong> {formatBytes(selectedFile.size)}
          </span>
          {decodedAsset && (
            <span>
              <strong>Decoded duration:</strong> {decodedAsset.durationSec.toFixed(2)} s (
              {decodedAsset.sampleRate} Hz, {decodedAsset.numberOfChannels} ch)
            </span>
          )}
        </div>
      )}

      {selectedFile && !isBusy && phase !== 'done' && (
        <div className="inline-btn-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAnalyzeMelody}
            data-testid="analyze-melody-btn"
          >
            Analyze melody
          </button>
        </div>
      )}

      {phase === 'decoding' && (
        <div className="progress-panel" role="status" aria-live="polite">
          <p>
            <strong>Decoding audio in browser…</strong> (indeterminate browser step — please wait)
          </p>
        </div>
      )}

      {phase === 'analyzing' && (
        <div className="progress-panel" role="status" aria-live="polite" data-testid="audio-analysis-progress">
          <div className="progress-row">
            <strong>
              Analyzing monophonic pitch in worker:{' '}
              {progress
                ? `${progress.completed} / ${progress.total} frames (${Math.round(
                    (progress.completed / Math.max(1, progress.total)) * 100,
                  )}%)`
                : 'Starting worker…'}
            </strong>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleCancelAnalysis}
              data-testid="cancel-analysis-btn"
            >
              Cancel analysis
            </button>
          </div>
          {progress && (
            <progress
              className="analysis-progress-bar"
              value={progress.completed}
              max={Math.max(1, progress.total)}
            />
          )}
        </div>
      )}

      {statusMessage && (
        <p className="info-banner" role="status">
          {statusMessage}
        </p>
      )}

      {error && (
        <div className="error-banner" role="alert" data-testid="audio-import-error">
          <p>{error}</p>
          {phase === 'empty-result' && decodedAsset && (
            <div className="inline-btn-row" style={{ marginTop: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAnalyzeMelody}
              >
                Retry analysis
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => buildAndComplete(true)}
                data-testid="open-manual-empty-audio-btn"
              >
                Create manual tabs with this backing audio
              </button>
            </div>
          )}
        </div>
      )}

      {phase === 'done' && analysisResult && previewSummary && (
        <div className="import-details-stack" data-testid="audio-analysis-summary">
          <div className="form-field">
            <label htmlFor="audio-project-title">Project title</label>
            <input
              id="audio-project-title"
              type="text"
              value={projectTitle}
              maxLength={200}
              onChange={(e) => setProjectTitle(e.target.value)}
            />
          </div>

          <div className="info-banner">
            <strong>Detected {analysisResult.sourceNotes.length} candidate melody notes</strong>{' '}
            ({analysisResult.voicedFrames} / {analysisResult.totalFrames} voiced frames). Not
            guaranteed accurate—edit pitches, timings, or merged repeated strikes in the Editor.
          </div>

          <ul className="warnings-list">
            {analysisResult.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>

          <MappingControls
            options={{ ...mappingOptions, kalimbaLayout: activeLayout }}
            summary={previewSummary}
            onChange={handleMappingOptionsChange}
            idPrefix="audio-import"
          />

          <label htmlFor="audio-opt-in-store" className="checkbox-label storage-optin-box">
            <input
              id="audio-opt-in-store"
              type="checkbox"
              checked={optInStoreAudio}
              onChange={(e) => setOptInStoreAudio(e.target.checked)}
            />
            <span>
              <strong>Store original audio file locally when saving</strong> (off by default; uses
              browser IndexedDB device storage so backing audio persists across reloads)
            </span>
          </label>

          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => buildAndComplete(false)}
              data-testid="open-audio-lesson-btn"
            >
              Open lesson ({previewSummary.total} detected notes)
            </button>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
