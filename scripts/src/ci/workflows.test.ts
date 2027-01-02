// The rules of the CI configuration (docs/tech/platforms-release.md#continuous-integration) as
// tests, so that a later edit cannot loosen them unnoticed: actions pinned by commit SHA, a token
// that can only read, Turborepo's telemetry off, plain pnpm calls, the required checks, and the
// browsers in Playwright's image. Deployment: deploy.test.ts; Renovate: renovate.test.ts.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { actions, commandsOf, jobsOf, steps, workflows } from './sources.ts';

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

/**
 * The job whose checks the ruleset of `main` requires in place of the parts it waits for. It runs
 * nothing of the repository, so it needs neither a checkout nor pnpm.
 */
const GATHERING = { file: '.github/workflows/ci.yml', job: 'e2e' };
const isGathering = (place: { file: string; job: string | undefined }): boolean =>
  place.file === GATHERING.file && place.job === GATHERING.job;

describe('the CI workflows', () => {
  it('M00-14, M00-15 the workflows and the shared setup exist', () => {
    expect(workflows.map(({ file }) => file)).toEqual([
      '.github/workflows/ci.yml',
      '.github/workflows/deploy.yml',
      '.github/workflows/nightly.yml',
      '.github/workflows/preview.yml',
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
      // The preview reads the artifact of the Deploy run that built the pull request.
      const reads =
        file === '.github/workflows/preview.yml'
          ? { contents: 'read', actions: 'read' }
          : { contents: 'read' };
      expect(content.permissions, file).toEqual(reads);
      for (const [name, job] of Object.entries(content.jobs)) {
        expect(job.permissions, `${file}: job ${name} must not raise them`).toBeUndefined();
      }
    }
  });

  it('M00-14, M00-15 only our own pushes, pull requests, a schedule, a click or a finished build start a workflow', () => {
    // pull_request_target would run a fork's workflow with a token that can write. workflow_run
    // runs main's workflow; only the preview may use it (deploy.test.ts keeps what it may do).
    const allowed = ['push', 'pull_request', 'workflow_dispatch', 'schedule'];
    for (const { file, content } of workflows) {
      for (const trigger of Object.keys(content.on)) {
        if (file === '.github/workflows/preview.yml' && trigger === 'workflow_run') continue;
        expect(allowed, `${file}: on.${trigger}`).toContain(trigger);
      }
    }
  });

  it('M00-14 no command expands an expression', () => {
    // Values reach commands only through env, so that no text of a pull request becomes shell code.
    for (const { file, step } of steps) {
      expect(step.run ?? '', file).not.toContain('${{');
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
    const commands = steps
      .filter((place) => !isGathering(place))
      .flatMap(({ file, step }) =>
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
        if (isGathering({ file, job: name })) continue;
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

describe('the required checks of the end-to-end tests', () => {
  const { 'e2e-part': part, [GATHERING.job]: gathering } = jobsOf('ci.yml');

  it('M01-25 they keep the names that the ruleset of main requires', () => {
    expect(gathering?.name).toBe('End-to-end (${{ matrix.engine }})');
    expect(gathering?.strategy?.matrix).toEqual({ engine: ['chromium', 'firefox', 'webkit'] });
  });

  it('M01-25 a part that failed, was cancelled or was skipped turns them red', () => {
    // GitHub counts a skipped required job as passed: it must run whatever became of the parts.
    expect(gathering?.needs).toBe('e2e-part');
    expect(gathering?.if).toBe('${{ always() }}');
    // And its only step must run, too, and accept nothing but success.
    expect(gathering?.steps).toEqual([
      {
        name: 'Every part has succeeded',
        env: { PARTS: '${{ needs.e2e-part.result }}' },
        run: 'test "$PARTS" = success',
      },
    ]);
    const exitCode = (result: string): number | null =>
      spawnSync('sh', ['-c', gathering?.steps[0]?.run ?? ''], { env: { PARTS: result } }).status;
    expect(exitCode('success')).toBe(0);
    for (const result of ['failure', 'cancelled', 'skipped', '']) {
      expect(exitCode(result), result).toBe(1);
    }
  });

  it('M01-25 no part is left out or allowed to fail', () => {
    expect(part?.if).toBeUndefined();
    expect(part?.strategy).toEqual({
      'fail-fast': false,
      matrix: {
        engine: ['chromium', 'firefox', 'webkit'],
        device: ['phone', 'tablet', 'desktop'],
      },
    });
    const tests = part?.steps.filter(({ run }) => run !== undefined);
    expect(tests?.map(({ run, if: condition }) => [run, condition])).toEqual([
      ['pnpm e2e --project "$ENGINE-$DEVICE"', undefined],
    ]);
    // `continue-on-error` would report a part that failed as a success.
    for (const { file, text } of [...workflows, ...actions]) {
      expect(text, file).not.toContain('continue-on-error');
    }
  });
});

describe('the checks the workflows must run', () => {
  it('M00-14 every pull request runs every check of the CI table in platforms-release.md', () => {
    expect(commandsOf('ci.yml')).toEqual(
      expect.arrayContaining([
        'pnpm format:check',
        'pnpm lint',
        'pnpm typecheck',
        'pnpm i18n:compile',
        'pnpm depcruise',
        'pnpm licenses:check',
        'pnpm audit',
        'pnpm crypto:reference',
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
    const properties = Object.values(jobsOf('nightly.yml'))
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
const LAUNCHES_BROWSERS = /^pnpm (test|test:browser|e2e|e2e:deployment|e2e:lighthouse)(?: |$)/;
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
