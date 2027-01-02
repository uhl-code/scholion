import { ENGINES } from '@scholion/test-utils/engines';
import { describe, expect, it } from 'vitest';
import { deviceOptions, FORM_FACTORS, ONE_ENGINE, projects, SIZES } from './projects.ts';

const SERVER = 'ws://127.0.0.1:4391/';
const OWN_PROJECTS = ['browser-server', 'browser-server-teardown', 'perf', 'guards'];
const VISUAL = ENGINES.flatMap((engine) =>
  FORM_FACTORS.map((formFactor) => `visual-${engine}-${formFactor}`),
);

describe('the Playwright projects', () => {
  it('M00-13a nine device projects and the guards self-test where every engine runs', () => {
    expect(projects(ENGINES, SERVER).map(({ name }) => name)).toEqual([
      'chromium-phone',
      'chromium-tablet',
      'chromium-desktop',
      'firefox-phone',
      'firefox-tablet',
      'firefox-desktop',
      'webkit-phone',
      'webkit-tablet',
      'webkit-desktop',
      ...VISUAL,
      ...OWN_PROJECTS,
    ]);
  });

  it('M00-13a without WebKit the other six device projects remain', () => {
    expect(projects(['chromium', 'firefox'], SERVER).map(({ name }) => name)).toEqual([
      'chromium-phone',
      'chromium-tablet',
      'chromium-desktop',
      'firefox-phone',
      'firefox-tablet',
      'firefox-desktop',
      // The visual projects keep WebKit: their browsers run in Playwright's container.
      ...VISUAL,
      ...OWN_PROJECTS,
    ]);
  });

  it('M00-13a each form factor has one size in every engine, inside its breakpoint', () => {
    // docs/ux/principles-and-layout.md#breakpoints-and-layouts
    const breakpoints = { phone: [320, 599], tablet: [600, 1023], desktop: [1024, 1439] };
    for (const formFactor of FORM_FACTORS) {
      const [min = 0, max = 0] = breakpoints[formFactor];
      expect(SIZES[formFactor].viewport.width).toBeGreaterThanOrEqual(min);
      expect(SIZES[formFactor].viewport.width).toBeLessThanOrEqual(max);
      for (const engine of ENGINES) {
        expect(deviceOptions(engine, formFactor)).toMatchObject({
          browserName: engine,
          viewport: SIZES[formFactor].viewport,
          hasTouch: formFactor !== 'desktop',
        });
      }
    }
  });

  it('M00-13a phones and tablets are mobile where the engine can emulate it', () => {
    // Playwright's Firefox has no mobile emulation and rejects isMobile.
    expect(deviceOptions('chromium', 'phone').isMobile).toBe(true);
    expect(deviceOptions('webkit', 'tablet').isMobile).toBe(true);
    expect(deviceOptions('firefox', 'phone').isMobile).toBe(false);
    expect(deviceOptions('chromium', 'desktop').isMobile).toBe(false);
  });

  it('M00-13a, M00-15c device projects leave the guards self-test and the deployment test alone', () => {
    const all = projects(ENGINES, SERVER);
    const own = ['guards/**', 'visual/**', 'perf/**', 'deployment/**'];
    expect(all.slice(0, 9).map(({ name, testIgnore }) => [name, testIgnore])).toEqual(
      ENGINES.flatMap((engine) => [
        [`${engine}-phone`, own],
        [`${engine}-tablet`, own],
        [`${engine}-desktop`, own],
      ]),
    );
    // No project of the guarded configuration runs a spec that reaches the network.
    for (const { testMatch } of all) expect(String(testMatch)).not.toMatch(/deployment/);
    expect(all.at(-1)).toMatchObject({ name: 'guards', testMatch: 'guards/*.spec.ts' });
  });

  it('M01-25 a test marked for one engine runs in Chromium, on every form factor', () => {
    const marked = `axe finds no violations in the gallery: dark ${ONE_ENGINE}`;
    const runs = projects(ENGINES, SERVER)
      .slice(0, 9)
      .filter(({ grepInvert }) => !(grepInvert instanceof RegExp && grepInvert.test(marked)))
      .map(({ name }) => name);
    expect(runs).toEqual(['chromium-phone', 'chromium-tablet', 'chromium-desktop']);
  });

  it('M00-13b visual projects render in the container at scale 1 with reduced motion', () => {
    const visual = projects(ENGINES, SERVER).filter(({ name }) => name?.startsWith('visual-'));
    expect(visual).toHaveLength(9);
    for (const project of visual) {
      expect(project).toMatchObject({
        testMatch: 'visual/**/*.spec.ts',
        dependencies: ['browser-server'],
        use: { deviceScaleFactor: 1, reducedMotion: 'reduce' },
      });
      // Exactly these: `exposeNetwork` would replace the trap proxy with the server's own.
      expect(project.use?.connectOptions).toEqual({ wsEndpoint: SERVER, timeout: 30_000 });
    }
    expect(visual[0]?.use).toMatchObject({
      ...deviceOptions('chromium', 'phone'),
      deviceScaleFactor: 1,
    });
  });

  it('M00-13b the browser server starts before the visual projects and stops after them', () => {
    const all = projects(ENGINES, SERVER);
    expect(all.find(({ name }) => name === 'browser-server')).toMatchObject({
      testMatch: 'support/browser-server.setup.ts',
      teardown: 'browser-server-teardown',
    });
    expect(all.find(({ name }) => name === 'browser-server-teardown')).toMatchObject({
      testMatch: 'support/browser-server.teardown.ts',
    });
  });

  it('M00-13b performance specs run one at a time in Chromium as a phone', () => {
    expect(projects(ENGINES, SERVER).find(({ name }) => name === 'perf')).toEqual({
      name: 'perf',
      testMatch: 'perf/**/*.spec.ts',
      workers: 1,
      use: deviceOptions('chromium', 'phone'),
    });
  });
});
