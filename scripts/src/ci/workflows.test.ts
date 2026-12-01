// The rules of the CI configuration (docs/tech/platforms-release.md#continuous-integration) as
// tests, so that a later edit cannot loosen them unnoticed: actions pinned by commit SHA, a token
// that can only read, Turborepo's telemetry off, plain pnpm calls, and Renovate's release age.
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';

const Step = z.object({
  uses: z.string().optional(),
  run: z.string().optional(),
  shell: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  env: z.record(z.string(), z.string()).optional(),
});
type Step = z.infer<typeof Step>;

const Workflow = z.object({
  on: z.record(z.string(), z.unknown()),
  permissions: z.unknown(),
  env: z.record(z.string(), z.string()).optional(),
  jobs: z.record(
    z.string(),
    z.object({
      permissions: z.unknown().optional(),
      container: z.object({ image: z.string(), options: z.string().optional() }).optional(),
      steps: z.array(Step),
    }),
  ),
});

const Action = z.object({
  runs: z.object({ using: z.literal('composite'), steps: z.array(Step) }),
});

const Renovate = z.object({
  minimumReleaseAge: z.string(),
  minimumReleaseAgeBuffer: z.string(),
  minimumReleaseAgeBehaviour: z.string().optional(),
  internalChecksFilter: z.string(),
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

interface Source<T> {
  readonly file: string;
  readonly text: string;
  readonly content: T;
}

function read<T>(pattern: string, schema: z.ZodType<T>, parseText: (text: string) => unknown) {
  const files = globSync(pattern, { cwd: REPO_ROOT }).sort();
  return files.map((file): Source<T> => {
    const text = readFileSync(path.join(REPO_ROOT, file), 'utf8');
    return { file, text, content: schema.parse(parseText(text)) };
  });
}

const workflows = read('.github/workflows/*.{yml,yaml}', Workflow, parse);
const actions = read('.github/actions/*/action.{yml,yaml}', Action, parse);
const renovate = read('renovate.json', Renovate, JSON.parse)[0];

/** Every step of every workflow job and every composite action, with the file it is in. */
const steps: { readonly file: string; readonly text: string; readonly step: Step }[] = [
  ...workflows.flatMap(({ file, text, content }) =>
    Object.values(content.jobs).flatMap((job) => job.steps.map((step) => ({ file, text, step }))),
  ),
  ...actions.flatMap(({ file, text, content }) =>
    content.runs.steps.map((step) => ({ file, text, step })),
  ),
];

const LOCAL_ACTION = /^\.\/\.github\/actions\/[\w-]+$/;
const PINNED_ACTION = /^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/;
/** Renovate keeps the version comment beside the SHA in step (helpers:pinGitHubActionDigests). */
const VERSION_COMMENT = /^v\d+(?:\.\d+)*$/;

function usesLine(text: string, uses: string): string | undefined {
  return text
    .split('\n')
    .find((line) => line.trim().replace(/^- /, '').startsWith(`uses: ${uses}`));
}

const SETUP = './.github/actions/setup';

describe('the CI workflows', () => {
  it('M00-14 the workflows and the shared setup exist', () => {
    expect(workflows.map(({ file }) => file)).toEqual([
      '.github/workflows/ci.yml',
      '.github/workflows/nightly.yml',
    ]);
    expect(actions.map(({ file }) => file)).toEqual(['.github/actions/setup/action.yml']);
  });

  it('M00-14 every action is pinned by a commit SHA, its version beside it', () => {
    const used = steps.flatMap(({ file, text, step }) =>
      step.uses === undefined ? [] : [{ file, text, uses: step.uses }],
    );
    expect(used.length).toBeGreaterThan(0);
    for (const { file, text, uses } of used) {
      if (LOCAL_ACTION.test(uses)) continue;
      expect(uses, file).toMatch(PINNED_ACTION);
      const comment = usesLine(text, uses)?.split('#')[1]?.trim() ?? '';
      expect(comment, `${file}: ${uses}`).toMatch(VERSION_COMMENT);
    }
  });

  it('M00-14 the token of every workflow can only read the repository', () => {
    for (const { file, content } of workflows) {
      expect(content.permissions, file).toEqual({ contents: 'read' });
      for (const [name, job] of Object.entries(content.jobs)) {
        expect(job.permissions, `${file}: job ${name} must not raise them`).toBeUndefined();
      }
    }
  });

  it('M00-14 only our own pushes, pull requests, a schedule or a click start a workflow', () => {
    // pull_request_target and workflow_run would run code of a fork with a token that can write.
    const allowed = ['push', 'pull_request', 'workflow_dispatch', 'schedule'];
    for (const { file, content } of workflows) {
      for (const trigger of Object.keys(content.on)) {
        expect(allowed, `${file}: on.${trigger}`).toContain(trigger);
      }
    }
  });

  it('M00-14 no command expands an expression, and no workflow touches a secret', () => {
    // Values reach commands only through env, so that no text of a pull request becomes shell code.
    for (const { file, step } of steps) {
      expect(step.run ?? '', file).not.toContain('${{');
    }
    for (const { file, text } of [...workflows, ...actions]) {
      expect(text, file).not.toMatch(/secrets\./);
    }
  });

  it('M00-14 every workflow switches Turborepo telemetry off for all its jobs', () => {
    for (const { file, content } of workflows) {
      expect(content.env?.['TURBO_TELEMETRY_DISABLED'], file).toBe('1');
    }
  });

  it('M00-14 checkout leaves no credentials on the runner', () => {
    const checkouts = steps.filter(({ step }) => step.uses?.startsWith('actions/checkout@'));
    expect(checkouts.length).toBeGreaterThan(0);
    for (const { file, step } of checkouts) {
      expect(step.with?.['persist-credentials'], file).toBe(false);
    }
  });

  it('M00-14 every command is one plain pnpm call, so that a move to Forgejo stays cheap', () => {
    const commands = steps.flatMap(({ file, step }) =>
      step.run === undefined ? [] : [{ file, run: step.run.trim(), shell: step.shell }],
    );
    expect(commands.length).toBeGreaterThan(0);
    for (const { file, run } of commands) {
      expect(run, file).toMatch(/^pnpm [^\n;&|`]*$/);
      expect(run, file).not.toContain('$(');
    }
    for (const { file } of actions) {
      for (const { shell } of commands.filter((command) => command.file === file)) {
        expect(shell, `${file}: composite steps name their shell`).toBe('bash');
      }
    }
  });

  it('M00-14 every job checks out, then installs through the shared setup with the frozen lockfile', () => {
    for (const { file, content } of workflows) {
      for (const [name, job] of Object.entries(content.jobs)) {
        const [checkout, setup] = job.steps;
        expect(checkout?.uses, `${file}: job ${name}`).toMatch(/^actions\/checkout@/);
        expect(setup?.uses, `${file}: job ${name}`).toBe(SETUP);
      }
    }
    const installs = steps.filter(({ step }) => step.run?.startsWith('pnpm install'));
    expect(installs.map(({ file, step }) => [file, step.run])).toEqual([
      ['.github/actions/setup/action.yml', 'pnpm install --frozen-lockfile'],
    ]);
  });
});

/** The commands of one workflow, in the order of its jobs and steps. */
function commandsOf(name: string): string[] {
  const workflow = workflows.find(({ file }) => file === `.github/workflows/${name}`);
  return Object.values(workflow?.content.jobs ?? {}).flatMap((job) =>
    job.steps.flatMap(({ run }) => (run === undefined ? [] : [run.trim()])),
  );
}

describe('the checks the workflows must run', () => {
  it('M00-14 every pull request runs every check of the CI table in platforms-release.md', () => {
    expect(commandsOf('ci.yml')).toEqual(
      expect.arrayContaining([
        'pnpm format:check',
        'pnpm lint',
        'pnpm typecheck',
        'pnpm depcruise',
        'pnpm licenses:check',
        'pnpm audit',
        'pnpm build',
        'pnpm budgets:check',
        'pnpm test',
        'pnpm test:prop',
        'pnpm test:browser',
        'pnpm --filter @scholion/e2e exec node support/browser-server.ts pull',
      ]),
    );
    // The image is fetched in a step of its own, before the comparison needs it (ADR-0015).
    const commands = commandsOf('ci.yml');
    expect(commands.indexOf("pnpm e2e --project 'visual-*'")).toBeGreaterThan(
      commands.indexOf('pnpm --filter @scholion/e2e exec node support/browser-server.ts pull'),
    );
  });

  it('M00-14 the nightly run repeats the property tests at length and the audit', () => {
    expect(commandsOf('nightly.yml')).toEqual(
      expect.arrayContaining(['pnpm test:prop', 'pnpm audit']),
    );
    const nightly = workflows.find(({ file }) => file === '.github/workflows/nightly.yml');
    const properties = Object.values(nightly?.content.jobs ?? {})
      .flatMap((job) => job.steps)
      .find(({ run }) => run === 'pnpm test:prop');
    expect(Number(properties?.env?.['FC_NUM_RUNS'])).toBeGreaterThanOrEqual(1000);
  });
});

/** The image of the visual tests, pinned in e2e/support/browser-server.ts (ADR-0015). */
function browserImage(): string | undefined {
  const source = readFileSync(path.join(REPO_ROOT, 'e2e/support/browser-server.ts'), 'utf8');
  return /export const BROWSER_IMAGE =\s*'([^']+)'/.exec(source)?.[1];
}

/** Commands that launch browsers on the machine that runs them. */
const LAUNCHES_BROWSERS = /^pnpm (test|test:browser|e2e)(?: |$)/;
/** The visual comparison starts the image as a container of its own, from the runner. */
const VISUAL = "pnpm e2e --project 'visual-*'";

describe('the browsers in CI', () => {
  it('M00-14 every job that launches browsers runs in Playwright’s image, pinned like the visual tests', () => {
    const image = browserImage();
    expect(image).toBeDefined();
    let jobs = 0;
    for (const { file, content } of workflows) {
      for (const [name, job] of Object.entries(content.jobs)) {
        const commands = job.steps.flatMap(({ run }) => (run === undefined ? [] : [run.trim()]));
        const launches = commands.some((run) => LAUNCHES_BROWSERS.test(run) && run !== VISUAL);
        if (commands.includes(VISUAL)) {
          expect(job.container, `${file}: job ${name} starts the image itself`).toBeUndefined();
        } else if (launches) {
          jobs += 1;
          expect(job.container, `${file}: job ${name}`).toEqual({ image, options: '--user 1001' });
        }
      }
    }
    expect(jobs).toBeGreaterThanOrEqual(4);
  });

  it('M00-14 CI never downloads browsers or their system libraries', () => {
    for (const { file, step } of steps) {
      expect(step.run ?? '', file).not.toMatch(/playwright install/);
    }
  });
});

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
