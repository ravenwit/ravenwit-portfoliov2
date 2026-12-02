import { downmixChannelsToMono } from '../analysis/yin';
import { ValidationResult } from '../domain/notes';

export const MAX_AUDIO_FILE_BYTES = 50 * 1024 * 1024; // 50 MiB
export const MAX_AUDIO_DURATION_SEC = 300; // 5 minutes

export type DecodedAudioAsset = {
  audioBuffer: AudioBuffer;
  monoSamples: Float32Array;
  sampleRate: number;
  durationSec: number;
  numberOfChannels: number;
};

export function validateAudioFileBeforeDecode(file: {
  name: string;
  size: number;
}): ValidationResult<true> {
  if (file.size === 0) {
    return {
      ok: false,
      error: 'The selected audio file is empty (0 bytes). Choose a valid local audio recording.',
    };
  }
  if (file.size > MAX_AUDIO_FILE_BYTES) {
    const sizeMiB = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Selected file is ${sizeMiB} MiB, which exceeds the 50 MiB v1 audio import limit. Trim or compress the clip and try again.`,
    };
  }
  return { ok: true, value: true };
}

export async function decodeAudioBlobForProject(
  blob: Blob,
  audioContext: BaseAudioContext,
  options: { maxDurationSec?: number } = {},
): Promise<ValidationResult<DecodedAudioAsset>> {
  if (blob.size === 0) {
    return { ok: false, error: 'Audio file is empty (0 bytes).' };
  }
  if (blob.size > MAX_AUDIO_FILE_BYTES) {
    return {
      ok: false,
      error: 'Audio file exceeds the 50 MiB limit. Choose a shorter or smaller recording.',
    };
  }

  let rawBuffer: ArrayBuffer;
  try {
    rawBuffer = await blob.arrayBuffer();
  } catch (err) {
    return {
      ok: false,
      error: `Could not read local audio file (${
        err instanceof Error ? err.message : 'file read failure'
      }). Verify file permissions and try again.`,
    };
  }

  let decoded: AudioBuffer;
  try {
    // Pass a sliced copy in case browser detaches the ArrayBuffer during decodeAudioData
    decoded = await audioContext.decodeAudioData(rawBuffer.slice(0));
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'unsupported or corrupt audio stream';
    return {
      ok: false,
      error: `Browser could not decode this audio file (${detail}). Codec support depends on your browser — try converting the clip to uncompressed WAV or standard M4A/MP3.`,
    };
  }

  const maxDurationSec = options.maxDurationSec ?? MAX_AUDIO_DURATION_SEC;
  if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) {
    return {
      ok: false,
      error: 'Decoded audio reported zero or invalid duration. Try another audio file.',
    };
  }

  if (decoded.duration > maxDurationSec) {
    return {
      ok: false,
      error: `Decoded audio lasts ${decoded.duration.toFixed(
        1,
      )} seconds (${(decoded.duration / 60).toFixed(
        2,
      )} min), exceeding the ${Math.round(
        maxDurationSec / 60,
      )}-minute limit. Trim the recording to 5 minutes or less and try again.`,
    };
  }

  let monoSamples: Float32Array;
  try {
    const channels: Float32Array[] = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      channels.push(decoded.getChannelData(c));
    }
    monoSamples = downmixChannelsToMono(channels);
  } catch {
    return {
      ok: false,
      error:
        'Not enough browser memory to prepare audio samples for analysis. Close unused tabs or try a shorter clip.',
    };
  }

  return {
    ok: true,
    value: {
      audioBuffer: decoded,
      monoSamples,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.duration,
      numberOfChannels: decoded.numberOfChannels,
    },
  };
}

/**
 * Encodes mono Float32Array samples [-1, 1] into a standard 16-bit PCM RIFF WAV ArrayBuffer.
 * Useful for deterministic local browser smoke fixtures without external audio files.
 */
export function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}
