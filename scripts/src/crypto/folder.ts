import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Writes files into `folder` by their paths, which have "/" between their parts. */
export function writeFiles(folder: string, files: ReadonlyMap<string, Uint8Array>): void {
  for (const [name, content] of files) {
    const file = path.join(folder, ...name.split('/'));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

/** What differs between `folder` and the files it should hold, a line for each; empty if nothing. */
export function differences(folder: string, expected: ReadonlyMap<string, Uint8Array>): string[] {
  const found = new Set(
    readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((name) => !lstatSync(path.join(folder, name)).isDirectory())
      .map((name) => name.split(path.sep).join('/')),
  );
  const problems: string[] = [];
  for (const [name, content] of expected) {
    if (!found.delete(name)) problems.push(`${name} is missing`);
    else if (!readFileSync(path.join(folder, name)).equals(content)) {
      problems.push(`${name} has another content`);
    }
  }
  return [...problems, ...[...found].map((name) => `${name} should not be there`)];
}
