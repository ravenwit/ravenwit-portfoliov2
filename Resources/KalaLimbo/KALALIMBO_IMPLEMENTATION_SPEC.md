# KalaLimbo: complete implementation specification

Version: 1.0  
Target: a complete, static web application suitable for deployment to GitHub Pages  
Audience: an AI coding agent or software developer

## 1. Instructions to the implementing agent

Build the application described below as a working repository, not a mock-up or a set of isolated examples. Implement every item marked **MUST**. Items explicitly marked **out of scope** must not be presented as completed functionality. When a choice is not specified, use the simplest implementation consistent with the acceptance tests. Do not silently substitute a server, third-party API, account system, external audio upload, or a paid service.

Deliver all source files, dependency manifests and lockfile, tests, a README, and a GitHub Actions deployment workflow. The project must build and test using the commands in section 21. Do not leave TODOs, placeholders, broken buttons, or controls that only appear to work. If a browser capability is unavailable, disable the affected feature and explain why in the UI.

This document is a practical specification, not a guarantee that an AI will implement the app correctly in one generation. Run the tests and manually verify the deployed build.

## 2. Product vision and technical truth

KalaLimbo lets a person import a MIDI file or an audio recording, create and edit playable tabs for a 17-tine kalimba, watch animated instructions, and practise with a physical or virtual kalimba.

The app MUST run entirely in the browser after its static assets are downloaded. GitHub Pages is only a static host; it runs no audio-processing code. Imported files and microphone signals MUST NOT be uploaded. No API keys are needed. Browser permissions, codecs, memory, CPU speed, and device latency still apply.

**Important quality boundary:** MIDI files provide note events and are the reliable conversion route. Basic client-side pitch detection can estimate a single clear melodic line from audio; it cannot reliably convert every commercial song or separate multiple instruments. The interface MUST describe audio analysis as experimental, show warnings, and let the user correct its result. Do not advertise perfect conversion of arbitrary audio.

**Version 1 scope:** single local user; built-in demo; MIDI import; experimental mono audio import; mapping and editable tabs; interactive lesson and playback; virtual kalimba; optional single-note microphone feedback; local persistence; JSON and text export; static deployment. There is no backend.

**Out of scope for version 1:** source separation, reliable transcription of polyphonic recordings, guaranteed beat/key detection, automatic copyright-protected song downloads, streaming-platform integration, arbitrary custom tunings, true pitch-preserving audio time stretching, microphone chord recognition, accounts, cloud sync, collaboration, PWA/offline installation, automatic online analytics, and guaranteed support for every browser/audio codec. Do not build controls implying these are supported.

Only import content the user is authorized to use. Do not provide a feature that bypasses streaming restrictions or downloads copyrighted songs.

## 3. Technology and supported environment

- React, TypeScript with strict type checking, and Vite.
- `@tonejs/midi` for MIDI parsing. Use its documented note time/duration and track information; verify behavior against the installed version. Retain MIDI tick/tempo data when present.
- Web Audio API for clock, audio playback and generated kalimba notes. Do not require a remote soundfont or licensed audio samples.
- IndexedDB using native APIs or a small library such as `idb`.
- A Vite-bundled Web Worker for offline pitch analysis. A Web Audio `AnalyserNode` is sufficient for initial microphone input; no AudioWorklet is required.
- Vitest for unit and integration tests; Playwright for browser smoke tests if environment supports it.
- CSS and SVG for the interface, with Canvas permitted for the timeline if needed. No paid fonts, CDN, or runtime external dependencies.
- Target current desktop Chrome, Edge, Firefox, and Safari. Provide a responsive touch layout for current mobile browsers, but explicitly mark microphone timing and large audio analysis as device-dependent. Test actual supported browsers rather than claiming universal support.
- No server-side routing. Use a single-page interface with no required deep links. Refresh must work at the deployed root.

All asset, worker and optional test-fixture URLs MUST work when the app is hosted at `/REPOSITORY_NAME/`, not only at `/`. Relative/imported assets MUST be used instead of hard-coded root paths.

## 4. User journeys

