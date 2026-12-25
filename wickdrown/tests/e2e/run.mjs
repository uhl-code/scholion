// Runs every browser check: npm run e2e [-- name …]. Builds both variants first and works through the list, three at a time.
import { execFileSync, spawn } from 'node:child_process';
const ALL = [['production', 'prod.mjs'], ['flow', 'flow.mjs'], ['sdk', 'sdk.mjs'], ['sound', 'sound.mjs'], ['screens', 'ui.mjs'], ['performance-medium', 'perf.mjs', 'medium'], ['performance-low', 'perf.mjs', 'low'], ['endless', 'endless.mjs', '30'], ['campaign-1', 'campaign.mjs', '0'], ['campaign-2', 'campaign.mjs', '1'], ['campaign-3', 'campaign.mjs', '2'], ['campaign-4', 'campaign.mjs', '3']];
const want = process.argv.slice(2), jobs = ALL.filter(([n]) => !want.length || want.some((w) => n.startsWith(w))), bad = [], t0 = Date.now();
for (const s of ['build', 'build:qa']) execFileSync('npm', ['run', '-s', s], { stdio: ['ignore', 'ignore', 'inherit'] });
const run = ([name, file, ...args]) => new Promise((ok) => { const p = spawn('node', [`tests/e2e/${file}`, ...args]), out = []; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => out.push(d)); const t = setTimeout(() => { out.push('\nFAIL time limit\n'); p.kill(); }, 420000); p.on('close', (c) => { clearTimeout(t); const text = Buffer.concat(out).toString(); console.log(text.trimEnd()); if (c !== 0) bad.push(name); ok(); }); });
await Promise.all([0, 1, 2].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await run(j); }));
console.log(`\n${bad.length ? `FAILED: ${bad.join(', ')}` : 'ALL BROWSER CHECKS PASSED'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); process.exit(bad.length ? 1 : 0);
