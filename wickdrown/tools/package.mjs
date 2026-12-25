// Packs dist/ into submission/game.zip, index.html at the top level, and lists what the folder still needs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
if (!existsSync('dist/index.html')) throw new Error('Run "npm run build" first.');
mkdirSync('submission', { recursive: true }); rmSync('submission/game.zip', { force: true });
execFileSync('python3', ['-c', `import os,zipfile
z=zipfile.ZipFile('submission/game.zip','w',zipfile.ZIP_DEFLATED,compresslevel=9)
for d,_,n in sorted(os.walk('dist')):
    for f in sorted(n): p=os.path.join(d,f); z.write(p,os.path.relpath(p,'dist'))
z.close()`]);
copyFileSync('METADATA.md', 'submission/METADATA.md');
let files = 0, bytes = 0; const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p); else { files++; bytes += s.size; } } }; walk('dist');
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`; process.stdout.write(`game.zip: ${mb(statSync('submission/game.zip').size)}, ${files} files, ${mb(bytes)} unpacked\n`);
for (const p of ['covers/1920x1080.png', 'covers/800x1200.png', 'covers/800x800.png', 'videos/preview-1920x1080.mp4', 'videos/preview-1080x1620.mp4', 'trailer/wickdrown-trailer-30s.mp4', 'METADATA.md']) process.stdout.write(`${existsSync(join('submission', p)) ? 'ok     ' : 'MISSING'} ${p}\n`);
