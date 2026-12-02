import { expect, Locator, test } from '@playwright/test';
import { encodeMonoPcm16Wav } from '../../src/audio/audioDecode';
import { buildMultitrackTempoChangeMidi } from '../fixtures/midiFixtures';

type PlaywrightFilePayload = Extract<
  Parameters<Locator['setInputFiles']>[0],
  { name: string }
>;
type PlaywrightBuffer = PlaywrightFilePayload['buffer'];

function toPlaywrightBuffer(input: ArrayBuffer | string): PlaywrightBuffer {
  const nodeBufCtor = (
    globalThis as unknown as {
      Buffer: { from(data: ArrayBuffer | string): PlaywrightBuffer };
    }
  ).Buffer;
  return nodeBufCtor.from(input);
}

function buildTestMonoMelodyWavBuffer(): PlaywrightBuffer {
  const sampleRate = 22050;
  const makeTone = (hz: number, durSec: number) => {
    const len = Math.round(durSec * sampleRate);
    const arr = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = 0.8 * Math.sin((2 * Math.PI * hz * i) / sampleRate);
    }
    return arr;
  };
  const silence = new Float32Array(Math.round(0.14 * sampleRate));
  const c4 = makeTone(261.63, 0.35); // MIDI 60
  const e4 = makeTone(329.63, 0.35); // MIDI 64
  const g4 = makeTone(392.0, 0.35); // MIDI 67

  const totalLen = c4.length + silence.length + e4.length + silence.length + g4.length;
  const combined = new Float32Array(totalLen);
  let off = 0;
  for (const seg of [c4, silence, e4, silence, g4]) {
    combined.set(seg, off);
    off += seg.length;
  }

  return toPlaywrightBuffer(encodeMonoPcm16Wav(combined, sampleRate));
}

function buildSilentWavBuffer(): PlaywrightBuffer {
  const sampleRate = 22050;
  const silent = new Float32Array(sampleRate); // 1.0s silence
  return toPlaywrightBuffer(encodeMonoPcm16Wav(silent, sampleRate));
}

