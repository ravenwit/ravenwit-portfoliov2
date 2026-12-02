import type { WorkerAnalyzeRequest, WorkerAnalyzeResponse } from './analysis.worker';
import { AudioAnalysisResult, PitchAnalysisParams } from './yin';

export type AnalysisJobHandle = {
  promise: Promise<AudioAnalysisResult>;
  cancel: () => void;
};

export function isWebWorkerSupported(): boolean {
  return typeof Worker !== 'undefined';
}

export function startWorkerAudioAnalysis(options: {
  monoSamples: Float32Array;
  sampleRate: number;
  params?: Partial<PitchAnalysisParams>;
  onProgress?: (completedFrames: number, totalFrames: number) => void;
}): AnalysisJobHandle {
  if (!isWebWorkerSupported()) {
    return {
      promise: Promise.reject(
        new Error(
          'Web Workers are unavailable in this browser environment. Try using a modern desktop or mobile browser, or import a MIDI file instead.',
        ),
      ),
      cancel: () => {},
    };
  }

  let worker: Worker | null = null;
  let settled = false;
  let rejectFn: ((reason?: unknown) => void) | null = null;

  const promise = new Promise<AudioAnalysisResult>((resolve, reject) => {
    rejectFn = reject;
    try {
      worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      settled = true;
      reject(
        new Error(
          `Could not start pitch analysis worker (${
            err instanceof Error ? err.message : 'Worker initialization failed'
          }). Check browser security settings or import a MIDI file.`,
        ),
      );
      return;
    }

    // Make a dedicated transferable copy so caller buffers are never unexpectedly neutered if reused
    const transferableSamples = new Float32Array(options.monoSamples);

    worker.onmessage = (event: MessageEvent<WorkerAnalyzeResponse>) => {
      if (settled) return;
      const data = event.data;
      if (data.type === 'progress') {
        options.onProgress?.(data.completedFrames, data.totalFrames);
      } else if (data.type === 'result') {
        settled = true;
        worker?.terminate();
        worker = null;
        resolve(data.result);
      } else if (data.type === 'error') {
        settled = true;
        worker?.terminate();
        worker = null;
        reject(new Error(data.error));
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      worker = null;
      reject(
        new Error(
          err.message ||
            'Pitch analysis worker terminated unexpectedly. Try a shorter audio clip.',
        ),
      );
    };

    const req: WorkerAnalyzeRequest = {
      type: 'analyze',
      monoSamples: transferableSamples,
      sampleRate: options.sampleRate,
      params: options.params,
    };
    worker.postMessage(req, [transferableSamples.buffer]);
  });

  const cancel = () => {
    if (settled) return;
    settled = true;
    if (worker) {
      worker.terminate();
      worker = null;
    }
    rejectFn?.(new DOMException('Audio melody analysis was canceled.', 'AbortError'));
  };

  return { promise, cancel };
}
