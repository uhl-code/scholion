// What a pasted result says about the device and browser that measured it. Everything comes from
// the objects passed in, so that tests can describe any device.

/** User-Agent Client Hints, which only Chromium-based browsers offer. */
export interface ClientHints {
  /** Browser brands with their full versions, e.g. "Google Chrome 145.0.7632.45". */
  readonly brands: readonly string[];
  readonly mobile: boolean;
  readonly platform: string;
  readonly platformVersion: string | null;
  /** The phone's model, e.g. "SM-G990B" for a Galaxy S21 FE; empty on desktops. */
  readonly model: string | null;
  readonly architecture: string | null;
}

export interface DeviceInfo {
  readonly userAgent: string;
  readonly clientHints: ClientHints | null;
  readonly cores: number | null;
  /** Chromium only, rounded down by the browser to a power of two, at most 8. */
  readonly memoryGiB: number | null;
  /** An iPad's Safari calls itself a Mac; touch points tell them apart. */
  readonly touchPoints: number;
  readonly screen: { readonly width: number; readonly height: number; readonly pixelRatio: number };
  /** Only then does the clock have a resolution of microseconds. */
  readonly crossOriginIsolated: boolean;
  /** Smallest step of the clock seen, in milliseconds; `null` when it never moved. */
  readonly timerResolutionMs: number | null;
}

interface Brand {
  readonly brand: string;
  readonly version: string;
}

/** The part of `navigator.userAgentData` read here (not in TypeScript's DOM types). */
interface UserAgentData {
  readonly brands?: readonly Brand[];
  readonly mobile?: boolean;
  readonly platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>>;
}

export interface NavigatorLike {
  readonly userAgent: string;
  readonly hardwareConcurrency?: number;
  readonly maxTouchPoints?: number;
  readonly deviceMemory?: number;
  readonly userAgentData?: UserAgentData;
}

export interface DeviceSource {
  readonly navigator: NavigatorLike;
  readonly screen: { readonly width: number; readonly height: number };
  readonly devicePixelRatio: number;
  readonly crossOriginIsolated: boolean;
  readonly now: () => number;
}

const HIGH_ENTROPY = ['architecture', 'fullVersionList', 'model', 'platformVersion'];

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

function brandsOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { brand, version } = entry as Partial<Record<string, unknown>>;
    return typeof brand === 'string' && typeof version === 'string' ? [`${brand} ${version}`] : [];
  });
}

async function clientHints(data: UserAgentData | undefined): Promise<ClientHints | null> {
  if (data === undefined) return null;
  let high: Record<string, unknown> = {};
  try {
    high = (await data.getHighEntropyValues?.(HIGH_ENTROPY)) ?? {};
  } catch {
    // The browser may refuse the detailed hints; the basic ones still say something.
  }
  return {
    brands: brandsOf(high['fullVersionList']) ?? brandsOf(data.brands) ?? [],
    mobile: data.mobile === true,
    platform: data.platform ?? '',
    platformVersion: text(high['platformVersion']),
    model: text(high['model']),
    architecture: text(high['architecture']),
  };
}

/**
 * The smallest step of `now` seen while it changes `changes` times, within about `budgetMs`;
 * `null` when it does not move at all (a stopped clock gives up after `maxReads` reads).
 */
export function timerResolution(
  now: () => number,
  { changes = 20, budgetMs = 50, maxReads = 1_000_000 } = {},
): number | null {
  const start = now();
  let last = start;
  let smallest = Number.POSITIVE_INFINITY;
  let seen = 0;
  for (let read = 0; read < maxReads && seen < changes; read++) {
    const current = now();
    if (current !== last) {
      smallest = Math.min(smallest, current - last);
      last = current;
      seen++;
    }
    if (current - start > budgetMs) break;
  }
  return Number.isFinite(smallest) ? Math.round(smallest * 1e6) / 1e6 : null;
}

export async function describeDevice(source: DeviceSource): Promise<DeviceInfo> {
  const { navigator } = source;
  return {
    userAgent: navigator.userAgent,
    clientHints: await clientHints(navigator.userAgentData),
    cores: navigator.hardwareConcurrency ?? null,
    memoryGiB: navigator.deviceMemory ?? null,
    touchPoints: navigator.maxTouchPoints ?? 0,
    screen: {
      width: source.screen.width,
      height: source.screen.height,
      pixelRatio: source.devicePixelRatio,
    },
    crossOriginIsolated: source.crossOriginIsolated,
    timerResolutionMs: timerResolution(source.now),
  };
}
