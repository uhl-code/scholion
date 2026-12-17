// The page crdt-load in a frame of the browser test (M00-10f). A frame is a document of its own,
// with its own modules and Resource Timing, so what it fetches is what the page loads: the
// test's own modules, Loro included, stay in the test's document. The frame's HTML passes the
// page's search and build, which a frame written as `srcdoc` cannot carry in its address.
import { mountCrdtLoad } from '../mount.ts';

// Vitest's browser mode serves every module rewritten so that `import()` goes through its runner
// (for `vi.mock`), a global the test's document has and a frame has not. The frame mocks nothing,
// so its stand-in only imports; without it every `import()` of the page fails in the frame.
const runner = '__vitest_browser_runner__';
(globalThis as Record<string, unknown>)[runner] ??= {
  wrapDynamicImport: (load: () => Promise<unknown>) => load(),
};

const container = document.getElementById('lab');
if (container === null) throw new Error('the frame has no element #lab');
const { search = '', build = 'test' } = document.documentElement.dataset;

mountCrdtLoad({ container, search, build });
