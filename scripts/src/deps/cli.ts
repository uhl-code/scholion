// `pnpm depcruise`: checks the import rules between workspace packages (M00-03b).
import { checkDependencies, formatViolations } from './check.ts';

const { violations, modules } = await checkDependencies();

if (violations.length === 0) {
  console.log(`Dependency rules: ${String(modules)} modules, no violations.`);
} else {
  console.error(formatViolations(violations));
  console.error(
    `\nDependency rules: ${String(violations.length)} violation(s) in ${String(modules)} modules (docs/tech/architecture.md#dependency-rules-enforced-with-dependency-cruiser-in-ci).`,
  );
  process.exitCode = 1;
}