1. **Demo:** Open app -> click “Open demo” -> immediately see a built-in playable lesson -> start, pause, seek, change speed, loop, click tines, and inspect tabs. No microphone permission is requested.
2. **MIDI:** Select `.mid` or `.midi` -> list nonempty tracks with note count and range -> select exactly one track -> choose mapping options -> review warnings -> open lesson -> edit or practise -> save/export.
3. **Audio:** Select local audio -> see file info and analysis limitations -> click “Analyze melody” -> see progress/cancel -> inspect detected notes and warnings -> correct them in the editor -> practise. The app MUST NOT claim the detected melody is guaranteed correct.
4. **Physical kalimba practice:** In lesson click “Enable microphone” -> grant permission -> app shows microphone on and detected pitch -> start practice -> receive single-note pitch/timing feedback -> click “Stop microphone” to release the device.
5. **Return later:** Open app -> open a locally saved project -> edit and practise. If the source audio was not saved, explain that the backing file must be reattached; the tabs must remain usable without it.

## 5. UI and accessibility

### 5.1 Home

Show the app name, a short privacy statement, “Open demo,” “Import MIDI,” “Import audio,” and a list of locally saved projects with Open/Delete actions. Include “Delete all local data” with a confirmation. Default language is English. Do not start audio or request the microphone on page load.

### 5.2 Import and conversion

- Accept `.mid,.midi` for MIDI. Accept `audio/*` and common audio extensions for audio, but clearly state that actual codec support depends on the browser. Read selected files locally; no URL or streaming import is needed.
- Show name, size, and, once available, duration. Reject zero-byte files and explain invalid MIDI, unsupported codecs, decoding errors, memory errors, and read errors.
- For MIDI show track name or `Track N`, channel if available, number of notes, pitch range and a Select control. Default to the first nonempty, non-drum track; allow selection of any nonempty track. Warn when the selected track has overlapping notes. Empty tracks cannot be selected. Do not silently mix tracks.
- For audio show a warning that only a single prominent melody can be estimated, and the analysis may be incorrect for chords, drums or full arrangements.
- Limit v1 audio input to 50 MiB and 5 minutes decoded duration. State both limits before import; enforce size before decoding and duration after decoding. Release decoded resources and report a helpful error if the duration limit is exceeded. Playback format support comes from the browser; do not promise MP3, WAV or other formats on every device.
- Default mapping options: global transposition 0 semitones; same-pitch octave folding on; nearest-note approximation off. Allow transposition from -12 to +12 semitones. Recalculate mappings when these settings change, while keeping edits described in section 8.4 predictable.
- Display counts of exact, octave-folded, approximated and unplayable events. Do not silently remove unplayable notes.

### 5.3 Lesson view

Desktop layout: header with project title and Back/Save/Export; a scrollable note highway; a fixed hit line; a 17-tine SVG; transport controls; a compact tab list and editable note inspector; and a collapsible microphone/practice panel. Mobile layout stacks these areas and scrolls vertically; controls must not overlap.

Transport controls: play/pause, stop, seek, current time and duration, 0.5x/0.75x/1x/1.25x speed, loop enable and loop start/end in seconds, and volume for backing and synthesized tab playback. Clearly identify what is playing. The demo and MIDI lessons use generated tab sounds. An audio lesson may also play its original backing at 1x or, with an explicit warning, at another speed as described in section 11.

Provide three display modes: note highway plus tines; numbered tab list plus tines; and editor. Upcoming events have a label and lane; played, active, successful and missed states have both text/icon and color differentiation. When an unplayable event approaches, display its warning on the timeline and in the tab list rather than assigning it a false tine.

Offer play/pause/seek/loop controls by keyboard and accessible labels for every interactive element. Tines must be focusable buttons with labels such as “C4, tab 1, center tine.” Indicate focus visibly. Do not rely only on color or tooltips; respect reduced-motion preferences by replacing moving falling notes with a static upcoming-note list while preserving playback controls. Use semantic headings, adequate contrast and a polite live region for important status/errors; do not announce every animation frame.

### 5.4 Virtual instrument

Click/tap or keyboard activates a tine immediately. Use physical `KeyboardEvent.code` values so key position does not depend on keyboard layout. Map ascending pitches in section 7 to these codes, in order: `Digit1` through `Digit9`, then `KeyQ`, `KeyW`, `KeyE`, `KeyR`, `KeyT`, `KeyY`, `KeyU`, `KeyI`. Display these bindings. Ignore repeated keydown events, shortcuts with modifiers, and keystrokes while an editable input or text area has focus. Do not hijack standard browser shortcuts. A button press should audibly play the note and briefly highlight its tine.

## 6. Data model and timing conventions

Use JSON-serializable app-owned types. The following is a required contract; add fields if needed without changing the meaning of these fields.

