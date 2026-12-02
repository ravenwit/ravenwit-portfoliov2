# KalaLimbo

**KalaLimbo** is a 100% client-side static web application for creating, editing, visualizing, and practising playable tabs on **21-tine (`F3`–`E6`)** and **17-tine (`C4`–`E6`)** C-major kalimbas. Import a Standard MIDI file or an experimental single-line audio recording, inspect and refine mapped tines, follow a synchronized falling-note highway, and practise using virtual tines, your computer keyboard, or a physical kalimba via optional single-note microphone detection.

---

## Privacy & Architecture Truth

- **Static hosting only, zero server processing:** GitHub Pages (or any static file server) only delivers the static HTML, CSS, SVG, and JavaScript bundles. No backend server, cloud database, account system, third-party API, remote font/CDN, or analytics script is used.
- **Media stays on your device:** Imported `.mid`/`.midi` files, local audio recordings, and live microphone signals are processed strictly in memory inside your browser (`Web Audio API` + bundled `Web Worker`) and are **never uploaded** anywhere.
- **Local browser storage:** Saved projects are stored locally in your browser’s `IndexedDB` (`kalalimbo`, schema v1), and your preferred kalimba layout (`21-Key` default, or `17-Key`) is remembered in `localStorage`. Browser storage is **not permanent or cloud-synced** and can be cleared or evicted by browser cleanup or private browsing modes—use **Export JSON** to keep portable backups.

---

## Scope & Honest Technical Boundaries (v1.0)

- **MIDI import (reliable conversion path):** Parses `.mid`/`.midi` files locally via `@tonejs/midi` using tempo-map-accurate timestamps. Supports track inspection, single-track selection (up to 20,000 notes and 10 minutes), chord preservation (events within 30 ms), layout selection (`21-Key` vs `17-Key`), transposition (`-12` to `+12` semitones), octave folding, and optional `<= 2`-semitone nearest-tine approximation.
- **Audio import (experimental monophonic estimation):** Uses a pure TypeScript **YIN** fundamental-pitch estimator inside a bundled Web Worker to estimate a **single clear monophonic melody** (e.g., solo voice, whistle, flute, solo kalimba).
  - **Limitations:** It is **not** a source separator, polyphonic transcriber, or highest-voice extractor. Full mixes, chords, vocals with accompaniment, or percussion will cause missing or inaccurate notes. Repeated strikes of the exact same pitch separated by `< 70 ms` of silence can merge into one longer event—use the built-in **Editor** (including **Split note in half**) to refine results.
  - **Audio limits:** Maximum `50 MiB` file size and `5 minutes` (`300 s`) decoded duration. Codec support (WAV, MP3, M4A, OGG, FLAC, WebM) depends on your browser’s native `decodeAudioData` implementation. Decoding runs in browser memory and cannot be canceled mid-decode; worker pitch analysis reports frame progress and can be canceled immediately.
- **Audio backing & playback speeds:** Changing `AudioBufferSourceNode.playbackRate` alters both speed and pitch. Therefore, at speeds other than `1x` (`0.5x`, `0.75x`, `1.25x`), KalaLimbo **automatically mutes original backing audio by default** while playing unchanged-pitch synthesized kalimba tabs, with an explicit opt-in checkbox if you still wish to hear pitch-shifted backing.
- **Single-note microphone practice:** Estimates one fundamental pitch at a time (3-frame stability check, `120 ms` refractory gate). Chords and unplayable warnings are marked `unscored` and excluded from the accuracy denominator. Virtual-tine clicks and physical keyboard keys (`Z–V` + `1–9` + `Q–I` on 21-Key; `1–9` + `Q–I` on 17-Key) feed the exact same real-time practice matcher (`±100 ms` `great`, `±250 ms` `good`).

---

## Supported C-Major Kalimba Layouts (21-Tine Default & 17-Tine)

### 21-Tine C-Major Layout (Default — `F3` to `E6`)

Adds four low bass tines (`F3 = 4.`, `G3 = 5.`, `A3 = 6.`, `B3 = 7.`), placing **`F3 (4.)` at physical center index `10`**, flanked by `B3 (7.)` and `G3 (5.)` to its left and `A3 (6.)` and `C4 (1)` to its right:

| Physical Left → Right | `0` | `1` | `2` | `3` | `4` | `5` | `6` | `7` | **`8`** | **`9`** | **`10`** | **`11`** | `12` | `13` | `14` | `15` | `16` | `17` | `18` | `19` | `20` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Note** | D6 | B5 | G5 | E5 | C5 | A4 | F4 | D4 | **B3** | **G3** | **F3** | **A3** | C4 | E4 | G4 | B4 | D5 | F5 | A5 | C6 | E6 |
| **Tab** | `^^2` | `^7` | `^5` | `^3` | `^1` | `6` | `4` | `2` | **`7.`** | **`5.`** | **`4.`** | **`6.`** | `1` | `3` | `5` | `7` | `^2` | `^4` | `^6` | `^^1` | `^^3` |
| **MIDI** | 86 | 83 | 79 | 76 | 72 | 69 | 65 | 62 | **59** | **55** | **53** | **57** | 60 | 64 | 67 | 71 | 74 | 77 | 81 | 84 | 88 |

