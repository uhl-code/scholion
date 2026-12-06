import { describe, expect, it } from 'vitest';
import {
  type DeviceSource,
  describeDevice,
  type NavigatorLike,
  timerResolution,
} from './device.ts';

/** A clock that advances by the given steps, then stays put. */
function steppingClock(steps: readonly number[]): () => number {
  let time = 100;
  let index = 0;
  return () => {
    const step = steps[index++] ?? 0;
    time += step;
    return time;
  };
}

function source(navigator: NavigatorLike, overrides: Partial<DeviceSource> = {}): DeviceSource {
  return {
    navigator,
    screen: { width: 412, height: 915 },
    devicePixelRatio: 2.625,
    crossOriginIsolated: true,
    now: steppingClock(Array.from({ length: 40 }, () => 0.005)),
    ...overrides,
  };
}

const PHONE_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36';
const IPAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';

describe('describing the device', () => {
  it('M00-15a reads the model and full versions from client hints where the browser has them', async () => {
    const device = await describeDevice(
      source({
        userAgent: PHONE_UA,
        hardwareConcurrency: 8,
        maxTouchPoints: 5,
        deviceMemory: 8,
        userAgentData: {
          brands: [{ brand: 'Chromium', version: '145' }],
          mobile: true,
          platform: 'Android',
          getHighEntropyValues: (hints) => {
            expect(hints).toEqual(['architecture', 'fullVersionList', 'model', 'platformVersion']);
            return Promise.resolve({
              architecture: '',
              fullVersionList: [
                { brand: 'Chromium', version: '145.0.7632.45' },
                { brand: 'Google Chrome', version: '145.0.7632.45' },
              ],
              model: 'SM-G990B',
              platformVersion: '15.0.0',
            });
          },
        },
      }),
    );
    expect(device).toEqual({
      userAgent: PHONE_UA,
      clientHints: {
        brands: ['Chromium 145.0.7632.45', 'Google Chrome 145.0.7632.45'],
        mobile: true,
        platform: 'Android',
        platformVersion: '15.0.0',
        model: 'SM-G990B',
        architecture: null,
      },
      cores: 8,
      memoryGiB: 8,
      touchPoints: 5,
      screen: { width: 412, height: 915, pixelRatio: 2.625 },
      crossOriginIsolated: true,
      timerResolutionMs: 0.005,
    });
  });

  it('M00-15a keeps the basic hints when the detailed ones are refused', async () => {
    const device = await describeDevice(
      source({
        userAgent: PHONE_UA,
        userAgentData: {
          brands: [{ brand: 'Chromium', version: '145' }],
          mobile: true,
          platform: 'Android',
          getHighEntropyValues: () => Promise.reject(new Error('NotAllowedError')),
        },
      }),
    );
    expect(device.clientHints).toEqual({
      brands: ['Chromium 145'],
      mobile: true,
      platform: 'Android',
      platformVersion: null,
      model: null,
      architecture: null,
    });
  });

  it('M00-15a Safari on an iPad: no client hints, no memory, but touch points tell it from a Mac', async () => {
    const device = await describeDevice(
      source(
        { userAgent: IPAD_UA, hardwareConcurrency: 8, maxTouchPoints: 5 },
        { crossOriginIsolated: false },
      ),
    );
    expect(device).toMatchObject({
      userAgent: IPAD_UA,
      clientHints: null,
      cores: 8,
      memoryGiB: null,
      touchPoints: 5,
      crossOriginIsolated: false,
    });
  });

  it('M00-15a a navigator without counts reports null and zero touch points', async () => {
    const device = await describeDevice(source({ userAgent: 'test' }));
    expect(device).toMatchObject({ cores: null, memoryGiB: null, touchPoints: 0 });
  });
});

describe('the resolution of the clock', () => {
  it('M00-15a is the smallest step the clock takes', () => {
    expect(timerResolution(steppingClock([0, 0, 0.1, 0, 0.1, 0.2, 0.1]), { changes: 4 })).toBe(0.1);
  });

  it('M00-15a a stopped clock gives null after the read limit instead of spinning forever', () => {
    expect(timerResolution(() => 5, { maxReads: 1000 })).toBeNull();
  });

  it('M00-15a a coarse clock ends within the time budget', () => {
    // One step of 1 ms, then 60 ms: past the budget of 50 ms after two changes.
    expect(timerResolution(steppingClock([0, 1, 60, 1]), { changes: 20, budgetMs: 50 })).toBe(1);
  });
});