```ts
type SourceKind = 'demo' | 'midi' | 'audio';
type MappingStatus = 'exact' | 'octave' | 'approximate' | 'unplayable';

type Tine = {
  id: string;              // e.g. C4
  midi: number;
  noteName: string;
  tab: string;             // e.g. 1, ^1, ^^1
  visualIndex: number;     // 0 is physical left, 16 is right
};

type SourceNote = {
  id: string;
  sourceStartSec: number;
  sourceDurationSec: number;
  midi: number;            // integer 0..127
  velocity: number;        // 0..1
  confidence: number | null; // audio estimate 0..1; MIDI null
  startTick?: number;      // optional MIDI provenance
  durationTicks?: number;
};

type TabNote = {
  id: string;
  sourceNoteId: string | null; // null for manually added notes
  startSec: number;
  durationSec: number;
  originalMidi: number;
  requestedMidi: number;   // after global semitone shift
  playableMidi: number | null;
  tineId: string | null;
  mappingStatus: MappingStatus;
  confidence: number | null;
  velocity: number;
  edited: boolean;
};

type Project = {
  schemaVersion: 1;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  source: {
    kind: SourceKind;
    fileName: string | null;
    durationSec: number;
    audioStored: boolean;
  };
  sourceNotes: SourceNote[];
  tabNotes: TabNote[];
  settings: {
    transposeSemitones: number;
    octaveFold: boolean;
    nearestApproximation: boolean;
    playbackRate: number;
    loopEnabled: boolean;
    loopStartSec: number;
    loopEndSec: number;
    backingVolume: number;
    tabVolume: number;
  };
};
```

Seconds in source coordinates are the canonical timeline used by the editor, animation, waveform, loop and scoring. `sourceDurationSec` and `durationSec` are positive. Sorting is by `startSec`, then MIDI, then stable ID. Project duration is the greater of source media duration and the maximum tab-note end, with a minimum of 1 second. Use IDs, never array indexes, for edits and scoring.

MIDI source ticks may be kept as provenance, but do not confuse ticks with seconds or assume constant tempo. Use parser-derived seconds for the canonical timeline and verify tempo changes using tests. Audio imports do not have meaningful MIDI ticks. Do not fabricate a BPM, bar grid, or key signature for audio.

Persist audio files as original `Blob`s, not `AudioBuffer`s. Keep `AudioContext`, Web Audio nodes, MediaStream, audio buffers and worker references outside serializable project state. Validate all JSON read from IndexedDB or imports; reject malformed, negative, nonfinite or out-of-range values with an informative message.

## 7. Fixed 17-tine C-major tuning

This layout is the precise default for version 1. Actual physical kalimbas can vary, so label it clearly as one common layout. C4 is central; D4 is immediately to its left and E4 immediately to its right. Physical left/right must never be inferred from ascending pitch order.

| MIDI | Note | Tab | Visual index |
|---:|---|---|---:|
| 60 | C4 | 1 | 8 |
| 62 | D4 | 2 | 7 |
| 64 | E4 | 3 | 9 |
| 65 | F4 | 4 | 6 |
| 67 | G4 | 5 | 10 |
| 69 | A4 | 6 | 5 |
| 71 | B4 | 7 | 11 |
| 72 | C5 | ^1 | 4 |
| 74 | D5 | ^2 | 12 |
| 76 | E5 | ^3 | 3 |
| 77 | F5 | ^4 | 13 |
| 79 | G5 | ^5 | 2 |
| 81 | A5 | ^6 | 14 |
| 83 | B5 | ^7 | 1 |
| 84 | C6 | ^^1 | 15 |
| 86 | D6 | ^^2 | 0 |
| 88 | E6 | ^^3 | 16 |

In text export `^` denotes one octave above C4–B4, and `^^` two octaves above; document this legend. On SVG, show the same exact strings; optionally add conventional octave dots, but never use dots alone without a legend. Simultaneous events are grouped visually but remain separate `TabNote` objects. A text export can render simultaneous tab strings as `[1 3]`, with timestamp and duration in seconds; do not imply this is a universal notation standard.

## 8. Deterministic mapping and editing

### 8.1 Mapping algorithm

For each source note, in order:
1. Set requested MIDI to source MIDI plus the selected global transposition. If outside 0–127, mark unplayable.
2. If requested MIDI exactly equals a tine MIDI, map it with status `exact`.
3. Otherwise, if octave folding is enabled, find tines with the same pitch class as requested MIDI. Choose the candidate with smallest absolute semitone distance; break ties by lower MIDI. Mark `octave` and visibly show original -> mapped pitch.
4. Otherwise, if nearest approximation is explicitly enabled, find the tine nearest to requested MIDI by absolute semitone difference. Allow only a distance of at most 2 semitones; break ties by lower MIDI. Mark `approximate` and show original -> mapped pitch. Do not combine octave folding and nearest approximation into an undocumented two-step pitch alteration.
5. Otherwise set tine and playable MIDI to null, mark `unplayable`, show a warning, do not synthesize the event or score it as a miss.

