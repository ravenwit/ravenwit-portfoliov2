import { IDBPDatabase, openDB } from 'idb';
import { ValidationResult } from '../domain/notes';
import { KalimbaLayoutId, Project } from '../domain/types';
import { validateProjectData } from '../domain/validation';

export const DB_NAME = 'kalalimbo';
export const DB_VERSION = 1;
export const PROJECTS_STORE = 'projects';
export const AUDIO_BLOBS_STORE = 'audioBlobs';

type KalaLimboDBSchema = {
  projects: {
    key: string;
    value: Project;
  };
  audioBlobs: {
    key: string;
    value: Blob;
  };
};

let dbPromise: Promise<IDBPDatabase<KalaLimboDBSchema>> | null = null;

export function resetDbConnectionForTests(): void {
  dbPromise = null;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function formatStorageError(err: unknown, fallbackAction: string): string {
  if (err instanceof DOMException) {
    if (err.name === 'QuotaExceededError' || err.code === 22) {
      return `Browser storage quota exceeded while trying to ${fallbackAction}. Try saving without storing the backing audio file, deleting unused local projects, or exporting your project as JSON.`;
    }
    if (err.name === 'SecurityError' || err.name === 'InvalidStateError') {
      return `Local browser storage is blocked or unavailable (${err.name}). Private browsing modes may disable IndexedDB; use Export JSON to keep a copy of your tabs.`;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  return `Local storage error (${msg}). You can still export your project as JSON.`;
}

async function getDb(): Promise<IDBPDatabase<KalaLimboDBSchema>> {
  if (!isIndexedDbAvailable()) {
    throw new Error(
      'IndexedDB is not available in this browser environment. Local saving is disabled, but you can export and import Project JSON files.',
    );
  }
  if (!dbPromise) {
    dbPromise = openDB<KalaLimboDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
          db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(AUDIO_BLOBS_STORE)) {
          db.createObjectStore(AUDIO_BLOBS_STORE);
        }
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export type SavedProjectMeta = {
  id: string;
  title: string;
  updatedAt: string;
  createdAt: string;
  sourceKind: Project['source']['kind'];
  kalimbaLayout: KalimbaLayoutId;
  fileName: string | null;
  durationSec: number;
  noteCount: number;
  audioStored: boolean;
};

export async function listSavedProjects(): Promise<
  ValidationResult<{ projects: SavedProjectMeta[]; skippedCorruptCount: number }>
> {
  try {
    const db = await getDb();
    const rawAll = await db.getAll(PROJECTS_STORE);
    const summaries: SavedProjectMeta[] = [];
    let skippedCorruptCount = 0;

    for (const raw of rawAll) {
      const checked = validateProjectData(raw);
      if (!checked.ok) {
        skippedCorruptCount += 1;
        continue;
      }
      const p = checked.value;
      summaries.push({
        id: p.id,
        title: p.title,
        updatedAt: p.updatedAt,
        createdAt: p.createdAt,
        sourceKind: p.source.kind,
        kalimbaLayout: p.settings.kalimbaLayout,
        fileName: p.source.fileName,
        durationSec: p.source.durationSec,
        noteCount: p.tabNotes.length,
        audioStored: p.source.audioStored,
      });
    }

    summaries.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return { ok: true, value: { projects: summaries, skippedCorruptCount } };
  } catch (err) {
    return { ok: false, error: formatStorageError(err, 'list saved projects') };
  }
}

export async function saveProjectToDb(options: {
  project: Project;
  storeAudioBlob: boolean;
  audioBlob?: Blob | null;
}): Promise<ValidationResult<Project>> {
  const validated = validateProjectData(options.project);
  if (!validated.ok) return validated;

  try {
    const db = await getDb();
    const shouldKeepExistingBlob =
      options.storeAudioBlob && !options.audioBlob && validated.value.source.audioStored;

    let existingBlob: Blob | undefined;
    if (shouldKeepExistingBlob) {
      existingBlob = await db.get(AUDIO_BLOBS_STORE, validated.value.id);
    }

    const blobToPersist = options.storeAudioBlob
      ? (options.audioBlob ?? existingBlob ?? null)
      : null;

    const finalProject: Project = {
      ...validated.value,
      updatedAt: new Date().toISOString(),
      source: {
        ...validated.value.source,
        audioStored: Boolean(blobToPersist),
      },
    };

    const tx = db.transaction([PROJECTS_STORE, AUDIO_BLOBS_STORE], 'readwrite');
    await tx.objectStore(PROJECTS_STORE).put(finalProject);
    if (blobToPersist) {
      await tx.objectStore(AUDIO_BLOBS_STORE).put(blobToPersist, finalProject.id);
    } else {
      await tx.objectStore(AUDIO_BLOBS_STORE).delete(finalProject.id);
    }
    await tx.done;

    return { ok: true, value: finalProject };
  } catch (err) {
    return { ok: false, error: formatStorageError(err, 'save project') };
  }
}

export async function loadProjectFromDb(projectId: string): Promise<
  ValidationResult<{
    project: Project;
    audioBlob: Blob | null;
    missingAudioWarning: string | null;
  }>
> {
  try {
    const db = await getDb();
    const raw = await db.get(PROJECTS_STORE, projectId);
    if (!raw) {
      return {
        ok: false,
        error: 'The requested project was not found in local browser storage.',
      };
    }

    const checked = validateProjectData(raw);
    if (!checked.ok) {
      return {
        ok: false,
        error: `Stored project data is corrupted or invalid: ${checked.error}`,
      };
    }

    let audioBlob: Blob | null = null;
    if (checked.value.source.kind === 'audio') {
      const candidate: unknown = await db.get(AUDIO_BLOBS_STORE, projectId);
      if (candidate instanceof Blob && candidate.size > 0) {
        audioBlob = candidate;
      } else if (
        typeof candidate === 'object' &&
        candidate !== null &&
        'size' in candidate &&
        typeof (candidate as { size: unknown }).size === 'number' &&
        (candidate as { size: number }).size > 0 &&
        'arrayBuffer' in candidate &&
        typeof (candidate as { arrayBuffer: unknown }).arrayBuffer === 'function'
      ) {
        audioBlob = candidate as Blob;
      }
    }

    const missingAudioWarning =
      checked.value.source.kind === 'audio' && !audioBlob
        ? 'Backing audio not stored — reattach the original file to play backing audio alongside synthesized tabs.'
        : null;

    const hydratedProject: Project = {
      ...checked.value,
      source: {
        ...checked.value.source,
        audioStored: Boolean(audioBlob),
      },
    };

    return {
      ok: true,
      value: {
        project: hydratedProject,
        audioBlob,
        missingAudioWarning,
      },
    };
  } catch (err) {
    return { ok: false, error: formatStorageError(err, 'open saved project') };
  }
}

export async function deleteProjectFromDb(projectId: string): Promise<ValidationResult<true>> {
  try {
    const db = await getDb();
    const tx = db.transaction([PROJECTS_STORE, AUDIO_BLOBS_STORE], 'readwrite');
    await tx.objectStore(PROJECTS_STORE).delete(projectId);
    await tx.objectStore(AUDIO_BLOBS_STORE).delete(projectId);
    await tx.done;
    return { ok: true, value: true };
  } catch (err) {
    return { ok: false, error: formatStorageError(err, 'delete project') };
  }
}

export async function deleteAllLocalData(): Promise<ValidationResult<true>> {
  try {
    const db = await getDb();
    const tx = db.transaction([PROJECTS_STORE, AUDIO_BLOBS_STORE], 'readwrite');
    await tx.objectStore(PROJECTS_STORE).clear();
    await tx.objectStore(AUDIO_BLOBS_STORE).clear();
    await tx.done;
    return { ok: true, value: true };
  } catch (err) {
    return { ok: false, error: formatStorageError(err, 'clear all local data') };
  }
}
