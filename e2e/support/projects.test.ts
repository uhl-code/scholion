import { ENGINES } from '@scholion/test-utils/engines';
import { describe, expect, it } from 'vitest';
import { deviceOptions, FORM_FACTORS, projects, SIZES } from './projects.ts';

describe('the Playwright projects', () => {
  it('M00-13a nine device projects and the guards self-test where every engine runs', () => {
    expect(projects(ENGINES).map(({ name }) => name)).toEqual([
      'chromium-phone',
      'chromium-tablet',
      'chromium-desktop',
      'firefox-phone',
      'firefox-tablet',
      'firefox-desktop',
      'webkit-phone',
      'webkit-tablet',
      'webkit-desktop',
      'guards',
    ]);
  });

  it('M00-13a without WebKit the other six device projects remain', () => {
    expect(projects(['chromium', 'firefox']).map(({ name }) => name)).toEqual([
      'chromium-phone',
      'chromium-tablet',
      'chromium-desktop',
      'firefox-phone',
      'firefox-tablet',
      'firefox-desktop',
      'guards',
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

  it('M00-13a device projects leave the guards self-test to its own project', () => {
    const all = projects(ENGINES);
    expect(all.filter(({ name }) => name !== 'guards').map(({ testIgnore }) => testIgnore)).toEqual(
      Array.from({ length: 9 }, () => 'guards/**'),
    );
    expect(all.at(-1)).toMatchObject({ name: 'guards', testMatch: 'guards/*.spec.ts' });
  });
});
