import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoProject } from '../../src/domain/demo';
import { Project } from '../../src/domain/types';
import {
  deleteAllLocalData,
  deleteProjectFromDb,
  listSavedProjects,
  loadProjectFromDb,
  saveProjectToDb,
} from '../../src/storage/db';
import {
  formatProjectAsTabText,
  parseImportedProjectJson,
  serializeProjectToJson,
} from '../../src/storage/exporters';

describe('Persistence, JSON portability & Tab Text export (Section 13 & 18.1.8)', () => {
  beforeEach(async () => {
    await deleteAllLocalData();
  });

  it('round-trips Project JSON cleanly without embedding audio data and assigns a fresh ID by default', () => {
    const audioProj: Project = {
      ...createDemoProject('2026-01-01T00:00:00.000Z'),
      id: 'orig-audio-id',
      title: 'Solo Flute Recording',
      source: {
        kind: 'audio',
        fileName: 'flute.wav',
        durationSec: 4.0,
        audioStored: true,
      },
    };

    const json = serializeProjectToJson(audioProj);
    expect(json).not.toContain('audioBlob');
    expect(JSON.parse(json).source.audioStored).toBe(false);

    const reimported = parseImportedProjectJson(json);
    expect(reimported.ok).toBe(true);
    if (!reimported.ok) return;

    expect(reimported.value.id).not.toBe('orig-audio-id');
    expect(reimported.value.title).toBe('Solo Flute Recording');
    expect(reimported.value.source.audioStored).toBe(false);
    expect(reimported.value.tabNotes).toHaveLength(8);
  });

  it('rejects malformed JSON, unknown schemaVersion, out-of-range values, and embedded audio fields', () => {
    expect(parseImportedProjectJson('').ok).toBe(false);
    expect(parseImportedProjectJson('{bad json').ok).toBe(false);

    const demo = createDemoProject();
    expect(
      parseImportedProjectJson(JSON.stringify({ ...demo, schemaVersion: 2 })).ok,
    ).toBe(false);

    expect(
      parseImportedProjectJson(JSON.stringify({ ...demo, audioBase64: 'AAAA' })).ok,
    ).toBe(false);

    const badNote = {
      ...demo,
      tabNotes: [{ ...demo.tabNotes[0], durationSec: -1 }],
    };
    expect(parseImportedProjectJson(JSON.stringify(badNote)).ok).toBe(false);
  });

  it('saves, loads, recovers missing audio blobs, and atomically deletes project + blob in IndexedDB', async () => {
    const audioProj: Project = {
      ...createDemoProject(),
      id: 'idb-audio-1',
      title: 'Saved Audio Melody',
      source: {
        kind: 'audio',
        fileName: 'melody.wav',
        durationSec: 4.0,
        audioStored: false,
      },
    };

    // Save WITHOUT storing audio blob (default off)
    const savedNoAudio = await saveProjectToDb({
      project: audioProj,
      storeAudioBlob: false,
      audioBlob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/wav' }),
    });
    expect(savedNoAudio.ok).toBe(true);

    const loadedNoAudio = await loadProjectFromDb('idb-audio-1');
    expect(loadedNoAudio.ok).toBe(true);
    if (!loadedNoAudio.ok) return;
    expect(loadedNoAudio.value.audioBlob).toBeNull();
    expect(loadedNoAudio.value.missingAudioWarning).toContain('Backing audio not stored');
    expect(loadedNoAudio.value.project.tabNotes).toHaveLength(8);

    // Save WITH explicit opt-in audio blob
    const fakeWav = new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' });
    const savedWithAudio = await saveProjectToDb({
      project: audioProj,
      storeAudioBlob: true,
      audioBlob: fakeWav,
    });
    expect(savedWithAudio.ok).toBe(true);

    const loadedWithAudio = await loadProjectFromDb('idb-audio-1');
    expect(loadedWithAudio.ok).toBe(true);
    if (loadedWithAudio.ok) {
      expect(loadedWithAudio.value.project.source.audioStored).toBe(true);
      expect(loadedWithAudio.value.audioBlob).not.toBeNull();
      expect(loadedWithAudio.value.missingAudioWarning).toBeNull();
    }

    // Delete removes project and blob
    const del = await deleteProjectFromDb('idb-audio-1');
    expect(del.ok).toBe(true);
    const listAfter = await listSavedProjects();
    expect(listAfter.ok && listAfter.value.projects).toHaveLength(0);
    expect((await loadProjectFromDb('idb-audio-1')).ok).toBe(false);
  });

  it('exports readable Tab Text with tuning, octave legend, [1 3] chord notation, and UNPLAYABLE warnings', () => {
    const demo = createDemoProject();
    // Make first two notes simultaneous [1 3] and last note unplayable
    const custom: Project = {
      ...demo,
      tabNotes: [
        { ...demo.tabNotes[0]!, startSec: 0.0 }, // C4 -> 1
        { ...demo.tabNotes[1]!, startSec: 0.01 }, // E4 -> 3 (within 30 ms)
        {
          ...demo.tabNotes[7]!,
          startSec: 2.0,
          originalMidi: 61,
          requestedMidi: 61,
          playableMidi: null,
          tineId: null,
          mappingStatus: 'unplayable',
        },
      ],
    };

    const text = formatProjectAsTabText(custom);
    expect(text).toContain('Octave Legend:');
    expect(text).toContain('^1..^7');
    expect(text).toContain('^^1..^^3');
    expect(text).toContain('[1 3]');
    expect(text).toContain('UNPLAYABLE');
  });

  it('handles QuotaExceededError / unavailable IndexedDB gracefully with actionable guidance', async () => {
    const origIndexedDb = globalThis.indexedDB;
    try {
      // Simulate unavailable IndexedDB
      Object.defineProperty(globalThis, 'indexedDB', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      const demo = createDemoProject();
      const failedSave = await saveProjectToDb({
        project: demo,
        storeAudioBlob: false,
      });
      expect(failedSave.ok).toBe(false);
      if (!failedSave.ok) {
        expect(failedSave.error).toMatch(/IndexedDB|JSON/i);
      }
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        value: origIndexedDb,
        configurable: true,
        writable: true,
      });
    }
  });

  it('maintains backwards compatibility for legacy v1 JSON without kalimbaLayout and round-trips 21-key JSON & Tab Text', () => {
    const legacyRaw = JSON.parse(serializeProjectToJson(createDemoProject('2026-01-01T00:00:00.000Z', '17-c-major')));
    delete legacyRaw.settings.kalimbaLayout;

    const legacyImported = parseImportedProjectJson(JSON.stringify(legacyRaw));
    expect(legacyImported.ok).toBe(true);
    if (legacyImported.ok) {
      expect(legacyImported.value.settings.kalimbaLayout).toBe('17-c-major');
    }

    const demo21 = createDemoProject('2026-01-01T00:00:00.000Z', '21-c-major');
    const json21 = serializeProjectToJson(demo21);
    const reimported21 = parseImportedProjectJson(json21);
    expect(reimported21.ok).toBe(true);
    if (reimported21.ok) {
      expect(reimported21.value.settings.kalimbaLayout).toBe('21-c-major');
      expect(reimported21.value.tabNotes[0]?.tineId).toBe('F3');
    }

    // F3 (53) inside a 17-c-major project is rejected as invalid
    const mismatched = {
      ...demo21,
      settings: { ...demo21.settings, kalimbaLayout: '17-c-major' },
    };
    expect(parseImportedProjectJson(JSON.stringify(mismatched)).ok).toBe(false);

    const tabTxt21 = formatProjectAsTabText(demo21);
    expect(tabTxt21).toContain('21-tine C major');
    expect(tabTxt21).toContain('7.(B3) 5.(G3) 4.(F3) 6.(A3) 1(C4)');
    expect(tabTxt21).toContain('4., 5., 6., 7. = F3..B3');
  });
});