**Physical keyboard bindings (21-Key, ascending pitch F3 → E6):** `Z X C V` (`4. 5. 6. 7.`) + `1 2 3 4 5 6 7 8 9 Q W E R T Y U I` (`1` → `^^3`).

### 17-Tine C-Major Layout (`C4` to `E6`)

Targets the classic alternating 17-tine C-major layout (`C4` at physical center index `8`, `D4` at `7` to its left, `E4` at `9` to its right):

| Physical Left → Right | `0` | `1` | `2` | `3` | `4` | `5` | `6` | `7` | **`8`** | `9` | `10` | `11` | `12` | `13` | `14` | `15` | `16` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Note** | D6 | B5 | G5 | E5 | C5 | A4 | F4 | D4 | **C4** | E4 | G4 | B4 | D5 | F5 | A5 | C6 | E6 |
| **Tab** | `^^2` | `^7` | `^5` | `^3` | `^1` | `6` | `4` | `2` | **`1`** | `3` | `5` | `7` | `^2` | `^4` | `^6` | `^^1` | `^^3` |
| **MIDI** | 86 | 83 | 79 | 76 | 72 | 69 | 65 | 62 | **60** | 64 | 67 | 71 | 74 | 77 | 81 | 84 | 88 |

**Physical keyboard bindings (17-Key, ascending pitch C4 → E6):** `1 2 3 4 5 6 7 8 9 Q W E R T Y U I` (matched by `KeyboardEvent.code`, layout-independent; suppressed when typing in inputs or holding modifier keys).

---

## Experimental YIN Detector Parameters

| Parameter | Baseline Value | Notes |
|---|---|---|
| Frame window | `~92.9 ms` (`2048` samples @ `22,050 Hz`) | Computed from actual decoded `sampleRate` |
| Frame hop | `~23.2 ms` (`512` samples @ `22,050 Hz`) | Computed from actual decoded `sampleRate` |
| Fundamental range | `160 Hz – 1400 Hz` | Covers 21-key `F3` (`174.6 Hz`) through `E6` (`1318.5 Hz`) with margin |
| Minimum confidence | `0.80` (`CMNDF <= 0.20`) | Parabolic sub-sample lag interpolation |
| Silence RMS gate | `0.01` | Relative to peak-normalized analysis copy (original audio untouched) |
| Smoothing | `3-frame` median filter | Applied across voiced runs |
| Minimum note duration | `80 ms` | Shorter pitch blips are discarded |
| Same-pitch gap merge | `<= 70 ms` | Bridges brief amplitude dips within one sustained note |

---

## Prerequisites & Project Commands

- **Supported Node.js version:** Node.js `22.x` LTS recommended (`>= 18.14.0` supported).

```bash
# 1. Clean install from committed package-lock.json
npm ci

# 2. Start local development server
npm run dev

# 3. Run non-interactive unit & UI integration tests (Vitest)
npm test

# 4. Type-check (strict tsc) and build static production bundle into ./dist
npm run build

# 5. Preview built static site locally
npm run preview

# 6. Run Playwright headless browser smoke tests (builds & serves under /kalalimbo/)
npm run test:e2e
```

### Local Preview of a Non-Root GitHub Pages Subpath Build

To verify locally how the site runs when hosted under `https://USER.github.io/REPO/`:

```bash
VITE_BASE_PATH=/kalalimbo/ npm run build
npm run preview -- --host 127.0.0.1 --port 4173
# Open http://127.0.0.1:4173/kalalimbo/
```

---

## GitHub Pages Deployment

KalaLimbo includes `.github/workflows/deploy.yml` for automated GitHub Pages deployment:

1. Push this repository to GitHub.
2. In your GitHub repository, navigate to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push to `main` (or `master`), or trigger **Deploy KalaLimbo to GitHub Pages** manually from the **Actions** tab.

### Published URL Patterns & Base Path Handling

- **Project site (`github.com/<USER>/<REPO>`):**
  - Published at `https://<USER>.github.io/<REPO>/`
  - The workflow automatically sets `VITE_BASE_PATH=/<REPO>/`.
- **User / Organization root site (`github.com/<USER>/<USER>.github.io`):**
  - Published at `https://<USER>.github.io/`
  - The workflow automatically sets `VITE_BASE_PATH=/`.
- **Custom domain (`CNAME` at `/`):**
  - Define a repository Actions variable `CUSTOM_BASE_PATH=/` (Settings → Secrets and variables → Actions → Variables) so the workflow builds with `VITE_BASE_PATH=/`.

---

## Troubleshooting

