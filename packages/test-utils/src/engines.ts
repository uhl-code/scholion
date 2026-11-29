// Which browser engines the tests can launch on this machine (docs/tech/quality.md#browser-engines).
// Vitest browser mode and Playwright both ask here, so that the laptop and CI agree on one rule.
import { readFileSync } from 'node:fs';
import { z } from 'zod';

export const ENGINES = ['chromium', 'firefox', 'webkit'] as const;
export type Engine = (typeof ENGINES)[number];

/** Unset or empty: decide by the machine. */
const WEBKIT_SWITCH = z.enum(['0', '1', '']).optional();

export interface EngineChoice {
  readonly engines: readonly Engine[];
  /** Said on every run that leaves an engine out, so that the gap is never silent. */
  readonly notice?: string;
}

export interface Host {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform: NodeJS.Platform;
  /** Contents of /etc/os-release, or undefined where it does not exist. */
  readonly osRelease: string | undefined;
}

/**
 * Playwright builds WebKit for Ubuntu and Debian only. On other Linux distributions (the
 * maintainer's CachyOS among them) it misses Ubuntu's versions of ICU, libxml2 and libjxl, so
 * WebKit runs in CI there. `SCHOLION_WEBKIT=1` tries it anyway, `SCHOLION_WEBKIT=0` leaves it out.
 */
export function chooseEngines(host: Host): EngineChoice {
  const parsed = WEBKIT_SWITCH.safeParse(host.env['SCHOLION_WEBKIT']);
  if (!parsed.success) {
    throw new Error(
      `SCHOLION_WEBKIT must be 0 or 1, not "${String(host.env['SCHOLION_WEBKIT'])}".`,
    );
  }
  const override = parsed.data;
  const ci = host.env['CI'] !== undefined && host.env['CI'] !== '' && host.env['CI'] !== 'false';
  const webkit =
    override === '1' ||
    (override !== '0' && (ci || host.platform !== 'linux' || isUbuntuOrDebian(host.osRelease)));
  if (webkit) return { engines: ENGINES };
  return {
    engines: ENGINES.filter((engine) => engine !== 'webkit'),
    notice:
      override === '0'
        ? 'WebKit is left out because SCHOLION_WEBKIT=0.'
        : 'WebKit is left out: Playwright builds it for Ubuntu and Debian only, so it runs in CI (docs/tech/quality.md). SCHOLION_WEBKIT=1 tries it anyway.',
  };
}

/** The engines for the current process. */
export function enginesHere(): EngineChoice {
  return chooseEngines({
    env: process.env,
    platform: process.platform,
    osRelease: readOsRelease(),
  });
}

function readOsRelease(): string | undefined {
  try {
    return readFileSync('/etc/os-release', 'utf8');
  } catch {
    return undefined;
  }
}

function isUbuntuOrDebian(osRelease: string | undefined): boolean {
  const fields = new Map(
    (osRelease ?? '').split('\n').flatMap((line) => {
      const match = /^(ID|ID_LIKE)=["']?([^"']*)["']?$/.exec(line.trim());
      return match?.[1] === undefined || match[2] === undefined ? [] : [[match[1], match[2]]];
    }),
  );
  const ids = [fields.get('ID'), ...(fields.get('ID_LIKE') ?? '').split(' ')];
  return ids.some((id) => id === 'ubuntu' || id === 'debian');
}