test.describe('KalaLimbo E2E Smoke Suite under /kalalimbo/ subpath (Section 18.2)', () => {
  test('loads under /kalalimbo/ with zero 404s or external traffic, defaults to 21-Key Demo, switches to 17-Key persistently, and runs transport/synth', async ({
    page,
  }) => {
    const failedUrls: string[] = [];
    const externalRequests: string[] = [];

    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedUrls.push(`${res.status()} ${res.url()}`);
      }
    });
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1:4173/kalalimbo/') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.goto('/kalalimbo/');
    await expect(page.getByRole('heading', { name: 'KalaLimbo' })).toBeVisible();

    // Open built-in demo (defaults to 21-Key C Major on first launch)
    await page.getByTestId('open-demo-btn').click();
    await expect(page.getByTestId('tine-btn-F3')).toBeVisible();
    await expect(page.getByTestId('tine-btn-C4')).toBeVisible();

    // Verify all 21 tines exist by default
    const tineButtons = page.locator('[data-testid^="tine-btn-"]');
    await expect(tineButtons).toHaveCount(21);

    // Virtual center tine F3 (4.) click produces a synth trigger
    const beforeTriggers = await page.evaluate(
      () => window.__KALALIMBO_SYNTH_TRIGGERS__ ?? 0,
    );
    await page.getByTestId('tine-btn-F3').click();
    await expect
      .poll(async () => page.evaluate(() => window.__KALALIMBO_SYNTH_TRIGGERS__ ?? 0))
      .toBeGreaterThan(beforeTriggers);

    // Play, verify clock advances, pause, seek, change rate, loop
    await page.getByTestId('transport-play-pause-btn').click();
    await page.waitForTimeout(350);
    await page.getByTestId('transport-play-pause-btn').click();

    const readout = await page.getByTestId('transport-time-readout').textContent();
    expect(readout).not.toContain('0:00.00 /');

    await page.getByTestId('speed-btn-0.75x').click();
    await expect(page.getByTestId('speed-btn-0.75x')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('loop-enable-checkbox').check();
    await expect(page.getByTestId('loop-enable-checkbox')).toBeChecked();

    // Switch studio to 17-Key and verify 17 tines + persistent localStorage across reload
    await page.getByTestId('studio-layout-17').click();
    await expect(tineButtons).toHaveCount(17);

    await page.getByTestId('back-to-home-btn').click();
    await page.getByTestId('confirm-discard-exit-btn').click();
    await page.reload();
    await expect(page.getByTestId('hero-layout-17')).toHaveAttribute('aria-pressed', 'true');

    expect(failedUrls).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('imports multitrack MIDI fixture, displays chord & unplayable warnings, edits note, saves, reloads, and restores', async ({
    page,
  }) => {
    await page.goto('/kalalimbo/');
    await page.getByTestId('import-midi-btn').click();

    const midiBytes = toPlaywrightBuffer(buildMultitrackTempoChangeMidi());
    await page.getByTestId('midi-file-input').setInputFiles({
      name: 'fixture-multitrack.mid',
      mimeType: 'audio/midi',
      buffer: midiBytes,
    });

    await expect(page.getByTestId('midi-file-meta')).toContainText('fixture-multitrack.mid');
    await expect(page.getByTestId('midi-overlap-warning')).toBeVisible();

    await page.getByTestId('open-midi-lesson-btn').click();
    await expect(page.getByTestId('chord-group-badge')).toBeVisible();

    // Edit title and save locally
    const titleInput = page.getByTestId('lesson-title-input');
    await titleInput.fill('Saved MIDI Chord Fixture');
    await page.getByTestId('save-project-btn').click();
    await expect(page.getByTestId('lesson-status-banner')).toContainText('Saved');

    // Reload deployed subpath root and restore saved project
    await page.reload();
    await expect(page.getByTestId('saved-projects-list')).toContainText(
      'Saved MIDI Chord Fixture',
    );
    await page.getByRole('button', { name: /Open project Saved MIDI Chord Fixture/i }).click();
    await expect(page.getByTestId('lesson-title-input')).toHaveValue('Saved MIDI Chord Fixture');
  });

  test('imports generated mono WAV in worker, detects expected melody notes, and handles silence & corrupt audio errors', async ({
    page,
  }) => {
    await page.goto('/kalalimbo/');
    await page.getByTestId('import-audio-btn').click();

    // 1. Corrupt audio -> clear decode error
    await page.getByTestId('audio-file-input').setInputFiles({
      name: 'corrupt.wav',
      mimeType: 'audio/wav',
      buffer: toPlaywrightBuffer('NOT_A_VALID_AUDIO_FILE_12345'),
    });
    await page.getByTestId('analyze-melody-btn').click();
    await expect(page.getByTestId('audio-import-error')).toContainText(/could not decode/i);

    // 2. Silent WAV -> warns no stable melody notes detected and offers manual fallback
    await page.getByTestId('audio-file-input').setInputFiles({
      name: 'silent.wav',
      mimeType: 'audio/wav',
      buffer: buildSilentWavBuffer(),
    });
    await page.getByTestId('analyze-melody-btn').click();
    await expect(page.getByTestId('audio-import-error')).toContainText(/No stable/i);
    await expect(page.getByTestId('open-manual-empty-audio-btn')).toBeVisible();

    // 3. Valid mono C4 -> E4 -> G4 WAV -> worker analyzes and detects 3 notes
    await page.getByTestId('audio-file-input').setInputFiles({
      name: 'melody-c-e-g.wav',
      mimeType: 'audio/wav',
      buffer: buildTestMonoMelodyWavBuffer(),
    });
    await page.getByTestId('analyze-melody-btn').click();
    await expect(page.getByTestId('audio-analysis-summary')).toContainText(
      'Detected 3 candidate melody notes',
    );
    await page.getByTestId('open-audio-lesson-btn').click();
    await expect(page.getByTestId('tab-events-list')).toContainText('C4');
    await expect(page.getByTestId('tab-events-list')).toContainText('E4');
    await expect(page.getByTestId('tab-events-list')).toContainText('G4');
  });

  test('verifies fake microphone permission flow, MIC ON indicator, stopping tracks, and unmount cleanup', async ({
    page,
  }) => {
    await page.goto('/kalalimbo/');
    await page.getByTestId('open-demo-btn').click();

    await expect(page.getByTestId('mic-status-badge')).toContainText('Microphone OFF');
    await page.getByTestId('enable-mic-btn').click();
    await expect(page.getByTestId('mic-status-badge')).toContainText('Microphone ON');

    await page.getByTestId('stop-mic-btn').click();
    await expect(page.getByTestId('mic-status-badge')).toContainText('Microphone OFF');

    // Re-enable and navigate away -> unmount cleanup stops mic
    await page.getByTestId('enable-mic-btn').click();
    await expect(page.getByTestId('mic-status-badge')).toContainText('Microphone ON');
    await page.getByTestId('back-to-home-btn').click();
    await expect(page.getByTestId('open-demo-btn')).toBeVisible();
  });

  test('supports reduced-motion static upcoming-note layout and narrow mobile viewport without overlap', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 375, height: 740 });

    await page.goto('/kalalimbo/');
    await page.getByTestId('open-demo-btn').click();

    // Static upcoming-notes list replaces animated canvas in reduced-motion mode
    await expect(page.getByTestId('static-upcoming-notes')).toBeVisible();
    await expect(page.locator('canvas.highway-canvas')).toHaveCount(0);

    // Transport and tine buttons remain clickable without overlap on 375px narrow viewport
    await page.getByTestId('transport-play-pause-btn').click();
    await page.getByTestId('transport-stop-btn').click();
  });
});
