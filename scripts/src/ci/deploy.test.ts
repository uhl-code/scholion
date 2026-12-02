// The rules of the deployment (docs/tech/platforms-release.md#web-app-pwa,
// docs/tech/security-privacy-legal.md#supply-chain) as tests: the Cloudflare token lives in the
// environment `cloudflare` and reaches only the wrangler step of two jobs; neither runs code of a
// pull request, builds or tests anything, or restores a cache; previews are deployed by main's
// workflow from the files a pull request of this repository built; and wrangler stays quiet.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { actions, jobsOf, type Job, workflows } from './sources.ts';

const WRANGLER = 'pnpm --filter @scholion/web exec wrangler ';
const SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
const ENVIRONMENT = 'cloudflare';
/** Pull requests of this repository whose build succeeded; forks get no preview. */
const BUILT_HERE =
  "${{ github.event.workflow_run.event == 'pull_request' && github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_repository.full_name == github.repository && github.event.workflow_run.pull_requests[0].base.repo.id == github.repository_id && github.event.workflow_run.actor.login == github.repository_owner }}";
/** Refuses symbolic links in the built app before wrangler, which follows them, sees it. */
const CHECK = 'pnpm exec node scripts/src/deploy/cli.ts apps/web/dist';

const build = jobsOf('deploy.yml')['build'];
const beta = jobsOf('deploy.yml')['beta'];
const preview = jobsOf('preview.yml')['preview'];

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

describe('the deployment', () => {
  it('M00-15 only the beta and the preview job get the environment with the Cloudflare secrets', () => {
    expect(withEnvironment.map(([file, name, job]) => [file, name, job.environment])).toEqual([
      ['.github/workflows/deploy.yml', 'beta', ENVIRONMENT],
      ['.github/workflows/preview.yml', 'preview', ENVIRONMENT],
    ]);
  });

  it('M00-15 the Cloudflare secrets reach only the wrangler step of those jobs', () => {
    const allowed = ['.github/workflows/deploy.yml', '.github/workflows/preview.yml'];
    for (const { file, text } of [...workflows, ...actions]) {
      // One wrangler step per file, each with both secrets; nowhere else, in no other form.
      expect(secretMentions(text), file).toBe(allowed.includes(file) ? SECRETS.length : 0);
    }
    for (const [file, , job] of withEnvironment) {
      const wrangler = job.steps.filter(({ run }) => run?.startsWith(WRANGLER));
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
      expect(commandsOf(job)[0], file).toBe(CHECK);
      expect(commandsOf(job)[1], file).toMatch(new RegExp(`^${WRANGLER}`));
    }
    expect(commandsOf(beta)).toEqual([CHECK, `${WRANGLER}deploy`]);
    expect(commandsOf(preview)).toEqual([
      CHECK,
      `${WRANGLER}versions upload --preview-alias "pr-$PULL_REQUEST"`,
    ]);
    const fetched = (job: Job | undefined): Record<string, unknown> | undefined =>
      job?.steps.find(({ uses }) => uses?.startsWith('actions/download-artifact@'))?.with;
    expect(fetched(beta)).toEqual({ name: 'web', path: 'apps/web/dist/' });
    expect(fetched(preview)).toEqual({
      name: 'web',
      path: 'apps/web/dist/',
      'run-id': '${{ github.event.workflow_run.id }}',
      'github-token': '${{ github.token }}',
    });
  });

  it('M00-15 the beta comes from pushes to main, after the build', () => {
    const workflow = workflows.find(({ file }) => file === '.github/workflows/deploy.yml');
    expect(workflow?.content.on).toEqual({ push: { branches: ['main'] }, pull_request: null });
    expect(beta?.needs).toBe('build');
    expect(beta?.if).toBe("${{ github.event_name == 'push' }}");
  });

  it('M00-15 previews are deployed by main’s workflow, only for pull requests built in this repository', () => {
    const workflow = workflows.find(({ file }) => file === '.github/workflows/preview.yml');
    expect(workflow?.content.on).toEqual({
      workflow_run: { workflows: ['Deploy'], types: ['completed'] },
    });
    expect(Object.keys(workflow?.content.jobs ?? {})).toEqual(['preview']);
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

  it('M00-15 jobs that publish restore no cache', () => {
    for (const [name, job] of Object.entries({ build, beta, preview })) {
      const setup = job?.steps.find(({ uses }) => uses === './.github/actions/setup');
      expect(setup?.with, name).toEqual({ cache: 'false' });
      expect(
        job?.steps.filter(({ uses }) => uses?.startsWith('actions/cache')),
        name,
      ).toEqual([]);
    }
  });

  it('M00-15 wrangler sends no metrics or error reports and makes no update check', () => {
    for (const [file, , job] of withEnvironment) {
      const env = job.steps.find(({ run }) => run?.startsWith(WRANGLER))?.env ?? {};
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