- **Blank page or 404 on assets/worker on GitHub Pages:** Ensure **Settings → Pages → Source** is set to **GitHub Actions** (not "Deploy from a branch", which serves raw source instead of `./dist`), and check `VITE_BASE_PATH` if using a custom domain.
- **Microphone disabled or permission error:** Browser security requires **HTTPS** (which GitHub Pages provides) or `localhost`. If denied, click the lock/tune icon in your browser address bar to allow microphone access, then click **Enable microphone** again. Wear **headphones** so speaker playback is not picked up as your own playing.
- **No sound when clicking Play or tines:** Browsers suspend `AudioContext` until a direct click/tap gesture, and iOS devices mute Web Audio when the hardware silent/ring switch is on Silent. Tap **Play** or any tine button directly.
- **Audio file fails to decode:** Browser `decodeAudioData` codec support varies by OS/browser. Convert unsupported containers to standard `16-bit PCM WAV` or `MP3`/`M4A` under `50 MiB` and `5 minutes`.
- **“Backing audio not stored — reattach the original file”:** By default, KalaLimbo saves lightweight tabs without duplicating large audio files in IndexedDB, and JSON exports never embed raw audio. Your tabs remain playable via synthesized kalimba tones; click **Reattach audio file** and select the exact same local recording to restore backing playback.

---

## Verification Report (v1.0)

### Commands Executed & Verified

- `npm install` — Installed dependencies and generated committed `package-lock.json` (Node.js `v22.23.1`, npm `10.9.8`).
- `npm test` (`vitest run`) — **9 test files, 34 automated unit & UI integration tests passed**:
  - `tests/unit/tuning.test.ts` (4 tests): 17 unique tines, MIDI/tab/visual index bijection (`0..16`), `C4=8`, `D4=7`, `E4=9`, `D6=0`, `E6=16`, physical `KeyboardEvent.code` bindings.
  - `tests/unit/mapping.test.ts` (5 tests): exact (`60`), octave-fold (`48 -> 60`), default unplayable (`61`), nearest approximation (`61 -> 60`, tie-break `73 -> 72`), no two-step fold+nearest chaining (`49 -> unplayable`), out-of-range handling, summary counts.
  - `tests/unit/notes.test.ts` (5 tests): deterministic sorting, `30 ms` chord grouping & scoring exclusions, editor validation (`start >= 0`, `duration >= 0.05 s`, `end <= 600 s`), 25-step undo/redo (`>= 20`), reconversion rules preserving `sourceNotes`.
  - `tests/unit/yin.test.ts` (4 tests): `440 Hz -> 69`, `261.63 Hz -> 60`, silence & out-of-range rejection (including subharmonic aliasing prevention above `1400 Hz`), synthetic sine sequences across actual `22,050 Hz`, `44,100 Hz`, and `48,000 Hz` sample rates, `<= 70 ms` gap merge, and `< 80 ms` transient rejection.
  - `tests/unit/midi.test.ts` (2 tests): binary SMF Format 1 multitrack fixture (`480 PPQ`, `120 BPM -> 60 BPM` verifying tick `480 = 0.5 s` and tick `960 = 1.5 s`), empty-track disablement, chord & overlap preservation, zero-byte/corrupt rejection.
  - `tests/unit/transport.test.ts` (4 tests): fake-clock play/pause/stop/seek, `2.0 s` real time at `0.5x = 1.0 s` source advance, seek cancellation, half-open loop `[1.0, 2.0)` wrapping without firing boundary events at `2.0 s`, automatic non-`1x` backing mute.
  - `tests/unit/matcher.test.ts` (3 tests): single-match consumption, `±100 ms` `great` / `±250 ms` `good` / `> +250 ms` `missed`, wrong-pitch non-consumption, chord/unplayable exclusion, `—` on zero denominator, `0.5x` real-time tolerance scaling, calibration offset.
  - `tests/unit/storage.test.ts` (5 tests): IndexedDB save/load/delete (`projects` + `audioBlobs`), missing-audio recovery, unavailable storage/quota error guidance, JSON round-trip without audio data, readable Tab Text export.
  - `tests/unit/ui.integration.test.tsx` (2 tests): Demo launch without mic prompt, 17 accessible tine buttons, keyboard shortcut isolation when focused in inputs, reconversion confirmation modal.
- `VITE_BASE_PATH=/kalalimbo/ npm run build` & `npm run build` — Strict `tsc -b` + Vite static bundle (`dist/index.html`, `dist/assets/analysis.worker-*.js`, CSS, JS) verified with zero errors.
- `npm run test:e2e` (`playwright test` on macOS Desktop Google Chrome) — **5 end-to-end browser smoke tests passed** under `/kalalimbo/` subpath with zero 404s and zero external network requests (Demo + Web Audio synth trigger + transport/loop; MIDI multitrack import + IndexedDB save/reload; mono WAV Web Worker analysis + silence/corrupt error handling; synthetic `MediaStream` microphone permission/stop/unmount cleanup; `prefers-reduced-motion` static highway + `375x740` mobile viewport).

### Browser / Device Tests Not Performed in Automation

- **Physical acoustic kalimba + hardware microphone test:** Automated verification exercised Chromium’s synthetic `MediaStream` (`--use-fake-device-for-media-stream`). Real-room acoustic testing with a physical 17-tine kalimba and hardware microphone (and testing on physical iOS Safari / Android Chrome / desktop Firefox & Safari) was not performed in this automated build environment and should be verified manually with headphones.

