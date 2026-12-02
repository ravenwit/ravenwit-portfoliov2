/// <reference lib="webworker" />
import {
  analyzeMonoAudioSamples,
  AudioAnalysisResult,
  PitchAnalysisParams,
} from './yin';

export type WorkerAnalyzeRequest = {
  type: 'analyze';
  monoSamples: Float32Array;
  sampleRate: number;
  params?: Partial<PitchAnalysisParams>;
};

export type WorkerAnalyzeResponse =
  | {
      type: 'progress';
      completedFrames: number;
      totalFrames: number;
    }
  | {
      type: 'result';
      result: AudioAnalysisResult;
    }
  | {
      type: 'error';
      error: string;
    };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerAnalyzeRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'analyze') return;

  try {
    const result = analyzeMonoAudioSamples(
      msg.monoSamples,
      msg.sampleRate,
      msg.params,
      (completedFrames, totalFrames) => {
        const progressMsg: WorkerAnalyzeResponse = {
          type: 'progress',
          completedFrames,
          totalFrames,
        };
        ctx.postMessage(progressMsg);
      },
    );

    const doneMsg: WorkerAnalyzeResponse = {
      type: 'result',
      result,
    };
    ctx.postMessage(doneMsg);
  } catch (err) {
    const errMsg: WorkerAnalyzeResponse = {
      type: 'error',
      error: err instanceof Error ? err.message : 'Unexpected worker analysis error.',
    };
    ctx.postMessage(errMsg);
  }
};
