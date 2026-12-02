import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// Restore native WHATWG Blob/File if jsdom overrode them with legacy non-structuredCloneable shims
try {
  const testBlob = new Blob([new Uint8Array([1, 2, 3])]);
  const cloned = structuredClone(testBlob);
  if (typeof (cloned as { size?: unknown }).size !== 'number') {
    // Access Node's built-in process.getBuiltinModule('node:buffer') (Node 22+)
    const proc = (
      globalThis as unknown as {
        process?: {
          getBuiltinModule?: (id: string) => {
            Blob?: typeof Blob;
            File?: typeof File;
          };
        };
      }
    ).process;
    const nodeBufferMod = proc?.getBuiltinModule?.('node:buffer');
    if (nodeBufferMod?.Blob) {
      globalThis.Blob = nodeBufferMod.Blob;
    }
    if (nodeBufferMod?.File) {
      globalThis.File = nodeBufferMod.File;
    }
  }
} catch {
  // Ignore if structuredClone check is unsupported
}

// Suppress jsdom unimplemented canvas warning in unit tests
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
