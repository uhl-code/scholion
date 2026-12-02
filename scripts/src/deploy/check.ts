// What the deploy jobs hand to wrangler must be plain files and folders (M00-15). wrangler follows
// symbolic links when it collects the assets, so a link to /proc/self/environ would publish its
// environment, the Cloudflare token included. Today the artifact download never creates links;
// this check keeps that guarantee from depending on the action's version.
import { readdirSync } from 'node:fs';
import path from 'node:path';

/** Every entry under `root` that is not a plain file or folder, relative to `root`. */
export function unexpectedEntries(root: string): string[] {
  const found: string[] = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!entry.isFile()) found.push(path.relative(root, full));
    }
  };
  walk(root);
  return found.sort();
}
