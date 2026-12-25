// Bakes creature meshes and light maps when they are missing, so that a fresh checkout builds with one command.
import { existsSync, readdirSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
const full = (d, n) => existsSync(d) && readdirSync(d).length >= n;
if (!full('public/data/c', 16) || !full('public/data/light', 20)) { console.log('Baking creatures and light (once, about two minutes) ...'); const r = spawnSync('npm', ['run', 'bake'], { stdio: 'inherit' }); if (r.status) process.exit(r.status ?? 1); }