Preserve start time, duration, velocity, confidence and a reference to the source note. Notes must never be silently discarded. Let the user inspect all adjustments. If an audio analysis finds no stable notes, show an error and allow retry or manual creation; an empty tab is not a successful automatic conversion.

Examples: 60 -> C4 exact; 48 -> C4 octave; 61 -> unplayable by default; 61 -> C4 approximate if nearest enabled; 73 -> unplayable even with folding, unless nearest is enabled, in which case nearest direct tine is C5 or D5 and the lower tie is C5.

### 8.2 Chords

MIDI events with the same start time within 30 ms form a visual chord group; retain each event's original time and independently mapped tine. Play all mapped notes at their own times. A chord can be shown and edited, but microphone scoring MUST mark chords as `unscored` because this version detects one pitch at a time. Do not silently reduce chords to a single melody note.

### 8.3 Editing controls

All projects MUST support adding and deleting an event and changing its start time, duration and playable pitch through labelled form controls; a draggable timeline is optional. The controls must work on mobile and with keyboard only. Values are clamped or rejected with a message: start >= 0, duration >= 0.05 s, MIDI pitch must be one of the 17 tines for a playable manual note, and end must not exceed a configurable project limit of 10 minutes. Editing a pitch directly makes its mapping exact for the selected tine and marks the event edited. A manual event has `sourceNoteId: null`. Provide undo and redo for at least the most recent 20 editor operations during the current session.

### 8.4 Reconversion rules

Changing conversion settings prompts before replacing current tab events if any are edited or manually added. Confirming regenerates all tab events from unchanged `sourceNotes`, discards tab edits/manual additions and clears undo/redo; cancelling leaves both settings and tabs unchanged. Editing tabs never modifies `sourceNotes`. Display this rule in the confirmation.

## 9. MIDI import

Parse the local file using `@tonejs/midi`. Normalize each selected track note using the parser's pitch, start time, duration and velocity; keep valid nonnegative times and finite positive durations. Do not assume 120 BPM for all source material; rely on the MIDI tempo map/parser conversion, and test tempo changes. Sort notes deterministically. Track names may be missing; empty tracks, malformed files and unsupported MIDI encodings require clear error handling. For v1, do not attempt playback of every source MIDI instrument: the selected track is rendered as synthesized mapped kalimba tones, preserving individual event times and chord events.

If a file contains more than 20,000 selected-track notes or a selected track lasts over 10 minutes, reject that selection with a clear message. A note's original MIDI pitch remains visible even if it is mapped differently. Include a small programmatically created multitrack MIDI fixture in tests, with a tempo change and a chord; avoid embedding copyrighted songs.

## 10. Experimental audio-to-note analysis

### 10.1 Behavior and limits

Use `decodeAudioData` locally following a user action, then compute analysis input from the decoded buffer without altering the original backing audio. Downmix channels by arithmetic mean. Inform the user if analysis is weak or detects no notes. A mono pitch detector is NOT a highest-voice extractor and must not be described as one.

### 10.2 Reproducible baseline algorithm

Use a worker and a tested YIN or McLeod-style monophonic pitch implementation. A small, locally bundled library is allowed if its license permits use and its API is tested; otherwise implement a pure TypeScript detector. Use actual buffer sample rate; do not assume decoding always yields 44.1 kHz. Optional explicit resampling to 22,050 Hz using a documented browser or deterministic algorithm is permitted, but calculations MUST use the actual resulting sample rate.

Baseline parameters: frame length approximately 93 ms (e.g. 2048 samples at 22,050 Hz), hop approximately 23 ms (512 at 22,050), frequency range 200–1400 Hz, minimum pitch confidence 0.80, RMS gate 0.01 relative to normalized analysis samples, minimum note 80 ms, gap merge at most 70 ms, and median smoothing over 3 valid pitch estimates. Normalize only the analysis copy by its peak, with an all-silence check; the original audio must not be boosted. Express cutoffs in seconds/Hz so other sample rates work. Display the experimental nature of these heuristics.

