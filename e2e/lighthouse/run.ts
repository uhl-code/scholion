// `pnpm e2e:lighthouse`: Lighthouse on a deployment — a preview or the beta, named by
// SCHOLION_DEPLOYMENT_URL — against the budget in docs/tech/quality.md (#lighthouse). CI runs it
// after each deployment of the beta, once the deployment test has seen the beta serve its build.
// Like the deployment test it reaches the network, but Chrome resolves only that one host
// (./budget.ts, `chromeFlags`); the reports stay in e2e/test-results/lighthouse/ and are sent
// nowhere. The page's scripts run, so point it only at a deployment of reviewed code.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Only for the path of Playwright's Chromium (in CI the one in the pinned image); no browser is
// started through Playwright, so its guards have nothing to watch here (scripts/src/lint/config.ts).
import { chromium } from '@playwright/test';
import { guardNodeNetwork } from '@scholion/test-utils/network';
import { Launcher, launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { DEPLOYMENT_VARIABLE, deploymentOrigin } from '../deployment/target.ts';
import {
  chromeFlags,
  formatVerdict,
  judge,
  keepsSandbox,
  lighthouseOptions,
  readLighthouseBudget,
  readRun,
  RUNS,
  type RunOutcome,
  SANDBOX_VARIABLE,
} from './budget.ts';

// This process itself needs only loopback, for Chrome's DevTools port; the guard of the tests
// stops anything else, should a Lighthouse release start sending from Node, and fails the run.
const nodeRequests = guardNodeNetwork();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPORTS = path.join(HERE, '../test-results/lighthouse');
const QUALITY = path.join(HERE, '../../docs/tech/quality.md');

const origin = deploymentOrigin(process.env[DEPLOYMENT_VARIABLE]);
const url = `${origin}/`;
const budget = readLighthouseBudget(readFileSync(QUALITY, 'utf8'));
const sandbox = keepsSandbox(process.env[SANDBOX_VARIABLE]);

rmSync(REPORTS, { recursive: true, force: true });
mkdirSync(REPORTS, { recursive: true });

const outcomes: RunOutcome[] = [];
for (let run = 1; run <= RUNS; run += 1) {
  // A fresh Chrome with a fresh profile per run, so that no run starts with another's cache.
  const chrome = await launch({
    chromePath: chromium.executablePath(),
    chromeFlags: chromeFlags(origin, { sandbox, defaults: Launcher.defaultFlags() }),
    logLevel: 'error',
  });
  try {
    const result = await lighthouse(url, lighthouseOptions(chrome.port));
    if (result === undefined) {
      outcomes.push({ kind: 'failed', reason: 'Lighthouse returned no result' });
      continue;
    }
    const [json, html] = Array.isArray(result.report) ? result.report : [result.report];
    if (json !== undefined) writeFileSync(path.join(REPORTS, `run-${String(run)}.json`), json);
    if (html !== undefined) writeFileSync(path.join(REPORTS, `run-${String(run)}.html`), html);
    const outcome = readRun(result.lhr, url);
    if (outcome.kind === 'scored') {
      for (const warning of outcome.warnings) console.warn(`Run ${String(run)}: ${warning}`);
    }
    outcomes.push(outcome);
  } finally {
    chrome.kill();
  }
}

const verdict = judge(outcomes, budget);
const report = formatVerdict(verdict, url);
const stopped = nodeRequests.takeOutsideTests();
if (verdict.kind === 'judged' && verdict.passed && stopped.length === 0) {
  console.log(report);
} else {
  console.error(report);
  for (const request of stopped) console.error(`Stopped a request from Node: ${request}`);
  process.exitCode = 1;
}
console.log(`Reports: ${path.relative(process.cwd(), REPORTS)}`);
