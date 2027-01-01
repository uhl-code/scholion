// `pnpm tokens:generate`: packages/ui/src/tokens.css, theme.css, fonts.css and font-stand-ins.css
// from packages/ui/tokens.json (M00-05). A test fails while the files in the repository are not what
// this writes.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../workspace.ts';
import { generateStylesheets } from './generate.ts';
import { readTokens } from './tokens.ts';

for (const [file, css] of await generateStylesheets(readTokens())) {
  writeFileSync(file, css);
  console.log(`Tokens: wrote ${path.relative(REPO_ROOT, file)}`);
}