1. Convert the decoded audio to mono, make an analysis copy and handle silence safely.
2. Send the transferable mono data plus sample rate and parameters to the worker; report completed-frame progress no more than a few times per second. Cancel must terminate the worker, discard partial results and re-enable import.
3. For each frame compute RMS, gate silence, estimate fundamental frequency and confidence; reject weak, nonfinite and out-of-range estimates. Convert with `midiFloat = 69 + 12 * log2(hz / 440)` and round to the nearest semitone. Use equal-tempered A4 = 440 Hz.
4. Smooth estimates. Collapse adjacent same-MIDI voiced frames into notes, merge short gaps and discard events shorter than the minimum. Use frame start/hop times consistently and clamp resulting note bounds to decoded duration. Because frame-based pitch detection can merge repeated strikes of the same pitch, show a warning and provide editing/splitting through the form-based editor (splitting may be achieved by adjusting duration and adding an event).
5. Store pitch confidence as a 0–1 summary of accepted frames. Do not claim a calibrated probability. Set source velocity to a normalized RMS estimate or a constant 0.8 if unavailable. Map through section 8 and display all warnings.

No automatic beat detection, key estimation, transcription of multiple simultaneous notes, vocal isolation or recording from the microphone into a file is required. The detector's parameters and limitations should be documented in the README.

## 11. Audio engine, clocks and animation

### 11.1 Initialization

Create/resume the shared `AudioContext` only from a user gesture. Route synthesizer, backing and metronome if any through gain nodes. Catch rejected context resumes and explain how to retry. Do not automatically start sound. The default generated sound uses Web Audio oscillators and gain envelopes: fundamental plus quiet higher partials, quick attack (about 5 ms), exponential decay (about 0.7 s), and a short release. Ensure oscillator and gain nodes are stopped/disconnected after use. This is a synthesized approximation, not a recorded instrument.

### 11.2 Transport

Use `audioContext.currentTime` as the playback clock. Keep an anchor context time, source offset and playback rate. While playing, `songTime = sourceOffset + (context.currentTime - anchorContextTime) * playbackRate`; while paused, songTime is the stored offset. At play, seek, rate change, loop wrap or pause, first capture the current song position; cancel scheduled future synth nodes, stop/recreate any one-shot `AudioBufferSourceNode`, re-anchor and schedule the new segment. Never try to restart a stopped buffer source. Stop resets position to 0; pause preserves position. Seeking clamps to `[0, duration]`. End of non-looping playback pauses at duration. Changing speed does not change stored note times or mapped pitches.

Use a short look-ahead scheduler, for example run every 25 ms and schedule no more than 100 ms ahead in context time. The interval is only for filling the scheduling window, not the master clock. Map a note onset at source time `t` to `anchorContextTime + (t - sourceOffset) / rate`; trigger each onset once per pass. Schedule only future onsets after a seek, without retriggering notes already started. Track scheduled IDs per transport generation to avoid duplicates. Cancel all future nodes on pause/seek/rate changes; prevent clicks with short gain ramps where practical.

### 11.3 Loop semantics

Loop endpoints are source seconds, with `0 <= start < end <= duration` and a minimum span of 0.25 seconds. Reject invalid values and explain. When enabled, playback within the range wraps from loop end to loop start; note onsets in `[start,end)` play on every iteration and onsets at end belong to the following timeline, not the loop. If playback starts outside the selected loop, seek to loop start on Play. Ensure future scheduled events and backing audio never leak beyond the boundary. Recreate the backing source at each wrap. Test loop transitions with a fake clock; a short look-ahead design may have small discontinuities, so do not promise gapless looping on every device.

### 11.4 Audio backing and speed

For imported audio, `AudioBufferSourceNode.playbackRate = rate` changes both speed and pitch. Because this affects musical alignment with a physical kalimba, audio backing MUST automatically mute at rates other than 1x by default, show “Original backing muted: speed changes also change its pitch,” and continue to play unchanged-pitch synthesized tab notes at the requested speed. Optionally provide an explicit checkbox “Play pitch-shifted original anyway”; when enabled, explain it will not match the kalimba pitches. At 1x restore the user's backing-volume setting. Do not describe this as pitch-preserving audio time stretching. MIDI/demo synthesized tab sounds must retain their pitch at all speeds.

### 11.5 Rendering

