// Renovate's rules (docs/tech/platforms-release.md#continuous-integration) as tests: the release
// age, the Playwright image moving with Playwright, and no moved tag ever proposed as an update.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';
import { readSources } from './sources.ts';

const Renovate = z.object({
  minimumReleaseAge: z.string(),
  minimumReleaseAgeBuffer: z.string(),
  minimumReleaseAgeBehaviour: z.string().optional(),
  internalChecksFilter: z.string(),
  rebaseWhen: z.string(),
  vulnerabilityAlerts: z.object({ minimumReleaseAge: z.string() }),
  customManagers: z.array(
    z.object({
      customType: z.literal('regex'),
      managerFilePatterns: z.array(z.string()),
      matchStrings: z.array(z.string()),
      datasourceTemplate: z.string(),
    }),
  ),
  packageRules: z.array(
    z.object({
      matchManagers: z.array(z.string()).optional(),
      matchUpdateTypes: z.array(z.string()).optional(),
      matchPackageNames: z.array(z.string()).optional(),
      groupName: z.string().optional(),
      minimumReleaseAge: z.string().optional(),
      minimumReleaseAgeBehaviour: z.string().optional(),
      enabled: z.boolean().optional(),
    }),
  ),
});

const renovate = readSources('renovate.json', Renovate, JSON.parse)[0];

describe('Renovate', () => {
  it('M00-14 Renovate proposes no version younger than three days, security fixes included', () => {
    expect(renovate).toBeDefined();
    for (const age of [
      renovate?.content.minimumReleaseAge,
      renovate?.content.vulnerabilityAlerts.minimumReleaseAge,
    ]) {
      const days = /^(\d+) days?$/.exec(age ?? '')?.[1];
      expect(Number(days), String(age)).toBeGreaterThanOrEqual(3);
    }
    // Pending versions never become pull requests, not even when every version is pending.
    expect(renovate?.content.internalChecksFilter).toBe('strict');
    // One more day, because pnpm refuses companion packages younger than its own three days.
    const buffer = /^(\d+) days?$/.exec(renovate?.content.minimumReleaseAgeBuffer ?? '')?.[1];
    expect(Number(buffer)).toBeGreaterThanOrEqual(1);
    for (const rule of renovate?.content.packageRules ?? []) {
      expect(rule.minimumReleaseAge, 'no rule may shorten the wait').toBeUndefined();
    }
    // Only the image, whose registry reports no publish dates, may pass without a date.
    expect(renovate?.content.minimumReleaseAgeBehaviour).toBeUndefined();
    const withoutDates = (renovate?.content.packageRules ?? []).filter(
      (rule) => rule.minimumReleaseAgeBehaviour !== undefined,
    );
    expect(withoutDates.map(({ matchPackageNames }) => matchPackageNames)).toEqual([
      ['mcr.microsoft.com/playwright'],
    ]);
  });

  it('M00-14 Renovate keeps its pull requests on the current main, so CI checks what a merge gives', () => {
    // A pull request on an older main passed CI, yet merging it would have broken the lockfile
    // (ESLint 10.16.0 after the cross-spawn fix, 2026-12-05).
    expect(renovate?.content.rebaseWhen).toBe('behind-base-branch');
  });

  it('M00-14 Renovate never proposes a moved tag of a pinned action or image as an update', () => {
    const rule = renovate?.content.packageRules.find(
      ({ matchUpdateTypes, enabled }) =>
        enabled === false && matchUpdateTypes?.length === 1 && matchUpdateTypes[0] === 'digest',
    );
    expect(rule?.matchManagers).toEqual(['github-actions', 'custom.regex']);
    expect(rule?.matchPackageNames).toBeUndefined();
  });

  it('M00-14 Renovate raises the Playwright image’s tag and digest together with Playwright', () => {
    const file = 'e2e/support/browser-server.ts';
    const source = readFileSync(path.join(REPO_ROOT, file), 'utf8');
    const image = /export const BROWSER_IMAGE =\s*'([^']+)'/.exec(source)?.[1];
    expect(image).toMatch(/^mcr\.microsoft\.com\/playwright:v[\d.]+-\w+@sha256:[0-9a-f]{64}$/);

    const managers = (renovate?.content.customManagers ?? []).filter(({ managerFilePatterns }) =>
      managerFilePatterns.some((pattern) => regexPattern(pattern).test(file)),
    );
    expect(managers).toHaveLength(1);
    const [manager] = managers;
    expect(manager?.datasourceTemplate).toBe('docker');
    const found = (manager?.matchStrings ?? []).flatMap((pattern) => [
      ...source.matchAll(new RegExp(pattern, 'g')),
    ]);
    expect(found).toHaveLength(1);
    const groups = found[0]?.groups ?? {};
    const depName = groups['depName'] ?? '';
    expect(`${depName}:${groups['currentValue'] ?? ''}@${groups['currentDigest'] ?? ''}`).toBe(
      image,
    );

    const group = renovate?.content.packageRules.find(
      ({ matchPackageNames, groupName }) =>
        groupName !== undefined &&
        matchPackageNames?.includes(depName) === true &&
        matchPackageNames.includes('@playwright/test'),
    );
    expect(group, 'one group holds the image and @playwright/test').toBeDefined();
  });
});

/** Renovate writes regular expressions in file patterns as `/…/`. */
function regexPattern(pattern: string): RegExp {
  const match = /^\/(.*)\/$/.exec(pattern);
  if (match?.[1] === undefined) throw new Error(`"${pattern}" is a glob; use a /regex/ here`);
  return new RegExp(match[1]);
}
