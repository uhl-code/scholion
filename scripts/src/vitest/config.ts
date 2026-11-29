// The one Vitest configuration of the repository (docs/tech/quality.md#test-levels). Every package
// runs it from its own folder — `vitest run --config ../../scripts/src/vitest/config.ts --project …`
// — so that Vitest's root is the package, and no package needs a configuration file of its own
// (which would need Node types next to code such as packages/core that must not see them).
import { fileURLToPath } from 'node:url';
import { enginesHere } from '@scholion/test-utils/engines';
import type { FastCheckSettings } from '@scholion/test-utils/vitest-settings';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { IGNORED, PROJECTS, type ProjectName } from './projects.ts';
import { fastCheckSettings } from './settings.ts';

// A path, not an import: Vitest loads setup files inside the test run, from the package they
// belong to, so their imports (fast-check, Testing Library) resolve from packages/test-utils.
const setupFile = (name: string): string =>
  fileURLToPath(new URL(`../../../packages/test-utils/src/vitest/${name}`, import.meta.url));

const fastCheck: FastCheckSettings = fastCheckSettings(process.env);

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', ...files('unit') },
      },
      {
        extends: true,
        test: {
          name: 'prop',
          environment: 'node',
          ...files('prop'),
          setupFiles: [setupFile('property-setup.ts')],
          provide: { fastCheck },
        },
      },
      {
        extends: true,
        test: {
          name: 'component',
          environment: 'happy-dom',
          ...files('component'),
          setupFiles: [setupFile('component-setup.ts')],
        },
      },
      {
        extends: true,
        test: {
          name: 'browser',
          ...files('browser'),
          // Runs only when this project does, so a missing engine is said once per run.
          globalSetup: [fileURLToPath(new URL('./engine-notice.ts', import.meta.url))],
          browser: {
            enabled: true,
            provider: playwright(),
            // Vitest opens visible windows outside CI unless told otherwise.
            headless: true,
            screenshotFailures: false,
            instances: enginesHere().engines.map((browser) => ({ browser })),
          },
        },
      },
    ],
  },
});

function files(project: ProjectName): { include: string[]; exclude: string[] } {
  return {
    include: [...PROJECTS[project].include],
    exclude: [...IGNORED, ...PROJECTS[project].exclude],
  };
}
