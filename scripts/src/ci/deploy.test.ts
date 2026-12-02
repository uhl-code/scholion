// The rules of the deployment (docs/tech/platforms-release.md#web-app-pwa,
// docs/tech/security-privacy-legal.md#supply-chain) as tests: the Cloudflare token reaches only the
// wrangler steps of one job, that job deploys what a job without secrets built, neither restores a
// cache, previews come only from the owner's own branches, and wrangler stays quiet.
import { describe, expect, it } from 'vitest';
import { actions, jobsOf, workflows } from './sources.ts';

const DEPLOY = 'deploy.yml';
const WRANGLER = 'pnpm --filter @scholion/web exec wrangler ';
const SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
/** Pushes to main, or pull requests the repository owner opens from a branch of this repository. */
const OWN_CHANGES =
  "${{ github.event_name == 'push' || (github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.user.login == github.repository_owner) }}";

const jobs = jobsOf(DEPLOY);
const build = jobs['build'];
const deploy = jobs['deploy'];
const wranglerSteps = (deploy?.steps ?? []).filter(({ run }) => run?.startsWith(WRANGLER));

const count = (text: string, part: string): number => text.split(part).length - 1;

describe('the deployment', () => {
  it('M00-15 the Cloudflare secrets reach only the wrangler steps of the deploy job', () => {
    for (const { file, text } of [...workflows, ...actions]) {
      if (file !== `.github/workflows/${DEPLOY}`) expect(count(text, 'secrets.'), file).toBe(0);
    }
    const workflow = workflows.find(({ file }) => file === `.github/workflows/${DEPLOY}`);
    expect(workflow).toBeDefined();
    expect(wranglerSteps).toHaveLength(2);
    for (const { env } of wranglerSteps) {
      for (const name of SECRETS) expect(env?.[name], name).toBe(`\${{ secrets.${name} }}`);
    }
    // Nowhere else in the file: not in the workflow's or a job's env, not in a `with` or an `if`.
    expect(count(workflow?.text ?? '', 'secrets.')).toBe(wranglerSteps.length * SECRETS.length);
  });

  it('M00-15 the deploy job builds and tests nothing: it deploys what the build job built', () => {
    expect(deploy?.needs).toBe('build');
    const commands = (deploy?.steps ?? []).flatMap(({ run }) => (run === undefined ? [] : [run]));
    expect(commands).toEqual([
      `${WRANGLER}deploy`,
      `${WRANGLER}versions upload --preview-alias "pr-$PULL_REQUEST"`,
    ]);
    const fetched = deploy?.steps.find(({ uses }) =>
      uses?.startsWith('actions/download-artifact@'),
    );
    expect(fetched?.with).toEqual({ name: 'web', path: 'apps/web/dist/' });
    expect(build?.steps.map(({ run }) => run).filter(Boolean)).toEqual(['pnpm build']);
    const kept = build?.steps.find(({ uses }) => uses?.startsWith('actions/upload-artifact@'));
    // .assetsignore is hidden; without it the Vite manifest would be deployed.
    expect(kept?.with).toMatchObject({
      name: 'web',
      path: 'apps/web/dist/',
      'include-hidden-files': true,
    });
  });

  it('M00-15 jobs that publish restore no cache', () => {
    for (const [name, job] of Object.entries(jobs)) {
      const setup = job.steps.find(({ uses }) => uses === './.github/actions/setup');
      expect(setup?.with, name).toEqual({ cache: 'false' });
      expect(
        job.steps.filter(({ uses }) => uses?.startsWith('actions/cache')),
        name,
      ).toEqual([]);
    }
  });

  it('M00-15 the beta comes from main, previews only from pull requests of the owner from this repository', () => {
    const workflow = workflows.find(({ file }) => file === `.github/workflows/${DEPLOY}`);
    expect(workflow?.content.on).toEqual({ push: { branches: ['main'] }, pull_request: null });
    expect(Object.keys(jobs)).toEqual(['build', 'deploy']);
    expect(build?.if).toBe(OWN_CHANGES);
    expect(deploy?.if).toBe(OWN_CHANGES);
    expect(wranglerSteps.map((step) => step.if)).toEqual([
      "${{ github.event_name == 'push' }}",
      "${{ github.event_name == 'pull_request' }}",
    ]);
  });

  it('M00-15 wrangler sends no metrics and makes no update check', () => {
    for (const { name, env } of wranglerSteps) {
      expect(env?.['WRANGLER_SEND_METRICS'], name).toBe('false');
      // The update check runs with the banner.
      expect(env?.['WRANGLER_HIDE_BANNER'], name).toBe('true');
    }
  });
});
