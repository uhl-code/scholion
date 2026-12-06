// The rules of the deployment (docs/tech/platforms-release.md#web-app-pwa,
// docs/tech/security-privacy-legal.md#supply-chain) as tests: the Cloudflare token lives in the
// environment `cloudflare` and reaches only the wrangler step of three jobs (beta, preview, and
// the spike lab of M00); none runs code of a pull request, builds or tests anything, or restores a
// cache; previews are deployed by main's
// workflow from the files a pull request of this repository built; wrangler stays quiet; after
// each deployment a job without secrets checks the deployed site against those files; and then
// another measures the beta with Lighthouse and keeps the reports with the run.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { actions, jobsOf, type Job, workflows } from './sources.ts';

const WRANGLER = 'pnpm --filter @scholion/web exec wrangler ';
const LAB_WRANGLER = 'pnpm --filter @scholion/lab exec wrangler ';
/** The wrangler call of a job that deploys: the app's or the lab's. */
const isWrangler = (run: string | undefined): boolean =>
  run !== undefined && (run.startsWith(WRANGLER) || run.startsWith(LAB_WRANGLER));
const SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
const ENVIRONMENT = 'cloudflare';
/** Pull requests of this repository whose build succeeded; forks get no preview. */
const BUILT_HERE =
  "${{ github.event.workflow_run.event == 'pull_request' && github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_repository.full_name == github.repository && github.event.workflow_run.pull_requests[0].base.repo.id == github.repository_id && github.event.workflow_run.actor.login == github.repository_owner }}";
/** Refuses symbolic links in the built app before wrangler, which follows them, sees it. */
const CHECK = 'pnpm exec node scripts/src/deploy/cli.ts apps/web/dist';
const LAB_CHECK = 'pnpm exec node scripts/src/deploy/cli.ts spikes/lab/dist';

const build = jobsOf('deploy.yml')['build'];
const beta = jobsOf('deploy.yml')['beta'];
const preview = jobsOf('preview.yml')['preview'];
const checkBeta = jobsOf('deploy.yml')['check'];
const checkPreview = jobsOf('preview.yml')['check'];
const lighthouse = jobsOf('deploy.yml')['lighthouse'];
const labBuild = jobsOf('lab.yml')['build'];
const lab = jobsOf('lab.yml')['deploy'];

const DEPLOYMENT_TEST = 'pnpm e2e:deployment';
const LIGHTHOUSE = 'pnpm e2e:lighthouse';
/** The beta's address; a preview's is the same Worker under the alias `pr-<number>`. */
const BETA = 'https://scholion-beta.uhl-code-apps.workers.dev';
const PREVIEW =
  'https://pr-${{ github.event.workflow_run.pull_requests[0].number }}-scholion-beta.uhl-code-apps.workers.dev';

/** Every job that names an environment, as [workflow file, job name, job]. */
const withEnvironment: [string, string, Job][] = workflows.flatMap(({ file, content }) =>
  Object.entries(content.jobs)
    .filter(([, job]) => job.environment !== undefined)
    .map(([name, job]): [string, string, Job] => [file, name, job]),
);

/** Mentions of `secrets` outside comments, in any form: `secrets.X`, `secrets['X']`, `secrets: inherit`. */
function secretMentions(text: string): number {
  const code = text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n');
  return code.split(/\bsecrets\b/).length - 1;
}

const commandsOf = (job: Job | undefined): string[] =>
  (job?.steps ?? []).flatMap(({ run }) => (run === undefined ? [] : [run.trim()]));

/** What a job downloads as the built app. */
const fetched = (job: Job | undefined): Record<string, unknown> | undefined =>
  job?.steps.find(({ uses }) => uses?.startsWith('actions/download-artifact@'))?.with;

