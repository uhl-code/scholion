// Configuration of the nested run that e2e/guards/guards.spec.ts starts: the fixture tests next to
// this file in every engine that runs here. Not part of `pnpm e2e` itself (its specs end in .spec.ts).
import { defineConfig } from '@playwright/test';
import { enginesHere } from '@scholion/test-utils/engines';

export default defineConfig({
  testDir: '.',
  testMatch: '*.fixture.ts',
  forbidOnly: true,
  retries: 0,
  projects: enginesHere().engines.map((engine) => ({ name: engine, use: { browserName: engine } })),
});
