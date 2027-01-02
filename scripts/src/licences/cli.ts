// `pnpm licenses:check`: checks the licence of every lockfile entry against the dependency policy,
// including the binaries for other platforms that this machine did not install (M00-03c) and the
// Rust libraries inside Loro's WebAssembly (M01-01).
import { checkLicences, formatProblems } from './check.ts';

const POLICY = 'docs/tech/architecture.md#dependency-policy';
const { packages, crates, fromRegistry, problems } = await checkLicences();
const summary = `${String(packages)} packages, ${String(fromRegistry)} of them not installed here and read from the npm registry, and ${String(crates)} Rust libraries in Loro`;

if (problems.length === 0) {
  console.log(`Licences: ${summary}; all allowed.`);
} else {
  console.error(formatProblems(problems));
  console.error(`\nLicences: ${String(problems.length)} problem(s) in ${summary} (${POLICY}).`);
  process.exitCode = 1;
}
