// `pnpm exec node scripts/src/deploy/cli.ts <folder>`: refuses a built app that contains anything
// but plain files and folders, before a deploy job hands it to wrangler (check.ts).
import { existsSync } from 'node:fs';
import { unexpectedEntries } from './check.ts';

const folder = process.argv[2];
if (folder === undefined || !existsSync(folder)) {
  console.error(`Deploy check: the folder "${String(folder)}" does not exist.`);
  process.exitCode = 1;
} else {
  const unexpected = unexpectedEntries(folder);
  if (unexpected.length > 0) {
    console.error(
      `Deploy check: ${folder} contains entries that are not plain files or folders, such as symbolic links; nothing is deployed:\n${unexpected.map((entry) => `  ${entry}`).join('\n')}`,
    );
    process.exitCode = 1;
  } else {
    console.log(`Deploy check: ${folder} holds only plain files and folders.`);
  }
}