The animation uses `requestAnimationFrame` only to sample the transport clock and draw; it is not the clock. Render a 3-second source-time look-ahead and 0.5-second look-behind, adjusted for playback rate if the chosen visual design is wall-time based; document the choice and apply consistently. For a vertical highway: `y = hitLineY - (note.startSec - songTime) * pixelsPerSourceSecond`; future notes appear above the hit line and move down. Each playable note uses its tine's physical `visualIndex` as the lane. Chords can appear in multiple lanes. At hit time highlight the associated tine; unplayable notes appear as warning markers outside tine lanes.

The tab list and timeline must remain synchronized through play, pause, seek, speed changes and loops. Recompute visible items from time rather than moving elements by a fixed distance each frame. On background-tab throttling or audio-context suspension, stop/re-anchor safely and show a status; do not accumulate frame-time drift.

## 12. Microphone practice

### 12.1 Permission, lifecycle and privacy

Request `getUserMedia` only when the user clicks “Enable microphone.” Require secure context or localhost; if unavailable, provide a clear message. Request reasonable audio constraints with echo cancellation, noise suppression and automatic gain disabled where supported; retry with `{audio: true}` if strict constraints fail. Show permission denied, missing device and insecure context errors distinctly where possible. Never send, record or persist microphone audio. Show an obvious on/off indicator. Stop every track on Stop, leaving the lesson, deleting/closing the project, or unmounting; do not auto-restart. Recommend headphones because speaker playback can be detected as the user's input.

### 12.2 Detection

Connect the input to an analyser, not to the speakers. At approximately 20–40 checks per second, read a sufficiently long time-domain buffer, apply RMS gating and the same or compatible single-pitch estimator; detect roughly 200–1400 Hz. Require 3 consecutive valid estimates within one semitone before presenting a stable pitch. Trigger a new user-note event only after onset/re-articulation or after the signal drops below the gate and then rises; add a short refractory period (e.g. 120 ms) to avoid scoring one sustain repeatedly. Briefly show detected pitch and confidence. Frame timing, device latency, noise, background playback and repeated same-pitch attacks can cause errors; never claim laboratory accuracy.

For users without a physical instrument or microphone, virtual-tine presses MUST generate practice events through the same matcher. Do not double-count the app's own synthesized audio as microphone input; recommend headphones and permit users to mute synth/backing.

### 12.3 Matching and scoring

An attempt begins when playback starts and resets on Stop or a new attempt; seeking or wrapping starts a new scoring pass for affected events. Keep individual hit/miss status per pass. Only playable, non-chord events are scoreable. Chord groups and unplayable notes are shown as unscored and excluded from the denominator.

For each new played pitch event, choose the nearest not-yet-matched scoreable expected onset with the same `playableMidi` within ±0.25 seconds of expected **real playback time**. Compute real-time delta from source-time delta divided by playback rate, with optional user-configurable calibration offset default 0 ms and range -300 to +300 ms. Break ties by earlier expected time. Mark a single expectation matched; a user event cannot match multiple notes. A match within ±100 ms is `great`; otherwise within ±250 ms is `good`. An expectation becomes `missed` once its +250 ms window has elapsed. Wrong pitches appear as an informational “wrong note” but do not consume an expected note. Do not count microphone-detection uncertainty as a definitive wrong note. Summarize `matched / (matched + missed)`; if the denominator is zero show `—`, not 100%. Show scoreable, matched, missed and unscored counts separately. Do not claim the score measures musical expression.

## 13. Persistence, project portability and export

Use IndexedDB database `kalalimbo`, schema version 1, with stores `projects` keyed by project ID and `audioBlobs` keyed by project ID. Save project metadata and tabs when the user clicks Save; show success or failure. Prompt before leaving a dirty project. Store original audio only when the user explicitly opts in at import or save, warning that it uses device storage; the default is off. On deletion remove both project and its blob in one transaction. Handle denied storage/quota gracefully and offer JSON export. Do not imply browser storage is permanent or synced.

On reopen, load metadata and any saved blob; if an audio blob is absent, keep tabs fully playable using the synthesizer and show “Backing audio not stored — reattach the original file.” Provide a reattach control that decodes a user-selected local file; show its name and duration and warn that synchronization assumes the same recording. Never silently accept a different file as a verified match.

Provide:
- **Export project JSON:** versioned `Project` including tabs/source notes/settings, but no audio blob or microphone input. Download via Blob. Explain that audio must be reattached.
- **Import project JSON:** validate schema/version and all relevant fields; reject unsupported versions, invalid event IDs, values and excessive event counts without modifying the current project. Generate a new project ID by default to avoid overwrite.
- **Export tab text:** include title, tuning and octave legend; one event/group per line with start seconds, duration seconds, tab string or `UNPLAYABLE`, and any mapping warning. This is a simple readable export, not standard sheet music.