describe('the deployment', () => {
  it('M00-15, M00-15e only the beta, the preview and the lab job get the environment with the Cloudflare secrets', () => {
    expect(withEnvironment.map(([file, name, job]) => [file, name, job.environment])).toEqual([
      ['.github/workflows/deploy.yml', 'beta', ENVIRONMENT],
      ['.github/workflows/lab.yml', 'deploy', ENVIRONMENT],
      ['.github/workflows/preview.yml', 'preview', ENVIRONMENT],
    ]);
  });

  it('M00-15 the Cloudflare secrets reach only the wrangler step of those jobs', () => {
    const allowed = [
      '.github/workflows/deploy.yml',
      '.github/workflows/lab.yml',
      '.github/workflows/preview.yml',
    ];
    for (const { file, text } of [...workflows, ...actions]) {
      // One wrangler step per file, each with both secrets; nowhere else, in no other form.
      expect(secretMentions(text), file).toBe(allowed.includes(file) ? SECRETS.length : 0);
    }
    for (const [file, , job] of withEnvironment) {
      const wrangler = job.steps.filter(({ run }) => isWrangler(run));
      expect(wrangler, file).toHaveLength(1);
      for (const name of SECRETS) {
        expect(wrangler[0]?.env?.[name], `${file}: ${name}`).toBe(`\${{ secrets.${name} }}`);
      }
    }
  });

  it('M00-15 a job with the token runs no code of a pull request: main’s checkout, built files, wrangler', () => {
    for (const [file, , job] of withEnvironment) {
      // No ref: the pushed commit on main for the beta, the default branch for workflow_run.
      const checkout = job.steps.find(({ uses }) => uses?.startsWith('actions/checkout@'));
      expect(checkout?.with, file).toEqual({ 'persist-credentials': false });
      expect(commandsOf(job), file).toHaveLength(2);
      expect([CHECK, LAB_CHECK], file).toContain(commandsOf(job)[0]);
      expect(isWrangler(commandsOf(job)[1]), file).toBe(true);
    }
    expect(commandsOf(beta)).toEqual([CHECK, `${WRANGLER}deploy`]);
    expect(commandsOf(preview)).toEqual([
      CHECK,
      `${WRANGLER}versions upload --preview-alias "pr-$PULL_REQUEST"`,
    ]);
    expect(commandsOf(lab)).toEqual([LAB_CHECK, `${LAB_WRANGLER}deploy`]);
    expect(fetched(beta)).toEqual({ name: 'web', path: 'apps/web/dist/' });
    // The lab's own build of the same run, never a pull request's.
    expect(fetched(lab)).toEqual({ name: 'lab', path: 'spikes/lab/dist/' });
    expect(fetched(preview)).toEqual({
      name: 'web',
      path: 'apps/web/dist/',
      'run-id': '${{ github.event.workflow_run.id }}',
      'github-token': '${{ github.token }}',
    });
  });

  it('M00-15, M00-15e a job with the token uses no action but checkout, the shared setup and the artifact download', () => {
    // Any other action would run before wrangler, in the job that holds the token.
    for (const [file, name, job] of withEnvironment) {
      const uses = job.steps.flatMap(({ uses }) =>
        uses === undefined ? [] : [uses.split('@')[0]],
      );
      expect(uses, `${file}: ${name}`).toEqual([
        'actions/checkout',
        './.github/actions/setup',
        'actions/download-artifact',
      ]);
    }
  });

  it('M00-15 the beta comes from pushes to main, after the build', () => {
    const workflow = workflows.find(({ file }) => file === '.github/workflows/deploy.yml');
    expect(workflow?.content.on).toEqual({ push: { branches: ['main'] }, pull_request: null });
    expect(beta?.needs).toBe('build');
    expect(beta?.if).toBe("${{ github.event_name == 'push' }}");
  });

  it('M00-15e the lab comes from pushes to main only, built by a job without secrets', () => {
    const workflow = workflows.find(({ file }) => file === '.github/workflows/lab.yml');
    expect(workflow?.content.on).toEqual({ push: { branches: ['main'] } });
    expect(Object.keys(workflow?.content.jobs ?? {})).toEqual(['build', 'deploy']);
    expect(lab?.needs).toBe('build');
    expect(labBuild?.environment).toBeUndefined();
    // Not through turbo, whose cache could replay a build stamped with another commit.
    expect(commandsOf(labBuild)).toEqual(['pnpm --filter @scholion/lab build']);
    const kept = labBuild?.steps.find(({ uses }) => uses?.startsWith('actions/upload-artifact@'));
    // Hidden files stay out: the lab has none, and wrangler would read an `.env` beside its config.
    expect(kept?.with).toEqual({
      name: 'lab',
      path: 'spikes/lab/dist/',
      'if-no-files-found': 'error',
      'retention-days': 1,
    });
    // Only the lab's own deployment: nothing else in the repository deploys the lab Worker.
    for (const { file, text } of workflows) {
      if (file !== '.github/workflows/lab.yml') expect(text, file).not.toContain(LAB_WRANGLER);
    }
  });

  it('M00-15 previews are deployed by main’s workflow, only for pull requests built in this repository', () => {
    const workflow = workflows.find(({ file }) => file === '.github/workflows/preview.yml');
    expect(workflow?.content.on).toEqual({
      workflow_run: { workflows: ['Deploy'], types: ['completed'] },
    });
    expect(Object.keys(workflow?.content.jobs ?? {})).toEqual(['preview', 'check']);
    expect(preview?.if).toBe(BUILT_HERE);
    // At the job, so that a fork's branch of the same name cannot cancel a preview.
    expect(preview?.concurrency).toEqual({
      group: 'preview-${{ github.event.workflow_run.pull_requests[0].number }}',
      'cancel-in-progress': true,
    });
    const alias = preview?.steps.find(({ run }) => run?.startsWith(WRANGLER))?.env?.[
      'PULL_REQUEST'
    ];
    expect(alias).toBe('${{ github.event.workflow_run.pull_requests[0].number }}');
  });

  it('M00-15 the build job sees no secret and keeps the built app with its hidden files', () => {
    expect(build?.environment).toBeUndefined();
    expect(commandsOf(build)).toEqual(['pnpm build']);
    const kept = build?.steps.find(({ uses }) => uses?.startsWith('actions/upload-artifact@'));
    // .assetsignore is hidden; without it the Vite manifest would be deployed.
    expect(kept?.with).toMatchObject({
      name: 'web',
      path: 'apps/web/dist/',
      'include-hidden-files': true,
    });
  });

  it('M00-15 the shared setup restores no cache when a job says cache: false', () => {
    const nodeSteps = actions
      .flatMap(({ content }) => content.runs.steps)
      .filter(({ uses }) => uses?.startsWith('actions/setup-node@'));
    // An expression such as `cond && '' || 'pnpm'` would always give 'pnpm'; plain conditions do not.
    expect(nodeSteps.map((step) => [step.if, step.with?.['cache']])).toEqual([
      ["${{ inputs.cache != 'false' }}", 'pnpm'],
      ["${{ inputs.cache == 'false' }}", undefined],
    ]);
  });

  it('M00-15, M00-15c, M00-15d, M00-15e jobs that publish or check a deployment restore no cache', () => {
    for (const [name, job] of Object.entries({
      build,
      beta,
      preview,
      checkBeta,
      checkPreview,
      lighthouse,
      labBuild,
      lab,
    })) {
      const setup = job?.steps.find(({ uses }) => uses === './.github/actions/setup');
      expect(setup?.with, name).toEqual({ cache: 'false' });
      expect(
        job?.steps.filter(({ uses }) => uses?.startsWith('actions/cache')),
        name,
      ).toEqual([]);
    }
  });

  it('M00-15c after each deployment, a job without secrets checks it against the same built files', () => {
    for (const [job, deployment, address] of [
      [checkBeta, 'beta', BETA],
      [checkPreview, 'preview', PREVIEW],
    ] as const) {
      // Only after its deployment succeeded, and never with the environment of the token.
      expect(job?.needs, deployment).toBe(deployment);
      expect(job?.if, deployment).toBeUndefined();
      expect(job?.environment, deployment).toBeUndefined();
      // main's code: the pushed commit, or the default branch for workflow_run.
      const checkout = job?.steps.find(({ uses }) => uses?.startsWith('actions/checkout@'));
      expect(checkout?.with, deployment).toEqual({ 'persist-credentials': false });
      // The built files are plain files before vite preview reads them as the model.
      expect(commandsOf(job), deployment).toEqual([CHECK, DEPLOYMENT_TEST]);
      const test = job?.steps.find(({ run }) => run === DEPLOYMENT_TEST);
      expect(test?.env, deployment).toEqual({ SCHOLION_DEPLOYMENT_URL: address });
    }
    expect(fetched(checkBeta)).toEqual(fetched(beta));
    expect(fetched(checkPreview)).toEqual(fetched(preview));
    // A newer push to the pull request cancels the check of a preview it replaces.
    expect(checkPreview?.concurrency).toEqual(preview?.concurrency);
  });

  it('M00-15d after the beta’s check, a job without secrets measures the beta with Lighthouse', () => {
    // Only once the deployment test has seen the beta serve this build.
    expect(lighthouse?.needs).toBe('check');
    expect(lighthouse?.if).toBeUndefined();
    expect(lighthouse?.environment).toBeUndefined();
    const checkout = lighthouse?.steps.find(({ uses }) => uses?.startsWith('actions/checkout@'));
    expect(checkout?.with).toEqual({ 'persist-credentials': false });
    expect(commandsOf(lighthouse)).toEqual([LIGHTHOUSE]);
    const run = lighthouse?.steps.find(({ run }) => run === LIGHTHOUSE);
    // Without Chrome's sandbox only here, in the container, which has none to offer.
    expect(run?.env).toEqual({ SCHOLION_DEPLOYMENT_URL: BETA, SCHOLION_LIGHTHOUSE_SANDBOX: 'off' });
    // Only for the beta: a preview may be a pull request's code, and Lighthouse runs its scripts.
    for (const { file, text } of workflows) {
      if (file !== '.github/workflows/deploy.yml') expect(text, file).not.toContain(LIGHTHOUSE);
    }
  });

  it('M00-15d the Lighthouse reports stay with the run', () => {
    const uses = (lighthouse?.steps ?? []).flatMap(({ uses }) =>
      uses === undefined ? [] : [uses],
    );
    expect(uses.map((action) => action.split('@')[0])).toEqual([
      'actions/checkout',
      './.github/actions/setup',
      'actions/upload-artifact',
    ]);
    const kept = lighthouse?.steps.find(({ uses }) => uses?.startsWith('actions/upload-artifact@'));
    // Also when Lighthouse found the beta below the budget, which is when the reports matter.
    expect(kept?.if).toBe('${{ !cancelled() }}');
    expect(kept?.with).toEqual({
      name: 'lighthouse',
      path: 'e2e/test-results/lighthouse/',
      'if-no-files-found': 'warn',
      'retention-days': 30,
    });
  });

  it('M00-15 wrangler sends no metrics or error reports and makes no update check', () => {
    for (const [file, , job] of withEnvironment) {
      const env = job.steps.find(({ run }) => isWrangler(run))?.env ?? {};
      expect(env['WRANGLER_SEND_METRICS'], file).toBe('false');
      expect(env['WRANGLER_SEND_ERROR_REPORTS'], file).toBe('false');
      // The update check runs with the banner.
      expect(env['WRANGLER_HIDE_BANNER'], file).toBe('true');
      expect(env['DO_NOT_TRACK'], file).toBe('1');
    }
  });

  it('M00-15 no .env file is committed: wrangler would read one and could send the token elsewhere', () => {
    const listed = spawnSync('git', ['ls-files', '--', ':(glob)**/.env*'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(listed.status).toBe(0);
    const files = listed.stdout.split('\n').filter((file) => file !== '');
    expect(files.filter((file) => !file.endsWith('.env.example'))).toEqual([]);
  });
});
