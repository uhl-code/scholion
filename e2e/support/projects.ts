// The device projects of the end-to-end tests (docs/tech/quality.md#end-to-end-tests): every
// engine on this machine × phone, tablet and desktop. One size per form factor in every engine, so
// that a difference between two projects of a form factor is the engine's, not the window's.
import {
  devices,
  type PlaywrightTestOptions,
  type PlaywrightWorkerOptions,
  type Project,
} from '@playwright/test';
import { ENGINES, type Engine } from '@scholion/test-utils/engines';

export const FORM_FACTORS = ['phone', 'tablet', 'desktop'] as const;
export type FormFactor = (typeof FORM_FACTORS)[number];

interface Size {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor: number;
  readonly touch: boolean;
}

/**
 * Sizes inside the breakpoints of docs/ux/principles-and-layout.md: phone < 600 px (360 × 780 like
 * a current Samsung Galaxy, close to the reference phone), tablet 600–1023 px (an iPad in
 * portrait, 820 × 1180), desktop 1024–1439 px (a laptop, 1280 × 800).
 */
export const SIZES: Readonly<Record<FormFactor, Size>> = {
  phone: { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, touch: true },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, touch: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, touch: false },
};

/**
 * Playwright's device whose user agent and mobile flags each project takes. Firefox has no mobile
 * emulation in Playwright (`isMobile` is unsupported), so its phone and tablet are the desktop
 * browser in a small window with touch.
 */
const DEVICES: Readonly<Record<Engine, Readonly<Record<FormFactor, string>>>> = {
  chromium: { phone: 'Galaxy S24', tablet: 'Galaxy Tab S9', desktop: 'Desktop Chrome' },
  firefox: { phone: 'Desktop Firefox', tablet: 'Desktop Firefox', desktop: 'Desktop Firefox' },
  webkit: { phone: 'iPhone 15', tablet: 'iPad (gen 7)', desktop: 'Desktop Safari' },
};

export type DeviceOptions = Pick<PlaywrightWorkerOptions, 'browserName'> &
  Pick<
    PlaywrightTestOptions,
    'userAgent' | 'viewport' | 'deviceScaleFactor' | 'isMobile' | 'hasTouch'
  > &
  Partial<Pick<PlaywrightTestOptions, 'screen'>>;

/** Browser options of one engine and form factor. */
export function deviceOptions(engine: Engine, formFactor: FormFactor): DeviceOptions {
  const name = DEVICES[engine][formFactor];
  const device = devices[name];
  if (device === undefined) throw new Error(`Playwright no longer knows the device "${name}".`);
  const size = SIZES[formFactor];
  const viewport = { ...size.viewport };
  return {
    browserName: engine,
    userAgent: device.userAgent,
    viewport,
    // A phone or tablet browser fills the screen; a desktop window keeps Playwright's default.
    ...(formFactor === 'desktop' ? {} : { screen: viewport }),
    deviceScaleFactor: size.deviceScaleFactor,
    isMobile: device.isMobile,
    hasTouch: size.touch,
  };
}

/** Starts the container of the visual projects before them and stops it after them. */
export const BROWSER_SERVER = 'browser-server';
const BROWSER_SERVER_TEARDOWN = 'browser-server-teardown';

/** Projects whose names start with this compare screens (e2e/support/visual.ts). */
export const VISUAL_PREFIX = 'visual-';

/**
 * Folders whose specs run in projects of their own, not on every device; those of deployment/ in a
 * configuration of their own, because they reach the network (docs/tech/quality.md#deployment-tests).
 */
const OWN_PROJECTS = ['guards/**', 'visual/**', 'perf/**', 'deployment/**'];

/**
 * Marks slow tests that hardly depend on the engine: they run in Chromium alone, the fastest, on
 * every form factor. What that leaves out is written in docs/tech/quality.md#end-to-end-tests.
 */
export const ONE_ENGINE = '@one-engine';

/**
 * The projects of a run:
 * - `chromium-phone` … `webkit-desktop` for the engines that run here;
 * - `visual-chromium-phone` … `visual-webkit-desktop` for the specs in visual/, in every engine,
 *   because their browsers run in Playwright's container (ADR-0015): at scale 1 (components.md,
 *   "Gallery and visual regression") and with reduced motion, after `browser-server` started them;
 * - `perf` for the specs in perf/: Chromium as a phone (its DevTools Protocol throttles the CPU),
 *   one test at a time so that measurements do not disturb each other;
 * - `guards`: the self-test of the guards starts its own browsers in every engine, so it runs once,
 *   without a device.
 */
export function projects(
  engines: readonly Engine[],
  browserServer: string,
): Project<PlaywrightTestOptions, PlaywrightWorkerOptions>[] {
  return [
    ...engines.flatMap((engine) =>
      FORM_FACTORS.map((formFactor) => ({
        name: `${engine}-${formFactor}`,
        testIgnore: OWN_PROJECTS,
        ...(engine === 'chromium' ? {} : { grepInvert: new RegExp(ONE_ENGINE) }),
        use: deviceOptions(engine, formFactor),
      })),
    ),
    ...ENGINES.flatMap((engine) =>
      FORM_FACTORS.map((formFactor) => ({
        name: `${VISUAL_PREFIX}${engine}-${formFactor}`,
        testMatch: 'visual/**/*.spec.ts',
        dependencies: [BROWSER_SERVER],
        use: {
          ...deviceOptions(engine, formFactor),
          deviceScaleFactor: 1,
          reducedMotion: 'reduce' as const,
          connectOptions: { wsEndpoint: browserServer, timeout: 30_000 },
        },
      })),
    ),
    {
      name: BROWSER_SERVER,
      testMatch: 'support/browser-server.setup.ts',
      teardown: BROWSER_SERVER_TEARDOWN,
    },
    { name: BROWSER_SERVER_TEARDOWN, testMatch: 'support/browser-server.teardown.ts' },
    {
      name: 'perf',
      testMatch: 'perf/**/*.spec.ts',
      workers: 1,
      use: deviceOptions('chromium', 'phone'),
    },
    // One nested run serves all of its tests, so they share a worker and its beforeAll.
    { name: 'guards', testMatch: 'guards/*.spec.ts', fullyParallel: false, timeout: 120_000 },
  ];
}