Store global UI preferences separately if useful. No automatic project deletion, network sync, analytics or tracking.

## 14. Built-in demo

Generate a demo in code using the first phrase of a simple public-domain-style melody or original notes. To avoid licensing ambiguity use the following original fixture, all with velocity 0.8 and duration 0.4 s: at 0.0 C4 (60), 0.5 E4 (64), 1.0 G4 (67), 1.5 C5 (72), 2.0 G4 (67), 2.5 E4 (64), 3.0 D4 (62), 3.5 C4 (60). Set duration 4.0 seconds. No audio file or network access is needed. Use this exact fixture in the smoke test. Open Demo must work on first launch and after a reset.

## 15. Suggested module structure

```text
kalalimbo/
  .github/workflows/deploy.yml
  index.html
  package.json
  package-lock.json
  tsconfig.json
  vite.config.ts
  README.md
  src/
    main.tsx
    App.tsx
    app/                  # view state and accessible shell
    components/           # controls, tine SVG, tab list, note highway
    domain/               # models, tuning, mapping, edits, validation
    midi/                 # MIDI import and normalization
    analysis/             # pitch detection, grouping, analysis worker
    audio/                # audio decoding, synth, transport, microphone
    practice/             # event matcher and attempt scoring
    storage/              # IndexedDB, JSON and text export
    styles/
  tests/                  # unit, integration and optional browser tests
```

The organization can differ if boundaries remain clear. Pure domain algorithms MUST be independent of React and Web Audio so they can be unit tested. React state MUST not update 60 times per second for the entire app just to animate; isolate the visual renderer and use refs or a narrowly scoped render loop.

## 16. Security, privacy and resource handling

- No `eval`, untrusted HTML injection, runtime third-party scripts, remote font/CDN loads or external APIs. Treat file names and project titles as plain text.
- Network requests in a production session should be limited to loading the static app's own hosted assets. Browser permission prompts are expected. Imported media remains local.
- Clean up AudioNodes, timers, requestAnimationFrame callbacks, workers, blob URLs, AudioContexts when appropriate, and MediaStream tracks. Cancel analysis safely on navigation.
- Bound file sizes, note counts, decoded duration, JSON sizes and editor values. Set JSON import maximum 10 MiB and 20,000 events.
- README must distinguish static-asset hosting from audio transmission and state that browser storage can be cleared or evicted.

## 17. Error and status messages

Every asynchronous operation must have pending, success and failure states. At minimum handle: invalid/oversized MIDI, unsupported or corrupt audio, audio duration limit, no stable melody, canceled analysis, unavailable worker, blocked/resume-failed audio context, microphone permission denial, no microphone, insecure context, unavailable IndexedDB, quota exceeded, invalid project JSON, and loop bounds errors. Error messages must say what the user can try next. Avoid fake progress percentages if a browser step does not report progress: show an indeterminate state for decoding and measurable frame progress for worker analysis.

## 18. Test plan and objective acceptance criteria

Use reproducible fixtures; never depend on a remote API.

### 18.1 Unit tests

1. Tuning: exactly 17 unique tine IDs, MIDI values and visual positions 0–16; C4 at 8, D4 at 7, E4 at 9; physical order matches section 7.
2. Mapping: exact 60, octave 48, default unplayable 61, nearest 61 -> 60, upper/lower ties pick the lower pitch, out-of-range remains unplayable; user settings and warnings remain accurate.
3. Notes: deterministic sort; chord grouping within 30 ms; unplayable and chord scoring exclusions; edit validation; add/delete; 20-operation undo/redo; reconversion confirmation rules.
4. Pitch: A4 440 Hz -> MIDI 69; C4 about 261.63 Hz -> 60; silent input produces no note; synthetic sine input within the supported range produces the expected MIDI under normal conditions; invalid frequency is rejected. Test analysis with actual sample rates rather than a hard-coded 44.1 kHz assumption. Avoid claiming success on arbitrary mixed music.
5. MIDI: a generated fixture with 480 PPQ, tempo 120 BPM until tick 480, then 60 BPM, has tick 480 at 0.5 s and tick 960 at 1.5 s. Verify selected-track note normalization, chord preservation, empty track handling and invalid file handling. Check the behavior of the actual chosen parser.
6. Transport with a fake audio clock: play/pause/seek/rate preserve the source-time position; 2 s of real time at 0.5x advances 1 source second; scheduled notes fire once per pass; seek cancels old future events; loop end wraps to start and does not play an end-boundary event twice. End clamps at duration.
7. Practice: one user onset matches at most one expected event; same pitch and ±100 ms is great, +200 ms is good, beyond ±250 ms misses; wrong pitches do not consume expected notes; chords and unplayable events are not denominator entries; no scoreable attempts shows `—`; slower rates use real-time tolerance.
8. Serialization: JSON round trip, invalid/unknown schema rejection, missing audio recovery, audio blob deletion, quota/error path and no accidental audio inclusion in JSON.

