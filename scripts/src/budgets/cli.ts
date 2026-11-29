// `pnpm budgets:check`: the JavaScript a first visit loads against its budget in
// docs/tech/quality.md (M00-04). Reads the production build, so `pnpm build` runs first.
import path from 'node:path';
import { REPO_ROOT } from '../workspace.ts';
import { checkInitialJavaScript, formatReport, isWithinBudget } from './check.ts';

const outcome = checkInitialJavaScript();

if (outcome.kind === 'missing-build') {
  console.error(
    `Budgets: ${path.relative(REPO_ROOT, outcome.manifestFile)} is missing. Run pnpm build first.`,
  );
  process.exitCode = 1;
} else if (isWithinBudget(outcome)) {
  console.log(formatReport(outcome));
} else {
  console.error(formatReport(outcome));
  process.exitCode = 1;
}
