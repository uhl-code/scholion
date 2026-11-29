// Stands in for a root script whose tool arrives with a later roadmap task (M00-04):
// `node scripts/src/later.ts <task> <tool>` says so and succeeds, so that `pnpm verify` and CI
// steps can call the script already. Arguments after the tool (`pnpm e2e --project …`) are ignored.
// A test fails once the named task is ticked while the placeholder is still in place.
const [task, tool] = process.argv.slice(2);

if (task === undefined || tool === undefined || !/^M\d{2}-\d{2}[a-z]?$/.test(task)) {
  throw new Error('usage: node scripts/src/later.ts <task ID such as M00-13> <tool>');
}

const script = process.env['npm_lifecycle_event'] ?? 'This script';
console.log(`pnpm ${script}: ${tool} arrives with ${task}; nothing to run yet.`);