### 18.2 Browser/integration smoke tests

- Fresh load -> Open demo -> 17 tines -> play/pause/seek -> animation position tracks the transport -> change rate -> loop -> virtual tine produces a synth trigger.
- Import a fixture MIDI, select a track, inspect mapping warnings, edit a note, save, reload and restore. Test chord display separately.
- Import a generated short mono WAV, run analysis, verify nonempty expected note regions within practical tolerances, and verify worker progress/cancel. Test silence and corrupt input.
- In a test browser with a fake media stream, verify permission flow, microphone on indicator, pitch input, stopping tracks and unmount cleanup. Also manually test one real microphone and document device/browser.
- Test keyboard-only access, editor input focus behavior, visible focus, reduced-motion layout and narrow viewport.
- Verify production build under a non-root prefix such as `/kalalimbo/`: app, worker, CSS and test assets load without 404; fresh navigation to the deployed root works. Inspect network logs: no imported audio/microphone upload or external API traffic.

### 18.3 Honest performance targets

On a typical modern desktop, demo controls should respond immediately and a 30-second clean mono recording should analyze without freezing the UI. No guaranteed seconds-to-process target is required across devices. Large-file rejection and worker cancellation must remain responsive where the browser permits. Warn that decoding itself may use significant memory and may not be cancelable mid-operation.

## 19. GitHub Pages deployment

The app is built into static assets and deployed using GitHub Actions. Configure Vite to derive its base from an environment variable with a safe default for local development:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_PATH || '/',
});
```

For a project site `https://USER.github.io/REPO/`, use `VITE_BASE_PATH=/REPO/` when building. For a user/organization site or custom domain at the root, use `/`. Use Vite asset imports and its worker bundling pattern, for example `new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })`; verify this in the built site. Do not use absolute `/assets/...` URLs.

Provide `.github/workflows/deploy.yml` that runs on pushes to the default branch and manual dispatch, installs from the committed lockfile with `npm ci`, runs tests, builds with the appropriate base path, uploads `dist` using `actions/upload-pages-artifact`, and deploys with `actions/deploy-pages`. Configure required Pages permissions (`contents: read`, `pages: write`, `id-token: write`), a `github-pages` environment and a Pages concurrency group. Explain in README that repository Settings -> Pages -> Source must be GitHub Actions. The workflow should derive `/REPO/` from the GitHub repository name but handle `USER.github.io` root-site repositories explicitly; document custom-domain base customization rather than guessing it.

The README must include the exact published URL pattern, `npm ci`, `npm run dev`, `npm test`, `npm run build`, local preview of a non-root build, and troubleshooting for Pages base paths, HTTPS microphone permission, browser audio support, and missing local backing audio.

## 20. Definition of done

The delivery is complete only if all MUST features above are implemented, all mandatory automated tests pass, a production build works under a Pages subpath, and the README documents real behavior and limitations. Include a short verification report listing commands actually run and any browser/device tests not performed. Do not fabricate test results or promise that generated tabs from arbitrary audio are correct.

## 21. Required project commands

The repository MUST expose at least:

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

`npm test` must run the automated tests non-interactively and return nonzero on failure. Include a separate documented browser-test command if Playwright is used. Commit the matching lockfile. Supply a supported Node.js version in the README and workflow.

## 22. Handoff instruction for the coding agent

Implement this specification as a cohesive application. First inspect any existing repository, then build the app, tests, workflow and README. Resolve discrepancies by prioritizing explicit scope and acceptance criteria in this document. Do not replace functionality with screenshots or pseudocode. If an integration or browser limitation prevents a requirement, report it precisely instead of claiming success. End with setup/deploy instructions and a factual test report.

## References

- MDN, Web Audio decoding: https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData
- MDN, microphone permissions and secure contexts: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- Tonejs MIDI parser: https://github.com/Tonejs/Midi
- GitHub Pages HTTPS: https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
