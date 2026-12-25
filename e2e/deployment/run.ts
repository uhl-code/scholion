// `pnpm e2e:deployment`: starts Playwright with the deployment test's configuration, after telling
// GitHub to read no commands from this step's log any more. In CI the test's messages quote the files
// and pages of a pull request, and GitHub takes `##[error]…` as a command anywhere in a line. Nothing
// after the test gives the token back: it is the last thing its step does.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { stopCommands } from './target.ts';

const stop = stopCommands(process.env, randomUUID());
if (stop !== undefined) console.log(stop);

const { status, error } = spawnSync(
  'playwright',
  ['test', '--config', 'deployment/playwright.config.ts', ...process.argv.slice(2)],
  { stdio: 'inherit' },
);
if (error !== undefined) throw error;
process.exitCode = status ?? 1;
